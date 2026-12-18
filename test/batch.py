"""Google Photos grid with a synthetic one-use tab ticket. No user profile."""
import hashlib
import html
import http.server
import json
from pathlib import Path
import re
import subprocess
import tempfile
import threading

root = Path(__file__).resolve().parents[1]
mock = (root/"test/mock.html").read_text().replace("<header>", '<header><button aria-label="Cuenta de Google (demo@example.org)">Perfil</button>')
scope = hashlib.sha256(b"demo@example.org").hexdigest()
extra = """<link rel="stylesheet" href="/content.css"><script src="/learn.js"></script>
<script src="/library.js"></script><script src="/sync.js"></script>
<pre id="result"></pre>
<script>
const scope="SCOPE", pre="swipefotos:v2:"+scope+":", data={};
const ids=Array.from({length:87},(_,i)=>"AF1Qip"+String(3*i+1).padStart(4,"0"));
const scenario=new URLSearchParams(location.search).get("test");
if(scenario==="missing")ids[86]="missing";
data[pre+"global"]={d:{AF1Qip0000:"del"},m:{}};
for (const id of ids){
 data[pre+"digup:"+id]={location:"photos"};
 data[pre+"global"].d[id]="del";
}
if(scenario==="protected")data[pre+"protected:"+ids[14]]=true;
if(scenario==="stale")data[pre+"global"].d[ids[80]]="keep";
if(scenario==="external")window.__selected.add("AF1Qip0299");
if(scenario==="cancel")document.addEventListener("click",()=>{if(window.__selected.size===1)window.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape"}));});
window.chrome.storage={onChanged:{addListener(){}},local:{
  getKeys:async()=>Object.keys(data),get:async keys=>Object.fromEntries([keys].flat().map(k=>[k,data[k]]))
}};
window.chrome.runtime={id:"test",onMessage:{addListener(){}},sendMessage:async()=>({task:"batch",scope:scenario==="account"?"other":scope,kind:"del",ids,area:"photos",slot:""})};
setTimeout(()=>{document.querySelector("#result").textContent=JSON.stringify({text:document.querySelector(".sf-root")?.innerText,clicked:window.__trashClicks,selected:[...window.__selected]});},65000);
</script><script src="/content.js"></script>""".replace("SCOPE", scope)


class Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        path = self.path.split("?")[0]
        if path == "/":
            raw = mock.replace("</body>", extra+"</body>").encode()
            if "test=full" in self.path:
                raw=raw.replace(b"length:87",b"length:500").replace(b"},65000);",b"},240000);")
            if "test=stall" in self.path:
                raw=raw.replace(b"sc.addEventListener('scroll', () => setTimeout(render, 50));",
                                b"sc.addEventListener('scroll',()=>{if(sc.scrollTop>0)inner.innerHTML='';else render()});")
            if "test=delayed" in self.path:
                raw=raw.replace(b"<header>",b"<div>").replace(b"</header>",b"</div>").replace(b"seleccionados",b"seleccionadas")
                raw=raw.replace(b"sc.addEventListener('scroll', () => setTimeout(render, 50));",
                                b"let req; sc.addEventListener('scroll',()=>{inner.innerHTML='';clearTimeout(req);req=setTimeout(render,420)});")
            if "test=slow" in self.path:
                raw=raw.replace(b"sc.addEventListener('scroll', () => setTimeout(render, 50));",
                    b"let first=true,req;sc.addEventListener('scroll',()=>{if(sc.scrollTop>0&&first){first=false;inner.innerHTML='';req=setTimeout(()=>{req=null;render()},6500)}else if(!req)setTimeout(render,50)});")
            if "test=retry" in self.path:
                raw=raw.replace(b"sc.addEventListener('scroll', () => setTimeout(render, 50));",
                    b"let broken=true;sc.addEventListener('scroll',()=>{if(sc.scrollTop>0&&broken){inner.innerHTML='';setTimeout(()=>broken=false,7000)}else setTimeout(render,50)});")
            mime = "text/html; charset=utf-8"
        elif path in ("/content.js", "/learn.js", "/library.js", "/sync.js", "/content.css"):
            raw = (root / "extension" / path[1:]).read_bytes()
            mime = "text/css" if path.endswith("css") else "text/javascript"
        else:
            raw = b""
            mime = "image/png"
        self.send_response(200)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def log_message(self, *args):
        pass


# Chrome opens several connections at once and the default queue (5) drops some scripts.
http.server.ThreadingHTTPServer.request_queue_size = 64
with http.server.ThreadingHTTPServer(("127.0.0.1",0),Handler) as server:
    threading.Thread(target=server.serve_forever, daemon=True).start()
    for scenario in ["full","stall","ok","delayed","slow","retry","protected","stale","external","missing","cancel","account"]:
        size=500 if scenario=="full" else 87
        budget=245000 if scenario=="full" else 68000
        n=1500 if scenario=="full" else 300
        with tempfile.TemporaryDirectory() as profile:
            result = subprocess.run([
                "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
                "--headless", "--no-first-run", "--disable-background-networking", "--disable-sync",
                "--disable-extensions", "--user-data-dir="+profile, f"--virtual-time-budget={budget}",
                "--dump-dom", f"http://127.0.0.1:{server.server_port}/?n={n}&test={scenario}"
            ],capture_output=True,text=True,timeout=40)
            match=re.search('<pre id="result">(.*?)</pre>',result.stdout)
            assert match and match.group(1), result.stderr[-500:]
            out=json.loads(html.unescape(match.group(1)))
            print(scenario, out.get("text","")[:95],flush=True)
            assert out["clicked"]==0
            if scenario in ("full","ok","delayed","slow","retry"):
                assert set(out["selected"])=={f"AF1Qip{i*3+1:04d}" for i in range(size)}
                assert f"{size} de {size} seleccionadas" in out["text"]
            else:
                assert "Lote detenido" in out["text"]
                assert len(out["selected"])==int(scenario in ("cancel","external"))
    server.shutdown()
