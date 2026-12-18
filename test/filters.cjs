const assert=require("node:assert/strict");
const vm=require("node:vm"),fs=require("node:fs");
const data={},alarms=new Map(),tabs=new Map(),changes=[];
function storage(d={}){
  return {getKeys:async()=>Object.keys(d),get:async keys=>Object.fromEntries([keys].flat().filter(k=>k in d).map(k=>[k,structuredClone(d[k])])),
    set:async patch=>Object.assign(d,structuredClone(patch)),remove:async keys=>[keys].flat().forEach(k=>delete d[k])};
}
let alarm,listener;
const empty={addListener(){}};
const chrome={storage:{local:storage(data),session:storage(),onChanged:{addListener:f=>changes.push(f)}},
  alarms:{onAlarm:{addListener:f=>alarm=f},get:async k=>alarms.get(k),create:async(k,v)=>alarms.set(k,v)},
  runtime:{id:"ext",onStartup:empty,onInstalled:empty,onConnect:empty,onMessage:{addListener:f=>listener=f}},
  tabs:{onRemoved:empty,create:async opt=>{assert.equal(opt.active,false);return {id:tabs.size+11}},
    get:async id=>tabs.get(id),update:async(id,opt)=>tabs.set(id,opt),remove:async id=>tabs.delete(id)}};
const context=vm.createContext({chrome,URL,crypto,TextEncoder,TextDecoder,importScripts:(...files)=>files.forEach(load)});
function load(name){vm.runInContext(fs.readFileSync(require.resolve("../extension/"+name),"utf8"),context)}
load("background.js");
(async()=>{
  const scope="a".repeat(64),key="swipefotos:v2:"+scope+":filterGroup:uuid";
  const url="https://photos.google.com/u/1/search/test123";
  const send=(action,msg={},id=5,source=url)=>new Promise(resolve=>listener({target:"library",scope,key,action,...msg},
     {id:"ext",frameId:0,tab:{id},url:source},resolve));
  data[key]={ids:["1","2"],name:"Demo"};
  const save=ids=>send("filterSave",{name:"Demo",ids,link:true});
  assert.equal(await save(["5","6"]),false);
  assert.equal((await save(["1","2","3"])).auto,true);
  const event=async(oldValue,newValue)=>{
    for(const f of changes)f({["swipefotos:v2:"+scope+":digup:abc"]:{oldValue,newValue}},"local");
    await new Promise(resolve=>setImmediate(resolve));
  };
  await event({fp:{digest:"old"}},{fp:{digest:"new"}});
  assert.equal(alarms.get("swipe-duplicates:"+scope).delayInMinutes,1);
  alarms.clear();
  await event({fp:{}},{fp:{}});assert.equal(alarms.size,0);
  await event(null,{fp:{}});await event({},{fp:{}});
  assert.equal(alarms.size,1);
  const [name]=alarms.keys();alarms.clear();
  await alarm({name});assert.equal(tabs.size,1);assert.equal(tabs.get(11).url,url);
  const t=await send("take",{},11);
  assert.equal(t.task,"filter");assert.equal(await send("take",{},11),null);
  const rules={groups:[key],docs:["bill"],terms:["póliza"]};
  const pre="swipefotos:v2:"+scope+":";
  data[pre+"digup:doc"]={ocr:"factura 123"};
  data[pre+"digup:contract"]={ocr:"POLIZA familiar"};
  data[pre+"digup:other"]={ocr:"recibo"};
  data[pre+"protected:1"]=123;
  assert.equal((await send("saveExclusions",{rules})).count,5);
  assert.equal(data[pre+"protected:1"],123);
  for(const id of ["2","3","doc","contract"])assert.equal(data[pre+"protected:"+id],"permanent");
  assert.equal(data[pre+"protected:other"],undefined);
  assert.equal(await send("filterRemove"),false);
  const done=(ids,id=11)=>send("filterResult",{ids,run:t.run},id);
  assert.equal(await done(["1","4"],12),false);
  await send("filterNow");assert.equal(tabs.size,1);
  assert.equal(await done(["1","4"]),true);
  assert.deepEqual(data[key].ids,["1","2","3","4"]);
  assert.equal(data[pre+"protected:4"],"permanent");
  data[pre+"exception:later"]=true;
  await vm.runInContext('SwipeInsights.protect("'+scope+'",[{id:"later",ocr:"Factura nueva"}])',context);
  assert.equal(data[pre+"protected:later"],"permanent");
  assert.equal((await send("saveExclusions",{rules:{groups:[],docs:[],terms:[]}})).count,0);
  assert.equal(data[pre+"protected:later"],"permanent");
  assert.equal(await done(["1","5"]),false);
  await send("filterNow");
  const t2=await send("take",{},12);
  assert.equal(await send("filterResult",{run:t2.run,ids:[]},12),false);
  assert.ok(data[key].error);assert.equal(data[key].ids.length,4);
  await send("filterNow");const t3=await send("take",{},13);
  await send("filterAuto",{enabled:false});
  assert.equal(await send("filterResult",{run:t3.run,ids:["1","6"]},13),false);
  await alarm({name});assert.equal(tabs.size,3);
  await send("filterAuto",{enabled:true});
  data[key].source="//example.com/search/test";
  await alarm({name});assert.equal(tabs.size,3);
  await send("filterRemove");assert.equal(data[key],undefined);
  console.log("Group linking, index alarms, account routing, deduplication, failed scans, disabled groups and removal OK");
})().catch(e=>{console.error(e);process.exitCode=1;});
