"""Exercise the suggestion toolbar using an isolated, offline Chrome page."""
from pathlib import Path
import subprocess
import tempfile

ext = Path(__file__).resolve().parents[1] / "extension"
source = (ext / "content.js").read_text()
helpers = source[source.index("  function h(tag,"):source.index("  const brand =")]
styles = (ext / "content.css").read_text() + (ext / "dashboard.css").read_text()
scripts = "\n".join((ext / (name+".js")).read_text() for name in
                    ["library","sync","insights","filters","selection","studio","flow"])
html = '<!doctype html><meta charset="utf-8"><style>'+styles+'</style><div class="sf-root"><div class="sf-center sf-summary"></div></div><script>'+helpers+scripts+"""
const screen=document.querySelector(".sf-center"),one=s=>screen.querySelector(s),count=s=>screen.querySelectorAll(s).length;
const rows=Array.from({length:16045},(_,i)=>({id:"id"+i,day:i,bytes:1024,ocr:i<10?"café":"viaje",date:"22 jul 2025",category:"screenshot",
 preview:"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 160 120'%3E%3Crect width='160' height='120' fill='%23adc7ec'/%3E%3Ccircle cx='106' cy='34' r='18' fill='%23fff4ba'/%3E%3Cpath d='M0 110L48 42L90 86L120 64L160 105V120H0Z' fill='%235884b2'/%3E%3C/svg%3E"}));
SwipeGroups.list=async()=>[];
SwipeGroups.important=async()=>[["person",{ids:["id0"]}]];
const store={};
window.chrome.storage={local:{get:async k=>({[k]:store[k]}),set:async patch=>Object.assign(store,patch)}};
window.requestAnimationFrame=cb=>setTimeout(cb,5);
window.cancelAnimationFrame=id=>clearTimeout(id);
const tick=()=>new Promise(r=>setTimeout(r,200));
const check=(ok,msg)=>{if(!ok)throw Error(msg+" "+one(".st-status")?.textContent)};
let returnFromSwipe,sync=false,swipe=[],saved=[],allow=false;
window.confirm=()=>allow;
const ctx={h,btn,icon,scope:"fake",info:{},marked:{},locked:new Set(["id1"]),decisions:{},
  fmtSize:n=>n>=1048576?(n/1048576).toFixed(1)+" MB":Math.round(n/1024)+" KB",syncOptions:v=>sync=v,
  swipe:(items,label,back)=>{swipe=items;returnFromSwipe=back;},
  save:async(edits,items)=>{saved=items.map(it=>it.id);for(const [id,v] of edits)ctx.decisions[id]=v;}};
const ui={screen,head:t=>h("h2",{},t),live:()=>true,note:(t,c)=>h("p",{class:c||"sc-note"},t),
  row:(...kids)=>h("div",{class:"sf-row"},...kids),inventory:rows,categories:{},groups:[],
  search:h("div",{},h("input")),smart:{pool:rows,why:new Map(),signals:new Map(),memoriesById:new Map()}};
const studio=SwipeStudio.controls(ctx,ui,{});
(async()=>{
  rows[2].fp={digest:"match"};
  let ref,similarIds;
  ui.showSimilar=(it,back,eligible)=>{ref=it;similarIds=eligible.map(x=>x.id)};
  await studio.open();await tick();
  rows[2].faceQuality={version:1,digest:"match",count:1,measured:1,sharp:29,open:0,closed:1};
  ui.smart.signals.set("id3",{resembles:true,confidence:"Media",reasons:[]});
  for(const [name,id] of [["Ojos cerrados","id2"],["Como las que borré","id3"]]){
    [...screen.querySelectorAll(".st-presets button")].find(b=>b.textContent===name).click();
    await tick();
    check(count(".st-card")===1&&one(".st-card").dataset.id===id,name);
  }
  ui.smart.signals.clear();delete rows[2].faceQuality;
  await studio.open();await tick();
  one(".st-preview img").click();
  check(!one(".sf-picked-similar").hidden&&!one(".sf-picked-similar").disabled,"similar search is visible");
  one(".sf-picked-similar").click();
  check(ref===rows[2]&&!similarIds.includes("id1")&&!similarIds.includes("id0"),"protected and important stay out");
  one(".st-preview img").click();
  check(!count(".sf-picked")&&one(".sf-picked-similar").hidden,"deselect by click");
  check(count(".st-card")===16&&one(".st-status").textContent.includes("16.043"),"protected");
  check(!one(".st-more").hidden&&!one(".sf-more").hidden,"more");
  check(screen.scrollWidth<=screen.clientWidth,"oversized");
  const click=s=>one(s).click();
  const photo=".st-mode:first-child",details=".st-mode:nth-child(2)";
  const field=k=>'.st-options input[value="'+k+'"]';
  check(one(".st-photos")&&!one(".st-card").textContent.trim()&&!one(".st-card .sf-btn"),"photo-only default");
  click(".sf-pick");click(details);
  check(!one(".st-options").hidden&&one(".st-card b")&&!one(".st-card small")&&count(".sf-picked")===1,"custom controls preserve selection");
  click(field("date"));click(field("size"));click(field("review"));click(field("ai"));
  check(one(".st-card").textContent.includes("22 jul")&&one(".st-card").textContent.includes("1 KB")&&count(".st-card .sf-btn")===32,"opt-in fields "+one(".st-card").textContent+" "+count(".st-card .sf-btn"));
  click(".st-options .sf-quiet");check(one(".st-options").hidden,"hide preferences");
  await studio.open();check(!one(".st-photos")&&one(field("date")).checked&&count(".st-card .sf-btn")===32,"saved details");
  click(photo);await studio.open();
  check(one(".st-photos")&&one(field("size")).checked&&!one(".st-card .sf-btn"),"saved clean mode");
  click('[aria-label="Sincronizar Google Fotos"]');check(sync,"sync");
  const order=one('[aria-label="Orden inteligente"]');
  order.value="new";order.dispatchEvent(new Event("change"));
  check(one(".st-card").dataset.id==="id16044","sort");
  const size=one(".sf-columns");size.value="4";size.dispatchEvent(new Event("input"));
  check(one(".st-grid").style.getPropertyValue("--sf-columns")==="4","density");
  click(".st-more");check(count(".st-card")===40,"top");
  click(".sf-pick");
  one(".st-card:nth-child(5) .st-preview").dispatchEvent(new MouseEvent("click",{shiftKey:true}));
  check(count(".sf-picked")===5&&order.disabled,"range");
  click('[aria-label="Revisar con swipe"]');check(swipe.length===5,"swipe");
  click('[aria-label="Seleccionar todas las visibles"]');check(count(".sf-picked")===40,"all visible");
  click(".sf-more");check(count(".st-card")===64&&count(".sf-picked")===40,"no implicit selection");
  click(".sf-clear-selection");check(!count(".sf-picked"),"cancel");
  click(".sf-pick");click(".sf-trash");check(!saved.length,"confirm");
  allow=true;click(".sf-trash");await tick();
  check(saved.length===1&&saved[0]==="id16044"&&!one('[data-id="id16044"]'),"local save");
  click(".sf-pick");
  const q=one(".st-search input");q.value="café";q.dispatchEvent(new Event("input"));
  check(!count(".sf-picked")&&one(".sf-trash").hidden&&one(".st-more").hidden,"invalidate");
  await tick();check(count(".st-card")===8&&one(".sf-more").hidden&&one(".st-more").hidden,"end");
  await studio.open();
  const bottom=async()=>{screen.scrollTop=screen.scrollHeight;screen.dispatchEvent(new Event("scroll"));await new Promise(r=>setTimeout(r,48));};
  click(".sf-pick");await bottom();
  check(count(".st-card")===40&&count(".sf-picked")===1,"autoload without extending selection");
  for(let i=0;i<17;i++)await bottom();
  check(count(".st-card")<180&&Number(one(".st-card").dataset.position)>290,"windowed feed "+count(".st-card")+" "+one(".st-card").dataset.position);
  check(screen.scrollTop>10000,"continuous scroll");
  screen.scrollTop=0;screen.dispatchEvent(new Event("scroll"));await tick();
  check(one(".st-card").dataset.position==="0"&&count(".sf-picked")===1,"windowed pick");
  click(".sf-clear-selection");
  click(details);await tick();await bottom();
  check(count(".st-card")>450&&count(".st-card small")>450,"autoload with details");
  click(photo);await tick();
  check(count(".st-card")<180&&Number(one(".st-card").dataset.position)>290,"mode anchor "+one(".st-card").dataset.position);
  const search=one(".st-search input");search.value="café";search.dispatchEvent(new Event("input"));await tick();
  check(count(".st-card")===8&&one(".sf-more").hidden&&screen.scrollTop<5000,"reset after long scroll");
  await studio.fiveMinutes();await tick();
  check(count(".st-card")===300&&!count(".sf-picked")&&one(".sf-more").hidden&&one(".st-clock").textContent,"timed session");
  check(!one('[data-id="id0"]')&&!one('[data-id="id1"]')&&screen.scrollWidth<=screen.clientWidth,"protected and responsive");
  const timedQuery=one(".st-search input");
  timedQuery.value="café";timedQuery.dispatchEvent(new Event("input"));await tick();
  check(count(".st-card")===8&&one(".st-session").textContent.includes("0 de 8"),"short session");
  click('[aria-label="Limpiar búsqueda"]');await tick();
  check(count(".st-card")===300,"preserve cap after clearing filters");
  click('[aria-label="Revisar con swipe"]');
  check(swipe.length===300,"full deck");
  const first=swipe[0].id;
  ctx.decisions[first]="keep";ctx.decisions[swipe[1].id]="del";
  returnFromSwipe();await tick();
  check(count(".st-card")===298&&one(".st-session").textContent.includes("2 de 300 revisadas · 1 en papelera local"),"progress after swipe");
  const now=Date.now;
  Date.now=()=>now()+301000;
  await new Promise(r=>setTimeout(r,1100));
  check(one(".st-clock").textContent==="Tiempo cumplido"&&count(".st-card")===298&&saved.length===1,"timer is advisory");
  click('[aria-label="Seleccionar todas las visibles"]');check(count(".sf-picked")===298,"pick remaining");
  click(".sf-trash");await tick();
  check(saved.length===298&&count(".st-card")===0&&one(".st-session-end")&&one(".st-session").textContent.includes("299 en papelera local"),"finish");
  click(".st-session-end button");await tick();
  check(count(".st-card")===300&&!one('[data-id="'+first+'"]')&&!count(".sf-picked")&&one(".st-clock").textContent==="5:00","next session");
  Date.now=now;
  document.title="PASSED";
})().catch(e=>document.title=e.message);
</script>"""
with tempfile.TemporaryDirectory() as tmp:
    page = Path(tmp) / "suggestions.html"
    page.write_text(html)
    for width in (390,1280):
        r = subprocess.run(["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "--headless",
            "--no-first-run", "--disable-extensions", "--disable-background-networking", "--disable-sync",
            "--user-data-dir="+tmp+"/chrome", "--virtual-time-budget=12000", f"--window-size={width},840",
            "--dump-dom", page.as_uri()], capture_output=True, text=True, timeout=35)
        assert "<title>PASSED</title>" in r.stdout, r.stdout.split("<title>")[-1][:230]
        print("Suggestions toolbar, pagination, selection and local bin OK",width)
