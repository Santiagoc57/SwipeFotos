const assert=require("node:assert/strict");
const d=require("../extension/duplicates.js");
global.SwipeLibrary=require("../extension/library.js");
const sample=(id,patch={})=>({id,preview:"thumb",fp:{digest:id,ratio:1,colors:btoa("a".repeat(192)),contrast:50,bands:Array(8).fill(0)},...patch});
const a=sample("a"),b=sample("b"),c=sample("c"),e=sample("e");
b.fp.ratio=1.06;
const pair=[["a","b",9810]];
const groups=(mode,pairs=pair,rows=[a,b,c,e])=>d.classify(rows,[],new Map(),pairs,mode);
assert.equal(groups("safe").near.length,0);
assert.deepEqual(groups("normal").near,[[a,b]]);
assert.deepEqual(groups("normal",[["a","b",9100]]).visual,[]);
assert.deepEqual(groups("deep",[["a","b",9100]]).visual,[[a,b]]);
assert.deepEqual(groups("deep",[["a","b",9410],["b","c",9410]]).visual,[[b,a,c]]);
for(const flag of ["unavailable","changedMedia","refreshPreview"]){
  assert.equal(groups("deep",pair,[a,{...b,[flag]:true}]).near.length,0);
}
const proof=new Map([["a","equal"],["b","equal"],["c","another"]]);
const verified=d.classify([a,b,c],[[a,b]],proof,pair,"deep");
assert.deepEqual(verified.exact,[[a,b]]);
assert.equal(verified.near.length,0);
const video={video:true,duration:30,frames:5};
const v=sample("v",video),w=sample("w",{...video,duration:30.4});
const scenes=[["v","w",9850]];
assert.equal(groups("safe",scenes,[v,w]).video.length,0);
assert.deepEqual(groups("normal",scenes,[v,w]).video,[[v,w]]);
assert.equal(groups("deep",[],[v,w]).video.length,0);
assert.equal(groups("deep",[["v","a",9999]],[v,a]).video.length,0);
assert.equal(groups("safe",[],[v,w].map(i=>({...i,videoHash:"equal"}))).video.length,1);
(async()=>{
  const index=await d.dataset([a,b,w,v,c,e],{c:"del"});
  assert.equal(index.list.length,5);
  assert.equal(index.stamp,(await d.dataset([b,a,e,v,w],{})).stamp);
  assert.notEqual(index.stamp,(await d.dataset([b,a,e,v,w],{e:"del"})).stamp);
  const key=d.proofKey("one","a");
  const saved={[key]:{hash:"f".repeat(64),digest:"a",bytes:200}};
  global.chrome={storage:{local:{getKeys:async()=>[key],get:async()=>saved}}};
  assert.equal((await d.proofs("one",[a])).size,1);
  assert.equal((await d.proofs("one",[{...a,bytes:100}])).size,0);
  assert.equal((await d.proofs("two",[a])).size,0);
  assert.equal((await d.proofs("one",[{...a,fp:{digest:"changed"}}])).size,0);
  console.log("Sensitivity, account isolation, changed previews, non-transitive grouping, video duration and verified files OK");
})().catch(e=>{console.error(e);process.exitCode=1});

const chain=groups("deep",[["a","b",9410],["b","c",9510],["c","e",9400]]).visual;
assert.deepEqual(chain,[[b,c,a]]);
assert.deepEqual(groups("deep",[["c","b",9510],["b","a",9410],["b","c",9510]]).visual,[[b,c,a]]);
assert.equal(d.signature([c,b,a]),d.signature([b,c,a]));
assert.notEqual(d.signature([a,b]),d.signature([a,{...b,fp:{digest:"new"}}]));
