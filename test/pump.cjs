const assert=require("node:assert/strict");
const vm=require("node:vm"),fs=require("node:fs");
const data={},listeners=new Set();
global.chrome={storage:{
  local:{async get(keys){return Object.fromEntries([keys].flat().filter(k=>data[k]).map(k=>[k,structuredClone(data[k])]));},
    async set(map){Object.assign(data,structuredClone(map));
      for(const listener of listeners)listener(Object.fromEntries(Object.entries(map).map(([k,v])=>[k,{newValue:v}])),"local");},
    async getKeys(){return Object.keys(data);}},
  onChanged:{addListener:l=>listeners.add(l),removeListener:l=>listeners.delete(l)}
}};
global.SwipeLibrary=require("../extension/library.js");
global.SwipeSync=require("../extension/sync.js");
global.SwipeInsights=require("../extension/insights.js");
const scope="a".repeat(64),prefix=SwipeLibrary.prefix(scope),key=n=>SwipeInsights.key(scope,n);
for(let i=0;i<40;i++)data[prefix+i]={video:i<15,category:i<15?"video":"document",preview:"mock"};
data[prefix+"trashed"]={preview:"mock",unavailable:"trash"};
data[key("preferences")]={rules:["document"]};
data[key("exception:17")]=true;
let paused=true;
global.SwipeDigUp={connect:()=>({close(){}}),indexItems:async ({items})=>{
  for(const it of items)data[prefix+it.id].fp={};
  if(paused)await chrome.storage.local.set({[key("preferences")]:{paused:true}});
  return {done:items.length,failed:0};
}};
const source=fs.readFileSync(require.resolve("../extension/pump.js"),"utf8");
const pump=vm.runInNewContext(source+"\nSwipePump",{SwipeInsights,SwipeSync,SwipeLibrary,SwipeDigUp,chrome,AbortController,setTimeout:fn=>setImmediate(fn)});
async function run(valid){
  data[key("pump")]={run:"demo",status:"starting"};
  await pump.start({scope,run:"demo",valid,paint(){},async finish(){},
    measure:async(it,sig,alt)=>it.video?(it.id==="0"&&alt?200:0):1000});
  return data[key("pump")];
}
(async()=>{
  assert.equal((await run(()=>false)).status,"error");
  assert.equal((await run(()=>true)).status,"paused");
  paused=false;data[key("preferences")]={};
  const progress=await run(()=>true);
  assert.equal(progress.done,40);
  assert.equal(progress.status,"done");
  assert.equal(progress.measured,25);
  assert.equal(progress.videoBlocked,true);
  assert.equal(progress.alternate,1);
  assert.equal(data[key("protected:18")],"rule");
  assert.equal(data[key("protected:17")],undefined);
  assert.equal(data[key("weights")]["39"],1000);
  assert.equal(data[key("weights")]["0"],undefined);
  assert.equal(listeners.size,0);
  console.log("Verified pause/resume, account guard, hidden records, separate media sizes and protection exceptions.");
})().catch(e=>{console.error(e);process.exitCode=1});
