const assert=require("node:assert/strict");
const vm=require("node:vm"),fs=require("node:fs");
const data={};
const chrome={storage:{local:{get:async keys=>Object.fromEntries([keys].flat().map(k=>[k,data[k]]))}}};
const env=vm.createContext({chrome,atob});
for(const file of ["learn","insights","filters"])
  vm.runInContext(fs.readFileSync(require.resolve("../extension/"+file+".js"),"utf8"),env);
const [ins,groups,filters]=vm.runInContext("[SwipeInsights,SwipeGroups,SwipeFilters]",env);
const test=filters.matcher({info:{},decisions:{}},[["p",{name:"One",ids:["hidden"]}]]).test({groups:[["p","out"]],documents:true});
assert.equal(test({id:"hidden",category:"photo"}),false);
assert.equal(test({id:"receipt",category:"screenshot",ocr:"Pago exitoso"}),false);
assert.equal(test({id:"file",category:"document"}),false);
assert.equal(test({id:"screen",category:"screenshot"}),true);
const rows=Array.from({length:123},(_,i)=>({id:"id"+i,category:i%2?"junk":"travel",
  fp:{digest:"d"+i,sharp:300,bright:125,contrast:75,ratio:1,bands:Array(8).fill(i%2?255:0),
      colors:btoa(String.fromCharCode(...Array(192).fill(i%2?200:120)))}}));
const day=new Date(2026,11,18);
const today=ins.dayPlan({},rows,day);
assert.equal(today.ids.length,50);
assert.deepEqual(ins.dayPlan(today,rows.slice(20),day),today);
assert.notDeepEqual(ins.dayPlan(today,rows,new Date(2026,11,19)).ids,today.ids);
assert.equal(ins.dayPlan({},rows.slice(0,3),day).ids.length,3);
const decisions=Object.fromEntries(rows.slice(0,20).map((it,i)=>[it.id,i%2?"del":"keep"]));
const ctx={decisions,locked:new Set(["id0"]),reasons:{id1:"dup"}};
const ranked=ins.rank(rows,rows.slice(20),[rows.slice(21,23)],ctx);
assert.equal(ranked.trained,18);
assert.ok(ranked.items.length>10&&ranked.items.every(i=>i.category==="junk"&&i.id!=="id21"));
assert.equal(ins.rank(rows,rows.slice(20),[],ctx,false).trained,0);
assert.equal(ins.rank(rows.slice(0,12),[],[],ctx).trained,0);
assert.equal(ins.similar(rows[0],rows).length,61);
assert.equal(ins.similar(rows[0],rows).some(i=>i.id==="id0"||i.id==="id1"),false);
// A match can differ in color and framing. Text context can only reorder hits.
const exact={id:"copy",fp:rows[0].fp};
const hits=ins.related(rows[0],[...rows,exact],["id0","id2","id1","absent","copy","id1"],
  new Map([["id1",1],["id3",0],["absent",3]]));
assert.deepEqual(Array.from(hits,x=>x.id),["copy","id1","id2"]);
assert.deepEqual(Array.from(ins.related(rows[0],rows,["id2","id1"]),x=>x.id),["id2","id1"]);
(async()=>{
  const a=groups.prefix("A")+"p",b=groups.prefix("A")+"q";
  data[groups.alertKey("A")]=[a,b];
  data[a]={name:"Ana",ids:["id0","id1"]};data[b]={name:"Eva",ids:["id1","id2"]};
  const never=()=>{throw Error("Unexpected warning")};
  assert.equal(await groups.allow("B",["id1"],never),true);
  assert.equal(await groups.allow("A",["id3"],never),true);
  let msg="";
  assert.equal(await groups.allow("A",["id0","id1","id1"],s=>{msg=s;return false}),false);
  assert.match(msg,/Ana, Eva\n2 fotos/);
  data[a].ids.push("id8");
  assert.equal(await groups.allow("A",["id8"],()=>false),false);
  assert.equal(await groups.allow("A",["id2"],()=>true),true);
  delete data[b];
  assert.equal(await groups.allow("A",["id2"],()=>false),false);
  console.log("Daily cap, local training, duplicate winners, similarity and account-scoped warnings OK");
})().catch(e=>{console.error(e);process.exitCode=1});
