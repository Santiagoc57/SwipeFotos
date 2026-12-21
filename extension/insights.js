const SwipeInsights=(()=>{
  const plain=s=>String(s||"").normalize("NFD").replace(/\p{M}/gu,"").toLowerCase();
  const kinds={bill:"Facturas",receipt:"Comprobantes",note:"Apuntes",qr:"Códigos QR",ticket:"Entradas",other:"Otros documentos"};
  const rules={document:"Documentos",screenshot:"Capturas",travel:"Viajes",video:"Videos",ticket:"Entradas",receipt:"Comprobantes",bill:"Facturas",qr:"Códigos QR",note:"Apuntes"};
  function documentKind(it){
    const text=plain(it.ocr);
    if(it.qr||/\b(codigo qr|qr code)\b/.test(text))return "qr";
    if(/\b(boarding pass|puerta de embarque|boleto|admit one|fila \d+|ticketmaster|tarjeta de embarque)\b/.test(text)||
       /\b(asiento|butaca|localidad|entrada)\s*(n[ºo.]*)?\s*[:#-]?\s*[a-z]?\d+\b/.test(text)||
       /\bentrada\b/.test(text)&&/\b(sector|asiento|butaca|acceso|localidad|evento)\b/.test(text))return "ticket";
    if(/\b(factura|invoice|subtotal|facturacion|nit|iban|iva|tax id)\b/.test(text))return "bill";
    if(/\b(comprobante|recibo|receipt|pago exitoso|transferencia|transaccion|pago realizado|extracto bancario|saldo disponible|monto total)\b/.test(text)||
       /\b(aprobada|total|pago|abono)\b/.test(text)&&/(?:[$€]|\b(?:cop|usd|eur)\b|\d+[.,]\d+)/.test(text))return "receipt";
    if(/\b(apuntes|tarea|capitulo|leccion|notes|notas de clase)\b/.test(text)||
       /\b(tema|clase|resumen|notas)\s*[:#-]\s*\S/.test(text)||
       /\b(tema|clase)\s+\d{1,2}\b/.test(text))return "note";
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
  function faceData(it){
    const f=it.faceQuality;
    if(it.video||it.changedMedia||it.refreshPreview||!it.fp?.digest||f?.version!==1||f.digest!==it.fp.digest)return null;
    if(![f.count,f.sharp,f.measured,f.open,f.closed].every(v=>Number.isSafeInteger(v)&&v>=0)||
       f.measured>f.count||f.open+f.closed>f.measured)return null;
    return f;
  }
  function faceLabel(it){
    const f=faceData(it);
    if(!f)return "";
    if(!f.count)return "Sin rostros detectados";
    const eyes=f.closed?"Posibles ojos cerrados":f.open===f.count?"Ojos aparentemente abiertos":"Ojos sin evaluar";
    return [f.count+(f.count===1?" rostro":" rostros"),eyes,
      f.measured?(f.measured===f.count?"Nitidez facial ":"Nitidez parcial ")+f.sharp:""].filter(Boolean).join(" · ");
  }
  // Compare eyes or focus only when the same number of faces could be assessed
  // on every candidate. Unmeasured features must not break a tie.
  function copyCriteria(rows,locked,decisions){
    const count=rows.length&&faceData(rows[0])?.count;
    const comparable=count&&rows.every(it=>faceData(it)?.count===count&&it.faceQuality.measured===count);
    const eyes=comparable&&rows.every(it=>it.faceQuality.open+it.faceQuality.closed===count);
    const pixels=rows.every(i=>i.width>0&&i.height>0),bytes=rows.every(i=>i.bytes>0);
    const dates=rows.every(i=>Number.isFinite(i.originalTime));
    return [
      ["Protegida",i=>Number(locked.has(i.id))],
      ["Tu elección",i=>Number(decisions[i.id]==="keep")],
      ["Favorita",i=>Number(!!i.favorite)],
      ...(eyes?[["Más rostros con ojos abiertos",i=>i.faceQuality.open]]:[]),
      ...(pixels?[["Mayor resolución",i=>i.width*i.height]]:[]),
      ...(comparable?[["Mayor nitidez facial",i=>i.faceQuality.sharp]]:[]),
      ...(bytes?[["Mayor peso",i=>i.bytes]]:[]),
      ...(dates?[["Fecha original anterior",i=>-i.originalTime]]:[]),
      ["Calidad de la miniatura",score]
    ];
  }
  function orderCopies(group,locked,decisions){
    const rows=group.filter(i=>decisions[i.id]!=="del"||locked.has(i.id));
    const criteria=copyCriteria(rows,locked,decisions);
    return rows.sort((a,b)=>{
      for(const [,metric] of criteria){
        const diff=metric(b)-metric(a);
        if(diff)return diff;
      }
      return 0;
    });
  }
  function copyReason(group,pick,locked,decisions){
    const rows=orderCopies(group,locked,decisions);
    if(rows[0]!==pick||!rows[1])return "Revisar selección";
    for(const [label,metric] of copyCriteria(rows,locked,decisions))
      if(metric(pick)>metric(rows[1]))return label;
    return "Calidad equivalente";
  }
  function best(group,locked,decisions){return orderCopies(group,locked,decisions)[0];}
  function moment(group){
    if(group.some(i=>!Number.isFinite(i.when)))return "Fecha sin confirmar";
    const times=group.map(i=>i.when),span=Math.max(...times)-Math.min(...times);
    return span<=10000?"Posible ráfaga":span<=3600000?"Mismo momento":"Momentos distintos";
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
  function evidence(it,now=Date.now()){
    const f=it.fp||{},t=plain(it.ocr),old=Number.isFinite(it.day)&&now-it.day>180*86400000;
    if(documentKind(it))return {type:"Documento",reasons:["Revisar manualmente"],review:true};
    if(it.video)return {type:"Video para revisar",reasons:it.flags||[],review:true};
    const reasons=[];
    const greeting=/\b(buenos dias|buenas noches|bendiciones|reenvia|comparte con|feliz (lunes|martes|miercoles|jueves|viernes|sabado|domingo))\b/.test(t);
    const temporary=/\b(parqueadero|estacionamiento|parking|precio|etiqueta|pizarra|oferta)\b/.test(t);
    const expired=it.category==="screenshot"&&old&&/\b(pedido|ruta|mapa|codigo de acceso|codigo de verificacion)\b/.test(t);
    const blank=f.bright<15&&f.contrast<25&&f.sharp<14;
    if(it.category==="junk")reasons.push("Formato de meme");
    if(greeting)reasons.push("Saludo o cadena");
    else if(it.category==="junk"&&t.trim().length>=22)reasons.push("Texto detectado");
    if(expired)reasons.push("Captura de más de 6 meses","Código, mapa o pedido");
    if(blank)reasons.push("Casi negra","Sin detalle visible");
    if(temporary)reasons.push("Texto temporal");
    const type=expired?"Captura antigua":greeting?"Saludos y cadenas":temporary?"Foto temporal":
      blank?"Posible accidental":it.category==="junk"?"Meme":"";
    return {type,reasons,review:temporary||expired};
  }
  // Index the most recent manual examples by digest and eight visual bands.
  // Ambiguous buckets are skipped rather than scanning an entire library per photo.
  function pastMatches(keep,drop){
    const digests=new Map(),buckets=new Map();
    const index=(it,choice)=>{
      const fp=it.fp;
      if(fp.digest)digests.set(fp.digest,choice);
      if(!fp.colors||fp.bands?.length!==8||!(fp.contrast>=36))return;
      let colors;
      try{colors=atob(fp.colors);}catch{return;}
      if(colors.length!==192)return;
      const ref={fp,choice,colors};
      for(let i=0;i<8;i++){
        const key=(i<<16)|fp.bands[i];
        if(!buckets.has(key))buckets.set(key,[]);
        const list=buckets.get(key);
        if(list.length<33)list.push(ref);
      }
    };
    drop.forEach(it=>index(it,"del"));keep.forEach(it=>index(it,"keep"));
    return it=>{
      const fp=it.fp,exact=digests.get(fp.digest);
      if(exact==="keep")return exact;
      if(!fp.colors||fp.bands?.length!==8||!(fp.contrast>=36))return exact;
      let match=exact,colors;
      const tested=new Set();
      for(let i=0;i<8;i++){
        const list=buckets.get((i<<16)|fp.bands[i]);
        if(!list||list.length>32)continue;
        for(const ref of list){
          if(tested.has(ref))continue;
          tested.add(ref);
          const b=ref.fp;
          if(Math.abs((fp.ratio||1)/(b.ratio||1)-1)>.08)continue;
          let bits=0;
          for(let j=0;j<8&&bits<=14;j++)for(let v=fp.bands[j]^b.bands[j];v;v&=v-1)bits++;
          if(bits>14)continue;
          if(!colors)try{colors=atob(fp.colors);}catch{return;}
          if(colors.length!==192)return;
          let sum=0;
          const max=192*18*18;
          for(let j=0;j<192&&sum<=max;j++)sum+=(colors.charCodeAt(j)-ref.colors.charCodeAt(j))**2;
          if(sum>max)continue;
          if(ref.choice==="keep")return "keep";
          match="del";
        }
      }
      return match;
    };
  }
  const preferenceType=(i,type=evidence(i).type)=>type||(i.category==="screenshot"?"Captura":i.category==="travel"?"Viaje":"Otra foto");
  function preferences(data,decisions){
    const types=new Map();
    for(const it of data){
      const label=preferenceType(it);
      if(!types.has(label))types.set(label,{label,n:0,drop:0});
      const stat=types.get(label);
      stat.n++;stat.drop+=Number(decisions[it.id]==="del");
    }
    for(const [label,stat] of types){
      if(stat.n<8)types.delete(label);
      else stat.rate=(stat.drop+3)/(stat.n+6);
    }
    return types;
  }
  function rank(rows,eligible,groups,{decisions,locked,reasons={},history={}},learn=true){
    const samples=learn?rows.filter(i=>i.fp&&!i.video&&!i.changedMedia&&!i.refreshPreview&&!locked.has(i.id)&&!reasons[i.id]&&
      ["keep","del"].includes(decisions[i.id])).sort((a,b)=>(history[b.id]||0)-(history[a.id]||0)):[];
    const keep=samples.filter(i=>decisions[i.id]==="keep").slice(0,1000);
    const drop=samples.filter(i=>decisions[i.id]==="del").slice(0,1000);
    const traits=["Meme","Saludos y cadenas","Captura antigua","Foto temporal","Posible accidental"];
    const features=(it,type=evidence(it).type)=>{
      const f=it.fp;
      return [it.category==="junk",it.category==="screenshot",!!documentKind(it),!!it.ocr,
        f.bright<35,f.sharp<40,f.ratio>1.15,f.ratio<.76,(f.bright||0)/255,
        (f.contrast||0)/255,Math.min(1,Math.log1p(f.sharp||0)/9),...traits.map(t=>t===type)].map(Number);
    };
    const data=keep.concat(drop);
    const model=learn&&keep.length>=8&&drop.length>=8&&typeof SwipeLearn!=="undefined"?
      SwipeLearn.train(data.map(i=>features(i)),data.map(i=>Number(decisions[i.id]==="del")),{epochs:65}):null;
    const calibration=model?preferences(samples.slice(0,2000),decisions):new Map();
    const match=data.length?pastMatches(keep,drop.filter(i=>!i.favorite&&!documentKind(i))):()=>null;
    const winners=new Set(),copies=new Set();
    for(const group of groups){
      winners.add(best(group,locked,decisions)?.id);
      for(const it of group)copies.add(it.id);
    }
    const rated=[],signals=new Map();
    for(const it of eligible){
      if(!it.fp||it.video||it.kind||it.changedMedia||it.refreshPreview||locked.has(it.id)||winners.has(it.id))continue;
      const info=evidence(it);
      const prior=calibration.get(preferenceType(it,info.type));
      const raw=model?SwipeLearn.predict(model,features(it,info.type)):.5;
      const p=prior?.n?raw*.65+prior.rate*.35:raw;
      const previous=!info.review&&!it.favorite&&!locked.has(it.id)&&!faceData(it)?.count?match(it):null;
      const resembles=previous==="del"&&(!prior||prior.rate>.3)&&p>=.35;
      const copy=copies.has(it.id),junk=it.category==="junk",dark=it.fp.bright<35,blur=it.fp.sharp<40;
      const reasons=info.reasons.slice();
      if(copy)reasons.push("Coincidencia visual");
      if(resembles)reasons.push("Parecida a un descarte");
      else if(model&&p>=.80)reasons.push("Según tus decisiones");
      const strong=reasons.length>=2&&!info.review;
      const value=(strong?.88:copy?.76:junk?.69:info.type?.55:dark||blur?.39:.25)+(p-.5)*.45;
      const protect=previous==="keep"||prior?.rate<=.3;
      const priority=protect?Math.min(.32,value):Math.min(strong?1:.82,Math.max(0,value,resembles ? .72 : 0));
      signals.set(it.id,{priority,type:info.type,reasons,confidence:priority>=.84?"Alta":priority>=.58?"Media":"Baja",
        resembles,affinity:protect?"keep":!model?"":p>=.65?"drop":p<=.35?"keep":"",
        personal:previous==="keep"?"Parecida a una que conservaste":resembles?"Parecida a una que descartaste":prior?
          prior.label+" · "+prior.drop+" de "+prior.n+" descartadas":model?(p>=.65?"Sueles descartar fotos parecidas":p<=.35?"Sueles conservar fotos parecidas":""):""});
      if(protect||info.review||it.favorite||faceData(it)?.count||(!copy&&!strong&&p<.80)||value<.68&&p<.80)continue;
      const reason=copy?"Posible copia":info.type||"Según tus decisiones";
      rated.push({it,value:Math.max(value,p),reason});
    }
    const top=rated.sort((a,b)=>b.value-a.value).slice(0,100);
    return {signals,calibration:[...calibration.values()],items:top.map(r=>r.it),why:new Map(top.map(r=>[r.it.id,r.reason])),trained:model?data.length:0};
  }
  return {faceData,faceLabel,copyReason,evidence,similar,related,dayPlan,rank,stamp,plain,score,best,orderCopies,moment,prepare,match,documentKind,kinds,rules,protect,key,read,exclusionTest,exclusions,saveExclusions,addLocks};
})();
if(typeof module!=="undefined")module.exports=SwipeInsights;
