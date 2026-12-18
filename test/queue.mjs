// Two synthetic batches on a localhost fixture in a temporary Chrome profile.
import {spawn} from "node:child_process";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import {createHash} from "node:crypto";
import assert from "node:assert/strict";
const read=p=>fs.readFileSync(new URL(p,import.meta.url),"utf8");
const scope=createHash("sha256").update("demo@example.org").digest("hex");
const setup=String(function(){
const pre="swipefotos:v2:"+scope+":",data={},parts=[["AF1Qip0001","AF1Qip0003"],["AF1Qip0005"]];
data[pre+"global"]={d:{},m:{}};
const auto=location.hash.startsWith("#auto");
const prefs={version:1,documents:true,groups:[[pre+"filterGroup:test","out"]],reviews:[]};
data[pre+"sharedFilters"]=prefs;
data[pre+"filterGroup:test"]={name:"Demo",ids:["outside"]};
data[pre+"exclusions"]={groups:[pre+"filterGroup:test"],docs:["bill"],terms:["póliza"]};
for(const id of parts.flat()){data[pre+"global"].d[id]="del";data[pre+"digup:"+id]={location:"photos",category:"photo"};}
const task=index=>({task:"batch",automatic:auto,criteria:JSON.stringify(prefs),scope,kind:"del",ids:parts[index],index,ahead:index===0?parts[1]:[],total:2,created:1,area:"photos",slot:""});
window.advanced=0;window.count=2;
window.chrome.storage={onChanged:{addListener(){}},local:{
  getKeys:async()=>Object.keys(data),get:async keys=>Object.fromEntries([keys].flat().map(k=>[k,data[k]])),
  set:async p=>Object.assign(data,p)
}};
window.chrome.runtime={id:"test",onMessage:{addListener(){}},sendMessage:async m=>{
  if(m.action==="take")return task(0);
  if(m.action==="batchAdvance"){window.advanced++;return m.index===0?{next:task(1)}:{finished:true};}
  return true;
}};
document.getElementById('trash').onclick=()=>{window.__trashClicks++;
document.querySelector("dialog span").textContent=auto?"¿Quitar de tu cuenta de Google, de los dispositivos con copia de seguridad activada y de los sitios que hayas compartido dentro de Google Fotos? Recuperarás 16,6 MB del almacenamiento de tu cuenta de Google. Cancelar ":"¿Mover "+sel.size+" elementos a la papelera? Puedes restaurar durante 60 días.";
document.querySelector("dialog").showModal();
if(auto)document.querySelector("header").setAttribute("aria-hidden","true");
if(auto)setTimeout(()=>{
  const button=document.querySelector("#confirm"),copy=button.cloneNode(true);
  copy.onclick=button.onclick;button.replaceWith(copy);
},310)};
document.getElementById("confirm").onclick=()=>{
  document.querySelector("header").removeAttribute("aria-hidden");document.querySelector("dialog").close();sel.clear();render();
  document.getElementById('selcount').textContent='0 seleccionados';
  const toast=document.getElementById("toast");
  toast.innerHTML='Se han enviado '+window.count+' fotos a la papelera <button id="undo">Deshacer</button>';
  if(auto){
    document.getElementById("undo").onclick=()=>{window.triedUndo=true;toast.textContent="Restaurando";};
    const x=document.createElement("button");
    x.setAttribute("aria-label","Cerrar");x.innerText="Cerrar";
    x.onclick=()=>toast.textContent="";
    toast.append(" ",x," Cerrar");
  }else setTimeout(()=>toast.textContent="",1400);
};
}).split("\n").slice(1,-1).join("\n");
const host=http.createServer((req,res)=>{
  if(req.url!=="/"){res.writeHead(404);res.end();return;}
  res.setHeader("Content-Type","text/html;charset=utf-8");
  const page=read("mock.html").replace("|| 300","|| 6").replace("<header>",'<header><button aria-label="Cuenta de Google (demo@example.org)">Perfil</button>');
  const script=["learn","library","sync","filters","insights","batch","content"].map(x=>read("../extension/"+x+".js")).join("\n");
  res.end(page.replace("</body>",()=>'<style>'+read("../extension/content.css")+'</style><dialog><span></span><button id="confirm">Mover a la papelera</button></dialog><div role="status" style="position:fixed;bottom:5px;z-index:100;background:white" id="toast"></div><script>'+
  'const scope="'+scope+'";'+setup+'<\/script><script>'+script+'<\/script></body>'));
});
await new Promise(resolve=>host.listen(0,"127.0.0.1",resolve));
const dir=fs.mkdtempSync(os.tmpdir()+"/queue-test-");
const proc=spawn(process.env.CHROME||"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
 ["--headless","--no-first-run","--disable-background-networking","--disable-sync","--disable-extensions","--remote-debugging-pipe","--user-data-dir="+dir],{stdio:["ignore","ignore","ignore","pipe","pipe"]});
let seq=0,buf="",sessionId;
const waiters=new Map();
function call(method,params={}){
 const id=++seq;
 return new Promise((resolve,reject)=>{waiters.set(id,{resolve,reject});proc.stdio[3].write(JSON.stringify({id,method,params,sessionId})+"\0")});
}
proc.stdio[4].on("data",data=>{
 buf+=data.toString();let i;
 while((i=buf.indexOf("\0"))>=0){
  const m=JSON.parse(buf.substring(0,i));buf=buf.substring(i+1);
  if(m.id){const w=waiters.get(m.id);waiters.delete(m.id);if(m.error)w.reject(m.error);else w.resolve(m.result);}
 }
});
try{
 const {targetId}=await call("Target.createTarget",{url:"about:blank"});
 ({sessionId}=await call("Target.attachToTarget",{targetId,flatten:true}));
 const run=async expression=>(await call("Runtime.evaluate",{expression,returnByValue:true})).result.value;
 const wait=ms=>new Promise(r=>setTimeout(r,ms));
 const until=async text=>{
  for(let i=0;i<165;i++){if(await run('document.querySelector(".sf-queue-notice")?.innerText.includes('+JSON.stringify(text)+')'))return;await wait(170);}
  throw Error("Waiting for "+text+" on "+await run("document.body.innerText.slice(-380)"));
 };
 const click=async selector=>{
  const point=await run('(()=>{const r=document.querySelector("'+selector+'").getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()');
  for(const type of ["mousePressed","mouseReleased"])await call("Input.dispatchMouseEvent",{type,button:"left",clickCount:1,...point});
 };
 for(const scenario of ["autoMismatch","auto","mismatch","undo","changed","ok"]){
  await call("Page.navigate",{url:"about:blank"});
  await call("Page.navigate",{url:"http://127.0.0.1:"+host.address().port+(scenario.startsWith("auto")?"/#"+scenario:"/")});
  await wait(300);await until("2 seleccionadas");
  assert.equal(await run("window.__trashClicks"),0);
  if(scenario==="autoMismatch"){
    await run("window.count=3");await until("Se solicitó Deshacer");
    assert.equal(await run("window.triedUndo"),true);
    assert.equal(await run("window.advanced"),0);
    console.log("Mismatched automatic transfer triggers its own Undo and stops");
    continue;
  }
  if(scenario==="auto"){
    await until("Lote 2 de 2");
    assert.equal(await run("window.advanced"),1);
    await run("window.count=1;data[pre+'filterGroup:test'].ids.push('AF1Qip0005')");
    await until("En pausa");
    assert.equal(await run("window.__trashClicks"),1);
    console.log("Opt-in automation and mid-queue group change guard OK");
    continue;
  }
  if(scenario==="mismatch")await run("window.count=3");
  if(scenario==="changed"){
    await run("document.getElementById('selcount').textContent='3 seleccionados'");
  }else{
    await click("#trash");await click("#confirm");
  }
  if(scenario==="undo")await click("#undo");
  if(scenario!=="ok"){
    await until("En pausa");
    assert.equal(await run("window.advanced"),0);
    assert.equal(await run("data[pre+'digup:AF1Qip0001'].location"),"photos");
  }else{
    await until("Lote 2 de 2");
    assert.equal(await run("window.advanced"),1);
    assert.equal(await run("window.__trashClicks"),1);
    assert.deepEqual(await run("[...window.__selected]"),["AF1Qip0005"]);
    assert.equal(await run("data[pre+'digup:AF1Qip0001'].location"),"trash");
    await run("window.count=1");await click("#trash");await click("#confirm");await until("Cola terminada");
    assert.equal(await run("window.advanced"),2);
  }
  console.log("Queue scenario passed:",scenario);
 }
}finally{proc.kill();host.close();fs.rmSync(dir,{recursive:true,force:true,maxRetries:5});}

