// Exercise a linked legacy group and a second, inactive Google Photos tab in
// an isolated Chrome profile. All page loads are fulfilled by the local mock.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {spawn} from "node:child_process";
import {createHash} from "node:crypto";
import assert from "node:assert/strict";
const td=fs.mkdtempSync(path.join(os.tmpdir(),"sf-refresh-"));
const proc=spawn(process.env.CHROME||"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",[
  "--headless","--no-first-run","--disable-background-networking","--disable-sync","--remote-debugging-pipe",
  "--enable-unsafe-extension-debugging","--user-data-dir="+td],{stdio:["ignore","ignore","ignore","pipe","pipe"]});
const scope=createHash("sha256").update("demo@example.org").digest("hex");
const pre="swipefotos:v2:"+scope+":",key=pre+"filterGroup:legacy";
const root="https://photos.google.com/search/person-demo";
const mock=fs.readFileSync("test/mock.html","utf8").replace("<header>",'<header><button aria-label="Cuenta de Google (demo@example.org)">Perfil</button>');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const jobs=new Map(),sessions=new Map();
let seq=0,buf="",total=3;
function call(method,params={},sessionId){
  const id=++seq;
  return new Promise((resolve,reject)=>{jobs.set(id,{resolve,reject});proc.stdio[3].write(JSON.stringify({method,params,id,sessionId})+"\0")});
}
proc.stdio[4].on("data",data=>{
  buf+=data.toString();let i;
  while((i=buf.indexOf("\0"))>=0){
    const {id,method,params,sessionId,result,error}=JSON.parse(buf.slice(0,i));buf=buf.slice(i+1);
    if(id){const j=jobs.get(id);jobs.delete(id);error?j.reject(Error(error.message)):j.resolve(result);}
    if(method==="Target.attachedToTarget"){
      const s=params.sessionId;
      sessions.set(params.targetInfo.targetId,s);
      call("Fetch.enable",{patterns:[{urlPattern:"*"}]},s).then(()=>call("Runtime.runIfWaitingForDebugger",{},s)).catch(()=>{});
    }
    if(method==="Fetch.requestPaused"){
      const body=params.request.url===root?mock.replace("|| 300","|| "+total):"";
      call("Fetch.fulfillRequest",{requestId:params.requestId,responseCode:200,responseHeaders:[{name:"Content-Type",value:"text/html"}],
        body:Buffer.from(body).toString("base64")},sessionId).catch(()=>{});
    }
  }
});
async function until(f){
  for(let n=0;n<130;n++){const value=await f();if(value)return value;await wait(200);}
  throw Error("Timed out: "+f);
}
const run=async(s,expression)=>(await call("Runtime.evaluate",{expression,awaitPromise:true,returnByValue:true},s)).result.value;
try{
  const ext=await call("Extensions.loadUnpacked",{path:path.resolve("extension")});
  const bg=await until(async()=>(await call("Target.getTargets")).targetInfos.find(t=>t.type==="service_worker"&&t.url.includes(ext.id+"/background.js")));
  const {sessionId:w}=await call("Target.attachToTarget",{targetId:bg.targetId,flatten:true});
  await until(()=>run(w,'!!globalThis.chrome?.storage?.local'));
  await run(w,'chrome.storage.local.set('+JSON.stringify({[key]:{name:"Demo",ids:["AF1Qip0000","AF1Qip0001","AF1Qip0002"]}})+')');
  await call("Target.setAutoAttach",{autoAttach:true,waitForDebuggerOnStart:true,flatten:true,filter:[{type:"page"},{exclude:true}]});
  const {targetId}=await call("Target.createTarget",{url:"about:blank"});
  const s=await until(()=>sessions.get(targetId));
  await call("Page.navigate",{url:root},s);
  const click=name=>until(()=>run(s,'(()=>{const b=[...document.querySelectorAll("button")].find(b=>b.innerText.trim()==='+JSON.stringify(name)+');if(b){b.click();return true}})()'));
  await click("Revisar");await click("Vincular Demo");
  const read=()=>run(w,'chrome.storage.local.get("'+key+'").then(r=>r["'+key+'"])');
  await until(async()=>(await read())?.auto);
  assert.equal((await read()).ids.length,3);
  total=5;
  await until(()=>run(w,'!!globalThis.chrome?.storage?.local'));
  await run(w,'chrome.storage.local.set('+JSON.stringify({[pre+"digup:AF1Qip0004"]:{fp:{digest:"sample"}}})+')');
  const alarm="swipe-groups:"+scope;
  await until(()=>run(w,'chrome.alarms.get("'+alarm+'")'));
  // Accelerate the two-minute timer in this disposable test profile.
  await run(w,'chrome.alarms.create("'+alarm+'",{when:Date.now()+100})');
  await until(async()=>(await read()).ids.length===5);
  await until(async()=>(await call("Target.getTargets")).targetInfos.filter(t=>t.url===root).length===1);
  assert.equal(await run(s,"window.__selected.size+window.__trashClicks"),0);
  console.log("Linked a previous filter, indexed a new item, refreshed 3 → 5 IDs automatically, closed only the temporary tab.");
} finally {
  await call("Browser.close").catch(()=>{});
  await wait(500);
  fs.rmSync(td,{recursive:true,force:true});
}
