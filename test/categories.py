"""Offline tests for inclusion, exclusion, selection scope and category review."""
from pathlib import Path
import subprocess
import tempfile

ext = Path(__file__).resolve().parents[1] / "extension"
source = (ext / "content.js").read_text()
helpers = source[source.index("  function h(tag,"):source.index("  const brand =")]
styles = (ext / "content.css").read_text() + (ext / "dashboard.css").read_text()
scripts = "\n".join((ext / (name+".js")).read_text() for name in
                    ["library","sync","insights","batch","filters","selection","studio","flow","center"])
html = '<!doctype html><meta charset="utf-8"><style>'+styles+'</style><div class="sf-root"></div><script>'+helpers+scripts+"""
const root=document.querySelector(".sf-root");
const rows=Array.from({length:120},(_,i)=>({id:"pic"+i,ocr:i<60?"café":i===61?"Carolina":"sol",date:i<60?"21 may 2021, 07:44":"23 may 2021, 07:44",
  preview:"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'/%3E",
  category:"screenshot",fp:{digest:"group"+Math.floor(i/3),bands:[1,1,1,1,1,1,1,1],contrast:0,sharp:1,bright:100}}));
SwipeLibrary.read=async()=>rows;
SwipeSync.load=async()=>({});
SwipeGroups.list=async()=>[["one",{name:"Carolina",ids:["pic0","pic3","pic4","pic8"]}],["two",{name:"Playa",ids:["pic3","pic4","pic10"]}]];
window.chrome.storage={local:{get:async()=>({}),set:async()=>{}}};
const one=s=>root.querySelector(s),count=s=>root.querySelectorAll(s).length;
function check(ok,msg){if(!ok)throw Error(msg+" "+root.innerText.slice(0,90));}
const tick=()=>new Promise(r=>setTimeout(r,25));
const fill=(selector,value)=>{const el=one(selector);el.value=value;el.dispatchEvent(new Event("input"))};
let swipe=[],marked=[],closed=false,returnFromSwipe,decisions;
const open=async (initial,scope="test")=>{
  root.replaceChildren();decisions={pic8:"keep"};
  SwipeCenter.show({h,btn,icon,headerWithHome:(a,b,c)=>h("div",{class:"sf-header"},c),
    page:()=>{const p=h("div",{class:"sf-summary"});root.append(p);return p;},
    valid:()=>true,scope,initial,decisions,sizes:{},locked:new Set(),
    marked:{},info:{pic3:{review:"DigUp · Viaje"}},history:{},reasons:{},accountPath:"",fmtSize:String,
    save:async draft=>{marked=Array.from(draft.keys());throw Error("Retener borrador");},
    swipe:(rs,title,back)=>{swipe=rs.map(i=>i.id);returnFromSwipe=back;},close:()=>closed=true});
  for(let i=0;i<12&&!one(".sc-query");i++)await tick();
  check(one(".sc-query"),initial);
};
(async()=>{
  for(const key of ["all","screenshot","old","low","events","dup","burst"]){
    await open(key);fill(".sc-query","cArólina");check(count(".sc-photo")===4,key+" group");
    fill(".sc-omit","viaje, perro");check(count(".sc-photo")===3,key+" exclude");
    fill(".sc-omit","Carolina");check(!count(".sc-photo")&&one(".sc-empty"),key+" empty");
    one(".sc-category-search .sf-quiet").click();check(count(".sc-photo")>0,key+" clear");
    check(one(".sf-summary").scrollWidth<=one(".sf-summary").clientWidth,key+" width");
  }
  await open("all");
  one(".sf-conditions").open=true;
  one('[aria-label="Incluir solo a Carolina"]').click();
  one('[aria-label="Excluir a Playa"]').click();
  check(count(".sf-result")===2&&one(".sf-face-card[data-mode=in]")&&one(".sf-face-card[data-mode=out]"),"groups");
  const review=(i,v)=>{const el=root.querySelectorAll(".sf-reviews select")[i];el.value=v;el.dispatchEvent(new Event("change"));};
  review(1,"keep");
  check(count(".sf-result")===1&&one(".sf-result").dataset.id==="pic0","exclude previous");
  one(".sf-tag-rule").click();
  one('[aria-label="Incluir solo a Playa"]').click();
  review(0,"src:DigUp · Viaje");
  check(count(".sf-result")===1&&one(".sf-result").dataset.id==="pic3","both groups and origin");
  check(one(".sf-summary").scrollWidth<=one(".sf-summary").clientWidth,"filter width");
  one(".sf-tag-rule").click();
  one(".sf-pick").click();
  root.querySelectorAll(".sf-cell")[1].dispatchEvent(new MouseEvent("click",{shiftKey:true}));
  check(count(".sf-picked")===2,"range");
  one('[aria-label="Marcar para papelera local"]').click();
  check(count(".sf-st-del")===2,"draft");
  review(1,"src:DigUp · Viaje");
  one(".sc-toolbar .sf-primary:not(.sf-glyph)").click();await tick();
  check(!marked.length&&root.innerText.includes("fuera del filtro"),"hidden draft");
  one(".sf-tag-rule").click();
  one(".sc-toolbar .sf-primary:not(.sf-glyph)").click();await tick();
  check(marked.join()==="pic3,pic4","filtered draft");
  await open("all");
  fill(".sf-columns","6");check(one(".sc-review-content").style.getPropertyValue("--sf-columns")==="6","columns");
  one(".sf-order").value="new";one(".sf-order").dispatchEvent(new Event("change"));
  check(one(".sf-result").dataset.id==="pic60","date order");
  one('[aria-label="Seleccionar todas"]').click();one(".sf-more").click();
  check(count(".sf-picked")===96&&one(".sc-match-count").textContent.startsWith("120"),"across pages");
  fill(".sc-query","cafe");check(!count(".sf-picked"),"query resets selection");
  await open("screenshot");check(count(".sc-photo")===48,"first");
  one(".sf-more").click();check(count(".sc-photo")===96,"second");
  fill(".sc-query","cafe");fill(".sc-omit","Carolina");
  one('.sc-toolbar [aria-label^="Revisar con swipe"]').click();
  check(swipe.length===56&&!swipe.includes("pic3")&&!swipe.includes("pic61"),"swipe subset");
  decisions[swipe[0]]="del";
  returnFromSwipe();
  check(one(".sc-query").value==="cafe"&&one(".sc-omit").value==="Carolina"&&
    one(".sc-match-count").textContent.startsWith("55 de 119")&&!one('[data-id="'+swipe[0]+'"]'),"back from swipe");
  fill("input[type=date]","2021-05-22");check(!count(".sc-photo"),"date");
  one(".sc-close").click();check(closed,"close");
  await open("dup");fill(".sc-query","Carolina");
  one(".sc-bulk .sf-ai").click();one(".sc-toolbar .sf-primary").click();await tick();
  check(marked.sort().join()==="pic3,pic4","no hidden IDs or singles");
  const db={};
  let fail=false;
  chrome.storage.local={
    get:async k=>Array.isArray(k)?{}:{[k]:db[k]},
    set:async data=>{await tick();if(fail)throw Error("test write");Object.assign(db,data);}
  };
  await open("all","first");
  one('[aria-label="Incluir solo a Carolina"]').click();
  one('[aria-label="Excluir a Playa"]').click();
  review(1,"keep");
  fill(".sc-omit","txt");fill(".sc-omit","text");
  fill("input[type=date]","2021-05-19");fill(".sc-query","unique private query");
  await open("low","first");
  check(count(".sf-result")===1&&one(".sf-result").dataset.id==="pic0","shared after queued writes");
  check(one(".sc-omit").value==="text"&&one("input[type=date]").value==="2021-05-19","criteria");
  check(!one(".sc-query").value&&!JSON.stringify(db).includes("unique private query")&&!JSON.stringify(db).includes("pic0"),"no search or photos");
  one(".sf-filter-pause").click();check(count(".sf-result")===48,"pause");
  fill(".sc-omit","café");one(".sf-filter-pause").click();
  check(count(".sf-result")===1&&one(".sc-omit").value==="text","resume");
  await open("all","second");check(!one(".sc-omit").value&&count(".sf-result")===48,"account");
  const list=SwipeGroups.list;
  SwipeGroups.list=async()=>[];
  await open("screenshot","first");
  check(!!one(".sc-empty")&&one(".sf-filter-message").textContent.includes("Falta un grupo"),"missing group");
  SwipeGroups.list=list;
  await open("screenshot","first");
  one(".sc-category-search .sf-quiet").click();
  await open("low","first");
  check(count(".sf-result")===48&&one(".sf-shared").hidden,"clear all");
  fill(".sc-omit","café");
  one('[aria-label="Excluir a Playa"]').click();
  one(".sf-profiles").open=true;
  one(".sf-conditions").open=true;
  one(".sf-profiles input").value="Familia";
  one(".sf-profiles .sf-ai").click();await tick();await tick();
  check(one(".sf-profiles select").value==="Familia","profile saved");
  check(one(".sf-summary").scrollWidth<=one(".sf-summary").clientWidth,"profile width");
  one(".sc-category-search .sf-quiet").click();
  await open("all","first");
  const profile=one(".sf-profiles select");profile.value="Familia";profile.dispatchEvent(new Event("change"));
  check(one(".sc-omit").value==="café"&&one(".sf-face-card[data-mode=out]"),"profile applied");
  await open("all","second");check(one(".sf-profiles select").length===1,"private profile");
  await open("all","first");one(".sc-category-search .sf-quiet").click();
  one(".sf-cell").click();
  check(!one(".sf-picked-similar").hidden,"toolbar similar");
  one(".sf-picked-similar").click();await tick();await tick();await tick();
  check(count(".sc-photo")===2&&one(".sc-reference")&&!one('[data-id="pic0"]'),"similar from selection");
  await open("all","first");
  one(".sc-card-info .sf-ai").click();await tick();await tick();await tick();
  check(count(".sc-photo")===2&&one(".sc-reference")&&!one('[data-id="pic0"]'),"similar");
  await open("all","first");
  check(one(".sc-card-info .sf-ai"),"photo actions available");
  let released=false;
  window.SwipeDigUp={connect:()=>({
    call:async(op,{id})=>{check(op==="similar"&&id==="pic0","lookup");return {indexed:true,ids:["pic0","pic11","pic8","pic12","pic13"]}},
    close:()=>{released=true}
  })};
  SwipeGroups.important=async()=>[["important",{ids:["pic8"]}]];
  decisions.pic12="del";
  rows[13].changedMedia=true;
  one(".sc-card-info .sf-ai").click();await tick();await tick();await tick();
  check(released&&one(".sc-reference").textContent.includes("DigUp · Similitud visual"),"visual lookup");
  check(count(".sc-photo")===3&&one('[data-id="pic11"]')&&!one('[data-id="pic8"]')&&
    !one('[data-id="pic12"]')&&!one('[data-id="pic13"]'),"visual match and exact copies only");
  delete rows[13].changedMedia;
  SwipeGroups.important=async()=>[];
  await open("all","first");
  fail=true;fill(".sc-omit","error");await tick();await tick();
  check(one(".sf-filter-message").textContent.includes("no pudo guardar"),"failed write");
  // Chrome virtual time can skip animation frames. Drive the same paint callbacks deterministically.
  window.requestAnimationFrame=callback=>setTimeout(callback,5);
  for(let i=120;i<2120;i++)rows.push({...rows[0],id:"pic"+i,fp:null});
  await open("all","large");await tick();await tick();
  const shell=one(".sf-summary"), firstItem=one(".sf-result");
  check(count(".sf-result")<150&&firstItem.dataset.position==="0","virtual start");
  firstItem.querySelector(".sf-pick").click();
  shell.scrollTop=shell.scrollHeight;shell.dispatchEvent(new Event("scroll"));await tick();await tick();
  check(count(".sf-result")<150&&one('[data-id="pic2119"]'),"virtual end "+shell.scrollTop+" "+one(".sf-result")?.dataset.position);
  one('[data-id="pic2119"] .sf-cell').dispatchEvent(new MouseEvent("click",{shiftKey:true}));
  check(one(".sc-match-count").textContent.replace(/[^0-9]/g,"").startsWith("2120"),"virtual range");
  shell.scrollTop=0;shell.dispatchEvent(new Event("scroll"));await tick();await tick();
  check(one('[data-id="pic0"].sf-picked'),"restored selection");
  document.title="PASSED";
})().catch(e=>document.title=e.message);
</script>"""
with tempfile.TemporaryDirectory() as tmp:
    page = Path(tmp) / "categories.html"
    page.write_text(html)
    for width in (390,1280):
        r = subprocess.run(["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "--headless",
            "--no-first-run", "--disable-extensions", "--disable-background-networking", "--disable-sync",
            "--user-data-dir="+tmp+"/chrome", "--virtual-time-budget=4000", f"--window-size={width},840",
            "--dump-dom", page.as_uri()], capture_output=True, text=True, timeout=35)
        assert "<title>PASSED</title>" in r.stdout, r.stdout.split("<title>")[-1][:170]
        print("Category queries, dates, groups, exclusions, swipe and bulk scope OK",width)
