const assert = require("node:assert/strict");
const lib = require("../extension/library.js");
assert.deepEqual(lib.months("2023-12", "2024-03"), ["2023-12", "2024-01", "2024-02", "2024-03"]);
assert.throws(() => lib.months("2024-13", "2025-02"));
assert.throws(() => lib.months("2024-12", "2024-11"));
assert.throws(() => lib.months("2025-02", "2025-02", "2025-01"));
function item(id, digest, bits = 0, color = 23) {
  return {id, bytes: 1000, fp: {digest, ratio:1, contrast:110, bright:110, sharp:22,
    colors:btoa(String.fromCharCode(color).repeat(192)), bands:[bits,1,2,3,4,5,6,7]}};
}
const a=item("a","a"), b=item("b","b",7), c=item("c","c",255);
const extra=item("extra","a"), video={...item("v","a"),video:true,bytes:120e6};
const blue=item("blue","blue",7,190);
const rows=[a,...Array.from({length:80},(_,i)=>({id:"unindexed"+i})),b,c,blue,video,extra];
assert.deepEqual(lib.duplicates(rows).map(g=>g.map(i=>i.id)), [["a","b","extra"]]);
const stats=lib.summarize(rows,{b:"del",a:"keep",v:"arch"},{});
assert.deepEqual(stats.categories.heavy,[video]);
assert.deepEqual(stats.candidates,[b,extra]);
assert.equal(stats.categories.low.includes(video),false);
assert.equal(lib.duplicates([a,{...b,fp:{...b.fp,ratio:1.2}}]).length,0);
console.log("Month validation, cross-search matching, color/ratio, isolation of videos and totals OK.");

assert.ok(lib.mediaUrl("//lh3.googleusercontent.com/img"));
assert.ok(lib.mediaUrl("https://photos.fife.usercontent.google.com/pw/img"));
assert.ok(!lib.mediaUrl("https://lh3.googleusercontent.com.example.com/img"));
assert.ok(!lib.mediaUrl("http://photos.fife.usercontent.google.com/pw/img"));

const decisions={a:"del",v:"del",archive:"arch",missing:"del",unknown:"del",previous:"del",gone:"del",locked:"del"};
const fixture=["a","v","archive","a","locked","previous","new"].map(id=>({id,preview:"x"}));
fixture.push({id:"gone",unavailable:"trash"},{id:"missing",unavailable:"missing"});
const local=lib.partition(fixture,decisions,{previous:1},new Set(["locked"]),{v:{review:"DigUp · viaje"}},{v:20,a:10},{a:"dup"});
assert.deepEqual(local.visible.map(it=>it.id),["archive","locked","new"]);
assert.deepEqual(local.bin.filter(it=>!it.issue).map(it=>it.origin),["DigUp · viaje","Duplicados"]);
assert.deepEqual(local.bin.filter(it=>it.issue).map(it=>it.id).sort(),["missing","previous","unknown"]);
assert.equal(local.active.length,6);
console.log("Local bin merges sources, deduplicates, excludes Trash, holds unresolved items and honors locks.");

const dark={...a,fp:{...a.fp,contrast:14,bright:10,sharp:5}};
const night={...b,fp:{...b.fp,bright:18,sharp:300,contrast:120}};
const portrait={...c,fp:{...c.fp,bright:120,sharp:28,contrast:150}};
assert.deepEqual(lib.summarize([dark,night,portrait],{},{}).categories.low,[dark]);
