importScripts("library.js","duplicates.js","filters.js","insights.js","cleanup.js","archive.js","automation.js");
// Intermediario: la página de Google Fotos le pide cosas a la IA a través de aquí.
let creating = null;

async function ensureOffscreen() {
  const url = chrome.runtime.getURL("offscreen.html");
  const existing = await chrome.runtime.getContexts({ contextTypes: ["OFFSCREEN_DOCUMENT"], documentUrls: [url] });
  if (existing.length) return;
  if (!creating) {
    creating = chrome.offscreen.createDocument({
      url: "offscreen.html",
      reasons: ["WORKERS"],
      justification: "Ejecutar el modelo de IA local que clasifica las fotos",
    }).finally(() => (creating = null));
  }
  await creating;
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || msg.target !== "ai") return;
  (async () => {
    try {
      // "restart": cerrar la IA para que vuelva a arrancar con otra configuración (p. ej. GPU)
      if (msg.type === "restart") {
        const url = chrome.runtime.getURL("offscreen.html");
        const ex = await chrome.runtime.getContexts({ contextTypes: ["OFFSCREEN_DOCUMENT"], documentUrls: [url] });
        if (ex.length) await chrome.offscreen.closeDocument();
        return sendResponse({ ok: true });
      }
      await ensureOffscreen();
      // Recién creado, el documento tarda un momento en empezar a escuchar.
      let res, lastErr;
      for (let i = 0; i < 40; i++) {
        try { res = await chrome.runtime.sendMessage({ ...msg, target: "offscreen" }); lastErr = null; break; }
        catch (e) { lastErr = e; await new Promise((r) => setTimeout(r, 250)); }
      }
      if (lastErr) throw lastErr;
      sendResponse(res);
    } catch (e) {
      sendResponse({ ok: false, error: String(e && e.message || e) });
    }
  })();
  return true;
});

// One native port per browser tab. Closing the panel releases the model.
chrome.runtime.onConnect.addListener(port => {
  if (port.name !== "swipe-digup" || port.sender?.id !== chrome.runtime.id ||
      port.sender?.frameId !== 0 || !port.sender?.url?.startsWith("https://photos.google.com/")) {
    port.disconnect();
    return;
  }
  let native = null, closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    native?.disconnect();
    port.disconnect();
  };
  port.onDisconnect.addListener(close);
  port.onMessage.addListener(msg => {
    if (closed || !["cached","status","classify","search","similar","index","ocr","faces","clear","videoStart","videoPart","videoEnd"].includes(msg?.op)) return;
    try {
      if (!native) {
        native = chrome.runtime.connectNative("com.swipefotos.digup");
        native.onMessage.addListener(reply => { if (!closed) port.postMessage(reply); });
        native.onDisconnect.addListener(() => {
          if (chrome.runtime.lastError) console.warn(chrome.runtime.lastError.message);
          close();
        });
      }
      native.postMessage(msg);
    } catch { close(); }
  });
});

// Navigation tickets stay in extension storage and are bound to a single tab.
const ticketKey = id => "sync-tab:" + id;
// Serialize the check and tab creation, including concurrent messages from other windows.
// Session storage retains ownership when Chrome suspends the service worker.
let batchTail=Promise.resolve();
function batchOperation(fn){
  const next=batchTail.then(fn,fn);
  batchTail=next.catch(()=>{});
  return next;
}
// Only IDs and time are retained. Resuming requires a new filtered preview and consent.
async function rememberQueue(job){
  if(job.kind!=="del"||job.individual)return;
  const key="swipefotos:v2:"+job.scope+":resumeQueue";
  const ids=job.parts.slice(job.index).flatMap(p=>p?.ids||[]);
  if(ids.length)await chrome.storage.local.set({[key]:{ids,created:job.created}});
  else await chrome.storage.local.remove(key);
}
// Mixed queues always finish with single-ID detail pages. Never pass a
// grouped ID to the grid or include it in the position cache.
const onDetail=job=>!!(job?.individual||job?.parts?.[job.index]?.detail);
function batchPath(job){
  const part=job.parts[job.index];
  return job.slot+(onDetail(job)?"/photo/"+part.ids[0]:part.area==="archive"?"/archive":"/");
}
function batchTicket(job){
  const {created,scope,slot,kind,includeOld,index,total,queueSize,moved}=job;
  const {ids,area}=job.parts[index];
  const selected=new Set(ids);
  const approvals=job.approvals?.map(([key,items])=>[key,items.filter(x=>selected.has(x))]).filter(([,items])=>items.length);
  return {task:onDetail(job)?"individual":"batch",individual:onDetail(job),bulk:!!job.bulk,localGroups:job.localGroups,approvals,queueSize,moved,omitted:job.omitted?.length||0,automatic:job.automatic,criteria:job.criteria,created,scope,slot,kind,includeOld,index,total,ids,area,issued:Date.now()};
}
const batchReceipt=(id,created)=>"queue-progress:"+id+":"+created;
async function activeBatch(scope){
  const key="active-batch:"+scope;
  const job=(await chrome.storage.session.get(key))[key];
  if(!job)return null;
  try{await chrome.tabs.get(job.id);return job;}
  catch{await chrome.storage.session.remove(key);return null;}
}
chrome.runtime.onMessage.addListener((msg, sender, respond) => {
  if (msg?.target !== "library" || sender.id !== chrome.runtime.id || sender.frameId !== 0 ||
      !sender.tab || !sender.url?.startsWith("https://photos.google.com/")) return;
  (async () => {
    const id = sender.tab.id, key = ticketKey(id);
    if (msg.action === "take") {
      const ticket = (await chrome.storage.session.get(key))[key];
      await chrome.storage.session.remove(key);
      if(!ticket || Date.now()-(ticket.issued||ticket.created)>=180000)return null;
      if(ticket.task==="trashCheck"){
        const job=await activeBatch(ticket.scope);
        if(job?.id!==id||job.created!==ticket.created||job.index!==ticket.index||job.state!=="ready"||
           !job.checking||sender.url!=="https://photos.google.com"+job.slot+"/trash")return null;
        await chrome.storage.session.set({["batch-tab:"+id]:{created:ticket.created,url:sender.url}});
      }
      if(ticket.task==="individual"){
        const job=await activeBatch(ticket.scope);
        if(!onDetail(job)||job.id!==id||job.created!==ticket.created||job.index!==ticket.index||
          job.state!=="preparing"||sender.url!=="https://photos.google.com"+batchPath(job))return null;
        await chrome.storage.session.set({["batch-tab:"+id]:{created:ticket.created,url:sender.url}});
      }
      if(ticket.task==="batch"){
        const job=await activeBatch(ticket.scope);
        if(job?.id!==id||job.created!==ticket.created||job.index!==ticket.index||job.state!=="preparing")return null;
        await chrome.storage.session.set({["batch-tab:"+id]:{created:ticket.created,url:sender.url}});
        // Only the first ticket in a grid needs lookahead. Keep these IDs separate
        // from the current batch and out of the stored ticket (session quota).
        const ahead=[];
        for(let i=job.index+1;i<job.total&&!job.parts[i].detail&&job.parts[i].area===ticket.area;i++){
          for(const photo of job.parts[i].ids)ahead.push(photo);
        }
        if(ahead.length)ticket.ahead=ahead;
      }
      return ticket;
    }
    if(msg.action==="closeBatch"){
      const k="batch-tab:"+id, issued=(await chrome.storage.session.get(k))[k];
      if(!issued || issued.created!==msg.created || issued.url!==sender.url)return false;
      const tab=await chrome.tabs.get(id);
      if(tab.pinned||tab.pendingUrl||tab.url!==sender.url)return false;
      await chrome.tabs.remove(id);return true;
    }
    if (!/^[a-f0-9]{64}$/.test(msg.scope)) throw Error("Cuenta inválida.");
    if(msg.action==="neighbors")return SwipeDuplicates.refresh(msg.scope,msg.force===true);
    if(msg.action==="advisor"){
      if(!["diagnostics","vision","plan","compare"].includes(msg.op))return false;
      const data={scope:msg.scope,op:msg.op};
      if(msg.op==="vision")data.image=msg.image;
      if(msg.op==="compare"){
        if(!Array.isArray(msg.images)||!msg.images.length||msg.images.length>4||
           msg.images.some(i=>typeof i!=="string"||i.length>800000)||!["quality","papers","utility"].includes(msg.task))return false;
        data.images=msg.images;data.task=msg.task;
      }
      if(msg.op==="plan")data.query=msg.query;
      try{return await chrome.runtime.sendNativeMessage("com.swipefotos.digup",data);}
      catch{return {ok:false,error:"El asistente de Mac no está disponible. Puedes seguir buscando localmente."};}
    }
    if(msg.action?.startsWith("filter"))return batchOperation(()=>groupAction(msg,id,sender.url));
    if(msg.action==="cleanupReport")return batchOperation(async()=>{
      const job=await activeBatch(msg.scope);
      return {rows:await SwipeCleanup.report(msg.scope,job),busy:!!job&&["preparing","ready"].includes(job.state)};
    });
    if(msg.action==="saveExclusions")return batchOperation(async()=>{
      if(await activeBatch(msg.scope))return {busy:true};
      return SwipeInsights.saveExclusions(msg.scope,msg.rules);
    });
    if(msg.action==="batchStatus")return batchOperation(async()=>{
      const job=await activeBatch(msg.scope);
      if(!job||job.source!==id||job.created!==msg.created){
        const receipt=batchReceipt(id,msg.created);
        const result=(await chrome.storage.session.get(receipt))[receipt]||0;
        return {state:job?"other":"closed",index:result.index||result,omitted:result.omitted||[]};
      }
      return {state:job.state,index:job.index,omitted:job.omitted||[]};
    });
    // Only shrink an automatic batch before its ready receipt, never substitute another ID.
    if(msg.action==="omitUnlocated")return batchOperation(async()=>{
      const job=await activeBatch(msg.scope);
      if(job?.id!==id||!job.automatic||job.kind!=="del"||job.created!==msg.created||
          job.index!==msg.index||job.state!=="preparing"||!Array.isArray(msg.ids))return false;
      const part=job.parts[job.index],omit=new Set(msg.ids);
      if(sender.url!=="https://photos.google.com"+job.slot+(part.area==="archive"?"/archive":"/")||
         part.narrowed||!omit.size||omit.size>=part.ids.length||[...omit].some(x=>!part.ids.includes(x)))return false;
      // A tile positively identified as unsafe is located, but never selectable.
      // Count only absent IDs against the scan coverage threshold.
      const keys=[...omit].map(x=>SwipeLibrary.prefix(msg.scope)+x);
      const saved=await chrome.storage.local.get(keys);
      if(keys.filter(k=>saved[k]?.groupedTile!==true||!saved[k]?.tileLabelChecked).length>part.ids.length*.05)return false;
      part.ids=part.ids.filter(x=>!omit.has(x));
      part.narrowed=true;
      // A freshly detected stack can be retried in the viewer, but only for
      // the exact ID already authorized and before a grid move was attempted.
      const deferred=[];
      for(const id of omit){
        const media=saved[SwipeLibrary.prefix(msg.scope)+id];
        if(job.bulk&&media?.groupedTile===true&&media.tileLabelChecked&&media.preview&&!media.refreshPreview&&
           !media.changedMedia&&!media.unavailable&&media.location!=="trash"){
          job.parts.push({area:part.area,ids:[id],detail:true});
        }else deferred.push(id);
      }
      job.total=job.parts.length;
      part.deferred=deferred;
      job.omitted=[...(job.omitted||[]),...deferred];
      await SwipeCleanup.write(job,"preparing");
      await chrome.storage.session.set({["active-batch:"+msg.scope]:job});
      return {ids:part.ids,omitted:job.omitted.length};
    });
    if(msg.action==="skipIndividual")return batchOperation(async()=>{
      const job=await activeBatch(msg.scope);
      if(!onDetail(job)||job.id!==id||job.created!==msg.created||job.index!==msg.index||
          !["preparing","ready"].includes(job.state))return false;
      const checking=job.checking&&job.bulk&&job.state==="ready";
      if(sender.url!=="https://photos.google.com"+(checking?job.slot+"/trash":batchPath(job)))return false;
      delete job.checking;
      await SwipeCleanup.write(job,"failed");
      (job.omitted??=[]).push(job.parts[job.index].ids[0]);
      job.parts[job.index++]=null;
      const patch={["active-batch:"+msg.scope]:job,[batchReceipt(job.source,job.created)]:{index:job.index,omitted:job.omitted}};
      const finished=job.index===job.total;
      if(finished)job.state="complete";
      else{
        await SwipeCleanup.write(job,"preparing");
        patch[key]=batchTicket(job);
      }
      await chrome.storage.session.set(patch);
      await rememberQueue(job).catch(()=>{});
      return finished?{finished:true}:{navigate:batchPath(job)};
    });
    if(msg.action==="batchState")return batchOperation(async()=>{
      const job=await activeBatch(msg.scope);
      if(job?.id!==id||job.created!==msg.created||job.index!==(msg.index??0)||
         !["preparing","ready"].includes(job.state)||!["failed","ready"].includes(msg.state))return false;
      const part=job.parts[job.index];
      if(onDetail(job)&&msg.state==="ready"&&(job.state!=="preparing"||
        sender.url!=="https://photos.google.com"+batchPath(job)))return false;
      if(msg.state==="failed"&&job.state==="preparing"&&part.ids.includes(msg.failedId))
        part.deferred=[...new Set([...(part.deferred||[]),msg.failedId])];
      await SwipeCleanup.write(job,msg.state,msg.timing);
      if(msg.state==="failed")chrome.action.setBadgeText?.({tabId:job.source,text:"!"}).catch(()=>{});
      await chrome.storage.session.set({["active-batch:"+msg.scope]:{...job,state:msg.state}});
      return true;
    });
    if(msg.action==="checkTrash")return batchOperation(async()=>{
      const job=await activeBatch(msg.scope);
      if(job?.id!==id||job.created!==msg.created||job.index!==msg.index||job.state!=="ready"||
          job.kind!=="del"||job.checking)return false;
      const area=job.parts[job.index].area;
      if(onDetail(job)){
        // Photos can navigate to the next image after the user confirms. Only the
        // trash page can produce a receipt, and only for the original target ID.
        const slot=new URL(sender.url).pathname.match(/^\/u\/\d+(?=\/|$)/)?.[0]||"";
        if(slot!==job.slot)return false;
      }else if(sender.url!=="https://photos.google.com"+job.slot+(area==="archive"?"/archive":"/"))return false;
      job.checking=true;
      await chrome.storage.session.set({["active-batch:"+msg.scope]:job,[key]:{...batchTicket(job),task:"trashCheck"}});
      return job.slot+"/trash";
    });
    if(msg.action==="batchAdvance")return batchOperation(async()=>{
      const job=await activeBatch(msg.scope);
      if(job?.id!==id||job.created!==msg.created||job.index!==msg.index||job.state!=="ready"||
         job.kind!=="del")return false;
      const part=job.parts[job.index];
      const path=job.slot+(job.checking?"/trash":part.area==="archive"?"/archive":"/");
      if(sender.url!=="https://photos.google.com"+path||msg.count!==part.ids.length)return false;
      const checked=job.checking;
      if(onDetail(job)&&!checked)return false;
      if(checked){
        const pre=SwipeLibrary.prefix(msg.scope);
        const data=await store.get(part.ids.map(k=>pre+k));
        if(part.ids.some(k=>data[pre+k]?.unavailable!=="trash"||!(data[pre+k].checked>job.created)))return false;
        delete job.checking;
      }
      const index=job.index+1, finished=index===job.total;
      await SwipeCleanup.write(job,"confirmed");
      job.moved+=part.ids.length;
      job.parts[job.index]=null;
      job.index=index;
      job.state=finished?"complete":"preparing";
      const patch={["active-batch:"+msg.scope]:job,[batchReceipt(job.source,job.created)]:{index,omitted:job.omitted||[]}};
      const next=finished?null:batchTicket(job);
      const navigate=next&&(checked||next.individual||next.area!==part.area);
      if(next)await SwipeCleanup.write(job,"preparing");
      if(navigate)patch[key]=next;
      await chrome.storage.session.set(patch);
      await rememberQueue(job).catch(()=>{});
      if(finished)return {finished:true};
      return navigate?{navigate:batchPath(job)}:{next};
    });
    if (msg.action === "batch") return batchOperation(async()=>{
      const {ids,kind,area,scope,includeOld}=msg;
      const bulk=msg.bulk===true;
      const parts=[{ids,area,detail:msg.detail===true}];
      if(msg.queue!==undefined){
        if(kind!=="del"||!Array.isArray(msg.queue)||!msg.queue.length)return false;
        for(const part of msg.queue)parts.push({ids:part?.ids,area:part?.area,detail:part?.detail===true});
      }
      const individual=msg.individual===true;
      if(individual&&(kind!=="del"||msg.automatic||includeOld||msg.approvals!==undefined||
          parts.some(p=>p.ids?.length!==1)))return false;
      if(bulk&&(kind!=="del"||msg.automatic!==true||includeOld||individual||
         typeof msg.criteria!=="string"||!Array.isArray(msg.approvals)||
         !Array.isArray(msg.localGroups)||msg.localGroups.some(pair=>!Array.isArray(pair)||
         typeof pair[0]!=="string"||!pair[0].startsWith(SwipeGroups.prefix(scope))||!["in","out"].includes(pair[1]))))return false;
      let details=false;
      const seen=new Set();
      if(!["del","arch"].includes(kind))return false;
      for(const part of parts){
        if(part.detail){
          if(!bulk||part.ids?.length!==1)return false;
          details=true;
        }else if(details)return false;
        if(!["photos","archive"].includes(part.area)||!Array.isArray(part.ids)||
           !part.ids.length||part.ids.length>500)return false;
        for(const photo of part.ids){
          if(typeof photo!=="string"||!/^[a-zA-Z0-9_-]{1,512}$/.test(photo)||seen.has(photo))return false;
          seen.add(photo);
        }
      }
      if(msg.approvals!==undefined&&(!Array.isArray(msg.approvals)||kind!=="del"||
        msg.approvals.some(pair=>!Array.isArray(pair)||typeof pair[0]!=="string"||
          !pair[0].startsWith(SwipeGroups.prefix(scope))||!Array.isArray(pair[1])||pair[1].some(x=>!seen.has(x)))))return false;
      const slot=sender.url.match(/^https:\/\/photos\.google\.com(\/u\/\d+)(?:\/|$)/)?.[1]||"";
      if(await activeBatch(scope))return {busy:true};
      let created=Date.now();
      if(kind==="del"){
        const report=await SwipeCleanup.report(scope,null);
        while(report.some(r=>r.created===created))created++;
        if(report.some(r=>SwipeCleanup.pending(r).some(id=>seen.has(id))))return {pending:true};
      }
      const tab=await chrome.tabs.create({active:true,url:"about:blank"});
      const marker="active-batch:"+scope;
      try{
        const job={id:tab.id,created,source:id,scope,kind,slot,individual,bulk,localGroups:bulk?msg.localGroups:undefined,queueSize:seen.size,moved:0,includeOld:includeOld===true,
          approvals:msg.approvals,criteria:msg.automatic?msg.criteria:undefined,automatic:kind==="del"&&msg.automatic===true&&!includeOld,parts,index:0,total:parts.length,state:"preparing"};
        await SwipeCleanup.write(job,"preparing");
        await chrome.storage.session.set({[marker]:job,[ticketKey(tab.id)]:batchTicket(job)});
        await rememberQueue(job).catch(()=>{});
        chrome.action.setBadgeText?.({tabId:job.source,text:""}).catch(()=>{});
        await chrome.tabs.update(tab.id,{url:"https://photos.google.com"+batchPath(job)});
        return {created};
      }catch(e){
        await chrome.storage.session.remove([marker,ticketKey(tab.id)]);
        throw e;
      }
    });
    if (msg.action === "finished") {
      const marker="auto:"+id;
      if ((await chrome.storage.session.get(marker))[marker]===msg.run) {
        await chrome.storage.session.remove(marker);
        const tab=await chrome.tabs.get(id);
        if (!tab.active && !tab.pinned && tab.url===sender.url && !tab.pendingUrl) await chrome.tabs.remove(id);
      }
      return true;
    }
    if (msg.action === "copy") {
      await autoCopy(msg.scope);
      return true;
    }
    if (msg.action === "pump")return runQueue(msg.scope,true);
    if (msg.action === "backup") {
      const nonce = crypto.randomUUID();
      await chrome.storage.session.set({ ["backup:"+nonce]:msg.scope });
      await chrome.tabs.create({url:chrome.runtime.getURL("backup.html#"+nonce)});
      return true;
    }
    if (msg.action === "ticket") {
      await chrome.storage.session.set({ [key]: { scope:msg.scope, run:msg.run, created:Date.now() } });
      return true;
    }
    if (msg.action === "schedule") {
      const name = "swipe-sync:" + msg.scope;
      if (msg.enabled) await chrome.alarms.create(name, {periodInMinutes:1440});
      else await chrome.alarms.clear(name);
      return true;
    }
    return false;
  })().then(respond, () => respond(false));
  return true;
});

chrome.tabs.onRemoved.addListener(id=>batchOperation(async()=>{
  const store=chrome.storage.session;
  const keys=await store.getKeys();
  const purge=keys.filter(k=>k.startsWith("queue-progress:"+id+":"));
  for(const k of keys.filter(k=>k.startsWith("active-batch:"))){
    const job=(await store.get(k))[k];
    if(job?.id===id){
      purge.push(k);
      if(["ready","preparing"].includes(job.state))await SwipeCleanup.write(job,"failed").catch(()=>{});
    }
  }
  for(const k of keys.filter(k=>k.startsWith("refresh:"))){
    const job=(await store.get(k))[k];
    if(job?.tab===id)purge.push(k);
  }
  await store.remove([...purge,ticketKey(id),"auto:"+id,"batch-tab:"+id]);
}));
chrome.alarms.onAlarm.addListener(async alarm => {
  if(/^swipe-duplicates:[a-f0-9]{64}$/.test(alarm.name)){
    const scope=alarm.name.split(":")[1];
    if(await activeBatch(scope))return chrome.alarms.create(alarm.name,{delayInMinutes:2});
    await SwipeDuplicates.refresh(scope).catch(()=>{}); // The panel can retry when DigUp is available.
    return;
  }
  if(/^swipe-groups:[a-f0-9]{64}$/.test(alarm.name))return batchOperation(()=>refreshGroups(alarm.name.split(":")[1]));
  if (alarm.name==="swipe-watch")return watchdog();
  if (!alarm.name.startsWith("swipe-sync:")) return;
  const scope = alarm.name.slice(11), key = "swipefotos:v2:" + scope + ":sync";
  const state = (await chrome.storage.local.get(key))[key];
  if (!state?.daily || state.phase || !/^(\/u\/\d+)?$/.test(state.acct)) return;
  const tab = await chrome.tabs.create({active:false, url:"about:blank"});
  const run = crypto.randomUUID();
  await chrome.storage.local.set({[key]:{ ...state, run, failures:0, full:true, phase:"photos", added:0, reused:0, trash:0, warnings:[], note:"Actualización diaria" }});
  await chrome.storage.session.set({["auto:"+tab.id]:run,[ticketKey(tab.id)]:{scope,run,created:Date.now()}});
  await chrome.tabs.update(tab.id, {url:"https://photos.google.com"+state.acct+"/"});
});

// Use a fresh tab if the current one has no live content script. Never reload a draft.
chrome.action?.onClicked?.addListener(async tab => {
  try {
    if (await chrome.tabs.sendMessage(tab.id, {target:"open-panel"}, {frameId:0})) return;
  } catch { /* A non-Photos tab or an older extension context. */ }
  const fresh = await chrome.tabs.create({active:true, url:"about:blank"});
  await chrome.storage.session.set({[ticketKey(fresh.id)]:{task:"panel", created:Date.now()}});
  const slot = tab.url?.match(/^https:\/\/photos\.google\.com(\/u\/\d+)(?:\/|$)/)?.[1] || "";
  await chrome.tabs.update(fresh.id, {url:"https://photos.google.com"+slot+"/"});
});
