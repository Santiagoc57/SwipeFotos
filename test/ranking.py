"""Ideal synthetic clusters exercise the Mac neighbour search and the JS grouping together."""
from pathlib import Path
import json
import subprocess
import sys
import time

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root/"native"))
import host

records = []
for group in range(400):
    vector = host.ROW.pack(*(float(i == group) for i in range(768)))
    records.extend((f"{group}-{n}", vector) for n in range(6 if group < 37 else 5))
assert len(records) == 2037
pairs = host.image_neighbors(records)
assert len(pairs) == 37*15 + 363*10
subprocess.run(["node", "-e", """
const d=require('./extension/duplicates.js'),assert=require('node:assert/strict');
const [ids,pairs]=JSON.parse(require('node:fs').readFileSync(0,'utf8'));
const items=ids.map(id=>({id,preview:'x',fp:{digest:id}}));
const {visual,near}=d.classify(items,[],new Map(),pairs,'normal');
const groups=visual.concat(near);
assert.equal(groups.length,400);
assert.equal(new Set(groups.flat().map(i=>i.id)).size,2037);
for(const group of groups)assert.equal(new Set(group.map(i=>i.id.split('-')[0])).size,1);
console.log('400 synthetic groups, all 2037 photos accounted for');
"""],cwd=root,input=json.dumps([[k for k,_ in records],pairs]),text=True,check=True)
queries=[host.ROW.unpack(records[n][1]) for n in (0,6,12)]
start = time.perf_counter()
for i, (k,source,values) in enumerate(host.score_vectors(
        ((str(i),records[i%18][1],"photo") for i in range(40000)),queries)):
    assert values == [float(n == (i%18)//6) for n in range(3)]
assert i == 39999
print(f"40,000 synthetic vectors, 3 scores each, including validation: {time.perf_counter()-start:.3f}s")

# OCR changes the order only among results that pass every visual exclusion.
import sqlite3
class Search:
    source="fixture"
    def start(self):
        pass

    def embed(self,kind,texts):
        assert kind=="text" and len(texts)==3
        return [records[i][1] for i in (0,6,12)]

db=sqlite3.connect(":memory:")
db.execute("CREATE TABLE photos(account,source,id,vector)")
account="a"*64
db.executemany("INSERT INTO photos VALUES (?,?,?,?)", [
    (account,"fixture","match",records[0][1]),
    (account,"fixture","ocr",records[6][1]),
    (account,"fixture","omitted",records[12][1]),
    ("b"*64,"fixture","other",records[0][1])])
out=host.handle(db,Search(),dict(scope=account,op="search",text="tema",exclude=["persona"],
                                 prefer=["ocr","omitted","other"]))
assert out["ids"]==["ocr","match"]
db.close()
print("Exact text ranks first while excluded and cross-account hits stay hidden")
