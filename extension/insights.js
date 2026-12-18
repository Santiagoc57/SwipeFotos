const SwipeInsights=(()=>{
  const plain=s=>String(s||"").normalize("NFD").replace(/\p{M}/gu,"").toLowerCase();
  const kinds={bill:"Facturas",receipt:"Comprobantes",note:"Apuntes",qr:"Códigos QR",ticket:"Entradas",other:"Otros documentos"};
  const rules={document:"Documentos",screenshot:"Capturas",travel:"Viajes",video:"Videos",ticket:"Entradas",receipt:"Comprobantes",bill:"Facturas",qr:"Códigos QR",note:"Apuntes"};
  function documentKind(it){
    const text=plain(it.ocr);
    if(it.qr||/\b(codigo qr|qr code)\b/.test(text))return "qr";
    if(/\b(entrada|asiento|boarding pass|puerta de embarque|boleto|admit one|fila \d+|localidad|ticketmaster)\b/.test(text))return "ticket";
    if(/\b(factura|invoice|iva|nit|subtotal)\b/.test(text))return "bill";
    if(/\b(comprobante|recibo|receipt|pago exitoso|transferencia|transaccion|aprobada|pago realizado)\b/.test(text))return "receipt";
    if(/\b(apuntes|notas|tarea|capitulo|resumen|clase|leccion|notes|tema)\b/.test(text))return "note";
    return it.category==="document"?"other":"";
  }
  const score=it=>{
    const f=it.fp||{};
    const dims=/^(\d+)x(\d+)/.exec(f.digest||"");
    const pixels=it.width*it.height || (dims?+dims[1]*+dims[2]:0);
    return Math.round(45*Math.min(1,Math.log1p(f.sharp||0)/8)+
      25*Math.max(0,1-Math.abs((f.bright??0)-130)/130)+
      15*Math.min(1,(f.contrast||0)/180)+15*Math.min(1,pixels/(it.width?12e6:262144)));
  };
  function best(group,locked,decisions){
    return group.filter(i=>decisions[i.id]!=="del"||locked.has(i.id)).sort((a,b)=>
      Number(locked.has(b.id))-Number(locked.has(a.id)) ||
      Number(decisions[b.id]==="keep")-Number(decisions[a.id]==="keep") || score(b)-score(a))[0];
  }
  function stamp(date){
    const day=SwipeSync.dates(date),time=String(date).match(/(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([ap])?\.?\s*m?\.?/i);
    if(day==null||!time)return null;
    const hr=time[4]?Number(time[1])%12+(time[4].toLowerCase()==="p"?12:0):+time[1];
    return day+(hr*3600+Number(time[2])*60+Number(time[3]||0))*1000;
  }
  function bursts(items){
    const sorted=items.filter(i=>!i.video && i.fp && i.when!=null).sort((a,b)=>a.when-b.when);
    const groups=[];
    let last;
    for(const it of sorted){
      if(!last||it.when-last[0].when>60000||it.when-last.at(-1).when>10000){
        last=[];groups.push(last);
      }
      last.push(it);
    }
    return groups.filter(g=>g.length>=3).reverse();
  }
  function prepare(items,categories,now=new Date()){
    const cutoff=new Date(now);
    cutoff.setDate(1);cutoff.setMonth(now.getMonth()-6);
    cutoff.setDate(Math.min(now.getDate(),new Date(cutoff.getFullYear(),cutoff.getMonth()+1,0).getDate()));
    const repeated=new Map();
    for(const it of items){
      it.day=SwipeSync.dates(it.date);
      it.when=stamp(it.date);
      it.kind=documentKind(it);
      it.flags=[];
      if(it.video){
        if(it.duration>0 && it.duration<=3)it.flags.push("Hasta 3 s");
        if(it.dark || it.fp?.bright<12)it.flags.push(it.dark?"Escenas negras":"Portada oscura");
        if(it.videoHash){
          const key=it.videoHash;
          if(!repeated.has(key))repeated.set(key,[]);
          repeated.get(key).push(it);
        }
      }
    }
    for(const list of repeated.values())if(list.length>1)for(const it of list)it.flags.push("Copia de video");
    categories.document=items.filter(i=>i.kind);
    categories.video=items.filter(i=>i.video);
    categories.old=categories.screenshot.filter(i=>i.day!=null&&i.day<cutoff.getTime());
    categories.short=categories.video.filter(i=>i.flags.length);
    const sets=bursts(items);
    categories.burst=sets.flat();
    return sets;
  }
  function match(it,f,decision){
    if(f.from && (it.day==null||it.day<Date.parse(f.from)))return false;
    if(f.to && (it.day==null||it.day>Date.parse(f.to)))return false;
    if(f.mb && !(it.bytes>=Number(f.mb)*1e6))return false;
    if(f.max && !(it.bytes>0&&it.bytes<=Number(f.max)*1e6))return false;
    if(f.kind && it.kind!==f.kind)return false;
    if(f.decision && (decision||"none")!==f.decision)return false;
    const haystack=plain([it.date,it.month,it.ocr,kinds[it.kind],rules[it.category],it.video?"video":"foto",...(it.flags||[])].join(" "));
    return plain(f.text).trim().split(/\s+/).every(w=>haystack.includes(w));
  }
  const key=(scope,name)=>"swipefotos:v2:"+scope+":"+name;
  async function read(scope,name){
    const k=key(scope,name);
    return (await chrome.storage.local.get(k))[k]||{};
  }
  // Saved groups refer to Google IDs. Document rules only use local metadata.
  function exclusionTest(config,groups){
    const members=new Set(), docs=new Set(config.docs||[]);
    for(const [k,g] of groups)if(config.groups?.includes(k))for(const id of g.ids)members.add(id);
    const terms=(config.terms||[]).map(plain);
    const matches=it=>{
      if(members.has(it.id))return true;
      const kind=documentKind(it);
      if(kind&&(docs.has("document")||docs.has(kind)))return true;
      if(!terms.length||!it.ocr)return false;
      const text=plain(it.ocr);
      return terms.some(term=>text.includes(term));
    };
    return {members,matches};
  }
  async function exclusions(scope,config){
    const rules=config||await read(scope,"exclusions");
    const keys=(rules.groups||[]).filter(k=>k.startsWith(SwipeGroups.prefix(scope)));
    const groups=keys.length?Object.entries(await chrome.storage.local.get(keys)).filter(([,g])=>Array.isArray(g?.ids)):[];
    return exclusionTest(rules,groups);
  }
  async function saveExclusions(scope,config){
    if(!config||!["groups","docs","terms"].every(k=>Array.isArray(config[k])))return false;
    const groups=await SwipeGroups.list(scope);
    if(config.groups.some(k=>!groups.some(([id])=>k===id))||
      config.docs.some(k=>k!=="document"&&!Object.hasOwn(kinds,k))||
      config.terms.some(t=>typeof t!=="string"||!t.trim()||t.length>120))return false;
    const {members,matches}=exclusionTest(config,groups);
    if(config.docs.length||config.terms.length){
      for(const it of await SwipeLibrary.read(scope))if(!it.unavailable&&matches(it))members.add(it.id);
    }
    const patch={[key(scope,"exclusions")]:config};
    await addLocks(scope,members,patch);
    await chrome.storage.local.set(patch);
    return {count:members.size};
  }
  async function addLocks(scope,ids,patch){
    const pre=key(scope,"protected:");
    const keys=Array.from(ids,id=>pre+id);
    const current=await chrome.storage.local.get(keys);
    for(const k of keys)if(!current[k])patch[k]="permanent";
  }
  async function protect(scope,items){
    const pref=await read(scope,"preferences"), list=pref.rules||[];
    const config=await read(scope,"exclusions");
    // Group IDs are locked atomically on save/refresh, including IDs not yet
    // indexed. Do not reload a large face group for every OCR result.
    if(!list.length&&!config.docs?.length&&!config.terms?.length)return 0;
    const permanent=exclusionTest(config,[]);
    const candidates=items.filter(i=>!i.unavailable&&(permanent.matches(i)||list.includes(i.video?"video":i.category)||list.includes(documentKind(i))||list.includes("document")&&documentKind(i)));
    const pre=key(scope,"protected:"),ignore=key(scope,"exception:");
    let added=0;
    for(let n=0;n<candidates.length;n+=200){
      const batch=candidates.slice(n,n+200),patch={};
      const current=await chrome.storage.local.get(batch.flatMap(i=>[pre+i.id,ignore+i.id]));
      for(const it of batch){
        const id=it.id,hard=permanent.matches(it);
        if(!current[pre+id]&&(hard||!current[ignore+id])){patch[pre+id]=hard?"permanent":"rule";added++;}
      }
      if(Object.keys(patch).length)await chrome.storage.local.set(patch);
    }
    return added;
  }
  // Compare the existing 8x8 brightness differences and RGB samples locally.
  // A previous text search may boost a visual match, never add a result by itself.
  function related(reference,items,ids,context){
    const byId=new Map(items.map(it=>[it.id,it]));
    byId.delete(reference.id);
    const digest=reference.fp?.digest;
    const exact=digest?items.filter(it=>it.id!==reference.id&&it.fp?.digest===digest):[];
    const matches=[];
    for(const [rank,id] of ids.entries()){
      const it=byId.get(id);
      if(!it)continue;
      byId.delete(id);
      if(digest&&it.fp?.digest===digest)continue;
      const topic=context?.get(id);
      const score=1/(60+rank)+(topic<160?0.8/(60+topic):0);
      matches.push({it,score});
    }
    return exact.concat(matches.sort((a,b)=>b.score-a.score).map(m=>m.it));
  }
  function similar(reference,items){
    const a=reference.fp;
    if(!a)return [];
    const rgb=a.colors&&atob(a.colors),hits=[];
    for(const it of items){
      const b=it.fp;
      if(it.id===reference.id||!b)continue;
      if(a.digest&&a.digest===b.digest){hits.push([0,it]);continue;}
      if(!rgb||!b.colors||!a.bands||!b.bands)continue;
      let bits=0;
      for(let i=0;i<8;i++)for(let v=a.bands[i]^b.bands[i];v;v&=v-1)bits++;
      if(bits>22)continue;
      const other=atob(b.colors);
      if(other.length!==rgb.length)continue;
      let sum=0;
      for(let i=0;i<rgb.length;i++)sum+=(other.charCodeAt(i)-rgb.charCodeAt(i))**2;
      const delta=Math.sqrt(sum/rgb.length);
      const distance=bits/32+delta/90+Math.min(.25,Math.abs(Math.log((a.ratio||1)/(b.ratio||1)))*.3);
      if(distance<=1&&delta<=60)hits.push([distance,it]);
    }
    return hits.sort((x,y)=>x[0]-y[0]).map(([,it])=>it);
  }
  function dayPlan(previous,eligible,date=new Date()){
    const day=[date.getFullYear(),date.getMonth()+1,date.getDate()].join("-");
    const ids=new Set(previous.day===day?previous.ids:[]);
    const offset=Date.UTC(date.getFullYear(),date.getMonth(),date.getDate())/86400000*53;
    for(let i=0;i<eligible.length&&ids.size<50;i++)ids.add(eligible[(offset+i)%eligible.length].id);
    return {day,ids:[...ids]};
  }
  function rank(rows,eligible,groups,{decisions,locked,reasons={},history={}},learn=true){
    const samples=rows.filter(i=>i.fp&&!i.video&&!locked.has(i.id)&&!reasons[i.id]&&
      ["keep","del"].includes(decisions[i.id])).sort((a,b)=>(history[b.id]||0)-(history[a.id]||0));
    const keep=samples.filter(i=>decisions[i.id]==="keep").slice(0,1000);
    const drop=samples.filter(i=>decisions[i.id]==="del").slice(0,1000);
    const features=it=>{
      const f=it.fp;
      return [it.category==="junk",it.category==="screenshot",!!documentKind(it),!!it.ocr,
        f.bright<35,f.sharp<40,f.ratio>1.15,f.ratio<.76,(f.bright||0)/255,
        (f.contrast||0)/255,Math.min(1,Math.log1p(f.sharp||0)/9)].map(Number);
    };
    const data=keep.concat(drop);
    const model=learn&&keep.length>=8&&drop.length>=8&&typeof SwipeLearn!=="undefined"?
      SwipeLearn.train(data.map(features),data.map(i=>Number(decisions[i.id]==="del")),{epochs:65}):null;
    const winners=new Set(),copies=new Set();
    for(const group of groups){
      winners.add(best(group,locked,decisions)?.id);
      for(const it of group)copies.add(it.id);
    }
    const rated=[],signals=new Map();
    for(const it of eligible){
      if(!it.fp||it.video||it.kind||winners.has(it.id))continue;
      const p=model?SwipeLearn.predict(model,features(it)):.5;
      const copy=copies.has(it.id),junk=it.category==="junk",dark=it.fp.bright<35,blur=it.fp.sharp<40;
      const value=(copy ? .86 : junk ? .78 : dark&&blur ? .76 : dark||blur ? .59 : .25)+(p-.5)*.65;
      const priority=Math.min(1,Math.max(0,value));
      signals.set(it.id,{priority,confidence:priority>=.84?"Alta":priority>=.58?"Media":"Baja",
        affinity:!model?"":p>=.65?"drop":p<=.35?"keep":"",
        personal:model?(p>=.65?"Sueles descartar fotos parecidas":p<=.35?"Sueles conservar fotos parecidas":""):""});
      if(value<.68&&p<.80)continue;
      const reason=copy?"Posible copia":junk?"Meme o cadena":dark?"Oscura":blur?"Poca nitidez":"Según tus decisiones";
      rated.push({it,value:Math.max(value,p),reason});
    }
    const top=rated.sort((a,b)=>b.value-a.value).slice(0,100);
    return {signals,items:top.map(r=>r.it),why:new Map(top.map(r=>[r.it.id,r.reason])),trained:model?data.length:0};
  }
  return {similar,related,dayPlan,rank,stamp,plain,score,best,prepare,match,documentKind,kinds,rules,protect,key,read,exclusionTest,exclusions,saveExclusions,addLocks};
})();
if(typeof module!=="undefined")module.exports=SwipeInsights;
