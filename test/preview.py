"""Exercise a 1652-photo preview without network, extensions or a signed-in profile."""
from pathlib import Path
import subprocess, tempfile
folder=Path(__file__).resolve().parents[1]/"extension"
script=(folder/"content.js").read_text()
helpers=script[script.index("  function h(tag,"):script.index("  // Shared line icons")]
html="""<!doctype html><meta charset="utf-8"><style>"""+(folder/"content.css").read_text()+(folder/"dashboard.css").read_text()+"""</style>
<div class="sf-root"><div class="sf-center sf-batch sf-summary"></div></div>
<script>"""+helpers+(folder/"batch.js").read_text()+"""
const screenEl=document.querySelector(".sf-center"),groups=[],rows=[];
for(let i=0;i<413;i++){
 const g=Array.from({length:5},(_,j)=>({id:i+"-"+j,date:"Prueba "+i}));
 groups.push(g);rows.push(...g.slice(1));
}
const sends=[];let syncs=0;
let state="preparing",index=0;
SwipeBatch.preview({h,btn,screen:screenEl,rows,label:"Duplicados",kind:"del",back:()=>{},groups,history:Array(3).fill({state:"stopped",at:Date.now(),ids:["0-1"]}),valid:()=>true,refreshTrash:()=>syncs++,
 send:async (part,area,queue)=>{sends.push(part);window.pending=queue;return 1;},check:async()=>({state,index})});
let n=0;function check(ok){n++;if(!ok)throw Error("preview"+n);}
const parts=()=>Array.from(document.querySelectorAll(".sf-part"));
const count=()=>document.querySelectorAll(".sc-block").length;
const syncButton=document.querySelector(".sf-queue-status button");
check(syncButton.hidden);
check(count()===16);
check(!document.querySelector(".sf-queue-details").open&&document.querySelector(".sf-chain").textContent.includes("Preparar todo"));
check(parts().every(p=>!p.offsetWidth));
check(parts().map(x=>x.lastChild.textContent).join()==="500,500,500,152");
const first=document.querySelector(".sf-st-del");first.click();
check(parts()[3].lastChild.textContent==="151");
screenEl.scrollTop=screenEl.scrollHeight;screenEl.dispatchEvent(new Event("scroll"));
check(count()>=32 && first.getAttribute("aria-pressed")==="false");
first.click();
parts().forEach(b=>b.click());
setTimeout(()=>{
 check(sends.length===1 && sends[0].length===500 && parts().every(b=>b.disabled));
 check(screenEl.scrollWidth<=screenEl.clientWidth);
 state="failed";
},300);
setTimeout(()=>{
 check(document.querySelector("[role=status]").textContent.includes("detenido") && parts().every(b=>b.disabled));
 state="closed";
},1200);
setTimeout(()=>{
 check(parts().every(b=>!b.disabled));
 check(!syncButton.hidden);syncButton.click();check(syncs===1);
 document.querySelector(".sf-chain").click();
 check(window.pending.map(x=>x.ids.length).join()==="500,500,152");
 check(sends.length===2 && sends[0].every((it,i)=>sends[1][i]===it));
 index=1;state="ready";
},2700);
setTimeout(()=>{
 check(syncButton.hidden);
 check(parts()[0].dataset.done==="true");
 check(document.querySelector(".sf-batch-top h2").textContent.includes("1152")||document.querySelector(".sf-batch-top h2").textContent.includes("1.152"));
 check(!document.querySelector(".sf-group-title"));
 check(document.querySelector(".sc-block .sf-cell").title==="Prueba 125");
 index=4;state="complete";
},3800);
setTimeout(()=>{
 check(count()===0 && parts().every(p=>p.disabled));
 SwipeBatch.preview({h,btn,screen:screenEl,rows,label:"Papelera local",kind:"del",valid:()=>true,
   groups,autoAvailable:true,approvals:[["person",["0-1"]]],back:()=>{},send:()=>check(false)});
 const auto=document.querySelector(".sf-parts .sf-trash");
 check(auto.offsetWidth>0&&auto.textContent.includes("Mover todo"));
 check(document.querySelector(".sf-queue-summary").textContent.includes("1 protegida"));
 check(document.querySelector(".sf-chain").offsetWidth===0);
 auto.click();check(sends.length===2);
 document.querySelector(".sf-st-del").click();
 check(!document.querySelector(".sf-queue-summary").textContent.includes("protegida"));
 check(document.querySelector(".sf-parts .sf-trash").textContent.replace(/[^0-9]/g,"")==="1651");
 check(screenEl.scrollWidth<=screenEl.clientWidth);
 if(!window.failed)document.title="PASSED";
},5200);
</script>"""
html=html.replace("<script>","<script>window.onerror=(e)=>{if(!window.failed)document.title='ERR'+n+e;window.failed=true};")
with tempfile.TemporaryDirectory() as tmp:
    path=Path(tmp)/"preview.html"
    path.write_text(html)
    for width in (390,1280):
        r=subprocess.run(["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome","--headless","--no-first-run","--disable-extensions","--disable-background-networking","--disable-sync","--user-data-dir="+tmp+"/chrome","--virtual-time-budget=6100","--window-size="+str(width)+",840","--dump-dom",path.as_uri()],capture_output=True,text=True,timeout=35)
        assert "<title>PASSED</title>" in r.stdout,r.stdout.split("<title>")[-1][:170]
        print("Progressive preview, concurrent clicks, status and retry OK",width)

