"""Filtered bulk restore against an offline, synthetic local bin."""
from pathlib import Path
import subprocess
import tempfile

ext = Path(__file__).resolve().parents[1] / "extension"
source = (ext / "content.js").read_text()
helpers = source[source.index("  function h(tag,"):source.index("  const brand =")]
listener = source[source.index("  if (hasChromeStorage) chrome.storage.onChanged.addListener"):source.index("  async function toggleLock")]
styles = (ext / "content.css").read_text() + (ext / "dashboard.css").read_text()
scripts = "\n".join((ext / (name+".js")).read_text() for name in
                    ["library","duplicates","cleanup","sync","insights","batch","filters","selection","studio","flow","center"])
html = '<!doctype html><meta charset="utf-8"><style>'+styles+'</style><div class="sf-root"></div><script>'+helpers+scripts+"""
const root=document.querySelector(".sf-root");
const rows=Array.from({length:101},(_,i)=>({id:"pic"+i,ocr:i>=90?"Carolina":"",date:"21 may 2021, 07:44",
  preview:"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'/%3E"}));
const ids=rows.slice(0,90).map(r=>r.id),decisions=Object.fromEntries(rows.map(r=>[r.id,"del"]));
SwipeLibrary.read=async()=>rows;
SwipeSync.load=async()=>({});
SwipeGroups.list=async()=>[["demo",{name:"Carolina",ids}]];
const sharedKey="swipefotos:v2:test:sharedFilters";
let stored={version:1,groups:[],reviews:[["keep","in"]],people:true};
window.chrome.storage={local:{get:async()=>({[sharedKey]:stored}),set:async obj=>{stored=obj[sharedKey]}}};
let attempts=0,preview=false;
const notify=SwipeCenter.show({h,btn,icon,headerWithHome:()=>null,
  page:()=>{const p=h("div",{class:"sf-summary"});root.append(p);return p;},
  valid:()=>true,scope:"test",initial:"bin",decisions,sizes:{},locked:new Set(),
  marked:{},info:{pic1:{review:"DigUp · Viaje"}},history:{},reasons:{},accountPath:"",fmtSize:String,
  save:async(draft,items)=>{
    if(++attempts===1)throw Error("Error de prueba");
    if(draft.size!==90||items.length!==90||ids.some(id=>draft.get(id)!==null))throw Error("Unexpected restore");
    for(const id of draft.keys())delete decisions[id];
  },previewBatch:()=>{preview=true;}});
const hasChromeStorage=true,scope="test",pruneBin=notify,current=()=>true,protectedKey=()=>"protected:";
const storageKey=name=>"swipefotos:v2:"+scope+":"+name,globalKey=()=>storageKey("global");
let changed,decisionRevision=0;
chrome.storage.onChanged={addListener:f=>changed=f};
""" + listener + """
const one=s=>root.querySelector(s),count=s=>root.querySelectorAll(s).length;
function check(ok,msg){if(!ok)throw Error(msg+" "+root.innerText.slice(0,90));}
const tick=()=>new Promise(r=>setTimeout(r,25));
function query(value){const q=one(".sc-bin-query");q.value=value;q.dispatchEvent(new Event("input"));}
(async()=>{
  await tick();check(one(".sc-bin-query"),"bin");
  one(".sf-conditions").open=true;
  one('[aria-label="Incluir solo a Carolina"]').click();
  const origin=one(".sf-reviews select");
  origin.value="src:DigUp · Viaje";origin.dispatchEvent(new Event("change"));
  check(count(".sf-result")===1&&one(".sf-trash").textContent==="Eliminar 1","group and review");
  one('[aria-label="Excluir a Carolina"]').click();
  check(!count(".sf-result")&&one(".sf-trash").disabled,"exclude group");
  one(".sc-bin-search .sf-quiet").click();one(".sf-conditions").open=false;
  await tick();
  check(stored.people&&stored.reviews[0]?.[0]==="keep"&&!stored.groups.length,"bin keeps incompatible filters");
  query(" cÁrolina ");
  check(count(".sf-result")===72,"first page");
  const cards=root.querySelectorAll(".sf-cell");
  Element.prototype.setPointerCapture=()=>{};
  const point=(event,i)=>{
    const r=cards[i].getBoundingClientRect();
    cards[i].dispatchEvent(new PointerEvent(event,{bubbles:true,pointerId:1,pointerType:"mouse",button:0,
      clientX:r.left+r.width/2,clientY:r.top+r.height/2}));
  };
  point("pointerdown",0);point("pointermove",1);point("pointerup",1);
  check(count(".sf-picked")===2&&one(".sf-trash").hidden,"drag");
  cards[5].dispatchEvent(new MouseEvent("click",{shiftKey:true,bubbles:true,cancelable:true}));
  check(count(".sf-picked")===6,"shift");
  query("");check(!count(".sf-picked")&&one(".sc-bin-restore").hidden,"reset");
  query("carolina");one(".sc-bin-tools .sf-ai").click();
  check(one(".sc-bin-restore").textContent.includes("(90)"),"filtered all");
  one(".sf-more").click();check(count(".sf-picked")===90,"second page");
  one(".sc-bin-restore").click();await tick();
  check(count(".sf-picked")===90&&root.innerText.includes("Error de prueba"),"failed write");
  one(".sc-bin-restore").click();await tick();
  check(count(".sf-result")===0&&Object.keys(decisions).length===11&&!preview,"restore");
  query("");check(count(".sf-result")===11&&attempts===2,"untouched");
  one(".sf-pick").click();
  const pre=SwipeLibrary.prefix(scope);
  changed({[pre+"pic90"]:{newValue:{unavailable:"missing"}},
    [SwipeLibrary.prefix("other")+"pic91"]:{newValue:{location:"trash"}}},"local");
  check(count(".sf-result")===11,"account and missing isolation");
  changed({[pre+"pic91"]:{newValue:{location:"trash"}},[pre+"pic92"]:{newValue:{unavailable:"trash"}}},"local");
  check(count(".sf-result")===9&&count(".sf-picked")===1,"cross-tab selection retained");
  notify(new Set(["pic90","pic91"]));
  check(count(".sf-result")===8&&count(".sf-picked")===0,"confirmed rows removed once");
  check(one(".sf-trash").textContent==="Eliminar 8"&&!preview,"filtered pending count");
  check(one('[data-stage="ready"] b').textContent==="8","ready tab");
  one('[data-stage="check"]').click();
  check(!count(".sf-result")&&one(".sf-trash").disabled,"empty bucket cannot move");
  one('[data-stage="ready"]').click();
  check(count(".sf-result")===8&&!preview,"ready only");
  // Only an important person already marked for deletion is eligible for the one-time opt-in.
  root.replaceChildren();
  rows[95].groupedTile=true;
  rows[96].changedMedia=true;
  SwipeGroups.important=async()=>[["demo",{name:"Carolina",ids:["pic94","pic95","pic96","pic97","pic98","pic99"]}]];
  let request;
  SwipeCenter.show({h,btn,icon,headerWithHome:()=>null,
    page:()=>{const p=h("div",{class:"sf-summary"});root.append(p);return p;},
    valid:()=>true,scope:"test",initial:"bin",decisions,sizes:{},locked:new Set(["pic97"]),
    tell:async()=>({rows:[]}),marked:{pic98:1},info:{},history:{},reasons:{},accountPath:"",fmtSize:String,
    previewBatch:(list,label,kind,options)=>{request={list:list.map(it=>it.id),options};}});
  await tick();
  one('[data-stage="safe"]').click();
  const opt=one(".sc-bin-opt input");
  check(opt&&!opt.checked&&one(".sf-trash").disabled,"important excluded by default");
  opt.click();check(one(".sf-trash").textContent==="Eliminar 2","two eligible exceptions");
  one(".sf-trash").click();
  check(request.list.sort().join()==="pic94,pic99"&&!opt.checked&&one(".sf-trash").disabled,"one queue only");
  check(request.options.approvals[0][1].join()==="pic94,pic99","exact ids");
  one('[data-stage="all"]').click();opt.click();query("cafe");
  check(!opt.checked&&one(".sf-trash").disabled,"reset on filters");
  query("");one(".sf-trash").click();
  check(request.list.every(id=>!["pic94","pic95","pic96","pic97","pic98","pic99"].includes(id)),"no accidental expansion");
  root.replaceChildren();let guided;
  for(const i of [93,94,95,96,98,99])Object.assign(rows[i],{groupedTile:true,tileLabelChecked:true});
  SwipeGroups.important=async()=>[["demo",{name:"Carolina",ids:["pic94"]}]];
  SwipeCenter.show({h,btn,icon,headerWithHome:()=>null,
    page:()=>{const p=h("div",{class:"sf-summary"});root.append(p);return p;},
    valid:()=>true,scope:"test",initial:"bin",decisions,sizes:{},locked:new Set(["pic97"]),
    tell:async(action,msg)=>{if(action==="batch")guided=msg;return {rows:[],created:1}},
    marked:{pic98:1},info:{},history:{},reasons:{},accountPath:"",fmtSize:String});
  await tick();one('[data-stage="check"]').click();
  check(count(".sc-single-trash")===3&&one(".sc-bin-guided").textContent.includes("(3)"),"eligible individual controls");
  one(".sc-single-trash").click();await tick();
  check(guided.individual&&!guided.automatic&&guided.ids.length===1&&!guided.queue,"single photo");
  one(".sc-bin-guided").click();await tick();
  check([guided,...guided.queue].map(i=>i.ids[0]).sort().join()==="pic93,pic95,pic99","exclude important, changed and marked");
  one(".sc-single-trash").closest("article").querySelector(".sf-pick").click();
  check(one(".sc-bin-guided").textContent.includes("(1)"),"guided respects selection");
  document.title="PASSED";
})().catch(e=>document.title=e.message);
</script>"""
with tempfile.TemporaryDirectory() as tmp:
    page = Path(tmp) / "bin.html"
    page.write_text(html)
    for width in (390,1280):
        r = subprocess.run(["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "--headless",
            "--no-first-run", "--disable-extensions", "--disable-background-networking", "--disable-sync",
            "--user-data-dir="+tmp+"/chrome", "--virtual-time-budget=3000", f"--window-size={width},840",
            "--dump-dom", page.as_uri()], capture_output=True, text=True, timeout=35)
        assert "<title>PASSED</title>" in r.stdout, r.stdout.split("<title>")[-1][:170]
        print("Bin drag, shift, exact group, pagination, retry and filtered restore OK",width)
