// Only the worker writes receipts, under batchOperation. A selection is not a move.
// Store IDs and measured original sizes, never thumbnails or recognized text.
const SwipeCleanup=(()=>{
  const db=()=>chrome.storage.local;
  const base=scope=>"swipefotos:v2:"+scope+":";
  const prefix=scope=>base(scope)+"cleanup:";
  const receipt=job=>prefix(job.scope)+job.created+":"+job.index;
  const validSize=n=>Number.isSafeInteger(n)&&n>0?n:0;
  async function list(scope){
    const keys=(await db().getKeys()).filter(k=>k.startsWith(prefix(scope)));
    return Object.values(await db().get(keys)).filter(r=>r?.ids?.length).sort((a,b)=>b.at-a.at||b.index-a.index);
  }
  async function write(job,state,timing){
    if(job.kind!=="del"||!job.parts[job.index])return;
    const key=receipt(job),{scope,index,created,total}=job;
    let r=(await db().get(key))[key];
    if(!r){
      const {area,ids}=job.parts[index];
      const pre=base(scope),keys=[pre+"weights",pre+"global",...ids.map(id=>pre+"digup:"+id)];
      const data=await db().get(keys);
      const sizes=ids.map(id=>validSize(data[pre+"weights"]?.[id])||validSize(data[pre+"digup:"+id]?.bytes)||validSize(data[pre+"global"]?.size?.[id]));
      r={at:Date.now(),created,index,total,area,ids,sizes,confirmed:[],present:[]};
    }
    if(r.state==="confirmed")return;
    const waiting=job.parts[index].deferred;
    if(waiting?.length)r.deferred=[...waiting];
    if(state==="preparing"&&job.parts[index].narrowed){
      if(r.state!=="preparing")throw Error("Lote ya iniciado.");
      const keep=new Set(job.parts[index].ids);
      r.sizes=r.sizes.filter((_,i)=>keep.has(r.ids[i]));
      r.ids=r.ids.filter(id=>keep.has(id));
    }
    if(state==="failed")state=r.state==="ready"||r.state==="pending"?"pending":"stopped";
    if(r.state==="preparing"&&timing&&[timing.locateMs,timing.selectMs].every(n=>Number.isSafeInteger(n)&&n>=0))
      r.timing={locateMs:timing.locateMs,selectMs:timing.selectMs};
    if(state==="ready")r.readyAt=Date.now();
    if(state==="confirmed"){
      Object.assign(r,{confirmed:r.ids,confirmedAt:Date.now()});
      // A later reconciliation is not a measurement of the confirmation time.
      if(r.timing&&r.readyAt&&r.confirmedAt>=r.readyAt)r.timing.confirmMs=r.confirmedAt-r.readyAt;
    }
    await db().set({[key]:{...r,state}});
  }
  function pending(r){
    if(!["ready","pending"].includes(r.state))return [];
    const resolved=new Set([...r.confirmed,...r.present]);
    return r.ids.filter(id=>!resolved.has(id));
  }
  async function report(scope,active){
    const rows=await list(scope),patch={},pre=base(scope);
    const sync=(await db().get(pre+"sync"))[pre+"sync"];
    for(const r of rows){
      const current=active?.created===r.created&&active.index===r.index&&["preparing","ready"].includes(active.state);
      if(current)continue;
      if(!["ready","pending","preparing"].includes(r.state))continue;
      const was=r.state;
      r.state=was==="preparing"?"stopped":"pending";
      const ids=pending(r);
      // Never infer a move from a missing, stale, or unavailable original.
      if(ids.length){
        const data=await db().get(ids.map(id=>pre+"digup:"+id));
        for(const id of ids){
          const it=data[pre+"digup:"+id];
          if(!(it?.checked>r.readyAt))continue;
          if(it.location==="trash"&&it.unavailable==="trash"){
            r.confirmed.push(id);
            r.confirmedAt=Math.max(r.confirmedAt||0,it.checked);
          }else if(!it.unavailable&&["photos","archive"].includes(it.location)&&sync?.run===it.seenRun&&
             !sync.phase&&sync.last>=it.checked&&!sync.warnings?.length)r.present.push(id);
        }
        if(!pending(r).length)r.state=r.confirmed.length===r.ids.length?"confirmed":r.confirmed.length?"partial":"present";
      }
      if(was!==r.state||ids.length!==pending(r).length)patch[receipt({...r,scope})]=r;
    }
    if(Object.keys(patch).length)await db().set(patch);
    return rows;
  }
  function stats(rows){
    const unique=new Map();
    for(const r of rows){
      const confirmed=new Set(r.confirmed);
      r.ids.forEach((id,i)=>{
        if(confirmed.has(id))unique.set(id,validSize(r.sizes[i])||unique.get(id)||0);
      });
    }
    const sizes=[...unique.values()].filter(Boolean);
    return {count:unique.size,measured:sizes.length,bytes:sizes.reduce((s,n)=>s+n,0)};
  }
  return {write,report,list,pending,stats,prefix};
})();
if(typeof module!=="undefined")module.exports=SwipeCleanup;
