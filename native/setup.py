"""First-time macOS installation only. Never replace a registered profile or code folder."""
import argparse
import base64
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

sys.path.insert(0,str(Path(__file__).resolve().parent))
from install import ROOT, MANIFEST


def setup(show=True):
    target = Path.home() / "Applications/Swipe Fotos"
    if MANIFEST.exists() or target.exists():
        raise SystemExit("Ya existe una instalación. Actualiza su carpeta original para conservar los datos de Chrome.")
    key = (ROOT / "native/extension.public").read_text().strip()
    if len(base64.b64decode(key, validate=True)) < 256:
        raise SystemExit("Falta la identidad de la extensión.")
    target.parent.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=target.parent) as td:
        staging = Path(td)/"Swipe Fotos"
        staging.mkdir()
        for name in ["extension","native"]:
            shutil.copytree(ROOT/name,staging/name,ignore=shutil.ignore_patterns("__pycache__", ".*"))
        for name in ["EMPIEZA-AQUI.html","Instalar complemento Mac.command","Configurar IA.command","LICENSE"]:
            shutil.copy2(ROOT/name,staging/name)
        manifest = staging/"extension/manifest.json"
        config = json.loads(manifest.read_text())
        config["key"] = key
        manifest.write_text(json.dumps(config,ensure_ascii=False,indent=2)+"\n")
        staging.rename(target)
    subprocess.run([sys.executable,"-I",str(target/"native/install.py")],check=True)
    if not Path("/Applications/DigUp.app/Contents/Helpers/digup").is_file():
        print("Falta DigUp. Instálalo en Aplicaciones para activar el buscador local.")
    print("En Chrome abre chrome://extensions, activa Modo de desarrollador y pulsa Cargar descomprimida.")
    print("Selecciona la carpeta",target/"extension")
    if show:
        subprocess.run(["open","-R",str(target/"extension")])
        subprocess.run(["open","-a","Google Chrome","chrome://extensions"])


if __name__ == "__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("--no-open",action="store_true")
    setup(not parser.parse_args().no_open)
