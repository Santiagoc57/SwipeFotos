// Pairs are suggestions. They never write decisions, protections or Google Photos.
const SwipeDuplicates=(()=>{
  const levels={safe:"Conservadora",normal:"Equilibrada",deep:"Profunda"};
  const tabs={exact:"Exactos",near:"Casi idénticos",visual:"Visualmente similares",video:"Videos duplicados"};
  const key=(scope,name)=>"swipefotos:v2:"+scope+":"+name;
  const usable=it=>it.preview&&!it.unavailable&&!it.refreshPreview&&!it.changedMedia&&it.location!=="trash";
  const levelOf=value=>Object.hasOwn(levels,value)?value:"normal";
  const modeKey=scope=>key(scope,"sensitivity");
  const cacheKey=scope=>key(scope,"neighbors3");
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
      if(i&&p?.digest===i.fp.digest&&(!i.bytes||i.bytes===p.bytes)&&/^[a-f0-9]{64}$/.test(p.hash)){
        result.set(id,p.hash);
        if(p.width>0&&p.height>0)Object.assign(i,{width:p.width,height:p.height});
        if(!i.bytes&&p.bytes>0)i.bytes=p.bytes;
      }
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
  // The 8×8 RGB grid comes from the first eight samples on a 9×9 preview.
  // A change of aspect ratio alone is insufficient evidence of a crop.
  function appearance(a,b){
    let x,y;
    try{x=atob(a.colors);y=atob(b.colors);}catch{return null;}
    if(x.length!==192||y.length!==192)return null;
    let delta=0,drift=[0,0,0];
    for(let i=0;i<192;i++){
      const d=x.charCodeAt(i)-y.charCodeAt(i);
      drift[i%3]+=d/64;delta+=d*d;
    }
    const rms=Math.sqrt(delta/192);
    const shift=Math.sqrt(drift.reduce((s,d)=>s+d*d,0)/3);
    const ratio=a.ratio/b.ratio;
    if(ratio>0&&Math.abs(Math.log(ratio))>.11&&rms>12){
      const w=Math.min(1,1/ratio),h=Math.min(1,ratio);
      for(const offset of [0,.25,.5,.75,1]){
        let error=0,n=0;
        for(let j=0;j<8;j++)for(let i=0;i<8;i++){
          const u=Math.round((i+.5)*w+(1-w)*9*offset-.5);
          const v=Math.round((j+.5)*h+(1-h)*9*offset-.5);
          if(u<0||v<0||u>7||v>7)continue;
          for(let c=0;c<3;c++){
            error+=(x.charCodeAt(3*(v*8+u)+c)-y.charCodeAt(3*(j*8+i)+c))**2;n++;
          }
        }
        if(n>=144&&Math.sqrt(error/n)<Math.min(28,rms*.72))return "crop";
      }
    }
    if(Math.abs(Math.log(ratio))>.04)return null;
    if(rms<=10)return "alike";
    if(shift>10&&shift>rms*.8)return "edit";
    return null;
  }
  function relation(a,b,proof){
    if(a.id===b.id)return "Misma foto";
    if(a.video||b.video)return "Comparación de videos";
    const verified=proof?.get(a.id);
    if(verified&&verified===proof.get(b.id))return "Copia exacta verificada";
    if(!a.fp||!b.fp)return "Sin datos suficientes";
    const same=a.fp.digest&&a.fp.digest===b.fp.digest;
    const style=same?"alike":appearance(a.fp,b.fp);
    if(style==="crop"||!style&&appearance(b.fp,a.fp)==="crop")return "Posible recorte";
    if(style==="edit")return "Posible edición de color";
    if(style==="alike"){
      if(a.width>0&&a.height>0&&b.width>0&&b.height>0){
        if(a.width!==b.width||a.height!==b.height)return "Resoluciones distintas";
        if(a.bytes>0&&b.bytes>0&&Math.min(a.bytes,b.bytes)<.8*Math.max(a.bytes,b.bytes))
          return "Posible compresión";
      }
      if(same)return "Miniaturas idénticas";
    }
    return "Parecido visual";
  }
  function classify(items,strict,proof,edges,mode){
    const level=levelOf(mode),threshold={safe:9700,normal:9350,deep:8900}[level];
    const available=new Map(items.filter(usable).map(i=>[i.id,i]));
    const exact=bucket([...available.values()].filter(i=>!i.video),i=>proof.get(i.id));
    const video=bucket([...available.values()].filter(i=>i.video),i=>i.videoHash);
    // Prefer proved equality, then direct thumbnail matches, then visual neighbours.
    // Members must each have an edge to the centre. Never close a chain transitively.
    const used=new Set([...exact.flat(),...video.flat()]);
    const near=[],visual=[],graphs=[new Map(),new Map(),new Map()];
    function link(graph,a,b,score){
      if(!a||!b||a===b||used.has(a)||used.has(b))return;
      if(!graph.has(a))graph.set(a,new Map());
      if(!graph.has(b))graph.set(b,new Map());
      if((graph.get(a).get(b)||0)>=score)return;
      graph.get(a).set(b,score);graph.get(b).set(a,score);
    }
    for(const group of strict){
      const centre=available.get(group[0]?.id);
      if(!centre||used.has(centre)){
        // Removing a centre does not prove that the remaining photos match.
        for(const same of bucket(group.map(i=>available.get(i.id)).filter(Boolean),i=>i.fp?.digest))
          for(const it of same.slice(1))link(graphs[0],same[0],it,10000);
      }else for(const it of group.slice(1))link(graphs[0],centre,available.get(it.id),10000);
    }
    for(const [id,other,score] of edges){
      const a=available.get(id),b=available.get(other);
      if(!a||!b||a===b||!!a.video!==!!b.video||!Number.isFinite(score)||score<threshold)continue;
      if(a.video){
        const max=Math.max(a.duration,b.duration);
        if(!(max>0)||Math.abs(a.duration-b.duration)>Math.min(1.5,max*({safe:.005,normal:.015,deep:.025}[level])))continue;
      }
      link(graphs[a.video?2:nearby(a.fp,b.fp,score,level)?0:1],a,b,score);
    }
    for(const [index,graph] of graphs.entries()){
      const candidates=[];
      for(const [it,links] of graph){
        if(used.has(it))continue;
        let count=0,sum=0;
        for(const [other,v] of links)if(!used.has(other)){count++;sum+=v;}
        if(count)candidates.push({it,count,sum});
      }
      candidates.sort((a,b)=>b.count-a.count||b.sum-a.sum);
      for(const {it} of candidates){
        if(used.has(it))continue;
        const peers=[...graph.get(it)].filter(([peer])=>!used.has(peer))
          .sort((a,b)=>b[1]-a[1]).map(([peer])=>peer);
        if(!peers.length)continue;
        const group=[it,...peers];
        for(const item of group)used.add(item);
        [near,visual,video][index].push(group);
      }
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
    const [rows,state]=await Promise.all([SwipeLibrary.read(scope),SwipeLibrary.decisions(scope).then(g=>g||{})]);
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
  const signature=group=>JSON.stringify(group.map(it=>[it.id,it.fp?.digest||"",it.videoHash||""]).sort((a,b)=>a[0].localeCompare(b[0])));
  const ignoredKey=scope=>key(scope,"ignoredDuplicates");
  return {relation,signature,ignoredKey,levels,tabs,levelOf,modeKey,proofKey,cacheKey,proofs,usable,classify,dataset,load,refresh};
})();
if(typeof module!=="undefined")module.exports=SwipeDuplicates;
