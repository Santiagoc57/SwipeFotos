"""Exercise actual scrolling on a virtual grid. Only the confirmation is simulated."""
import hashlib
import html
import http.server
import json
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import threading

root = Path(__file__).resolve().parents[1]
mock = (root/"test/mock.html").read_text().replace("<header>", '<header><button aria-label="Cuenta de Google (demo@example.org)">Perfil</button>')
mock = mock.replace("const sel =", "let order=Array.from({length:N},(_,i)=>i);const sel =").replace("String(i).padStart", "String(order[i]??'gone').padStart")
mock = mock.replace("inner.append(t);", """if(location.search.includes('test=narrow')&&order[i]===468)
  t.querySelector("a").setAttribute("aria-label","Bloque de fotos - Vertical - 12 dic 2026, 20:34:16 - 2 fotos en secuencia");
  if(location.search.includes('test=narrow')&&order[i]>=475&&order[i]<=494)
    t.querySelector("a").setAttribute("aria-label","Foto: copia de seguridad parcial - Vertical - 23 jul 2020, 21:24:24");
  if(location.search.includes('test=narrow')&&order[i]>=460&&order[i]<=499){
    const a=t.querySelector("a"), label=a.getAttribute("aria-label");
    a.removeAttribute("aria-label");
    setTimeout(()=>a.setAttribute("aria-label",label),410);
  }
  if(location.search.includes('test=narrow')&&order[i]===461&&sel.size>0)continue;
  inner.append(t);""")
mock = mock.replace("sel.has(id) ? sel.delete(id)", """if(location.search.includes('test=narrow')&&order[i]===497){
          t.remove();
          setTimeout(()=>{sel.add(id);document.getElementById('selcount').textContent=sel.size+' seleccionados';render()},1700);
          return;
        }
        sel.has(id) ? sel.delete(id)""")
scope = hashlib.sha256(b"demo@example.org").hexdigest()
extra = """<link rel="stylesheet" href="/content.css"><script src="/learn.js"></script>
<script src="/library.js"></script><script src="/sync.js"></script><script src="/filters.js"></script><script src="/insights.js"></script><script src="/batch.js"></script>
<pre id="result"></pre>
<script>
let lastError="";window.onerror=m=>lastError=m;
const scope="SCOPE",pre="swipefotos:v2:"+scope+":",data={};
const scenario=new URLSearchParams(location.search).get("test");
const full=scenario==="full";
const narrow=scenario==="narrow";
const prefs={version:1,documents:true,reviews:[],groups:[]};
data[pre+"sharedFilters"]=prefs;
if(narrow){order[467]=null;render();}
const pending=scenario==="pending"||scenario==="tooMany",cached=scenario.startsWith("cached");
const hidden=cached&&scenario!=="cached";
if(hidden)document.querySelector("#selcount").textContent="";
if(scenario==="cachedOffscreen")sel.add("AF1Qip0200");
if(scenario==="cachedNoCount")document.querySelector("#selcount").hidden=true;
if(scenario==="cachedOther"){sel.add("AF1Qip0003");render();}
const parts=(pending?[[460,4],[350,40],[220,4],[92,4]]:narrow?[[460,40],[350,4],[220,4],[92,4]]:full?[[2070,500],[1450,500],[825,500],[420,152]]:[[460,4],[350,4],[220,4],[92,4]])
  .map(([start,n])=>Array.from({length:n},(_,i)=>"AF1Qip"+String(start+i).padStart(4,"0")));
data[pre+"global"]={d:{},m:{}};
for(const id of parts.flat()){
  data[pre+"global"].d[id]="del";data[pre+"digup:"+id]={location:"photos",category:"photo"};
}
const task=index=>({task:"batch",automatic:narrow||pending||cached||["synced","resume","wrongSet"].includes(scenario),criteria:JSON.stringify(prefs),scope,kind:"del",ids:parts[index],index,total:4,created:1,area:"photos",slot:"",
  queueSize:parts.flat().length,moved:accepted.flat().length,omitted:omitted.length,
  ahead:index===0?parts.slice(1).flat():[]});
if(cached)data[pre+"route2::photos"]={time:Date.now(),width:sc.clientWidth,extent:sc.scrollHeight,
  entries:parts.flat().map(id=>[id,(Math.floor(Number(id.slice(-4))/COLS)+.5)*H])};
if(scenario==="synced")for(const id of parts.flat())data[pre+"digup:"+id].position={
  time:Date.now(),width:sc.clientWidth,extent:sc.scrollHeight,slot:"",y:(Math.floor(Number(id.slice(-4))/COLS)+.5)*H};
if(["resume","wrongSet"].includes(scenario))data[pre+"route2::photos"]={
  time:Date.now(),width:sc.clientWidth,extent:sc.scrollHeight,slot:"",area:"photos",partial:true,entries:[],
  cursor:sc.scrollHeight*.5,ids:parts[scenario==="resume"?0:1]};
const visits=[[],[],[],[]],accepted=[],omitted=[];
let current=0;
sc.addEventListener("scroll",e=>{if(!e.isTrusted)visits[current].push(sc.scrollTop)});
const listeners=[],reads=[0,0,0,0],tileReads=[0,0,0,0],timings=[];
let changed=false;
function edit(id){
  changed=true;
  const key=pre+"global";
  data[key].d[id]="keep";
  for(const listener of listeners)listener({[key]:{newValue:structuredClone(data[key])}},"local");
}
document.addEventListener("click",()=>{
  if(sel.size!==1||current||changed)return;
  if(scenario==="photoChange"){
    const key=pre+"decision:"+parts[0][2];
    data[key]={d:"keep"};changed=true;
    for(const listener of listeners)listener({[key]:{newValue:data[key]}},"local");
  }
  if(scenario==="changedDecision")edit(parts[0][2]);
  if(scenario==="silentChange")data[pre+"global"].d[parts[0][0]]="keep";
  if(scenario==="changedEarlier")edit([...sel][0]);
  if(scenario==="unrelated")edit("outside");
  if(scenario==="midLock")data[pre+"protected:"+parts[0][1]]=true;
});
window.chrome.storage={onChanged:{addListener(fn){listeners.push(fn)}},local:{
  getKeys:async()=>Object.keys(data),get:async keys=>{
    const list=[keys].flat();
    if(list.includes(pre+"global"))reads[current]++;
    if(list.length<=3&&list.some(k=>k.startsWith(pre+"protected:"))&&list.some(k=>k.startsWith(pre+"digup:"))){
      tileReads[current]++;
      if(scenario==="inFlight"&&sel.size===1&&!changed)edit(parts[0][2]);
    }
    return Object.fromEntries(list.map(k=>[k,k===pre+"global"?structuredClone(data[k]):data[k]]));
  },
  set:async p=>Object.assign(data,p)
}};
window.chrome.runtime={id:"test",onMessage:{addListener(){}},sendMessage:async m=>{
  if(m.action==="take")return task(0);
  if(m.action==="batchState"&&m.timing)timings.push(m.timing);
  if(m.action==="omitUnlocated"){omitted.push(...m.ids);return {ids:parts[m.index].filter(id=>!m.ids.includes(id)),omitted:m.ids.length};}
  if(m.action==="batchAdvance"){
    if(m.index===3)return {finished:true};
    current++;
    return {next:task(current)};
  }
  return true;
}};
SwipeBatch.watchMove=async({count})=>{
  accepted.push([...sel].sort());
  order=order.filter(i=>!sel.has("AF1Qip"+String(i).padStart(4,"0")));
  if(!current){
    if(scenario==="move")[order[350],order[18]]=[order[18],order[350]];
    if(pending)order[370]=null;
    if(scenario==="tooMany")order[371]=order[372]=null;
    if(scenario==="shift"){order.unshift(...Array.from({length:65},(_,i)=>N+i));order.length=N;}
    if(scenario==="gone")order[350]=null;
    if(scenario==="lock")data[pre+"protected:"+parts[1][1]]=true;
    if(scenario==="reflow")order.unshift(...Array.from({length:17},(_,i)=>N+i));
  }
  inner.style.height=Math.ceil(order.length/COLS)*H+"px";
  sel.clear();document.getElementById('selcount').textContent=hidden?"":"0 seleccionados";render();
  return count;
};
setTimeout(()=>document.querySelector("#result").textContent=JSON.stringify({
  visits,accepted,omitted,reads,tileReads,timings,clicked:window.__trashClicks,selected:[...sel],
  text:document.querySelector(".sf-root,.sf-queue-notice")?.innerText||lastError||"No panel"}),full?600000:150000);
</script><script src="/content.js"></script>""".replace("SCOPE",scope)

class Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        path = self.path.split("?")[0]
        mime = "text/html; charset=utf-8"
        if path=="/":
            raw=mock.replace("</body>",extra+"</body>").encode()
        elif path in ("/learn.js","/content.js","/filters.js","/insights.js","/batch.js","/library.js","/sync.js","/content.css"):
            raw=(root/"extension"/path[1:]).read_bytes()
            mime="text/css" if path.endswith("css") else "text/javascript"
        else:
            raw=b""
        self.send_response(200)
        self.send_header("Content-Type",mime)
        self.send_header("Content-Length",str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def log_message(self,*args):
        pass

# Chrome opens several connections at once and the default queue (5) drops some scripts.
http.server.ThreadingHTTPServer.request_queue_size = 64
with http.server.ThreadingHTTPServer(("127.0.0.1",0),Handler) as server:
    threading.Thread(target=server.serve_forever,daemon=True).start()
    for scenario in sys.argv[1:] or ["photoChange","synced","resume","wrongSet","cachedOffscreen","cachedNoCount","silentChange","cachedHidden","cachedOther","changedDecision","changedEarlier","inFlight","midLock","unrelated","shift","pending","tooMany","cached","narrow","normal","reflow","move","lock","gone","full"]:
        full=scenario=="full"
        with tempfile.TemporaryDirectory() as profile:
            r=subprocess.run(["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
                "--headless","--disable-background-networking","--no-first-run","--disable-sync",
                "--disable-extensions","--user-data-dir="+profile,"--window-size=1200,850",
                "--virtual-time-budget="+("605000" if full else "155000"),"--dump-dom",
                f"http://127.0.0.1:{server.server_port}/?n={2800 if full else 540}&test={scenario}"],
                capture_output=True,text=True,timeout=420 if full else 90)
            out=json.loads(html.unescape(re.search('<pre id="result">(.*?)</pre>',r.stdout).group(1)))
            visits=out["visits"]
            print(scenario,[len(v) for v in visits],len(out["accepted"]),len(out["selected"]),out["reads"],out["tileReads"],out["text"][:85],flush=True)
            assert not out["clicked"]
            if scenario in ("cachedOffscreen","cachedNoCount"):
                assert not out["accepted"] and "Lote detenido" in out["text"]
                assert "no confirmó una casilla" in out["text"] and out["tileReads"][0]==1
                continue
            if scenario=="silentChange":
                assert not out["accepted"] and "Lote detenido" in out["text"]
                continue
            if scenario in ("cachedOther","photoChange","changedDecision","changedEarlier","inFlight","midLock"):
                assert not out["accepted"] and "Lote detenido" in out["text"]
                assert out["selected"]==(["AF1Qip0003"] if scenario=="cachedOther" else ["AF1Qip0460"])
                continue
            assert not out["selected"]
            stopped=scenario in ("gone","lock","tooMany")
            if scenario=="full":
                assert out["reads"]==[4,4,4,4] and out["tileReads"]==[500,500,500,152]
            if scenario=="unrelated": assert out["reads"]==[5,4,4,4]
            if not stopped:
                assert len(out["timings"])==4
                assert all(t["locateMs"]>=0 and t["selectMs"]>0 for t in out["timings"])
            if scenario=="tooMany": assert not out["omitted"] and 0 in visits[1]
            assert ("Lote detenido" if stopped else "Cola terminada") in out["text"]
            expected=[(2070,500),(1450,500),(825,500),(420,152)] if full else [(460,4),(350,4),(220,4),(92,4)]
            if scenario=="pending":
                expected[1]=(350,40)
                assert out["omitted"]==["AF1Qip0370"]
                assert "51 en la papelera de Google Fotos · 1 pendiente" in out["text"]
            if scenario=="narrow": expected[0]=(460,40)
            assert out["accepted"]==[[f"AF1Qip{i:04d}" for i in range(start,start+n) if not (scenario=="pending" and i==370) and not (scenario=="narrow" and (i in (461,467,468) or 475<=i<=494))]
                                     for start,n in expected[:1 if stopped else 4]]
            if scenario in ("resume","synced"):assert visits[0][0]>0 and 0 not in visits[0]
            if scenario=="wrongSet":assert visits[0][0]==0
            if scenario in ("cached","cachedHidden","synced"):
                assert all(v and 0 not in v for v in visits)
            if scenario in ("normal","reflow","full","shift","pending"):
                assert 0 in visits[0] and all(v and 0 not in v for v in visits[1:])
            if scenario=="move":
                assert 0 in visits[1] and 0 not in visits[2]
    server.shutdown()
