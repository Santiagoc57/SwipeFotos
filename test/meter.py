"""Offline rendering and behavior of the two phases of batch preparation."""
from pathlib import Path
import subprocess
import sys
import tempfile

ext = Path(__file__).resolve().parents[1] / "extension"
src = (ext / "content.js").read_text()
helpers = src[src.index("  function h(tag,"):src.index("  const brand =")]
panel = src[src.index("  const panel = (...kids)"):src.index("  const page = (...kids)")]
meter = src[src.index("  function batchMeter("):src.index("  async function runBatch(")]
style = (ext / "content.css").read_text() + (ext / "dashboard.css").read_text()
html = '<!DOCTYPE html><meta charset="utf-8"><style>'+style+'</style><div class="sf-root"></div><script>'+helpers+panel+meter+"""
const root=document.querySelector(".sf-root");
let stopped=false;
const m=batchMeter({ids:Array(500),index:0,total:4,kind:"del"},()=>stopped=true);
const ring=root.querySelector('[role="progressbar"]');
function check(n,label) {
  if(ring.getAttribute("aria-valuenow")!==String(n)||!ring.textContent.includes(label)||
     Math.abs(parseFloat(ring.style.getPropertyValue("--sf-complete"))-n/5)>0.01)
    throw Error("Wrong meter at "+n);
}
check(0,"localizadas");
m.locate(327,1231,0);
check(327,"localizadas");
if(!location.hash){
  m.locate(500,5000,1);
  check(500,"localizadas");
  m.select(0);
  check(0,"seleccionadas");
  m.select(287);
  check(287,"seleccionadas");
  m.select(500);
  check(500,"seleccionadas");
  root.querySelector(".sf-meter-stop").click();
  if(stopped&&root.innerText.includes("Paso 2 de 2"))document.title="PASSED";
}
</script>"""
with tempfile.TemporaryDirectory() as tmp:
    page = Path(tmp) / "meter.html"
    page.write_text(html)
    chrome = ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "--headless",
        "--disable-background-networking", "--no-first-run", "--disable-sync", "--disable-extensions",
        "--hide-scrollbars", "--user-data-dir="+tmp+"/chrome", "--window-size=620,610", "--virtual-time-budget=1500"]
    r = subprocess.run(chrome+["--dump-dom",page.as_uri()], capture_output=True, text=True, timeout=30)
    assert "<title>PASSED</title>" in r.stdout, r.stdout[:120]
    print("Located, selected, accessible counts and stop button OK")
    if len(sys.argv)>1:
        subprocess.run(chrome+["--force-prefers-reduced-motion","--screenshot="+sys.argv[1],page.as_uri()+"#preview"],
                       capture_output=True,check=True,timeout=30)
