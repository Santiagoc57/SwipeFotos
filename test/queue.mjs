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
const importantKey=pre+"filterGroup:important";
if(location.hash==="#autoImportant"){
 data[pre+"important"]=[importantKey];
 data[importantKey]={name:"Persona",ids:[parts[0][0]]};
}
const task=index=>({task:"batch",automatic:auto,approvals:index===0?[[importantKey,[parts[0][0]]]]:[],criteria:JSON.stringify(prefs),scope,kind:"del",ids:parts[index],index,ahead:index===0?parts[1]:[],total:2,created:1,area:"photos",slot:""});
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
if(location.hash==="#autoUnknown")document.querySelector("dialog span").textContent="Diálogo desconocido";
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
// Isolated detail page. The only button that confirms a move is Google's mock.
function detail(){
 const bulk=location.pathname.startsWith("/photo/bulk");
 if(location.pathname==="/photo/bulkMany")document.querySelector("dialog").firstChild.nodeValue="¿Mover 3 fotos a la papelera?";
 if(location.pathname==="/photo/bulkUnknown")document.querySelector("dialog").firstChild.nodeValue="¿Quitar de tu cuenta de Google?";
 if(location.pathname==="/photo/bulkStack")document.querySelector("header").insertAdjacentHTML("beforeend","<button>Ver pila de fotos</button>");
 const id="AF1Qip0001",pre="swipefotos:v2:"+scope+":";
 const data={[pre+"global"]:{d:{[id]:"del"},m:{}},[pre+"digup:"+id]:{
   location:"photos",groupedTile:true,tileLabelChecked:true,preview:"test.jpg",category:"photo"}};
 window.chrome.storage={onChanged:{addListener(){}},local:{getKeys:async()=>Object.keys(data),
   get:async k=>Object.fromEntries([k].flat().map(x=>[x,data[x]])),set:async p=>Object.assign(data,p)}};
 window.chrome.runtime={id:"extension",onMessage:{addListener(){}},sendMessage:async m=>{
   if(m.action==="take")return {task:location.pathname==="/trash"?"trashCheck":"individual",individual:true,
     kind:"del",area:"photos",slot:"",index:0,total:1,created:123,ids:[bulk?location.pathname.split("/").pop():id],scope,
     criteria:"{}",automatic:bulk,bulk,approvals:[],localGroups:[],moved:0,omitted:0,queueSize:1};
   if(m.action==="checkTrash")return "/trash";
   if(m.action==="batchAdvance")return data[pre+"digup:"+id].location==="trash"?{finished:true}:false;
   if(m.action==="skipIndividual")return {finished:true};
   return true;
 }};
 if(bulk){
   const target=location.pathname.split("/").pop();
   data[pre+"global"].d[target]="del";
   data[pre+"digup:"+target]=data[pre+"digup:"+id];
   if(target==="bulkDocument")data[pre+"digup:"+id].category="document";
 }
 window.blockPhoto=()=>data[pre+"protected:"+id]=true;
 window.moves=0;
 document.querySelector("#trash").onclick=()=>{
   document.querySelector("dialog").showModal();
   if(location.pathname==="/photo/bulkLock")data[pre+"protected:bulkLock"]=true;
 };
 document.querySelector("#confirm").onclick=()=>{
   window.moves++;
   if(window.receipt){
     const toast=document.createElement("div");toast.setAttribute("role","status");
     toast.innerText=window.receipt+" fotos movidas a la papelera Deshacer";document.body.append(toast);
     setTimeout(()=>toast.remove(),1250);
   }
   document.querySelector("dialog").close();
   history.replaceState(null,"","/photo/AF1Qip0003");
 };
}
const detailPage=()=>`<!doctype html><meta charset=utf-8><style>${read("../extension/dashboard.css")}</style>
<header><button aria-label="Cuenta de Google (demo@example.org)">Perfil</button><button id="trash">Mover a la papelera</button></header>
<dialog>¿Mover 1 foto a la papelera?<button id="confirm">Mover a la papelera</button></dialog>
<a href="/trash/AF1Qip0001">Foto</a><script>const scope="${scope}";(${detail.toString()})()</script>
<script>${["learn","library","sync","filters","insights","batch","content"].map(x=>read("../extension/"+x+".js")).join("\n")}</script>`;
function localBinFixture(){
 const rows=Array.from({length:595},(_,i)=>({id:"item"+i,category:i>=516?"document":"photo",
   preview:i>=187&&i<189?null:"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'/%3E",
   groupedTile:i>=189&&i<486,tileLabelChecked:true,changedMedia:i>=492&&i<516}));
 const decisions=Object.fromEntries(rows.map(it=>[it.id,"del"]));
 const key=SwipeGroups.prefix("test")+"saved";
 SwipeGroups.list=async()=>[[key,{name:"Demo",ids:rows.slice(486,516).map(i=>i.id)}]];
 SwipeGroups.important=SwipeGroups.list;
 SwipeLibrary.read=async()=>rows;
 SwipeSync.load=async()=>({});
 const state={version:1,groups:[],reviews:[],documents:true};
 window.chrome.storage={local:{get:async k=>String(k).endsWith(":sharedFilters")?{[k]:state}:{},set:async()=>{}}};
 window.prompts=[];window.confirm=t=>{window.prompts.push(t);return window.accept===true;};
 SwipeCenter.show({h,btn,icon,headerWithHome:()=>null,valid:()=>true,initial:"bin",scope:"test",
   decisions,sizes:{},locked:new Set(),marked:{},info:{},history:{},reasons:{},accountPath:"",fmtSize:String,
   page:()=>{const p=h("div",{class:"sf-summary"});document.querySelector(".sf-root").append(p);return p;},
   tell:async(a,msg)=>{if(a==="batch")window.submitted=msg;return {rows:[],created:1};}});
}
function binPage(){
 const source=read("../extension/content.js");
 const helpers=source.slice(source.indexOf("  function h(tag,"),source.indexOf("  const brand ="));
 const scripts=["library","duplicates","cleanup","sync","insights","batch","filters","selection","studio","flow","center"].map(x=>read("../extension/"+x+".js")).join("\n");
 return `<!doctype html><meta charset=utf-8><style>${read("../extension/content.css")}${read("../extension/dashboard.css")}</style><div class="sf-root"></div><script>${helpers}${scripts}
 (${localBinFixture.toString()})();</script>`;
}
const host=http.createServer((req,res)=>{
  if(req.url==="/fixture"){res.setHeader("Content-Type","text/html;charset=utf-8");return res.end(binPage());}
  if(req.url.startsWith("/photo/")||req.url==="/trash"){
    res.setHeader("Content-Type","text/html;charset=utf-8");return res.end(detailPage());
  }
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
 await call("Page.navigate",{url:"http://127.0.0.1:"+host.address().port+"/fixture"});
 for(let i=0;i<40&&!await run('!!document.querySelector(".sc-bin-all")');i++)await wait(100);
 const bulkLabel=()=>run('document.querySelector(".sc-bin-all")?.textContent');
 assert.equal(await bulkLabel(),"Eliminar todo (484)",await run("document.body.innerText.slice(0,250)"));
 await run('document.querySelector(".sc-bin-all").click()');
 assert.equal(await run("window.prompts.length"),0);
 await click(".sc-bin-all");
 assert.equal(await run("window.prompts.length"),1);
 assert.equal(await run("!!window.submitted"),false);
 await click(".sc-bin-opt input");
 assert.equal(await bulkLabel(),"Eliminar todo (490)");
 await run("window.accept=true");
 await click(".sc-bin-all");await wait(120);
 const sent=await run("window.submitted");
 assert.ok(sent.automatic&&sent.bulk);
 assert.equal(sent.ids.length,193);
 assert.equal(sent.queue.length,297);
 assert.ok(sent.queue.every(p=>p.detail&&p.ids.length===1));
 assert.equal(sent.approvals[0][1].length,6);
 assert.equal(await run("window.prompts.length"),2);
 const ids=new Set([sent,...sent.queue].flatMap(p=>p.ids));
 assert.equal(ids.size,490);
 for(let i=0;i<595;i++)assert.equal(ids.has("item"+i),i<492&&![187,188].includes(i));
 await run('document.querySelector(".sc-bin-grid .sf-pick").click()');
 assert.equal(await bulkLabel(),"Eliminar selección (1)");
 await click(".sc-bin-all");await wait(120);
 assert.equal(await run("window.submitted.ids.length"),1);
 assert.equal(await run("!!window.submitted.queue"),false);
 console.log("595 local, 516 visible, 490 explicitly authorized in one click, selected subset and cancellation OK");
 for(const scenario of ["changed","lock","stack","skip","move","multiple","receipt"]){
   await call("Page.navigate",{url:"about:blank"});
   await call("Page.navigate",{url:"http://127.0.0.1:"+host.address().port+"/photo/AF1Qip0001"});
   await until("Confirma solo esta foto");
   const action=".sf-single-trash";
   await run("document.querySelector('.sf-single-trash').click()");await wait(40);
   assert.equal(await run("document.querySelector('dialog').open"),false);
   if(scenario==="skip"){
     await click(".sf-individual-actions button:nth-child(3)");
     await until("sin confirmar");
   }else{
     if(scenario==="stack")await run("document.querySelector('header').insertAdjacentHTML('beforeend','<button>Ver pila de fotos</button>')");
     if(scenario==="changed")await run("history.replaceState(null,'','/photo/other')");
     if(scenario==="lock")await run("blockPhoto()");
     await click(action);
     await until(({changed:"Cambió la foto",lock:"protegidas",stack:"Elige solo",move:"Confirma en Google",multiple:"Confirma en Google",receipt:"Confirma en Google"})[scenario]);
     assert.equal(await run("document.querySelector('dialog').open"),["move","multiple","receipt"].includes(scenario));
   }
   assert.equal(await run("window.moves"),0);
   if(["move","multiple","receipt"].includes(scenario)){
     if(scenario!=="move")await run("window.receipt="+(scenario==="multiple"?2:1));
     await click("#confirm");assert.equal(await run("window.moves"),1);
     if(scenario==="multiple"){
       await until("otra cantidad");
       assert.equal(await run("document.querySelector('.sf-next').hidden"),true);
       console.log("Unexpected move count stopped the review");continue;
     }
     if(scenario==="move")await click(".sf-next");
     for(let i=0;i<60&&!await run('document.body?.innerText.includes("Cola terminada")');i++)await wait(100);
     assert.ok(await run('document.body.innerText.includes("Cola terminada")'),await run("document.body.innerText"));
   }
   console.log("Guided photo in offline Chrome OK:",scenario);
 }
 for(const scenario of ["bulkStack","bulkMany","bulkUnknown","bulkLock","bulkDocument","bulkOk"]){
   await call("Page.navigate",{url:"about:blank"});
   await call("Page.navigate",{url:"http://127.0.0.1:"+host.address().port+"/photo/"+scenario});
   if(scenario==="bulkOk"){
     for(let i=0;i<40&&!await run("window.moves");i++)await wait(100);
     assert.equal(await run("window.moves"),1,await run("document.body.innerText.slice(-260)"));
   }else{
     await until(scenario==="bulkLock"?"protegidas":scenario==="bulkDocument"?"documentos":"pendientes");
     assert.equal(await run("window.moves"),0);
   }
   console.log("Mixed queue detail OK:",scenario);
 }
 if(!process.argv.includes("--individual"))for(const scenario of ["autoUnknown","autoMismatch","auto","autoImportant","mismatch","undo","changed","ok"]){
  await call("Page.navigate",{url:"about:blank"});
  await call("Page.navigate",{url:"http://127.0.0.1:"+host.address().port+(scenario.startsWith("auto")?"/#"+scenario:"/")});
  await wait(300);await until("2 seleccionadas");
  assert.equal(await run("window.__trashClicks"),0);
  if(scenario==="autoUnknown"){
    await until("1 minuto");
    await run("window.clock=Date.now.bind(Date);Date.now=()=>window.clock()+61000");
    await until("Se agotó la espera");
    assert.equal(await run("window.advanced"),0);
    assert.equal(await run("document.querySelector('dialog').open && window.__selected.size===2"),true);
    console.log("Unknown dialog never confirmed, automatic queue pauses after a minute");
    continue;
  }
  if(scenario==="autoMismatch"){
    await run("window.count=3");await until("Se solicitó Deshacer");
    assert.equal(await run("window.triedUndo"),true);
    assert.equal(await run("window.advanced"),0);
    console.log("Mismatched automatic transfer triggers its own Undo and stops");
    continue;
  }
  if(scenario==="auto"||scenario==="autoImportant"){
    await until("Lote 2 de 2");
    assert.equal(await run("window.advanced"),1);
    await run(scenario==="auto"?"window.count=1;data[pre+'filterGroup:test'].ids.push('AF1Qip0005')":"window.count=1;data[importantKey].ids.push('AF1Qip0005')");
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

