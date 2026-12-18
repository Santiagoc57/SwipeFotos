"""Offline integration test with the real DigUp worker, synthetic images, temporary SQLite."""
import base64
import io
import json
from pathlib import Path
import struct
import sqlite3
import subprocess
import sys
import tempfile
from PIL import Image, ImageDraw

root = Path(__file__).resolve().parents[1]
account = "a" * 64


def sample(key, color):
    im = Image.new("RGB", (320, 320), "white")
    d = ImageDraw.Draw(im)
    if key == "circle":
        d.ellipse((35, 35, 285, 285), fill=color)
    elif key == "square":
        d.rectangle((35, 35, 285, 285), fill=color)
    elif key == "shifted":
        d.rectangle((80, 50, 300, 270), fill=color)
    else:
        d.polygon([(160, 24), (32, 280), (288, 280)], fill=color)
    f = io.BytesIO()
    im.save(f, "JPEG")
    return {"id": key, "dataUrl": "data:image/jpeg;base64," + base64.b64encode(f.getvalue()).decode()}


def call(op, scope=account, **fields):
    data = json.dumps(dict(op=op, scope=scope, **fields)).encode()
    proc.stdin.write(struct.pack("=I", len(data)) + data)
    proc.stdin.flush()
    size, = struct.unpack("=I", proc.stdout.read(4))
    result = json.loads(proc.stdout.read(size))
    print(op, result if len(result.get("ids", []))<10 else len(result["ids"]))
    assert result["ok"], result
    return result


with tempfile.TemporaryDirectory() as folder:
    for run in range(2):
        proc = subprocess.Popen([sys.executable, "-I", "-c",
            "import sys;sys.path.insert(0,sys.argv[1]);import host;host.DIRECTORY=host.Path(sys.argv[2]);host.main()",
            str(root / "native"), folder], stdin=subprocess.PIPE, stdout=subprocess.PIPE)
        try:
            if run == 0:
                assert call("status")["count"] == 0
                images = [sample("circle", "red"), sample("square", "blue"), sample("triangle", "green")]
                assert len(call("index", items=images)["indexed"]) == 3
                assert len(call("classify", ids=["square", "circle", "triangle"])["categories"]) == 3
                assert call("cached", ids=["square", "missing"])["ids"] == ["square"]
            else:
                assert call("status")["count"] == 3
                assert call("status", scope="b"*64)["count"] == 0
                for text, expected in [("un círculo rojo", "circle"), ("un cuadrado azul", "square"),
                                       ("un triángulo verde", "triangle")]:
                    hits = call("search", text=text)
                    assert hits["ids"][0] == expected
                    assert call("search", text=text, offset=1)["ids"] == hits["ids"][1:]
                filtered = call("search", text="geometric shape", exclude=["a red circle"])
                assert filtered["filters"] and "circle" not in filtered["ids"]
                with sqlite3.connect(Path(folder) / "digup.sqlite") as db:
                    db.executemany("INSERT INTO photos SELECT account,source,?,vector FROM photos WHERE id='square'",
                                   [(f"copy{n}",) for n in range(250)])
                    db.execute("INSERT INTO photos SELECT ?,source,'foreign',vector FROM photos WHERE id='square'", ("b"*64,))
                    db.execute("INSERT INTO photos SELECT account,source||'#audio:0','voice',vector FROM photos WHERE id='square'")
                assert not call("similar", id="square", scope="b"*64)["indexed"]
                assert not call("similar", id="unknown")["indexed"]
                hits = call("similar", id="square")
                assert hits["indexed"] and set(hits["ids"]) == {f"copy{n}" for n in range(250)}
                with sqlite3.connect(Path(folder) / "digup.sqlite") as db:
                    db.execute("DELETE FROM photos WHERE id='voice'")
                ids = []
                while True:
                    page = call("search", text="un cuadrado azul", offset=len(ids))
                    ids.extend(page["ids"])
                    if not page["more"]:
                        break
                assert len(ids) == len(set(ids)) == 253
                assert call("index", items=[sample("shifted", "blue")])["indexed"] == ["shifted"]
                assert "square" in call("similar", id="shifted")["ids"]
                assert call("neighbors", start=True, items=[["square", None], ["unknown", None]])["pending"]
                adjacent = call("neighbors", finish=True, items=[["shifted", None], ["copy0", None], ["foreign", None]])
                assert adjacent["images"] == 3 and adjacent["videos"] == 0
                assert any(i == 0 and j == 3 and score >= 9999 for i,j,score in adjacent["pairs"])
                assert call("clear")["count"] == call("status")["count"] == 0
        finally:
            proc.stdin.close()
            proc.wait(timeout=10)
            proc.stdout.close()
