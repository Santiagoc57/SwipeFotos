// A Chrome-only backup must include per-photo edits without copying another account.
const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
global.SwipeLibrary=require("../extension/library.js");
const pre="swipefotos:v2:a:", key=pre+"global",single=SwipeLibrary.decisionKey;
const data={
  [key]:{d:{x:"del",y:"del",z:"arch"},m:{x:40,y:60},why:{y:"dup"}},
  [single("a","x")]:{d:"keep",t:21},
  [single("a","y")]:{d:null},
  [single("b","x")]:{d:"del"},
  [pre+"route2::photos"]:{partial:true},[pre+"resumeQueue"]:{ids:["x"]},
  [pre+"protected:x"]:true
};
global.chrome={storage:{local:{
  get:async keys=>structuredClone(Object.fromEntries([keys].flat().filter(k=>k in data).map(k=>[k,data[k]]))),
  set:async patch=>Object.assign(data,structuredClone(patch)),getKeys:async()=>Object.keys(data)
}}};
global.confirm=()=>true;
vm.runInThisContext(fs.readFileSync("extension/archive.js","utf8")+"\nclipPage=async()=>[];");
(async()=>{
  const merged=await SwipeLibrary.decisions("a");
  assert.deepEqual(merged.d,{x:"keep",z:"arch"});
  assert.deepEqual(merged.m,{});assert.deepEqual(merged.why,{});
  assert.equal((await SwipeLibrary.decisions("b")).d.x,"del");
  const pass="demo-123456789";
  const blob=await pack("a",null,null,pass);
  for(const k of Object.keys(data))delete data[k];
  await assert.rejects(combine("b",null,null,blob,pass));
  await assert.rejects(combine("a",null,null,blob.slice(0,-2),pass));
  assert.deepEqual(data,{});
  data[single("a","z")]={d:"keep"};
  assert.ok(await combine("a",null,null,blob,pass));
  assert.deepEqual((await SwipeLibrary.decisions("a")).d,{x:"keep",z:"keep"});
  assert.deepEqual(Object.keys(data).sort(),[single("a","z"),key,pre+"protected:x"].sort());
  console.log("Chrome-only encrypted backup, undo, isolation and local choices OK");
})().catch(e=>{console.error(e);process.exitCode=1});
