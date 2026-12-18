// Service worker. Only a verified Google Photos tab can run the queue for its account.
const entry=(scope,name)=>"swipefotos:v2:"+scope+":"+name;
const readEntry=async(scope,name)=>{
  const k=entry(scope,name);
  return (await store.get(k))[k]||{};
};
const writeEntry=(scope,name,value)=>store.set({[entry(scope,name)]:value});
const pendingBackups=new Map();
async function autoCopy(scope) {
  if(pendingBackups.has(scope))return pendingBackups.get(scope);
  const task=(async()=>{
    let db, native;
    const prev=await readEntry(scope,"vault");
    try{
      await writeEntry(scope,"vault",{...prev,busy:true,started:Date.now(),error:""});
      native=bridge(scope);db=await clipDb();
      const {secret}=await native.request({op:"vaultBegin"});
      const file=await pack(scope,native,db,secret);
      for(let pos=0;pos<file.size;pos+=384*1024){
        const bytes=new Uint8Array(await file.slice(pos,pos+384*1024).arrayBuffer());
        await native.request({op:"vaultPart",data:bytes.toBase64()});
      }
      await native.request({op:"vaultFinish",size:file.size});
      await writeEntry(scope,"vault",{time:Date.now(),size:file.size});
    } catch(e){
      await writeEntry(scope,"vault",{...prev,started:Date.now(),busy:false,error:e.message});
    } finally {
      db?.close();native?.close();pendingBackups.delete(scope);
    }
  })();
  pendingBackups.set(scope,task);
  return task;
}
const opening=new Set();
async function runQueue(scope,force=false) {
  if(opening.has(scope))return true;
  opening.add(scope);
  try {
    const state=await readEntry(scope,"sync"), pref=await readEntry(scope,"preferences");
    const last=await readEntry(scope,"pump");
    if(state.phase||pref.paused||!/^([/]u[/]\d+)?$/.test(state.acct||""))return false;
    if(last.tab!=null&&["running","starting"].includes(last.status)){
      const tab=await chrome.tabs.get(last.tab).catch(()=>null);
      if(tab?.url?.startsWith("https://photos.google.com/") && Date.now()-last.updated<180000)return true;
    }
    if(!force&&["done","error","paused"].includes(last.status))return false;
    const tab=await chrome.tabs.create({active:false,url:"about:blank"});
    const run=crypto.randomUUID();
    await writeEntry(scope,"pump",{status:"starting",run,tab:tab.id,updated:Date.now()});
    await chrome.storage.session.set({["auto:"+tab.id]:run,[ticketKey(tab.id)]:{task:"pump",scope,run,created:Date.now()}});
    await chrome.tabs.update(tab.id,{url:"https://photos.google.com"+(state.acct||"")+"/"});
    return true;
  }finally{opening.delete(scope);}
}
async function initialize(scope) {
  const prefs=await readEntry(scope,"preferences");
  const sync=await readEntry(scope,"sync");
  if(!sync.last && !prefs.enabled)return;
  const vault=await readEntry(scope,"vault");
  if(prefs.copies!==false && (!vault.time||Date.now()-vault.time>=86400000))await autoCopy(scope);
  if(!prefs.paused)await runQueue(scope);
}
async function setupAutomation(){
  await chrome.alarms.create("swipe-watch",{periodInMinutes:5});
  const keys=await store.getKeys();
  const scopes=new Set(keys.filter(k=>/^swipefotos:v2:[a-f0-9]{64}:(sync|preferences)$/.test(k)).map(k=>k.split(":")[2]));
  for(const scope of scopes){
    const sync=await readEntry(scope,"sync");
    if(sync.daily&&!await chrome.alarms.get("swipe-sync:"+scope))
      await chrome.alarms.create("swipe-sync:"+scope,{periodInMinutes:1440});
    await initialize(scope);
  }
}
async function watchdog(){
  const keys=await store.getKeys();
  for(const k of keys.filter(k=>/^swipefotos:v2:[a-f0-9]{64}:(pump|sync)$/.test(k))){
    const scope=k.split(":")[2];
    if(k.endsWith(":pump")){
      const state=await readEntry(scope,"pump");
      if(["starting","running"].includes(state.status)&&Date.now()-state.updated>180000)await runQueue(scope);
    }else{
      const vault=await readEntry(scope,"vault");
      const prefs=await readEntry(scope,"preferences");
      if(prefs.copies!==false && Date.now()-(vault.time||0)>86400000 && Date.now()-(vault.started||0)>3600000)
        await autoCopy(scope);
    }
  }
}
chrome.runtime.onStartup.addListener(setupAutomation);
chrome.runtime.onInstalled.addListener(setupAutomation);

// Log decision changes separately from selections. Neither implies deletion in Google.
chrome.storage.onChanged.addListener((changes,area)=>{
  if(area!=="local")return;
  for(const [key,{oldValue,newValue}] of Object.entries(changes)){
    if(!/^swipefotos:v2:[a-f0-9]{64}:global$/.test(key)||!newValue?.d)continue;
    const before=oldValue?.d||{},after=newValue.d,ids=new Set([...Object.keys(before),...Object.keys(after)]);
    const at=Date.now(),rows=[];
    for(const id of ids){
      if(before[id]===after[id])continue;
      rows.push({id,choice:after[id]||"undo",at:newValue.t?.[id]||at});
    }
    if(rows.length)store.set({[key.slice(0,-6)+"log:"+at+":"+crypto.randomUUID()]:rows});
  }
});

// Coalesce new index entries, including manual searches, month jobs and the pump.
// A later batch during a scan gets its own alarm. No polling of the Photos library.
const filterAlarm=scope=>"swipe-groups:"+scope;
async function scheduleGroups(scope,delay=2){
  const name=filterAlarm(scope);
  if(!await chrome.alarms.get(name))await chrome.alarms.create(name,{delayInMinutes:delay});
}
chrome.storage.onChanged.addListener((changes,area)=>{
  if(area!=="local")return;
  const accounts=new Set(),comparisons=new Set();
  for(const [k,{newValue:n,oldValue:o}] of Object.entries(changes)){
    const m=k.match(/^swipefotos:v2:([a-f0-9]{64}):digup:/);
    if(m && n?.fp?.digest && !n.unavailable &&
      (!o?.fp||o.unavailable||n.fp.digest!==o.fp.digest||n.videoHash!==o.videoHash||n.frames!==o.frames))comparisons.add(m[1]);
    if(m && n?.fp && !n.unavailable && (!o?.fp||o.unavailable))accounts.add(m[1]);
  }
  for(const scope of accounts)scheduleGroups(scope);
  for(const scope of comparisons)chrome.alarms.create("swipe-duplicates:"+scope,{delayInMinutes:1});
});
async function startGroup(scope,key,g){
  if(!g.auto||!SwipeGroups.path(g.source))return false;
  const session=chrome.storage.session,lock="refresh:"+key;
  const prev=(await session.get(lock))[lock];
  if(prev && Date.now()-prev.created<1800000 && await chrome.tabs.get(prev.tab).catch(()=>null)){
    await scheduleGroups(scope,5);
    return true;
  }
  const tab=await chrome.tabs.create({active:false,url:"about:blank"});
  const job={task:"filter",run:crypto.randomUUID(),created:Date.now(),tab:tab.id,scope,key,source:g.source,version:g.version};
  try{
    await session.set({[lock]:job,["auto:"+tab.id]:job.run,[ticketKey(tab.id)]:job});
    await chrome.tabs.update(tab.id,{url:"https://photos.google.com"+g.source});
    return true;
  }catch(e){
    await session.remove([lock,ticketKey(tab.id),"auto:"+tab.id]);
    await chrome.tabs.remove(tab.id).catch(()=>{});
    throw e;
  }
}
async function refreshGroups(scope){
  for(const [key,g] of await SwipeGroups.list(scope)){
    if(g.auto && SwipeGroups.path(g.source))await startGroup(scope,key,g);
  }
}
async function saveGroup(scope,key,value){
  const patch={[key]:value};
  const config=await readEntry(scope,"exclusions");
  if(config.groups?.includes(key))await SwipeInsights.addLocks(scope,value.ids,patch);
  await store.set(patch);
}
// Serialized with manual updates and removal. A stopped, removed or relinked
// group can never be recreated by an old tab's response.
async function groupAction(msg,tab,url){
  const {scope,key,action}=msg;
  if(typeof key!=="string"||!key.startsWith(SwipeGroups.prefix(scope)))return false;
  const current=(await store.get(key))[key];
  if(action==="filterSave"){
    if(!Array.isArray(msg.ids)||!msg.ids.length||!msg.name?.trim())return false;
    if(msg.link){
      if(!current||current.source||!SwipeGroups.overlaps(msg.ids,current.ids))return false;
    }else if(current)return false;
    const route=new URL(url).pathname;
    const source=SwipeGroups.path(route)?route:"";
    const ids=[...new Set([...(current?.ids||[]),...msg.ids])];
    await saveGroup(scope,key,{name:current?.name||msg.name.slice(0,80),ids,source,auto:!!source,updated:Date.now(),version:crypto.randomUUID()});
    return {count:ids.length,auto:!!source};
  }
  if(!current)return false;
  if(action==="filterRemove"){
    if((await readEntry(scope,"exclusions")).groups?.includes(key)||
       (await SwipeGroups.important(scope)).some(([id])=>id===key))return false;
    await store.remove(key);return true;
  }
  if(!SwipeGroups.path(current.source))return false;
  if(action==="filterAuto"){
    const g={...current,auto:!!msg.enabled,version:crypto.randomUUID()};
    await store.set({[key]:g});
    if(g.auto)await scheduleGroups(scope);
    return true;
  }
  if(action==="filterNow")return startGroup(scope,key,current);
  if(action!=="filterResult")return false;
  const lock="refresh:"+key,session=chrome.storage.session;
  const job=(await session.get(lock))[lock];
  if(!job||job.tab!==tab||job.run!==msg.run)return false;
  await session.remove(lock);
  if(job.version!==current.version||!current.auto||job.source!==current.source)return false;
  const ok=url==="https://photos.google.com"+current.source&&Array.isArray(msg.ids)&&msg.ids.length&&
    msg.ids.some(id=>current.ids.includes(id));
  // Retain previous exclusions when Photos temporarily omits a result.
  if(ok){
    const ids=[...new Set([...current.ids,...msg.ids])];
    await saveGroup(scope,key,{...current,ids,updated:Date.now(),error:""});
  }else{
    await store.set({[key]:{...current,error:"No se pudo verificar el grupo. Se conservó la última lista."}});
    if(!current.error)await scheduleGroups(scope,15);
  }
  return !!ok;
}
