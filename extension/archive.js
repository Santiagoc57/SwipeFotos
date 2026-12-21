// Shared by the backup page and the Chrome worker only.
const enc = new TextEncoder(), dec = new TextDecoder();
const store = chrome.storage.local;
const keyOf = async (pass, salt) => {
  const base = await crypto.subtle.importKey("raw", enc.encode(pass), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({name:"PBKDF2",salt,iterations:600000,hash:"SHA-256"},base,
    {name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
};
function bridge(scope) {
  const port = chrome.runtime.connectNative("com.swipefotos.digup");
  let ready, failed, disconnected = false;
  port.onDisconnect.addListener(() => {
    void chrome.runtime.lastError; disconnected = true; failed?.(Error("Comprueba el puente de DigUp."));
  });
  port.onMessage.addListener(r => r.ok ? ready(r) : failed(Error(r.error)));
  return { close: () => port.disconnect(), request: fields => new Promise((resolve,reject) => {
    if (disconnected) return reject(Error("Se perdió la conexión con DigUp."));
    ready = resolve; failed = reject; port.postMessage({...fields, scope});
  }) };
}
async function clipDb() {
  return new Promise((resolve,reject) => {
    const req = indexedDB.open("swipefotos-ai",1);
    req.onupgradeneeded = () => req.result.createObjectStore("emb");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
function clipPage(db, scope, cursor) {
  return new Promise((resolve,reject) => {
    const range = IDBKeyRange.bound([scope,cursor],[scope,[]],true);
    const r = db.transaction("emb").objectStore("emb").getAll(range,128);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
async function* chunks(scope, native, db) {
  const prefix = "swipefotos:v2:"+scope+":";
  // Export a single compatible snapshot including all swipe overrides.
  const global=await SwipeLibrary.decisions(scope);
  if(global)yield {storage:{[prefix+"global"]:global}};
  const keys = (await store.getKeys()).filter(k=>(k.startsWith(prefix)&&
    !/^(?:decision:|route2:|neighbors[0-9]+$|resumeQueue$|global$|pump$|vault$)/.test(k.slice(prefix.length)))||k==="swipefotos:settings");
  for (let n=0;n<keys.length;n+=128) yield {storage:await store.get(keys.slice(n,n+128))};
  let cursor = 0;
  if(native)do {
    const page = await native.request({op:"dump",cursor});
    cursor = page.cursor;
    if (cursor) yield {vectors:page.rows};
  } while (cursor);
  let last="";
  for (;;) {
    const clip = await clipPage(db,scope,last);
    if (!clip.length) break;
    last=clip.at(-1).id;
    yield {clip};
  }
  yield {end:true};
}
const bytes = async (data, stream) => new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(stream)).arrayBuffer());
async function pack(scope, native, db, password, report=()=>{}) {
  const salt=crypto.getRandomValues(new Uint8Array(16)), key=await keyOf(password,salt);
  const parts=[enc.encode("SWIPE100"),salt];
  let n=0;
  for await (const chunk of chunks(scope,native,db)) {
    const iv=crypto.getRandomValues(new Uint8Array(12));
    const data=await bytes(JSON.stringify(chunk),new CompressionStream("gzip"));
    const encrypted=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:enc.encode(scope+":"+n)},key,data);
    parts.push(new Uint32Array([encrypted.byteLength]),iv,encrypted);
    report("Guardando bloque "+(++n)+"…");
  }
  return new Blob(parts,{type:"application/octet-stream"});
}
async function* unpack(scope,file,password) {
  const start=await file.slice(0,24).arrayBuffer();
  if (dec.decode(start.slice(0,8))!=="SWIPE100") throw Error("Formato no reconocido.");
  const key=await keyOf(password,start.slice(8));
  let pos=24, n=0;
  while (pos+16<=file.size) {
    const header=await file.slice(pos,pos+16).arrayBuffer();
    const len=new Uint32Array(header,0,1)[0], iv=header.slice(4);
    pos+=16;
    if (len>128*1024*1024 || pos+len>file.size) throw Error("Bloque incompleto o demasiado grande.");
    const part=await crypto.subtle.decrypt({name:"AES-GCM",iv,additionalData:enc.encode(scope+":"+n++)},key,
      await file.slice(pos,pos+len).arrayBuffer());
    pos+=len;
    const chunk=JSON.parse(dec.decode(await bytes(part,new DecompressionStream("gzip"))));
    if (chunk.end && pos===file.size) return;
    if (!chunk.storage && !chunk.vectors && !chunk.clip) throw Error("Copia dañada.");
    yield chunk;
  }
  throw Error("El respaldo está incompleto.");
}
async function combine(scope, native, db, file, password) {
  const pre = "swipefotos:v2:"+scope+":";
  let vectors=false;
  // Verify every authenticated frame, including the end marker, before writing.
  for await (const chunk of unpack(scope,file,password)) {
    if(chunk.vectors)vectors=true;
    if (chunk.storage && Object.keys(chunk.storage).some(k=>k!=="swipefotos:settings" && !k.startsWith(pre))) throw Error("Cuenta incorrecta.");
    if (chunk.storage && Object.entries(chunk.storage).some(([k,v])=>k.startsWith(pre+"digup:") &&
        v.preview && !SwipeLibrary.mediaUrl(v.preview))) throw Error("Miniatura con origen desconocido.");
    if (chunk.clip?.some(it => typeof it.id!=="string" || !Array.isArray(it.emb))) throw Error("Caché dañada.");
  }
  if(vectors&&!native&&!confirm("El índice DigUp quedará fuera. ¿Restaurar solo los datos de Chrome y volver a indexar después?"))return false;
  if (!confirm("¿Combinar el respaldo con la memoria de esta cuenta en Chrome?")) return false;
  for await (const chunk of unpack(scope,file,password)) {
    if (chunk.vectors&&native) await native.request({op:"restore",rows:chunk.vectors});
    if (chunk.clip) await new Promise((resolve,reject)=>{
      const tx=db.transaction("emb","readwrite"), table=tx.objectStore("emb");
      for(const it of chunk.clip) {
        const key=[scope,it.id], req=table.getKey(key);
        req.onsuccess=()=>{if(!req.result)table.put(it,key);};
      }
      tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);
    });
    if (!chunk.storage) continue;
    const current=await store.get(Object.keys(chunk.storage)), patch={};
    for (const [k,value] of Object.entries(chunk.storage)) {
      if (k===pre+"global") {
        const g=await SwipeLibrary.decisions(scope,null,current[k])||{}, merged={};
        for (const field of ["d","t","cat","why","m","info","searches","size"]) merged[field]={...value[field],...g[field]};
        merged.m={...g.m};
        patch[k]=merged;
      } else if (k===pre+"sync" && !current[k]) patch[k]={...value, phase:null, daily:false};
      else if (k===pre+"months" && !current[k]) patch[k]={...value,token:null};
      else if (!(k in current)) patch[k]=value;
    }
    await store.set(patch);
  }
  return true;
}
