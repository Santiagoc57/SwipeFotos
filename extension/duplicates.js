// Pairs are suggestions. They never write decisions, protections or Google Photos.
const SwipeDuplicates=(()=>{
  const levels={safe:"Conservadora",normal:"Equilibrada",deep:"Profunda"};
  const tabs={exact:"Exactos",near:"Casi idénticos",visual:"Visualmente similares",video:"Videos duplicados"};
  const key=(scope,name)=>"swipefotos:v2:"+scope+":"+name;
  const usable=it=>it.preview&&!it.unavailable&&!it.refreshPreview&&!it.changedMedia&&it.location!=="trash";
  const levelOf=value=>Object.hasOwn(levels,value)?value:"normal";
  const modeKey=scope=>key(scope,"sensitivity");
  const cacheKey=scope=>key(scope,"neighbors2");
  const proofKey=(scope,id="")=>key(scope,"verified:"+id);

  // Ordinals can only be decoded against exactly the same ordered inventory.
  async function dataset(rows,decisions){
    const list=rows.filter(i=>usable(i)&&decisions[i.id]!=="del"&&i.fp?.digest&&
      (!i.video||i.frames>=3&&i.duration>0&&!i.dark)).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
    const bytes=new TextEncoder().encode(JSON.stringify(list.map(i=>[i.id,i.fp.digest,
      i.video?[i.duration,i.frames,i.videoHash]:null])));
    return {list,stamp:await SwipeLibrary.hash(bytes)};
  }
  async function proofs(scope,items){
    const prefix=proofKey(scope),db=chrome.storage.local;
    const valid=new Map(items.filter(i=>usable(i)&&!i.video&&i.fp?.digest).map(i=>[i.id,i]));
    const keys=(await db.getKeys()).filter(k=>k.startsWith(prefix)&&valid.has(k.slice(prefix.length)));
    const result=new Map();
    if(!keys.length)return result;
    for(const [k,p] of Object.entries(await db.get(keys))){
      const id=k.slice(prefix.length),i=valid.get(id);
      if(i&&p?.digest===i.fp.digest&&(!i.bytes||i.bytes===p.bytes)&&/^[a-f0-9]{64}$/.test(p.hash))result.set(id,p.hash);
    }
    return result;
  }
  function bucket(rows,get){
    const m=new Map();
    for(const it of rows){
      const value=get(it);
      if(!value)continue;
      if(!m.has(value))m.set(value,[]);
      m.get(value).push(it);
    }
    return [...m.values()].filter(g=>g.length>1);
  }
  function nearby(a,b,score,level){
    const [min,ratio,bits,delta]={
      safe:[9910,.035,10,12],normal:[9770,.09,18,20],deep:[9550,.17,28,30]
    }[level];
    if(score<min||Math.abs(Math.log(a.ratio/b.ratio))>ratio||Math.min(a.contrast,b.contrast)<30)return false;
    if(!a.colors||!b.colors||!a.bands||!b.bands)return false;
    let changes=0;
    for(let i=0;i<8;i++)for(let v=a.bands[i]^b.bands[i];v;v&=v-1)if(++changes>bits)return false;
    const x=atob(a.colors),y=atob(b.colors);
    if(!x.length||x.length!==y.length)return false;
    let distance=0;
    for(let i=0;i<x.length;i++)distance+=(x.charCodeAt(i)-y.charCodeAt(i))**2;
    return distance<=x.length*delta*delta;
  }
  function classify(items,strict,proof,edges,mode){
    const level=levelOf(mode),threshold={safe:9700,normal:9350,deep:8900}[level];
    const available=new Map(items.filter(usable).map(i=>[i.id,i]));
    const exact=bucket([...available.values()].filter(i=>!i.video),i=>proof.get(i.id));
    const video=bucket([...available.values()].filter(i=>i.video),i=>i.videoHash);
    const verified=new Set(exact.flat());
    const near=strict.map(g=>g.filter(i=>available.has(i.id)&&!verified.has(i))).filter(g=>g.length>1);
    const visual=[];
    // One fixed representative per group. A~B and B~C alone do not imply A~C.
    const used=new Set([...verified,...near.flat(),...video.flat()]);
    const roots=new Map();
    for(const [id,other,score] of edges){
      const a=available.get(id),b=available.get(other);
      if(!a||!b||a===b||!!a.video!==!!b.video||used.has(b)||score<threshold)continue;
      const type=a.video?video:nearby(a.fp,b.fp,score,level)?near:visual;
      if(a.video){
        const max=Math.max(a.duration,b.duration);
        if(!(max>0)||Math.abs(a.duration-b.duration)>Math.min(1.5,max*({safe:.005,normal:.015,deep:.025}[level])))continue;
      }
      if(!used.has(a)){
        const group=[a];
        roots.set(a,{group,type});
        type.push(group);used.add(a);
      }
      const root=roots.get(a);
      if(root?.type===type){root.group.push(b);used.add(b);}
    }
    return {exact,near,visual,video};
  }

  // The worker compares after a quiet period. Multiple open panels share one run.
  const pending=new Map();
  async function compare(scope,list){
    if(list.length<2)return {pairs:[],images:0,videos:0};
    const port=chrome.runtime.connectNative("com.swipefotos.digup");
    let waiting;
    const call=fields=>new Promise((resolve,reject)=>{
      waiting={resolve,reject};
      port.postMessage({op:"neighbors",scope,...fields});
    });
    port.onDisconnect.addListener(()=>{void chrome.runtime.lastError;waiting?.reject(Error("DigUp no disponible"));});
    port.onMessage.addListener(reply=>{
      if(!reply?.ok)waiting?.reject(Error(reply?.error||"Actualiza DigUp"));
      else waiting?.resolve(reply);
    });
    const timeout=setTimeout(()=>{waiting?.reject(Error("Tiempo agotado"));port.disconnect();},90000);
    try{
      let page;
      for(let n=0;n<list.length;n+=10000){
        page=await call({start:n===0,finish:n+10000>=list.length,
          items:list.slice(n,n+10000).map(i=>[i.id,i.video?i.duration:null])});
      }
      const pairs=[...page.pairs];
      while(page.more){page=await call({});pairs.push(...page.pairs);}
      return {pairs,images:page.images,videos:page.videos};
    }finally{clearTimeout(timeout);port.disconnect();}
  }
  async function scan(scope,force){
    const db=chrome.storage.local,k=cacheKey(scope);
    const [rows,state]=await Promise.all([SwipeLibrary.read(scope),SwipeInsights.read(scope,"global")]);
    const {list,stamp}=await dataset(rows,state.d||{});
    const cached=(await db.get(k))[k];
    if(!force&&cached?.stamp===stamp)return cached;
    const result={stamp,...await compare(scope,list)};
    await db.set({[k]:result});
    return result;
  }
  function refresh(scope,force=false){
    if(!pending.has(scope))pending.set(scope,scan(scope,force).finally(()=>pending.delete(scope)));
    return pending.get(scope);
  }
  async function load(ctx,inventory,force=false){
    const {scope,decisions}=ctx;
    const {list,stamp}=await dataset(inventory,decisions);
    const k=cacheKey(scope);
    let value=(await chrome.storage.local.get(k))[k];
    if(force||value?.stamp!==stamp)value=await ctx.tell("neighbors",{force});
    if(!value||value.stamp!==stamp)throw Error("Índice sin actualizar");
    const edges=value.pairs.map(([a,b,s])=>[list[a].id,list[b].id,s]).sort((a,b)=>b[2]-a[2]);
    return {edges,images:value.images,videos:value.videos};
  }
  return {levels,tabs,levelOf,modeKey,proofKey,cacheKey,proofs,usable,classify,dataset,load,refresh};
})();
if(typeof module!=="undefined")module.exports=SwipeDuplicates;
