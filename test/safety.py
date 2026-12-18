from pathlib import Path
import html
import http.server
import json
import re
import subprocess
import tempfile
import threading

root = Path(__file__).resolve().parents[1]
mock=(root/'test/mock.html').read_text()
extra="""<link rel="stylesheet" href="/content.css"><script src="/learn.js"></script><script src="/content.js"></script><pre id="result"></pre><script>
const wait = ms=>new Promise(r=>setTimeout(r,ms));
const press=(key,repeat=false)=>window.dispatchEvent(new KeyboardEvent('keydown',{key,repeat,bubbles:true,cancelable:true}));
const click = text=>{let x=Array.from(document.querySelectorAll('button')).find(b=>b.innerText.includes(text)); if(!x)throw Error('Missing '+text); x.click()};
const output={};
const decision=()=>JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k=>k.startsWith('swipefotos:v2:') && k.endsWith(':global')))).d;
window.confirm=()=>true;
window.addEventListener('error',e=>output.error=e.message);
window.addEventListener('unhandledrejection',e=>output.err=String(e.reason));
(async()=>{
 const account=document.createElement('button');
 account.setAttribute('aria-label','Cuenta de Google (first@example.org)');
 account.textContent='Google';document.querySelector('header').append(account);
 await wait(1200);
 window.__selected.add("AF1Qip0039");
 click('Revisar'); await wait(50); click('Revisar estos resultados');
 await wait(14500);
 output.start=document.querySelector('.sf-counter')?.innerText;
 const originalSet=Storage.prototype.setItem;
 Storage.prototype.setItem=function(key,v){if(key.endsWith(':global'))throw Error('quota');return originalSet.call(this,key,v)};
 press('ArrowLeft');await wait(250);press('ArrowRight');await wait(250);
 output.paused=document.querySelectorAll('.sf-save-alert').length===1 && output.start===document.querySelector('.sf-counter').innerText;
 Storage.prototype.setItem=originalSet;
 press('#');press('ArrowLeft');await wait(180);press('ArrowUp');await wait(180);press('ArrowDown');await wait(180);press('z');await wait(500);
 output.choices=decision();
 press('ArrowLeft');press('ArrowLeft');press('ArrowLeft',true);await wait(500);
 output.afterRepeat=decision();output.keys=window.__keyEvents;
 press('Enter');click('Marcar');await wait(12000);
 output.blocked=[...window.__selected];
 output.reason=document.querySelector('.sf-root')?.innerText;
 const resume=async()=>{click('Cerrar y revisar');await wait(1200);click('Revisar');await wait(100);click('Continuar');await wait(100);press('Enter');click('Marcar');};
 window.__selected.clear();
 await resume();await wait(100);press('Escape');await wait(12000);
 output.cancelled=[...window.__selected];
 await resume();await wait(15000);
 output.report=document.querySelector('.sf-root h2')?.innerText;
 output.actual=[...window.__selected];output.trash=window.__trashClicks;
 click('Cerrar y revisar');await wait(1200);click('Revisar');await wait(100);
 click('Selección y respaldo');click('Quitar la selección de esas');await wait(3000);
 output.unmarked=[...window.__selected];
 const stopAfterOne = () => {
   if (window.__selected.size === 1) {
     document.removeEventListener('click', stopAfterOne);
     press('Escape');
   }
 };
 document.addEventListener('click', stopAfterOne);
 await resume();await wait(15000);
 output.partial=[...window.__selected];
 output.partialReport=document.querySelector('.sf-root').innerText;
 click('Cerrar y revisar');await wait(1200);
 localStorage.setItem('swipefotos:global',JSON.stringify({d:{AF1Qip0001:'del',AF1Qip0003:'arch',OTHER:'del'}}));
 click('Revisar');await wait(200);
 click('Recuperar decisiones anteriores (1)');await wait(200);
 output.recovered=decision();
 click('Cerrar');await wait(1200);
 account.setAttribute('aria-label','Cuenta de Google (second@example.org)');
 click('Revisar');await wait(200);
 output.newAccount=document.querySelector('.sf-root').innerText.includes('Revisar estos resultados');
})().catch(e=>output.exception=String(e)).finally(()=>{document.querySelector('#result').textContent=JSON.stringify(output)});
</script>"""



class Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        path = self.path.split("?")[0]
        if path.startswith("/search/"):
            body = mock.replace("</body>", extra + "</body>").encode()
            mime = "text/html; charset=utf-8"
        elif path in ("/content.js", "/learn.js", "/content.css"):
            body = (root / "extension" / path[1:]).read_bytes()
            mime = "text/css" if path.endswith("css") else "text/javascript"
        else:
            body = b'<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><rect width="200" height="200"/></svg>'
            mime = "image/svg+xml"
        self.send_response(200)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args):
        pass


# Chrome opens several connections at once and the default queue (5) drops some scripts.
http.server.ThreadingHTTPServer.request_queue_size = 64
with http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server, tempfile.TemporaryDirectory() as td:
    threading.Thread(target=server.serve_forever, daemon=True).start()
    result = subprocess.run([
        "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
        "--headless", "--no-first-run", "--disable-background-networking", "--disable-sync",
        "--disable-extensions", "--user-data-dir=" + td, "--virtual-time-budget=96000",
        "--dump-dom", f"http://127.0.0.1:{server.server_port}/search/carros?n=40",
    ], capture_output=True, text=True, timeout=30)
    server.shutdown()
    match = re.search('<pre id="result">(.*?)</pre>', result.stdout)
    assert match and match.group(1), result.stderr[-1200:]
    out = json.loads(html.unescape(match.group(1)))
    print(out)
    assert not any(k in out for k in ["err", "error", "exception"])
    assert out["paused"]
    assert out["choices"] == {"AF1Qip0000": "del", "AF1Qip0001": "keep"}
    assert out["afterRepeat"] == dict(out["choices"], AF1Qip0002="del")
    assert out["keys"] == [] and out["blocked"] == ["AF1Qip0039"] and "Ya hay fotos" in out["reason"]
    assert out["cancelled"] == [] and out["actual"] == ["AF1Qip0000", "AF1Qip0002"]
    assert out["trash"] == 0 and out["unmarked"] == [] and out["newAccount"]
    assert out["partial"] == ["AF1Qip0000"] and "Proceso detenido" in out["partialReport"]
    assert out["recovered"] == dict(out["afterRepeat"], AF1Qip0003="arch")
