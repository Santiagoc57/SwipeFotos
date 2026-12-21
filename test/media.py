"""Synthetic local integration test. FFMPEG must point to a local ffmpeg binary."""
import base64
import os
from pathlib import Path
import sqlite3
import subprocess
import sys
import tempfile
from PIL import Image, ImageDraw, ImageFont
sys.path.insert(0,str(Path(__file__).resolve().parents[1] / "native"))
import host

scope = "a"*64
with tempfile.TemporaryDirectory() as folder:
    path = Path(folder)
    (path/"media").symlink_to(os.environ.get("SWIPE_MEDIA",host.DIRECTORY/"media"))
    host.DIRECTORY = path
    image = Image.new("RGB",(1100,300),"white")
    ImageDraw.Draw(image).text((50,100),"FACTURA 2026",fill="black",font=ImageFont.truetype("/System/Library/Fonts/Supplemental/Arial.ttf",90))
    image.save(path/"doc.jpg")
    subprocess.run([os.environ.get("FFMPEG","ffmpeg"), "-loglevel","error","-f","lavfi","-i","testsrc2=size=320x240:rate=12",
                    "-f","lavfi","-i","sine=frequency=440","-t","4","-c:v","libx264","-c:a","aac",str(path/"clip.mp4")],check=True)
    db = sqlite3.connect(":memory:")
    db.execute("create table photos(account text,source text,id text,vector blob, primary key(account,source,id))")
    model=host.Model()
    def call(op, **fields):
        return host.handle(db,model,dict(op=op,scope=scope,id="movie",**fields))
    try:
        item=dict(id="receipt",dataUrl="data:image/jpeg;base64,"+base64.b64encode((path/"doc.jpg").read_bytes()).decode())
        result=call("ocr",items=[item])
        print(result,flush=True)
        assert "FACTURA" in result["texts"]["receipt"]
        quality=call("faces",items=[item])["faces"]["receipt"]
        assert quality == dict(version=1,count=0,open=0,closed=0,sharp=0,measured=0),quality
        print("Vision completed, no face data retained for document")
        call("videoStart")
        data=(path/"clip.mp4").read_bytes()
        for offset in range(0,len(data),65536):
            call("videoPart",data=base64.b64encode(data[offset:offset+65536]).decode())
        result=call("videoEnd")
        print(result,flush=True)
        assert result["frames"]>=2 and result["sound"]
        found=call("search",text="un sonido agudo")
        print(found)
        assert found["ids"]==["movie"] and "movie" in found["moments"]
        assert call("status")["count"]==0
        db.execute("INSERT INTO photos SELECT account,source,'copy',vector FROM photos WHERE id='movie'")
        pairs=call("neighbors",start=True,finish=True,items=[["movie",4],["copy",4]])
        assert pairs["videos"]==2 and pairs["images"]==0 and pairs["pairs"]==[[0,1,10000]]
        db.execute("DELETE FROM photos WHERE id='copy' AND source LIKE '%#frame:%'")
        assert not call("neighbors",start=True,finish=True,items=[["movie",4],["copy",4]])["pairs"]
    finally:
        model.close()
        db.close()
