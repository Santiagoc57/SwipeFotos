// Runs only in the inactive tab created by the extension. All reads use the signed-in origin.
const SwipePump=(()=>{
  const {read,key}=SwipeInsights;
  const wait=ms=>new Promise(r=>setTimeout(r,ms));
  const put=(scope,name,obj)=>chrome.storage.local.set({[key(scope,name)]:obj});
  function eta(p){
    if(!(p.rate>0) || p.status!=="running")return "Calculando tiempo";
    const m=Math.ceil(Math.max(0,p.total-p.done)/p.rate);
    return m>=60?Math.floor(m/60)+" h "+m%60+" min aprox.":Math.max(1,m)+" min aprox.";
  }
  async function start({scope,run,valid,measure,paint,finish}){
    const state=await read(scope,"pump");
    if(state.run!==run)return;
    const ctl=new AbortController();
    const active=()=>!ctl.signal.aborted&&valid();
    const listener=(changes,area)=>{
      if(area!=="local")return;
      const prefs=changes[key(scope,"preferences")]?.newValue;
      const sync=changes[key(scope,"sync")];
      const other=changes[key(scope,"pump")];
      if(prefs?.paused||sync?.newValue?.phase||(sync&&!sync.newValue)||(other&&other.newValue?.run!==run))ctl.abort();
    };
    chrome.storage.onChanged.addListener(listener);
    let conn,measuring,base=0,start=Date.now();
    const report=async()=>{
      if((await read(scope,"pump")).run!==run)return;
      state.updated=Date.now();
      state.rate=Math.round((state.done-base)*600000/Math.max(1000,state.updated-start))/10;
      paint(state);
      await put(scope,"pump",{...state});
    };
    try{
      const prefs=await read(scope,"preferences");
      if(!active())throw Error("Verifica la cuenta de Google Fotos.");
      if(prefs.paused||(await SwipeSync.load(scope)).phase){ctl.abort();return;}
      const all=(await SwipeLibrary.read(scope)).filter(i=>!i.unavailable);
      // Reserve CPU for the foreground during long reviews. Keep the user's pause.
      const pace=()=>{
        if(prefs.adaptive===false)return false;
        return (globalThis.navigator?.hardwareConcurrency||8)<=4||
          !!globalThis.navigator?.connection?.saveData||!!globalThis.navigator?.scheduling?.isInputPending?.()||
          (globalThis.performance?.now?.()||0)<backoff;
      };
      let backoff=0;
      const now=()=>globalThis.performance?.now?.()||0;
      const queue=all.filter(i=>(!i.fp||i.refreshPreview)&&i.preview);
      state.reused=all.filter(i=>i.fp&&!i.refreshPreview).length;
      base=state.reused;
      const sizes=await read(scope,"weights");
      const estimates=await read(scope,"alternateSizes");
      const lastRetry=await read(scope,"measureRetry");
      const sizesTodo=all.filter(i=>!i.bytes&&!sizes[i.id]&&i.preview&&
        (!estimates[i.id]||!lastRetry.at||Date.now()-lastRetry.at>7*86400000));
      if(prefs.measure!==false&&sizesTodo.some(i=>estimates[i.id]))
        await put(scope,"measureRetry",{at:Date.now()});
      Object.assign(state,{status:"running",total:all.length,done:base,failed:all.length-base-queue.length,
        measured:all.filter(i=>i.bytes||sizes[i.id]).length,alternate:all.filter(i=>estimates[i.id]&&!i.bytes).length,sizeErrors:0,error:"",reason:"",photoBlocked:false,videoBlocked:false});
      start=Date.now();
      await report();
      await SwipeInsights.protect(scope,all);
      // Keep the size lookup independent of thumbnail inference. Store it separately
      // so late HEAD responses cannot overwrite a freshly classified record.
      measuring=(async()=>{
        if(prefs.measure===false)return;
        const lanes=[false,true].map(video=>({queue:sizesTodo.filter(i=>!!i.video===video),pos:0,errors:0,noOriginal:0}));
        let dirty=0;
        try{
          const flush=()=>chrome.storage.local.set({[key(scope,"weights")]:sizes,[key(scope,"alternateSizes")]:estimates});
          while(active() && (await read(scope,"preferences")).measure!==false){
            const batch=[],width=pace()?1:2;
            for(const lane of lanes){
              if(lane.errors>=12)continue;
              for(const it of lane.queue.slice(lane.pos,lane.pos+width))batch.push({it,lane});
              lane.pos+=width;
            }
            if(!batch.length)break;
            const weights=await Promise.all(batch.map(async({it,lane})=>{
              const item={...it,thumb:it.preview};
              const direct=lane.noOriginal<8||lane.pos%100===0?await measure(item,ctl.signal,false,state):null;
              if(direct){lane.noOriginal=0;return direct;}
              lane.noOriginal++;
              const other=await measure(item,ctl.signal,true,state);
              return other ? -other : 0;
            }));
            if(!active())break;
            batch.forEach(({it,lane},j)=>{
              if(weights[j]<0){if(!estimates[it.id])state.alternate++;estimates[it.id]=-weights[j];lane.errors=0;dirty++;}
              else if(weights[j]){if(estimates[it.id]){delete estimates[it.id];state.alternate--;}sizes[it.id]=weights[j];state.measured++;lane.errors=0;dirty++;}
              else{state.sizeErrors++;lane.errors++;}
            });
            state.photoBlocked=lanes[0].errors>=12;
            state.videoBlocked=lanes[1].errors>=12;
            if(lanes[0].pos===2||dirty>=40||state.sizeErrors===24){
              if(dirty)await flush();
              dirty=0;await report();
            }
            await wait(pace()?1600:850);
          }
        }finally{if(dirty && (await read(scope,"pump")).run===run)await chrome.storage.local.set({[key(scope,"weights")]:sizes,[key(scope,"alternateSizes")]:estimates});}
      })();
      measuring.catch(()=>ctl.abort());
      if(queue.length)conn=SwipeDigUp.connect(scope);
      let consecutive=0;
      for(let n=0;n<queue.length&&active();){
        const slow=pace(),t=now();
        const batch=queue.slice(n,n+(slow?2:6));
        n+=batch.length;
        const r=await SwipeDigUp.indexItems({scope,items:batch,conn,signal:ctl.signal,active,measure:null,progress:()=>{}});
        if(!active())break;
        if(now()-t>2400)backoff=now()+12000;
        state.slow=pace();
        if(state.slow)await wait(350);
        state.done+=r.done-r.failed;state.failed+=r.failed;
        consecutive=r.failed===batch.length?consecutive+1:0;
        await report();
        if(consecutive>=4)throw Error("Google no entregó las miniaturas. Inicia una sincronización completa.");
      }
      await measuring;
      if(!valid())throw Error("La sesión de Google Fotos cambió.");
      state.status=active()?"done":"paused";
    }catch(e){
      state.error=e.message;state.status="error";
    }finally{
      ctl.abort();conn?.close();
      try{await measuring;}catch(e){state.error=e.message;state.status="error";}
      if(!["done","error"].includes(state.status))state.status="paused";
      chrome.storage.onChanged.removeListener(listener);
      await report();
      await finish();
    }
  }
  return {start,eta};
})();
