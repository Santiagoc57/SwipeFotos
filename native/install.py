"""Register this unpacked extension's native host with Chrome on macOS."""
import argparse
import base64
import shutil
import tempfile
import os
import hashlib
import json
from pathlib import Path
import re
import sys
import subprocess

ROOT = Path(__file__).resolve().parents[1]
NAME = "com.swipefotos.digup"
MANIFEST = Path.home() / "Library/Application Support/Google/Chrome/NativeMessagingHosts" / (NAME + ".json")


def extension_id():
    key=json.loads((ROOT/"extension/manifest.json").read_text()).get("key")
    seed=base64.b64decode(key,validate=True) if key else str(ROOT/"extension").encode()
    digest = hashlib.sha256(seed).hexdigest()[:32]
    return "".join(chr(97 + int(c, 16)) for c in digest)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--id", default=extension_id(), help="ID en chrome://extensions")
    parser.add_argument("--remove", action="store_true")
    args = parser.parse_args()
    if sys.platform != "darwin" or not re.fullmatch("[a-p]{32}", args.id):
        parser.error("Se necesita macOS y un ID de extensión válido.")
    host = ROOT / "native/host.py"
    if MANIFEST.exists() and json.loads(MANIFEST.read_text()).get("path") != str(host):
        parser.error("Ya hay otra instalación de Swipe Fotos registrada.")
    if args.remove:
        MANIFEST.unlink(missing_ok=True)
        print("Puente retirado. No se modificó el índice.")
    else:
        directory = Path.home() / "Library/Application Support/SwipeFotos"
        directory.mkdir(mode=0o700, parents=True, exist_ok=True)
        try:
            with tempfile.TemporaryDirectory(dir=directory) as work:
                binary=Path(work)/"media"
                bundled=ROOT/"native/media-mac"
                if bundled.is_file():
                    shutil.copy2(bundled,binary)
                    binary.chmod(0o755)
                else:
                    subprocess.run(["/usr/bin/swiftc","-O",str(ROOT/"native/media.swift"),
                                    "-o",str(binary)],check=True)
                os.replace(binary,directory/"media")
        except (OSError, subprocess.CalledProcessError):
            print("No se pudo compilar el complemento multimedia. Instala las herramientas de Xcode.")
        host.chmod(0o755)
        MANIFEST.parent.mkdir(parents=True, exist_ok=True)
        MANIFEST.write_text(json.dumps({
            "name": NAME, "description": "Swipe Fotos · DigUp", "path": str(host),
            "type": "stdio", "allowed_origins": [f"chrome-extension://{args.id}/"]
        }, indent=2) + "\n")
        print("Puente registrado para Chrome:", args.id)
