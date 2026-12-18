"""Exercise the DigUp grid in an offline, disposable browser profile."""
from pathlib import Path
import subprocess
import tempfile

ext = Path(__file__).resolve().parents[1] / "extension"
source = (ext / "content.js").read_text()
helpers = source[source.index("  function h(tag,"):source.index("  const brand =")]
styles = (ext / "content.css").read_text() + (ext / "dashboard.css").read_text()
html = '<!doctype html><meta charset="utf-8"><style>'+styles+'</style><div class="sf-root"></div><script>'+helpers+(ext / "filters.js").read_text()+(ext / "selection.js").read_text()+(ext / "digup.js").read_text()+"""
const rows=Array.from({length:510},(_,i)=>({id:"id"+i,date:"21 may 2021, 07:44",preview:"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='100' height='100'%3E%3Crect width='100' height='100' fill='steelblue'/%3E%3C/svg%3E"}));
const SwipeInsights={exclusions:async()=>({matches:()=>false}),key:()=>"cols",plain:s=>String(s||"").toLowerCase(),stamp:d=>Number(d)||null},SwipeLibrary={read:async()=>rows,duplicates:()=>[]};
rows.forEach((it,i)=>it.date=String(i+1));let cols=0,handler;
window.chrome.storage={local:{getKeys:async()=>[],get:async()=>({}),set:async patch=>{cols=patch.cols}}};
window.chrome.runtime={connect:()=>({onDisconnect:{addListener(){}},onMessage:{addListener(f){handler=f}},
  postMessage({op,offset=0}){queueMicrotask(()=>handler({ok:true,model:"Prueba",count:510,
  ids:rows.slice(offset,offset+120).map(r=>r.id),more:offset+120<rows.length}));}})};
const root=document.querySelector(".sf-root"),decided=new Map([["id1","keep"]]),sent=[];
let accept=false,reject=true;
window.confirm=()=>accept;
SwipeDigUp.open({h,btn,icon,items:[],page:(...kids)=>{const p=h("div",{class:"sf-summary"},kids);root.append(p);return p;},
  info:{id1:{review:"DigUp · Lago"},id9:{review:"DigUp · Lago"}},decision:id=>decided.get(id),valid:()=>true,scope:"test",canSelect:id=>id!=="id0",
  headerBar:()=>null,accountPath:"",initialQuery:"azul",
  sendLocal:async list=>{
    if(reject)throw Error("Guardado fallido");
    for(const it of list){sent.push(it.id);decided.set(it.id,"del");}
  }});
const one=s=>root.querySelector(s),count=s=>root.querySelectorAll(s).length;
const click=t=>[...root.querySelectorAll("button")].find(b=>!b.hidden&&(b.getAttribute('aria-label')||b.innerText)===t).click();
let n=0;
function check(ok){n++;if(!ok)throw Error("step "+n);}
const tick=()=>new Promise(r=>setTimeout(r,30));
(async()=>{
  await tick();check(count(".sf-pick")===40);
  one(".sf-conditions").open=true;
  const rule=(i,v)=>{const el=root.querySelectorAll(".sf-reviews select")[i];el.value=v;el.dispatchEvent(new Event("change"));};
  rule(0,"src:DigUp · Lago");rule(1,"keep");click("Aplicar filtros");await tick();
  check(count(".sf-result")===1&&one(".sf-cell").href.endsWith("/id9"));
  click("Limpiar filtros");click("Aplicar filtros");await tick();one(".sf-conditions").open=false;
  check(count(".sf-result")===40);
  check(one(".sf-grid").nextElementSibling.querySelector(".sf-more").textContent==="Mostrar más");
  check(!one(".sf-results-tools .sf-more"));
  check(count(".sf-results-tools .sf-glyph:not([hidden]) svg")===4);
  check(one(".sf-results-tools [aria-label='Seleccionar todas']").title.includes("39"));
  check(one(".sf-menu select").getBoundingClientRect().width>=36);
  const shift=(i,selector=".sf-cell")=>root.querySelectorAll(".sf-result "+selector)[i].dispatchEvent(new MouseEvent("click",{shiftKey:true,cancelable:true,bubbles:true}));
  const change=(s,x)=>{one(s).value=x;one(s).dispatchEvent(new Event("change"))};
  check(one(".sf-columns").value==="5");
  const bottom=one(".sf-more"),bounds=()=>bottom.getBoundingClientRect();
  check(bounds().top>=one(".sf-grid").getBoundingClientRect().bottom);
  bottom.scrollIntoView({block:"center"});
  check(bounds().height>0&&bounds().bottom<=innerHeight);
  change(".sf-columns","7");check(cols===7);
  const width=innerWidth;
  if(width>1000)check(getComputedStyle(one(".sf-grid")).gridTemplateColumns.split(" ").length===7);
  shift(2);shift(18,".sf-pick");check(count(".sf-picked")===17);
  shift(0);check(count(".sf-picked")===17);
  root.querySelectorAll(".sf-pick")[7].click();shift(15);check(count(".sf-picked")===8);
  click("Cancelar");shift(38);check(count(".sf-picked")===1);
  change(".sf-order","new");check(one(".sf-cell").href.endsWith("/id39"));
  shift(4);check(count(".sf-picked")===4);
  change(".sf-order","old");check(one(".sf-cell").href.endsWith("/id0"));
  change(".sf-order","rank");click("Cancelar");
  click("Seleccionar todas");check(count(".sf-picked")===39);
  const tools=one(".sf-results-tools");
  check(tools.scrollWidth<=tools.clientWidth);
  click("Mostrar más");await tick();
  check(count(".sf-pick")===160&&count(".sf-picked")===39);
  click("Cancelar");root.querySelectorAll(".sf-pick")[1].click();shift(150);
  check(count(".sf-picked")===150);
  click("Cancelar");root.querySelectorAll(".sf-pick")[1].click();shift(39);
  one(".sf-picked .sf-cell").click();check(count(".sf-picked")===38);
  click("Seleccionar todas");check(count(".sf-picked")===159);
  one(".sf-send-picked").click();await tick();
  check(sent.length===0&&count(".sf-picked")===159);
  accept=true;one(".sf-send-picked").click();await tick();
  check(root.innerText.includes("Guardado fallido")&&count(".sf-picked")===159);
  reject=false;one(".sf-send-picked").click();await tick();
  check(sent.length===159&&new Set(sent).size===159&&!sent.includes("id0"));
  check(count(".sf-pick")===1&&count(".sf-picked")===0);
  check(root.innerText.includes("Límite de 160 alcanzado"));
  click("Mostrar más · Ampliar a 500");await tick();
  check(count(".sf-pick")===121&&count(".sf-picked")===0);
  click("Mostrar más");await tick();click("Mostrar más");await tick();
  check(count(".sf-pick")===341&&root.innerText.includes("Límite de 500 alcanzado"));
  click("Mostrar más · Quitar límite");await tick();
  check(count(".sf-pick")===351&&!root.innerText.includes("Mostrar más")&&root.innerText.includes("Fin de los resultados"));
  one(".sf-pick:enabled").click();one(".sf-digup input").dispatchEvent(new Event("input"));
  check(count(".sf-pick")===0&&count(".sf-send-picked")===0);
  document.title="PASSED";
})().catch(e=>document.title=e.message);
</script>"""
with tempfile.TemporaryDirectory() as tmp:
    page = Path(tmp) / "grid.html"
    page.write_text(html)
    for width in (390, 1280):
        r = subprocess.run(["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "--headless",
            "--no-first-run", "--disable-extensions", "--disable-background-networking", "--disable-sync",
            "--user-data-dir="+tmp+"/chrome", "--virtual-time-budget=3000", f"--window-size={width},840",
            "--dump-dom", page.as_uri()], capture_output=True, text=True, timeout=35)
        assert "<title>PASSED</title>" in r.stdout, r.stdout.split("<title>")[-1][:170]
        print("Selection, pagination, locks, failed write, confirmation and query reset OK", width)
