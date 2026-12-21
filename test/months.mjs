import {spawn,execFileSync} from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import assert from "node:assert/strict";
import {fileURLToPath} from "node:url";
import {createHash} from "node:crypto";
const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const td=fs.mkdtempSync(path.join(os.tmpdir(),"swipe-chrome-"));
const id=createHash("sha256").update(repo+"/extension").digest("hex").slice(0,32).replace(/./g,c=>String.fromCharCode(97+parseInt(c,16)));
fs.mkdirSync(td+"/NativeMessagingHosts");
if (process.env.FFMPEG) {
 fs.mkdirSync(td+"/testdb");
 fs.copyFileSync(process.env.SWIPE_MEDIA||os.homedir()+"/Library/Application Support/SwipeFotos/media",td+"/testdb/media");
 execFileSync(process.env.FFMPEG,["-loglevel","error","-f","lavfi","-i","testsrc2=size=320x240:rate=12","-f","lavfi","-i","sine=frequency=440","-t","4","-c:v","libx264","-c:a","aac",td+"/sample.mp4"]);
}
// Without ffmpeg the flow still needs a file to show and share. Only the OCR and audio block needs a real video.
else fs.writeFileSync(td+"/sample.mp4",Buffer.concat([Buffer.from([0,0,0,24]),Buffer.from("ftypmp42"),Buffer.alloc(4),Buffer.from("mp42isom")]));
const host=td+"/host.py";
// The isolated native assistant never reads the keychain or uses the network.
fs.mkdirSync(td+"/testdb",{recursive:true});
fs.writeFileSync(td+"/testdb/advisor-limit","10");
fs.writeFileSync(td+"/advisor.py",fs.readFileSync(repo+"/native/advisor.py","utf8")+`
def keychain(): return 'offline'
def fake(body,secret):
    fields=body['text']['format']['schema']['properties']
    n=len(body['input'][0]['content'])
    if 'preferred' in fields:
        result=dict(preferred=0,notes=['Análisis simulado']*n)
    elif 'text' in fields:
        result=dict(kind="all",text="azul",exclude="",months=0,goal=0,mb=0,order="rank",any=[])
    else:
        result=dict(description="Miniatura simulada")
    return dict(status="completed",output=[dict(type="message",content=[dict(type="output_text",text=json.dumps(result))])])
original_handle=handle
def handle(msg,root):return original_handle(msg,root,fake)
`);
fs.writeFileSync(host,fs.readFileSync(repo+"/native/host.py","utf8").replace(/^DIRECTORY = .+$/m,'DIRECTORY = Path(__file__).parent / "testdb"'),{mode:0o755});
fs.writeFileSync(td+"/NativeMessagingHosts/com.swipefotos.digup.json",JSON.stringify({name:"com.swipefotos.digup",type:"stdio",path:host,description:"Test",allowed_origins:["chrome-extension://"+id+"/"]}));
execFileSync("python3",["-c",`
from PIL import Image, ImageDraw
for i, color in enumerate(["red","blue","green"]):
 im=Image.new("RGB",(320,320),"white")
 d=ImageDraw.Draw(im)
 d.rectangle((35,35,285,285),fill=color)
 im.save(str(i)+".jpg","JPEG")
from PIL import ImageFont
im=Image.new("RGB",(1000,300),"white")
ImageDraw.Draw(im).text((50,100),"FACTURA 2026",fill="black",font=ImageFont.truetype("/System/Library/Fonts/Supplemental/Arial.ttf",90))
im.save("3.jpg")
`],{cwd:td});
const proc=spawn(process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",["--headless","--enable-logging=stderr","--no-first-run","--disable-background-networking","--disable-sync","--remote-debugging-pipe","--enable-unsafe-extension-debugging","--user-data-dir="+td],{stdio:["ignore","ignore","pipe","pipe","pipe"]});
proc.stderr.on("data",x=>{if(/native|extension|digup|host.py/i.test(x))console.error(String(x).slice(0,500))});
let recovery=false;
let seq=0,buf="",waiters=new Map();
function call(method,params={},sessionId){
 const id=++seq;
 return new Promise((resolve,reject)=>{waiters.set(id,{resolve,reject});proc.stdio[3].write(JSON.stringify({id,method,params,sessionId})+"\0")})
}
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const mock=fs.readFileSync(repo+"/test/mock.html","utf8").replace("<header>",'<header><button aria-label="Cuenta de Google (test-TESTID@example.invalid)">Perfil</button>'.replace('TESTID',Date.now()));
proc.stdio[4].on("data",data=>{
 buf+=data.toString();let i;
 while((i=buf.indexOf("\0"))>=0){
  const m=JSON.parse(buf.substring(0,i));buf=buf.substring(i+1);
  if (m.id){
   const w=waiters.get(m.id);waiters.delete(m.id);if(m.error)w.reject(m.error);else w.resolve(m.result);
  }
  if(m.method==="Fetch.requestPaused"){
    const {requestId,request,resourceType}=m.params;
    const page=resourceType==="Document";
    const month=decodeURIComponent(new URL(request.url).pathname.split("/").pop());
    let html=mock.replace("|| 300",month==="trash"?"|| 1":month===""?"|| 4":"|| 3").replace("Google Fotos (simulado)",month+" - Google Fotos")
      .replace("'AF1Qip' +",month==="archive"||month.startsWith("enero")?"'Jan' +":"'Dec' +")
      .replace('Horizontal - ${i}', 'Horizontal - 15 ene 2025, 10:10:00')
      .replace("./search/carros/photo/",month==="trash"?"/trash/":"./search/carros/photo/")
      .replaceAll("/googleusercontent/","https://lh3.googleusercontent.com/googleusercontent/");
    if(month==="person-demo")html=html.replace("'Dec' + String(i)", "(i===0?'Jan':'Dec') + String(i===0?1:i)");
    if (recovery && month==="archive") html=html.replace("|| 3","|| 0").replace("0 seleccionados","Los elementos archivados se guardarán aquí.");
    if (recovery && month==="") html=html.replace("|| 4","|| 5").replace("inner.append(t);","if(i===4)t.querySelector('a div').style.backgroundImage='none';inner.append(t);");
    const video=request.url.includes("=m18");
    const body=video?fs.readFileSync(td+"/sample.mp4"):page?Buffer.from(month.startsWith("febrero") ? html.replace("|| 3","|| 0").replace("0 seleccionados","Sin resultados") : html):fs.readFileSync(td+"/"+(request.url.match(/googleusercontent\/(\d+)/)?.[1]||0)+".jpg");
    call("Fetch.fulfillRequest",{requestId,responseCode:200,responseHeaders:[{name:"Access-Control-Allow-Origin",value:"https://photos.google.com"},{name:"Access-Control-Allow-Credentials",value:"true"},{name:"Content-Length",value:String(body.length)},{name:"Content-Type",value:video?"video/mp4":page?"text/html; charset=utf-8":"image/jpeg"}],body:body.toString("base64")},m.sessionId);
  }
  if(m.method==="Runtime.consoleAPICalled") console.log(m.params.args.map(x=>x.value));
  if(m.method==="Runtime.exceptionThrown")console.error(m.params.exceptionDetails.exception?.description);
  if(m.method==="Page.javascriptDialogOpening") call("Page.handleJavaScriptDialog",{accept:!m.params.message.startsWith("Personas importantes ·"),...(m.params.type==="prompt"?{promptText:"Grupo de prueba"}:{})},m.sessionId);
 }
});
const timeout=setTimeout(()=>proc.kill(),280000);
try{
 console.log(await call("Extensions.loadUnpacked",{path:repo+"/extension"}));
 const {targetId}=await call("Target.createTarget",{url:"about:blank"});
 const {sessionId}=await call("Target.attachToTarget",{targetId,flatten:true});
 const page=(method,params)=>call(method,params,sessionId);
 await page("Emulation.setDeviceMetricsOverride",{width:1280,height:1080,deviceScaleFactor:1,mobile:false});await page("Page.enable");await page("Runtime.enable");
 await page("Fetch.enable",{patterns:[{urlPattern:"*"}]});
 await page("Page.navigate",{url:"https://photos.google.com/search/carros?n=3"});
 const run=async expression=>(await page("Runtime.evaluate",{expression,returnByValue:true})).result.value;
 const ui=()=>run('document.querySelector(".sf-root")?.innerText');
 const back=async()=>assert.equal(await run('!!document.querySelector(".sf-back") && (document.querySelector(".sf-back").click(),true)'),true);
 const click=async label=>{
   if(label==="Volver al centro")return back();
   for(let i=0;i<90;i++){
    await run('(()=>{const d=document.querySelector(".st-nav-extra");if(d&&!d.open&&[...d.querySelectorAll("button")].some(b=>b.textContent.trim()==='+JSON.stringify(label)+'))d.querySelector("summary").click()})()');
    if(await run('(()=>{const b=[...document.querySelectorAll("button")].find(b=>!b.disabled && (b.innerText+" "+(b.getAttribute("aria-label")||"")).includes('+JSON.stringify(label)+'));if(b){b.click();return true}})()')) return;
    await wait(200);
   }
   throw Error(label+": "+await ui());
 };
 const until=async label=>{
   for(let n=0;n<300;n++){
     try{if((await ui())?.includes(label))return;}catch{}
     await wait(200);
   }
   throw Error(label+" not found: "+await ui());
 };
 const snap=async name=>{
   if (process.env.SCREENSHOT) fs.writeFileSync(process.env.SCREENSHOT.replace(".png","-"+name+".png"),Buffer.from((await page("Page.captureScreenshot")).data,"base64"));
 };
 await click("Swipe");await until("Compartir");await snap("direct");
 const testShare=async name=>{
   const position=await run('document.querySelector(".sf-counter").textContent');
   const video=await run('!!document.querySelector(".sf-stage video").getAttribute("src")');
   await click("Compartir");await until(video?"Descargar MP4":"Descargar JPG");
   assert.equal(await run("document.querySelector('dialog').open"),true);
   await snap(name);
   await page("Input.dispatchKeyEvent",{type:"keyDown",key:"ArrowLeft",code:"ArrowLeft"});
   await click("Volver al swipe");await wait(300);
   assert.equal(await run('document.querySelector(".sf-counter").textContent'),position);
   console.log("Compartir comprobado",video?"MP4":"JPG");
 };
 await testShare("share-direct");
 await click("← Volver");await until("Centro de limpieza");await back();
 await click("Panel");await until("Vista general");await back();await click("Revisar");await until("Centro de limpieza");await snap("inicio");await click("Centro de limpieza");await until("Indexar por meses");await snap("empty"); await click("Indexar por meses");
 await run('document.querySelectorAll("input[type=month]").forEach((e,i)=>e.value=["2024-12","2025-02"][i])');
 await snap("meses");await click("Iniciar recorrido");await until("Indexando diciembre"); await click("Pausar");await until("Recorrido en pausa");
 await click("Centro de limpieza");await click("Reanudar");
 await until("Recorrido completado"); console.log(await ui());
 assert.match(await ui(),/Sin resultados en febrero 2025/);
 assert.ok(!(await ui()).includes("null"));
 if (process.env.SCREENSHOT) fs.writeFileSync(process.env.SCREENSHOT,Buffer.from((await page("Page.captureScreenshot")).data,"base64"));
 assert.equal(await run('document.querySelector(".sc-metric strong").innerText'),"6");
 const firstScreen=()=>run(`(()=>{
   const view=document.querySelector(".sf-center"),hero=view.querySelector(".db-hero");
   return view.scrollWidth<=view.clientWidth && view.querySelector(".sf-back").getBoundingClientRect().left>=0 &&
     hero.querySelector("h2").getBoundingClientRect().left>=0 &&
     view.querySelector(".sc-main").getBoundingClientRect().top<innerHeight &&
     view.querySelector(".db-stats").getBoundingClientRect().top>view.querySelector(".sc-main").getBoundingClientRect().top;
 })()`);
 for (const width of [1879,1360,1100,920,800,390,1280]) {
   await page("Emulation.setDeviceMetricsOverride",{width,height:1080,deviceScaleFactor:1,mobile:false});
   await snap("panel-"+width);
   assert.ok(await firstScreen(),"Panel fuera de pantalla a "+width+" px");
 }
 await click("Actividad y espacio");assert.ok(await run('document.activeElement.classList.contains("db-stats")'));
 await run('document.querySelector(".sf-center").scrollTop=0');
 await run('document.querySelector(".db-search input").value="prueba"');
 await click("Limpiar búsqueda");assert.equal(await run('document.querySelector(".db-search input").value'),"");
 const searchEnter=async()=>{
   await run('(()=>{const q=document.querySelector(".st-search input");q.focus();q.value="azul";q.dispatchEvent(new Event("input"))})()');
   await page("Input.dispatchKeyEvent",{type:"keyDown",key:"Enter",code:"Enter",windowsVirtualKeyCode:13});
   await page("Input.dispatchKeyEvent",{type:"keyUp",key:"Enter",code:"Enter",windowsVirtualKeyCode:13});
   await until("DigUp · Parecido aproximado");
   assert.ok(await run('document.querySelector(".st-grid .st-card")!==null'));
 };
 await searchEnter();await back();await until("Vista general");
 await click("Revisar sugerencias");await until("Guardar álbum");
 await snap("sugerencias");
 const realClick=async selector=>{
   const pos=await run('(()=>{const b=document.querySelector('+JSON.stringify(selector)+');b.scrollIntoView({block:"center"});const r=b.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()');
   assert.ok(pos,selector);
   for(const type of ["mousePressed","mouseReleased"])await page("Input.dispatchMouseEvent",{type,button:"left",clickCount:1,...pos});
 };
 const costs=()=>run('document.querySelector("dialog.st-advice")?.innerText');
 assert.equal(await run('document.querySelector(".st-hint").hidden'),true);
 await realClick(".st-card .st-preview img");
 assert.equal(await run('document.querySelectorAll(".st-card.sf-picked").length'),1);
 assert.equal(await run('document.querySelector(".sf-picked-similar").hidden'),false);
 await snap("referencia");
 await realClick(".sf-picked-similar");await until("Fotos similares");await until("DigUp · Similitud visual");
 assert.ok(await run('!!document.querySelector(".sc-reference")'));
 await until("Buscar con DigUp");
 assert.ok(await run('!!document.querySelector(".sc-gallery .sc-photo")'),"Expected a matching photo");
 await snap("similares");
 await back();await until("Sugerencias");await until("1 seleccionada");
 await realClick(".sf-clear-selection");
 const coords=await run('(()=>{const cards=document.querySelectorAll(".st-preview img");const a=cards[0].getBoundingClientRect(),b=cards[1].getBoundingClientRect();return {x:a.x+55,y:a.y+65,x2:b.x+95}})()');
 for(const type of ["mousePressed","mouseMoved","mouseReleased"]){
   await page("Input.dispatchMouseEvent",{type,x:type==="mousePressed"?coords.x:coords.x2,y:coords.y,button:"left",buttons:type==="mouseReleased"?0:1,clickCount:1});
   if(type==="mouseMoved")await snap("seleccion-raton");
 }
 assert.equal(await run('document.querySelectorAll(".st-card.sf-picked").length'),2);
 assert.equal(await run('document.querySelector(".sf-picked-similar").hidden'),true);
 console.log("Click, search similar, back with reference and mouse drag over two images OK");
 await realClick(".st-analyze");await until("Reserva estimada");
 assert.match(await costs(),/0 de 10 consultas/);
 assert.equal(await run('document.querySelectorAll(".st-samples img").length'),2);
 await snap("analizar");
 await realClick(".st-advice .sf-quiet");await wait(100);
 await realClick(".st-analyze");await until("Reserva estimada");
 assert.match(await costs(),/0 de 10 consultas/);
 await realClick(".st-advice .sf-primary");await until("Análisis simulado");
 assert.equal(await run('document.querySelectorAll(".st-card.sf-picked").length'),2);
 await realClick(".st-advice .sf-quiet");await wait(100);
 await realClick(".sf-clear-selection");
 await run('(()=>{const q=document.querySelector(".st-search input");q.value="azul pero prefiero dibujos";q.dispatchEvent(new Event("input"));document.querySelector(".st-search .sf-primary").click()})()');
 await until("Ver propuesta con OpenAI");
 await realClick(".st-hint .sf-ai");await until("Reserva estimada");
 assert.match(await costs(),/1 de 10 consultas/);
 await realClick(".st-advice .sf-primary");await until("Filtros propuestos");
 await snap("propuesta");
 await realClick(".st-advice .sf-primary:not([hidden])");await until("DigUp · Parecido aproximado");
 await click("Limpiar búsqueda");await until("Filtros locales");
 await run('document.querySelector(".st-extra").open=false');
 console.log("Trusted confirmation, cancellation, preview, cloud plan opt-in and local budget OK");
 assert.ok(await run('!!document.querySelector(".st-photos")&&!document.querySelector(".st-card .sf-btn")'));
 await run('document.querySelector(".st-mode:nth-child(2)").click()');
 await run('document.querySelector(".st-options input[value=date]").click()');
 assert.ok(await run('!!document.querySelector(".st-card small")&&!document.querySelector(".st-card .sf-btn")'));
 await snap("detalles");
 await page("Input.dispatchKeyEvent",{type:"keyDown",key:"Escape",code:"Escape",windowsVirtualKeyCode:27});
 await page("Input.dispatchKeyEvent",{type:"keyUp",key:"Escape",code:"Escape",windowsVirtualKeyCode:27});
 assert.ok(await run('document.querySelector(".st-options").hidden'));
 await run('document.querySelector(".st-mode").click()');
 assert.ok(await run('!!document.querySelector(".st-photos")&&!document.querySelector(".st-card small")'));
 await run('document.querySelector(".st-card .st-zoom").click()');
 assert.ok(await run('!!document.querySelector("dialog.sf-look[open]")'));
 await click("Siguiente →");await run('document.querySelector(".look-close").click()');
 await page("Emulation.setEmulatedMedia",{features:[{name:"prefers-color-scheme",value:"dark"}]});
 await wait(300);await snap("oscuro");
 await page("Emulation.setEmulatedMedia",{features:[{name:"prefers-color-scheme",value:"light"}]});
 assert.ok(await run('document.querySelector(".st-grid .st-card")!==null'));
 await run('(()=>{const q=document.querySelector(".st-search input");q.value="sinexistencia123";q.dispatchEvent(new Event("input"))})()');
 await until("Sin coincidencias");await click("Limpiar");await until("Revisar resultados");
 await run('(()=>{const q=document.querySelector(".st-search input");q.value="azul";q.dispatchEvent(new Event("input"))})()');
 await run('document.querySelector(".st-search .sf-primary").click()');await until("DigUp · Parecido aproximado");
 assert.ok(await run('document.querySelector(".st-grid .st-card")!==null'));
 await click("Limpiar");await until("Filtros locales");await searchEnter();
 console.log("DigUp Enter from dashboard and suggestions, and button OK");
 await click("Limpiar");await click("Guardar álbum");await until("Grupo de prueba");
 await click("Revisar resultados");await until("Resultados del plan");await back();await until("Guardar álbum");await back();await until("Vista general");
 await run('document.querySelector(".sc-all.sc-card").click()');await until("6 elementos");
 await run('(()=>{const q=document.querySelector(".sc-query");q.value="rojo";q.dispatchEvent(new Event("input"));q.focus()})()');
 await page("Input.dispatchKeyEvent",{type:"keyDown",key:"Enter",code:"Enter",windowsVirtualKeyCode:13});
 await page("Input.dispatchKeyEvent",{type:"keyUp",key:"Enter",code:"Enter",windowsVirtualKeyCode:13});
 await until("Hasta 160 en esta categoría");
 assert.ok(await run('!!document.querySelector(".sc-gallery .sf-result")'));
 await back();await until("Vista general");console.log("Preview, dark theme and category DigUp OK");
 await click("Guía inicial");await until("Diagnóstico del equipo");await snap("asistente");await back();await until("Vista general");
 assert.equal(await run('document.querySelector(".sc-dup .sc-amount b").innerText'),"4");
 await page("Emulation.setDeviceMetricsOverride",{width:390,height:844,deviceScaleFactor:1,mobile:false});
 assert.ok(await run('document.querySelector(".sf-center").scrollWidth <= document.querySelector(".sf-center").clientWidth'));
 await snap("mobile");
 await page("Emulation.setDeviceMetricsOverride",{width:1280,height:1080,deviceScaleFactor:1,mobile:false});
 await click("Duplicados globales");await until("Conservar todas las sugeridas");
 assert.doesNotMatch(await ui(),/Grupo 1|Miniaturas idénticas|null|Vista previa|Deshacer grupo|Conservar sugerida|Cerrar/);
 assert.equal(await run('document.querySelectorAll(".sd-tab").length'),4);
 assert.equal(await run('document.querySelector(".sd-message").textContent'),"");
 assert.equal(await run('document.querySelectorAll(".sd-actions button").length'),3);
 assert.equal(await run('document.querySelector(".sd-save").disabled'),true);
 await snap("compact");
 const duplicateTab=async(name,label)=>{
   await run('document.querySelector(".sd-tab[data-kind='+name+']").click()');
   await until(label);
   assert.equal(await run('document.querySelector(".sd-tab[aria-pressed=true]").dataset.kind'),name);
   assert.equal(await run('document.querySelectorAll(".sd-actions button").length'),3);
   assert.equal(await run('document.querySelector(".sd-save").disabled'),true);
 };
 await duplicateTab("video","con escenas comparadas");
 await snap("videos-duplicados");
 await duplicateTab("visual","Pueden ser tomas distintas");
 await duplicateTab("exact","Solo archivos de Google");
 await duplicateTab("near","Compara las miniaturas");
 await run('(()=>{const s=document.querySelector(".sd-mode");s.value="deep";s.dispatchEvent(new Event("change"))})()');
 await wait(220);
 assert.equal(await run('document.querySelector(".sd-mode").value'),"deep");
 await click("•••");await click("Verificar archivos");await until("SHA-256 verificado");await snap("compare");
 assert.equal(await run('document.querySelector(".sd-tab[data-kind=exact] b").textContent'),"1");
 const choices=()=>run('[...document.querySelectorAll(".sc-photo .sd-decisions")].map(e=>e.dataset.choice)');
 await run('document.querySelector(".sc-tile").click()');assert.deepEqual(await choices(),["keep","del","",""]);await snap("best");
 await click("Deshacer grupo");assert.deepEqual(await choices(),["","","",""]);
 await click("Conservar todas las sugeridas");assert.equal((await choices()).filter(d=>d==="del").length,2);
 assert.equal(await run('document.querySelector(".sd-save").innerText.trim()'),"A papelera local (2)");
 await snap("lote-dup");assert.doesNotMatch(await ui(),/Vista previa|null/);
 await click("Deshacer selección");await click("•••");
 assert.deepEqual(await choices(),["","","",""]);
 await click("Conservar sugerida");assert.deepEqual((await choices()).slice(0,2).sort(),["del","keep"]);
 await click("Deshacer grupo");

 const choose = (i,v)=>run('document.querySelectorAll(".sc-photo .sd-decisions")['+i+'].querySelector("[data-value='+v+']").click()');
 await choose(0,"del");await choose(1,"del");await click("A papelera local");await until("Eliminar igualmente");
 assert.ok(await run('document.activeElement.matches(".sd-inspect")'));
 await snap("aviso-grupos");
 await page("Input.dispatchKeyEvent",{type:"keyDown",key:"Escape",code:"Escape",windowsVirtualKeyCode:27});
 await wait(100);
 assert.deepEqual(await choices(),["del","del","",""]);
 assert.equal(await run('document.querySelectorAll("dialog[open]").length'),0);
 await click("A papelera local");await click("Revisar grupos");await until("Toca los elementos que quieras conservar");
 assert.equal(await run('document.querySelectorAll(".sd-set").length'),1);
 await run('document.querySelectorAll(".sd-set button")[1].click()');
 await until("Aplicar cambios (1)");await snap("revisar-grupos");
 await click("Aplicar cambios");
 assert.deepEqual(await choices(),["del","keep","",""]);
 await click("A papelera local");await until("Vista general");
 assert.equal(await run("window.__selected.size + window.__trashClicks"),0);
 assert.equal(await run('document.querySelector(".sc-bin-count").innerText'),"1");
 assert.equal(await run('document.querySelector(".sc-dup .sc-amount b").innerText'),"2");
 assert.equal(await run('document.querySelector(".sc-all .sc-amount b").innerText'),"5");
 await page("Page.reload",{ignoreCache:true});
 await wait(650);
 await click("Revisar");await until("2 decisiones guardadas en este perfil");
 assert.match(await ui(),/6 elementos en el índice de Chrome/);
 await click("Centro de limpieza");await until("Vista general");
 assert.equal(await run('document.querySelector(".sc-bin-count").innerText'),"1");
 await click("Papelera local");await until("Restaurar");await snap("papelera");
 assert.equal(await run('document.querySelector(".sc-bin-tools .sf-trash").textContent'),"Eliminar 1");
 await run('document.querySelector(".sc-bin-options").open=true');await click("Eliminar 1");await until("Lote 1");
 await run('document.querySelector(".sf-batch .sf-back").click()');
 await click("Restaurar");await until("Papelera local vacía");
 assert.equal(await run("window.__selected.size + window.__trashClicks"),0);
 await run('document.querySelector(".sf-brand").click()');await until("Vista general");
 assert.equal(await run('document.querySelector(".sc-all .sc-amount b").innerText'),"6");
 assert.equal(await run('document.querySelector(".sc-dup .sc-amount b").innerText'),"4");
 console.log("Local bin survived reload, hid a duplicate, previewed and restored without Google selections");
 await snap("recuperado");
 await click("5 minutos");await until("revisadas ·");await wait(150);
 const clockText=selector=>run('document.querySelector("'+selector+'")?.textContent || ""');
 assert.match(await clockText(".st-clock"),/^[45]:\d\d$/);
 await click("Revisar con swipe");await until("Volver a resultados");await wait(200);
 assert.match(await clockText(".sf-swipe-nav .st-clock"),/^[45]:\d\d$/);
 await click("Volver a resultados");await wait(250);
 assert.match(await clockText(".st-clock"),/^[45]:\d\d$/);
 await back();await until("Vista general");
 console.log("Five-minute clock on grid, swipe and return OK");
 await page("Page.navigate",{url:"https://photos.google.com/search/person-demo?n=3"});
 await wait(1200);
 // Los enlaces bastan para guardar un filtro aunque falten todas las miniaturas.
 assert.equal(await run(`window.filterTiles=[...document.querySelectorAll(".tile a div")].filter(e=>e.getBoundingClientRect().width);filterTiles.forEach(e=>{e.dataset.prev=e.style.backgroundImage;e.style.backgroundImage="none"});filterTiles.length`),3);
 await click("Revisar");await click("Guardar como filtro");await until("Filtro guardado · 3");await until("Actualización automática activa");await click("Cerrar");
 await run('filterTiles.forEach(e=>{e.style.backgroundImage=e.dataset.prev})');
 console.log("Saved all three filter IDs without thumbnails");
 await click("Revisar");await click("Duplicados de esta página");await until("fotos analizadas de 3");
 assert.equal(await run('document.querySelectorAll(".sc-photo").length'),2);
 assert.equal(await run("window.__selected.size + window.__trashClicks"),0);
 await click("Volver al centro");await until("Vista general");
 await click("Limpieza diaria");await until("elementos");
 assert.ok(await run('document.querySelectorAll(".sc-photo").length>0'));
 await back();await until("Vista general");
 await click("Limpieza rápida");await until("elemento");
 assert.ok(await run('[...document.querySelectorAll(".sc-gallery .sf-state")].some(n=>n.innerText==="Posible copia")'));
 await back();await until("Vista general");
 await run('document.querySelector(".sc-personal").open=true;document.querySelector(".sc-personal .sf-filter-chip input").click()');
 await snap("personal");await click("Guardar ajustes");await until("aprendizaje · 1");
 await run('document.querySelector(".sc-all.sc-card").click()');await until("6 elementos");
 await run('document.querySelectorAll(".sc-card-info .sd-decisions").forEach(e=>{if(e.closest("article").dataset.id.includes("Dec")&&e.closest("article").dataset.id.endsWith("0002")){e.querySelector("[data-value=del]").click();}})');
 assert.ok(await run('document.querySelectorAll(".sf-st-del").length===1'));
 await click("A papelera local");await until("Cambios sin guardar");
 await back();await until("Vista general");
 assert.equal(await run('document.querySelector(".sc-bin-count").innerText'),"0");
 await run('document.querySelector(".sc-personal").open=true;document.querySelector(".sc-personal .sf-filter-chip input").click()');
 await click("Guardar ajustes");await until("Vista general");await wait(300);
 console.log("Daily and quick grids, important group cancellation and local bin OK");
 await click("Personas");await until("Abrir Personas");await snap("personas");
 assert.ok((await run('document.querySelector(".sf-center a.sf-btn").href')).endsWith("/people"));
 await click("Volver al centro");await until("Vista general");
 await click("Guía rápida");await until("Empieza con un grupo");await snap("guia");
 await click("Volver al centro");await click("Filtros");await until("Buscador avanzado");
 await run('(()=>{const e=document.querySelector(".sf-reviews select");e.value="keep";e.dispatchEvent(new Event("change"));})()');
 await until("1 coincidencia");await snap("filtros");await click("Ver resultados");await until("Resultados de búsqueda");
 assert.equal(await run('document.querySelectorAll(".sc-photo").length'),1);
 await click("Volver a filtros");await until("1 coincidencia");
 await click("Volver al centro");await until("Vista general");
 assert.equal(await run('document.querySelector(".sc-all.sc-card .sc-amount b").innerText'),"1");
 assert.equal(await run('document.querySelector(".st-hero .sf-shared-tags").textContent'),"+ Conservar");
 await snap("panel-filtros");
 await page("Page.reload",{ignoreCache:true});
 await wait(800);
 await click("Panel");await until("Vista general");
 assert.equal(await run('document.querySelector(".sc-all.sc-card .sc-amount b").innerText'),"1");
 await run('document.querySelector(".sc-all.sc-card").click()');
 await until("1 de 6 elementos");
 assert.equal(await run('document.querySelector(".sf-shared-tags").textContent'),"+ Conservar");
 await snap("compartidos");
 await run('document.querySelector(".sf-filter-pause").click()');
 await until("6 elementos");assert.equal(await run('document.querySelectorAll(".sc-photo").length'),6);
 await run('document.querySelector(".sf-filter-pause").click()');
 await until("1 de 6 elementos");
 await run('document.querySelector(".sc-category-search .sf-quiet").click()');
 assert.equal(await run('document.querySelectorAll(".sc-photo").length'),6);
 await click("Volver al centro");await click("Historial");await until("Historial de limpieza");await until("decisiones registradas");await snap("history");
 await click("Volver al centro");await click("Por verificar");await until("Todo al día");await snap("verificar");
 await click("Volver al centro");await click("Exclusiones");await until("Guardar exclusiones");await snap("reglas");
 await click("Volver al centro");await click("Configuración");await until("Favoritos inteligentes");await snap("ajustes");
 await click("Crear copia ahora");await until("Copia guardada");
 await click("Volver al centro");await until("Vista general");

 await click("Duplicados globales");await click("•••");await click("Proteger");await until("•••");await wait(400);await click("•••");await until("Quitar protección");await snap("protected");
 assert.ok(await run('document.querySelector(".sc-photo .sd-choice").disabled'));
 await click("Conservar sugerida");assert.equal((await choices())[0],"keep");
 await click("Deshacer grupo");
 await click("Volver al centro");await click("Respaldo y restauración");await wait(700);
 const backup=(await call("Target.getTargets")).targetInfos.find(t=>t.url.includes("/backup.html#"));
 const other=await call("Target.attachToTarget",{targetId:backup.targetId,flatten:true});
 const check=await call("Runtime.evaluate",{expression:`(async()=>{
   const scope=await account,n=bridge(scope),db=await clipDb(),pw="synthetic password";
   const k="swipefotos:v2:"+scope+":global";
   db.transaction("emb","readwrite").objectStore("emb").put({id:"test",emb:[1,2]},[scope,"test"]);
   const list=await n.request({op:"vaultList"});
   if(list.copies.length!==1)throw Error("Falta la copia automática");
   const {secret}=await n.request({op:"vaultOpen",slot:0}),parts=[];
   for(;;){
     const {data}=await n.request({op:"vaultRead"});if(!data)break;
     parts.push(Uint8Array.fromBase64(data));
   }
   let stored=0;
   for await(const block of unpack(scope,new Blob(parts),secret))stored+=block.vectors?.length||0;
   if(stored!==6)throw Error("Respaldo automático incompleto");
   const f=await pack(scope,n,db,pw);
   let blocked=0;
   for(const [a,b,c] of [[scope,f,"wrong"],[scope,f.slice(0,-1),pw],["0".repeat(64),f,pw]]) {
     try {for await(const chunk of unpack(a,b,c)){} }catch{blocked++}
   }
   db.transaction("emb","readwrite").objectStore("emb").clear();
   await n.request({op:"clear"});await store.remove(k);
   window.confirm=()=>true;
   await combine(scope,n,db,f,pw);
   const count=(await n.request({op:"status"})).count;
   const clip=await clipPage(db,scope,"");
   const at=Date.now()-3600000, first={at,created:at,total:2,index:0,area:"photos",ids:["sample1","sample2","sample3"],sizes:[20000000,15500000,0],confirmed:["sample1","sample2","sample3"],present:[],state:"confirmed"};
   const second={...first,index:1,at:at+120000,readyAt:at+150000,ids:["sample4","sample5"],sizes:[0,1500000],confirmed:[],state:"pending"};
   const pre="swipefotos:v2:"+scope+":cleanup:"+at+":";
   await store.set({[pre+0]:first,[pre+1]:second});
   n.close();db.close();return [blocked,count,clip.length,Object.keys((await store.get(k))[k].d).length];
 })()`,awaitPromise:true,returnByValue:true},other.sessionId);
 assert.deepEqual(check.result.value,[3,6,1,2],check.exceptionDetails?.exception.description);
 await call("Target.closeTarget",{targetId:backup.targetId});
 await click("Sincronizar Google Fotos");await click("Completa");
 await until("Sincronizando · Biblioteca");await click("Pausar");await until("Sincronización en pausa");
 await click("Ver sincronización");await click("Reanudar sincronización");await until("En papelera · 1");
 assert.equal(await run('document.querySelector(".sc-metric strong").innerText'),"6");
 assert.match(await ui(),/1 fuera del índice activo/);
 await snap("sync");
 await click("Historial");await until("35.5 MB");await until("decisiones registradas");await snap("lotes");
 await click("Por verificar");await until("2 pendientes de comprobación");
 await run('document.querySelector(".db-lot summary").click()');await wait(100);await snap("pendientes");
 assert.equal(await run('document.querySelectorAll(".db-proof a").length'),2);
 await click("Volver al centro");await until("Vista general");
 await click("Ver desglose");await until("Archivos más grandes");await snap("storage");
 await click("Volver al centro");await click("Ráfagas");await until("•••");await click("•••");await until("Sugerida para conservar");await snap("burst");
 await click("Volver al centro");await until("Vista general");

 await click("Configuración");await until("Favoritos inteligentes");
 await run('document.querySelector(".db-rules input[value=video]").click()');
 await click("Guardar protección");await until("elementos nuevos protegidos");
 await click("Volver al centro");await until("Vista general");
 assert.equal(await run('document.querySelector(".sc-protected.sc-card .sc-amount b").innerText'),"2");

 await click("Viajes y eventos");await until("Evento sugerido");
 await click("Volver al centro");await until("Vista general");
 if (process.env.FFMPEG) {
   await click("Analizar texto y videos");await until("Analizar pendientes");await snap("before-media");
   assert.equal(await run('document.querySelector(".sc-media-options label:last-child input").checked'),false);
   await run('document.querySelectorAll(".sf-center input[type=checkbox]").forEach(i=>{if(!i.checked)i.click()})');
   await click("Analizar pendientes");await until("6 de 6 analizados");
   await wait(400);await snap("media");
   await click("Volver al centro");await until("Vista general");
   await run('document.querySelector(".sf-input").value="factura"');await click("Explorar índice");await until("Texto encontrado");
   assert.ok((await run('document.querySelector(".sf-grid a").href')).endsWith("0003"));
   await snap("resultados");
   await run('document.querySelector(".sf-conditions").open=true');
   await run('(()=>{const s=document.querySelector(".sf-conditions select");s.value="photo";s.dispatchEvent(new Event("input",{bubbles:true}));})()');
   await click("Aplicar filtros");await until("visibles");await snap("exclusiones");
   // Dec0 is already in trash. Only Jan0 is still an active video.
   assert.equal(await run('document.querySelectorAll(".sf-grid a").length'),5);
   assert.equal(await run('[...document.querySelectorAll(".sf-grid a")].some(a=>a.href.endsWith("0000"))'),false);
   await run('(()=>{const s=document.querySelector(".sf-group-rules select");s.value="out";s.dispatchEvent(new Event("input",{bubbles:true}));})()');
   await setExclusion("Grupo de prueba");
   function setExclusion(value){return run('(()=>{const s=document.querySelector(".sf-conditions input[type=text]");s.value='+JSON.stringify(value)+';s.dispatchEvent(new Event("input",{bubbles:true}));})()')}
   await run('document.querySelector(".sf-group-rules select").value=""');
   await click("Aplicar filtros");await until("2 visibles");
   await setExclusion("");
   await run('document.querySelector(".sf-group-rules select").value="out";document.querySelector(".sf-group-rules select").dispatchEvent(new Event("input",{bubbles:true}))');
   await click("Aplicar filtros");await until("2 visibles");
   assert.deepEqual(await run('[...document.querySelectorAll(".sf-grid a")].map(a=>a.href.split("/").pop()).sort()'),["Dec0003","Jan0002"]);
   await snap("grupo");
   await run('document.querySelector(".sf-digup button.sf-brand").click()');await until("Vista general");
   assert.equal(await run('document.querySelector(".sc-all.sc-card .sc-amount b").innerText'),"2");
   await run('document.querySelector(".sc-all.sc-card").click()');await until("2 de 6 elementos");
   assert.equal(await run('document.querySelector(".sf-face-card").dataset.mode'),"out");
   await click("Volver al centro");await until("Vista general");
   await run('document.querySelector(".sf-input").value="factura"');await click("Explorar índice");await until("2 visibles");
   await run('document.querySelector(".sf-conditions").open=true');
   console.log("Shared filters after page reload, advanced search, DigUp and library OK");
   await run('document.querySelector(".sf-face-card .sf-person").click()');
   assert.equal(await run('document.querySelector(".sf-face-card").dataset.mode'),"");
   await run('document.querySelector(".sf-face-card .sf-person").click()');
   assert.equal(await run('document.querySelector(".sf-face-card").dataset.mode'),"out");
   await click("Limpiar filtros");await click("Aplicar filtros");await until("6 visibles");
   await run('document.querySelector(".sf-conditions").open=false');
   assert.doesNotMatch(await ui(),/Resumen de esta búsqueda/);
   const numPicked=()=>run('document.querySelectorAll(".sf-picked").length');
   const numAvailable=await run('document.querySelectorAll(".sf-pick:enabled").length');
   assert.ok(numAvailable>=2&&numAvailable<6);
   assert.equal(await run('[...document.querySelectorAll(".sf-result .sf-tag")].some(n=>n.innerText.includes("2025"))'),false);
   const rect=await run('(()=>{const tiles=[...document.querySelectorAll(".sf-result")];const a=tiles[0].getBoundingClientRect(),b=tiles[4].getBoundingClientRect();return {x:a.left+50,y:a.top+60,end:b.right-25,expected:tiles.slice(0,5).filter(t=>!t.querySelector(".sf-pick").disabled).length}})()');
   const mouse=(type,x)=>page("Input.dispatchMouseEvent",{type,x,y:rect.y,button:"left",buttons:type==="mouseReleased"?0:1,clickCount:1});
   await mouse("mousePressed",rect.x);await mouse("mouseMoved",rect.end);
   await snap("arrastrar");await mouse("mouseReleased",rect.end);
   assert.equal(await numPicked(),rect.expected);
   await click("Cancelar");
   await click("Seleccionar todas");
   assert.equal(await numPicked(),numAvailable);
   assert.equal(await run('document.querySelectorAll(".sf-picked .sf-pick:disabled").length'),0);
   await run('document.querySelector(".sf-picked .sf-cell").click()');
   assert.equal(await numPicked(),numAvailable-1);
   await snap("seleccion");
   await click("Cancelar");assert.equal(await numPicked(),0);
   await run('document.querySelector(".sf-pick:enabled").click()');assert.equal(await numPicked(),1);
   await page("Input.dispatchKeyEvent",{type:"keyDown",key:"Escape",code:"Escape"});
   await page("Input.dispatchKeyEvent",{type:"keyUp",key:"Escape",code:"Escape"});
   assert.equal(await numPicked(),0);
   assert.equal(await run("window.__selected.size + window.__trashClicks"),0);
   await run('document.querySelector(".sf-result .sf-from-here:not([hidden])").click()');await until("Volver a resultados");await wait(300);await snap("swipe");await testShare("share");
   const swipe=async dx=>{
     await page("Input.dispatchMouseEvent",{type:"mousePressed",x:600,y:420,button:"left",buttons:1,clickCount:1});
     await page("Input.dispatchMouseEvent",{type:"mouseMoved",x:600+dx,y:420,button:"left",buttons:1});
     await page("Input.dispatchMouseEvent",{type:"mouseReleased",x:600+dx,y:420,button:"left",buttons:0});
     await wait(350);
   };
   await swipe(200);await click("Volver a resultados");
   assert.equal(await run('document.querySelector(".sf-grid a .sf-state").textContent'),"Conservar");
   assert.equal(await run('document.querySelector(".sf-digup input").value'),"factura");
   await click("Revisar con swipe");await until("Volver a resultados");await swipe(-200);
   await click("Deshacer");await wait(350);await click("Volver a resultados");
   assert.equal(await run('document.querySelectorAll(".sf-grid .sf-st-del").length'),0);
   await click("Revisar con swipe");await until("Volver a resultados");await swipe(-200);await click("Ver resumen");
   await until("Enviar a papelera local (1)");await snap("enviar");
   await run('document.querySelector(".sf-section .sf-cell").click()');
   assert.equal(await run('document.querySelector(".sf-send-local").disabled'),true);
   await run('document.querySelector(".sf-section .sf-cell").click()');
   await click("Enviar a papelera local (1)");await until("1 foto en papelera local");
   await until("5 visibles");assert.equal(await run('document.querySelectorAll(".sf-grid a").length'),5);
   await run('document.querySelector(".sf-conditions").open=true');await click("Aplicar filtros");await until("5 visibles");
   await click("Papelera local");await until("Restaurar");await until("DigUp · factura");
   await click("Restaurar");await until("Papelera local vacía");
   await click("Volver al centro");await until("Vista general");
   await run('document.querySelector(".sf-input").value="factura"');await click("Explorar índice");await until("6 visibles");
   assert.equal(await run("window.__selected.size + window.__trashClicks"),0);
   await run('Array.from(document.querySelectorAll(".sf-pick:enabled")).slice(0,2).forEach(b=>b.click())');
   await until("Enviar a papelera local (2)");await click("Enviar a papelera local (2)");await until("2 fotos en papelera local");await until("4 visibles");
   assert.equal(await numPicked(),0);
   assert.equal(await run("window.__selected.size + window.__trashClicks"),0);
   await click("Papelera local");await until("DigUp · factura");
   assert.ok(await run('document.querySelector(".sf-reviews").textContent.includes("DigUp · factura · 2")'));
   const setBin=(selector,value)=>run('(()=>{const e=document.querySelector('+JSON.stringify(selector)+');e.value='+JSON.stringify(value)+';e.dispatchEvent(new Event("input",{bubbles:true}))})()');
   await setBin(".sc-bin-query","FÁCTURA");
   assert.equal(await run('document.querySelector(".sc-bin-tools .sf-trash").textContent'),"Eliminar 2");
   await click("Buscar con DigUp");await until("Hasta 40 por parecido");
   assert.equal(await run('document.querySelector(".sc-bin-tools .sf-trash").textContent'),"Eliminar 2");
   await setBin(".sc-bin-exclude","noexiste, factura");
   assert.equal(await run('document.querySelector(".sc-bin-tools .sf-trash").textContent'),"Eliminar 0");
   await setBin(".sc-bin-exclude","");
   await setBin(".sc-bin-query","noexiste");
   assert.ok(await run('document.querySelector(".sc-bin-tools .sf-trash").disabled'));
   assert.equal(await run('document.querySelectorAll(".sc-bin-grid article").length'),0);
   await click("Limpiar");
   await setBin(".sc-bin-extra input","2099-01-01");
   assert.equal(await run('document.querySelector(".sc-bin-tools .sf-trash").textContent'),"Eliminar 0");
   await click("Limpiar");await snap("papelera-busqueda");
   await run('document.querySelector(".sc-bin-grid .sf-cell").click()');
   await run('document.querySelectorAll(".sc-bin-grid .sf-cell")[1].dispatchEvent(new MouseEvent("click",{shiftKey:true,cancelable:true,bubbles:true}))');
   await until("Restaurar seleccionadas (2)");
   assert.ok(await run('document.querySelector(".sc-bin-tools .sf-trash").hidden'));
   await snap("restaurar-lote");
   await click("Cancelar");await click("Seleccionar todas");
   await click("Restaurar seleccionadas (2)");await until("Papelera local vacía");
   assert.equal(await run("window.__selected.size + window.__trashClicks"),0);
   await click("Volver al centro");await until("Vista general");
   await run('document.querySelector(".sf-input").value="factura"');await click("Explorar índice");await until("6 visibles");
   await run('document.querySelector(".sf-result:has(.sf-similar) .sf-pick:enabled").click()');await until("1 seleccionada");
   await run('document.querySelector(".sf-picked-similar").click()');await until("Fotos similares");await until("DigUp · Similitud visual");
   assert.ok(await run('!!document.querySelector(".sc-reference")'));
   await back();await until("6 visibles");
   console.log("DigUp grid select all, locks, reversible multi-select, Escape, local bin, similar and restore OK");
   await run('(()=>{const e=document.querySelector(".sf-digup input");e.value="";e.dispatchEvent(new Event("input"));})()');
   assert.equal(await run('document.querySelectorAll(".sf-grid a").length'),0);
   assert.equal(await run('document.querySelector(".sf-digup .sf-bar").hidden'),true);
   await run('document.querySelector(".sf-digup button.sf-brand").click()');await until("Vista general");
   console.log("Synthetic OCR, text lookup, scene and audio indexing OK");
 }
 recovery=true;
 await click("Sincronizar Google Fotos");await click("Completa");
 await until("1 sin miniatura");
 assert.match(await ui(),/4 fuera del índice activo/);
 assert.doesNotMatch(await ui(),/No se pudo leer Archivo/);
 assert.equal(await run('document.querySelector(".sc-metric strong").innerText'),"4");
 console.log("Missing thumbnails retained. Empty archive and direct trash links recognized.");
 console.log("Account backup, restore, protection and full reconciliation OK");
 await run('document.querySelector(".sf-input").value="un cuadrado azul"');await click("Explorar índice");await until("visibles");
 assert.ok((await run('document.querySelector(".sf-grid a").href')).endsWith("0001"));
 const beforeRules=await run('document.querySelectorAll(".sf-grid a").length');
 await run('document.querySelector(".sf-digup button.sf-brand").click()');await until("Vista general");
 await click("Exclusiones");await until("Guardar exclusiones");
 await run('document.querySelector(".db-match input").click()');await snap("exclusiones-activas");
 await click("Guardar exclusiones");await until("Exclusiones guardadas");await click("Volver al panel");await until("Vista general");
 await run('document.querySelector(".sf-input").value="un cuadrado azul"');await click("Explorar índice");await until("Fin de los resultados");
 assert.ok((await run('document.querySelectorAll(".sf-grid a").length'))<beforeRules);
 console.log("Persistent groups excluded from DigUp after saving");
 await run("document.querySelector(\".sf-digup .sf-extra\").open=true");await click("Vaciar índice");await until("Índice de esta cuenta vacío");
 console.log("Monthly index, pause/resume, global groups, SHA-256, protections, search and reset OK.");
}finally{
 await call("Browser.close").catch(()=>{}); clearTimeout(timeout);
 for (const stream of proc.stdio) stream?.destroy();
 await wait(500);fs.rmSync(td,{recursive:true,force:true});
}
