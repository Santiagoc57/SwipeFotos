const assert=require("node:assert/strict");
const vm=require("node:vm"),fs=require("node:fs");
const storage={};
const env=vm.createContext({chrome:{storage:{local:{
  getKeys:async()=>Object.keys(storage),
  get:async keys=>Object.fromEntries([keys].flat().map(k=>[k,storage[k]]))
}}}});
for(const file of ["insights","filters","studio"])
  vm.runInContext(fs.readFileSync(require.resolve("../extension/"+file+".js"),"utf8"),env);
const [studio,ins,groups]=vm.runInContext("[SwipeStudio,SwipeInsights,SwipeGroups]",env);
const rows=[{id:"sample",ocr:"Copia local"}];
const scope="sandbox",key=k=>ins.key(scope,k);
const group=groups.prefix(scope)+"important";
const ctx={scope,active:()=>true,available:()=>true,read:()=>({}),prefs:{},saved:[],results:rows,ctx:{info:{},decisions:{}}};
const verify=()=>studio.verifyRows(rows,ctx);
(async()=>{
  await verify();
  storage[key("protected:sample")]=true;
  await assert.rejects(verify,/protección/);delete storage[key("protected:sample")];
  storage[key("exclusions")]={terms:["copia"]};
  await assert.rejects(verify,/protección/);delete storage[key("exclusions")];
  storage[key("sharedFilters")]={version:1,groups:[],reviews:[],documents:true};
  await assert.rejects(verify,/protección/);delete storage[key("sharedFilters")];
  storage[group]={name:"Group",ids:["sample"]};
  await assert.rejects(verify,/grupos/);
  ctx.saved=[[group,storage[group]]];
  await verify();
  storage[key("important")]=[group];
  await assert.rejects(verify,/protección/);
  const saved=await groups.important(scope);
  const approvals=groups.intersections(saved,new Set(["sample"]));
  assert.ok(groups.approved(saved,["sample"],approvals));
  assert.ok(!groups.approved(saved,["sample"]));
  storage[group].ids.push("new");
  assert.ok(!groups.approved(saved,["new"],approvals));
  assert.ok(!groups.approved([["other",storage[group]]],["sample"],approvals));
  storage[group].ids=[];
  await assert.rejects(verify,/protección/);
  const smart={signals:new Map([["keep",{affinity:"keep"}]]),memoriesById:new Map([["trip","viaje"]])};
  const test=studio.localTest(studio.intent("Liberar 1 GB sin perder recuerdos"),smart);
  for(const id of ["trip","keep"])assert.equal(test({id}),false);
  assert.equal(test({ocr:"Factura de abril"}),false);
  assert.equal(test({id:"ok"}),true);
  console.log("Cross-tab locks, changed groups, permanent exclusions, preferences and safe goals OK");
})().catch(e=>{console.error(e);process.exitCode=1;});
