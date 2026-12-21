"""Offline tests for inclusion, exclusion, selection scope and category review."""
from pathlib import Path
import subprocess
import tempfile

ext = Path(__file__).resolve().parents[1] / "extension"
source = (ext / "content.js").read_text()
helpers = source[source.index("  function h(tag,"):source.index("  const brand =")]
last_copy = source[source.index("  function confirmLastCopy("):source.index("  async function undo()")]
styles = (ext / "content.css").read_text() + (ext / "dashboard.css").read_text()
scripts = "\n".join((ext / (name+".js")).read_text() for name in
                    ["library","duplicates","cleanup","sync","insights","batch","filters","selection","studio","flow","media","center"])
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
let swipe=[],marked=[],closed=false,returnFromSwipe,decisions,attempts=0,lastDraft;
const open=async (initial,scope="test",extra={})=>{
  root.replaceChildren();decisions={pic8:"keep"};
  SwipeCenter.show({h,btn,icon,...extra,headerWithHome:(a,b,c)=>h("div",{class:"sf-header"},c),
    page:()=>{const p=h("div",{class:"sf-summary"});root.append(p);return p;},
    valid:()=>true,scope,initial,decisions,sizes:{},locked:extra.locked||new Set(),
    marked:{},info:{pic3:{review:"DigUp · Viaje"}},history:{},reasons:{},accountPath:"",fmtSize:String,
    save:async draft=>{attempts++;lastDraft=new Map(draft);marked=Array.from(draft.keys());throw Error("Retener borrador");},
    swipe:(rs,title,back)=>{swipe=rs.map(i=>i.id);returnFromSwipe=back;},close:()=>closed=true});
  for(let i=0;i<12&&!one(".sc-query");i++)await tick();
  check(one(".sc-query"),initial);
};
(async()=>{
  for(const key of ["all","screenshot","old","low","events","dup","burst"]){
    await open(key);fill(".sc-query","cArólina");check(count(".sc-photo")===(key==="dup"?2:4),key+" group");
    fill(".sc-omit","viaje, perro");check(count(".sc-photo")===(key==="dup"?0:3),key+" exclude");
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
  // Different digests but similar thumbnails. A previous manual choice wins.
  rows[2].faceQuality={version:1,count:1,closed:1,open:0,measured:1,sharp:51,digest:rows[2].fp.digest};
  await open("all");
  fill('[aria-label="Motivo de revisión"]',"Posibles ojos cerrados");
  check(count(".sc-photo")===1&&one('[data-id="pic2"]'),"closed eye filter");
  delete rows[2].faceQuality;
  const originals=rows.map(it=>it.fp);
  for(let i=0;i<rows.length;i++)rows[i].fp={...rows[i].fp,digest:"distinct"+i,contrast:62,
    colors:btoa(String.fromCharCode(Math.floor(i/3)*6).repeat(192)),ratio:1,
    bands:Array(8).fill(Math.floor(i/3))};
  await open("dup");
  marked=[];
  const oldFetch=window.fetch,oldConfirm=window.confirm,oldUrl=SwipeLibrary.mediaUrl;
  const oldBitmap=window.createImageBitmap,oldHash=SwipeLibrary.hash;
  window.createImageBitmap=async()=>({width:400,height:300,close(){}});
  SwipeLibrary.hash=async()=>"a".repeat(64);
  let downloads=0;
  window.fetch=async()=>{downloads++;return new Response(new Uint8Array([1,2,3]),{headers:{"Content-Type":"image/jpeg","Content-Length":"3"}})};
  SwipeLibrary.mediaUrl=()=>"https://example.invalid/photo";
  window.confirm=()=>false;
  await open("dup","queue",{sizedUrl:v=>v});
  one(".sd-analyze-faces").click();
  check(count(".sc-media-options input")===1&&one(".sc-media-options input").checked&&!downloads,"optional face analysis");
  await open("dup","queue",{sizedUrl:v=>v});
  one(".sd-verify-queue").click();
  check(downloads===0&&!one(".sd-check"),"batch verification requires consent");
  window.confirm=()=>true;
  one(".sd-verify-queue").click();
  for(let i=0;i<30&&!one(".sd-check").innerText.includes("Listo");i++)await tick();
  check(downloads===30&&one(".sd-check").innerText.includes("10 de 10 grupos verificados"),"bounded verification "+downloads+" "+one(".sd-check").innerText);
  one(".sd-check").close();await tick();
  window.createImageBitmap=oldBitmap;SwipeLibrary.hash=oldHash;
  window.confirm=oldConfirm;window.fetch=oldFetch;SwipeLibrary.mediaUrl=oldUrl;
  check(!marked.length,"verification did not mark photos");
  await open("dup");
  const firstChoices=()=>[...root.querySelectorAll(".sc-photo .sd-decisions")].slice(0,3).map(el=>el.dataset.choice).join();
  check(count(".sd-actions button")===3&&one(".sd-undo").disabled&&one(".sd-save").disabled,"three buttons");
  root.querySelectorAll(".sc-tile")[1].click();
  check(firstChoices()==="del,keep,del","first choice");
  marked=[];
  one(".sd-suggest").click();
  check(firstChoices()==="del,keep,del"&&!marked.length&&one(".sd-suggest").disabled,"preserve draft without saving");
  check(count(".sc-compact")===12&&one(".sd-save").textContent==="A papelera local (80)","all 40 groups, not just rendered ones");
  check(one(".sf-summary").scrollWidth<=one(".sf-summary").clientWidth,"bulk width");
  root.querySelectorAll(".sc-options")[3].click();
  root.querySelectorAll(".sd-cut")[3].click();
  check(one(".sd-save").textContent==="A papelera local (6)"&&one(".sd-resume")&&!marked.length,"cut includes current and unloaded");
  one(".sd-resume").click();
  check(document.activeElement===root.querySelectorAll(".sc-options")[3],"resume anchor");
  one(".sd-undo").click();
  check(one(".sd-save").textContent==="A papelera local (80)"&&!one(".sd-resume"),"undo cut");
  root.querySelectorAll(".sc-tile")[2].click();
  check(firstChoices()==="del,del,keep","change winner");
  one(".sd-undo").click();
  check(firstChoices()==="del,keep,del"&&one(".sd-save").textContent==="A papelera local (2)"&&!marked.length,"restore previous draft");
  one(".sd-undo").click();
  check(firstChoices()===",,"&&one(".sd-save").disabled,"clear remaining draft");
  one(".sc-options").click();one(".sd-zoom").click();
  check(count(".sd-compare[open] img")===2,"side by side");
  check(one(".sd-compare .sd-relation").textContent==="Parecido visual","tentative copy label");
  const left=one(".sd-compare select");
  left.selectedIndex=1;left.onchange();
  check(one(".sd-compare .sd-relation").textContent==="Misma foto","copy label tracks pair");
  fill(".sd-compare input","200");
  check([...root.querySelectorAll(".sd-image img")].every(i=>i.style.width==="200%"),"linked zoom");
  one(".sd-compare").close();await tick();
  check(!one(".sd-compare[open]")&&one(".sd-save").disabled,"compare keeps choices");
  const discard=i=>root.querySelectorAll(".sd-choice[data-value=del]")[i].click();
  for(const i of [0,1,2,3,4,5,6])discard(i);
  const start=attempts;
  one(".sd-save").click();
  check(one(".sd-warning[open] h3").textContent.includes("2 grupos")&&one(".sd-warning p").textContent.includes("(7)"),"unique complete groups vs full lot");
  check(one(".sd-warning").scrollWidth<=one(".sd-warning").clientWidth,"warning width");
  one(".sd-inspect").click();
  check(count(".sd-set")===2&&count(".sd-set button")===6,"only affected groups");
  check(one(".sd-scroll").scrollWidth<=one(".sd-scroll").clientWidth,"review width");
  one(".sd-set button").click();
  one(".sd-warning .sf-quiet").click();await tick();
  check(attempts===start&&firstChoices()==="del,del,del","cancel review keeps original draft");
  one(".sd-save").click();one(".sd-inspect").click();
  one(".sd-set button").click();one(".sd-apply").click();
  check(firstChoices()==="keep,del,del"&&one(".sd-save").textContent==="A papelera local (6)"&&attempts===start,"edit without saving");
  one(".sd-save").click();
  check(one(".sd-warning[open] h3").textContent.includes("un grupo"),"remaining group");
  const proceed=one(".sd-proceed");
  proceed.click();proceed.click();await tick();
  check(attempts===start+1&&lastDraft.size===7&&lastDraft.get("pic0")==="keep"&&lastDraft.get("pic6")==="del"&&
    [...lastDraft.values()].filter(v=>v==="del").length===6,"confirm once preserves unrelated changes");
  check(firstChoices()==="keep,del,del"&&!one(".sd-save").disabled,"save failure retains draft");
  one(".sd-save").click();check(one(".sd-warning[open]"),"new confirmation on retry");
  one(".sd-warning .sf-quiet").click();await tick();
  one(".sd-undo").click();
  fill(".sc-query","Carolina");
  one(".sd-suggest").click();one(".sd-save").click();await tick();
  rows.forEach((it,i)=>it.fp=originals[i]);
  check(marked.sort().join()==="pic3,pic4","no hidden IDs or singles");
  check(count(".sd-tab")===4&&one(".sd-mode").value==="normal","category controls");
  // One clip pair by copy, one by scene similarity, one photo pair by DigUp.
  const clips=rows.slice(110,114);
  for(const [i,it] of clips.entries())Object.assign(it,{video:true,videoHash:i<2?"same":it.id,duration:12.4,frames:4});
  rows[0].fp={...originals[0],digest:"visual-a"};
  rows[1].fp={...originals[1],digest:"visual-b",sharp:3000};
  const load=SwipeDuplicates.load,proofs=SwipeDuplicates.proofs;
  SwipeDuplicates.load=async()=>({edges:[["pic0","pic1",9500],["pic112","pic113",9700]]});
  SwipeDuplicates.proofs=async()=>new Map([["pic20","same"],["pic21","same"]]);
  await open("dup","test",{tell:async()=>({rows:[]}),locked:new Set(["pic113"])});
  for(const [tab,n] of [["visual",1],["exact",1],["video",2]]){
    one('.sd-tab[data-kind="'+tab+'"]').click();await tick();await tick();
    marked=[];
    check(count(".sd-actions button")===3&&count(".sc-tile")===2*n&&one(".sd-save").disabled,tab+" toolbar");
    check(one(".sc-tile .sf-state").textContent===(tab==="visual"?"Sin decidir":"★ Sugerida"),tab+" pick");
    one(".sd-suggest").click();
    check(!marked.length&&one(".sd-save").textContent==="A papelera local ("+n+")"&&count(".sc-tile.sf-st-del")===n,tab+" draft");
    const selected=()=>[...root.querySelectorAll(".sc-photo .sd-decisions")].map(el=>el.dataset.choice).join();
    if(tab==="video"){
      check(count(".sd-play")===4&&one(".sd-play").href.endsWith("/photo/pic110")&&one(".sd-play").offsetWidth>0,"preview");
      check(selected()==="keep,del,del,keep"&&count(".sc-photo .sd-choice:disabled")===4,"protected clip");
    }
    if(tab==="visual")check(selected()==="del,keep","prefer sharper photo");
    one(".sc-tile.sf-st-del").click();
    check(one(".sc-tile").getAttribute("aria-pressed")===String(tab==="visual"),tab+" override");
    const same=one(".sc-tile");
    same.click();same.click();same.dispatchEvent(new MouseEvent("dblclick",{bubbles:true,detail:2}));
    check(same.isConnected&&selected().startsWith("keep,keep")&&!marked.length,tab+" double click");
    check(count(".sd-decisions:first-of-type button")>=4&&one(".sd-choice").offsetWidth>0,"visible choices");
    for(const value of ["arch","del","","keep"]){
      one('.sd-choice[data-value="'+value+'"]').click();
      check(one(".sd-decisions").dataset.choice===value,tab+" quick decision "+value);
    }
    one(".sd-undo").click();
    check(!marked.length&&!count(".sc-tile.sf-st-del")&&one(".sd-save").disabled,tab+" undo");
    one(".sc-options").click();
    check(one(".sc-expanded .sc-photo .sd-choice").offsetWidth>0,tab+" inspect");
    check(one(".sf-summary").scrollWidth<=one(".sf-summary").clientWidth,tab+" width");
  }
  one(".sd-suggest").click();one(".sd-save").click();await tick();
  check(marked.sort().join()==="pic110,pic111,pic112","only video draft, no locked id");
  // A visual star spans several days and needs explicit opt-in. Its two leaves
  // have no direct match when the centre is removed by the text filter.
  rows[2].fp={...originals[2],digest:"visual-c"};
  const oldDate=rows[2].date,oldOCR=rows[0].ocr;
  rows[2].date="22 may 2021, 07:44";rows[0].ocr="sol";
  SwipeDuplicates.load=async()=>({edges:[["pic0","pic1",9500],["pic0","pic2",9500]]});
  await open("dup","test",{tell:async()=>({rows:[]})});
  one('.sd-tab[data-kind="visual"]').click();await tick();await tick();
  check(count(".sc-tile")===3&&one(".sd-suggest").disabled,"non burst not suggested");
  fill(".sc-query","cafe");
  check(count(".sc-tile")===0,"no unconnected peers");
  fill(".sc-query","");
  const amount=one('[aria-label="Copias a conservar"]');
  amount.value="2";amount.dispatchEvent(new Event("change"));
  one(".sd-summary input").click();
  one(".sd-suggest").click();
  check(count(".sc-tile.sf-st-keep")===2&&count(".sc-tile.sf-st-del")===1,"keep two");
  one(".sd-undo").click();
  const prevSet=chrome.storage.local.set;
  let hiddenGroup;
  chrome.storage.local.set=async patch=>{hiddenGroup=patch[SwipeDuplicates.ignoredKey("test")]};
  one(".sd-hide").click();await tick();await tick();
  check(!count(".sc-tile")&&hiddenGroup?.length===1,"dismiss visual group");
  chrome.storage.local.set=prevSet;
  rows[2].date=oldDate;rows[0].ocr=oldOCR;
  SwipeDuplicates.load=load;SwipeDuplicates.proofs=proofs;
  rows.forEach((it,i)=>it.fp=originals[i]);
  for(const it of clips){delete it.video;delete it.videoHash;delete it.duration;delete it.frames;}
  const db={};
  let fail=false;
  chrome.storage.local={
    get:async k=>Array.isArray(k)?{}:{[k]:db[k]},
    set:async data=>{await tick();if(fail)throw Error("test write");Object.assign(db,data);}
  };
  const manualLocks=new Set(["pic1"]);
  await open("dup","bookmark",{locked:manualLocks,toggleLock:async id=>manualLocks.delete(id)});
  one(".sd-suggest").click();
  const expected=one(".sd-save").textContent;
  one(".sc-options").click();
  [...one(".sc-expanded").querySelectorAll("button")].find(el=>el.textContent==="Quitar protección").click();
  await tick();
  check(!manualLocks.size&&one(".sd-save").textContent===expected,"unlock without dropping draft");
  root.querySelectorAll(".sd-cut")[5].click();await tick();await tick();
  await open("dup","other");
  check(!one(".sd-resume"),"private bookmark");
  await open("dup","bookmark");
  one(".sd-resume").click();
  check(document.activeElement===root.querySelectorAll(".sc-options")[5],"bookmark restored after reopening");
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
  // Last copy in a swipe deck uses the normal discard and persistence checks.
  await (async()=>{
    const a=rows[0],b=rows[1],id=b.id;
    const mode="swipe",closeShare=null,sameAccount=()=>true,sessionUrl=location.href;
    const sw={item:b,img:h("img"),video:h("video")};
    const subset={items:[a,b],history:[],groups:new Map([[id,[a,b]]])};
    const deck=()=>subset,nextUndecided=()=>1,renderCurrent=()=>{},sleep=async()=>{};
    const G={info:{}},d={[a.id]:"del"},dec=k=>d[k];
    let writes=0,allow=false;
    const allowDiscard=async()=>allow,readyForSwipe=async()=>true;
    const persistSwipe=async(k,change)=>{change();writes++;return true;},setDec=(k,v)=>d[k]=v;
    """+last_copy+"""
    let choice=decide("del");
    one(".sd-inspect").click();check(count(".sd-set img")===2,"last copy review");
    one(".sd-warning .sf-quiet").click();await tick();await choice;
    check(!sw.busy&&!writes&&!dec(id),"cancel last copy");
    choice=decide("del");one(".sd-proceed").click();await tick();await choice;
    check(!writes&&!sw.busy,"important person check");
    allow=true;
    choice=decide("del");one(".sd-inspect").click();one(".sd-proceed").click();await tick();await choice;
    check(writes===1&&dec(id)==="del"&&subset.history[0]===id,"approved last copy");
  })();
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
