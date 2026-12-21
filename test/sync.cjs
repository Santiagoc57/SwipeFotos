const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const sync = require("../extension/sync.js");
global.SwipeLibrary = require("../extension/library.js");

function storage() {
  const data = {};
  return {
    getKeys: async()=>Object.keys(data),
    get:async keys=>Object.fromEntries([keys].flat().filter(k=>k in data).map(k=>[k,structuredClone(data[k])])),
    set:async patch=>Object.assign(data,structuredClone(patch)),
    remove:async keys=>[keys].flat().forEach(k=>delete data[k]),
  };
}
(async()=>{
  let alarm, updated, removed, listener, launch;
  const session=storage(),local=storage();
  global.chrome={
    storage:{local,session},action:{onClicked:{addListener(fn){launch=fn;}}},
    runtime:{id:"extension",onConnect:{addListener(){}},onStartup:{addListener(){}},
      onMessage:{addListener(fn){listener=fn;}}},
    alarms:{onAlarm:{addListener(fn){alarm=fn;}}},
    tabs:{onRemoved:{addListener(){}},create:async()=>({id:33}),update:async(id,opt)=>{updated=opt.url;},
      get:async()=>({active:false,url:updated}),remove:async id=>{removed=id;}},
  };
  const scope="a".repeat(64), pre=SwipeLibrary.prefix(scope);
  const job={run:"r1",full:true,added:0,reused:0,trash:0,warnings:[],acct:"/u/1",daily:true};
  const a={id:"a",date:"14 de enero de 2025",category:"travel"};
  const b={id:"b",date:"15 ene 2025",category:"travel"};
  const c={id:"c",date:"16 ene 2025",position:{width:1050,extent:8000,y:3600,time:Date.now(),slot:""},favorite:true};
  const events=sync.events([c,b,a,{date:"19 ene 2025"},{date:""}]);
  assert.equal(events.length,1);
  assert.ok(events[0].travel);
  await sync.record(scope,[a,b,c],"photos",job);
  await sync.record(scope,[a,b,c],"photos",job);
  assert.equal(job.added,3);
  await sync.record(scope,[b,{id:"unknown"}],"trash",job);
  assert.equal(job.trash,1);
  const row=async id=>(await local.get(pre+id))[pre+id];
  assert.equal((await row("a")).month,"2025-01");
  assert.deepEqual((await row("c")).position,c.position);
  assert.equal((await row("c")).favorite,true);
  assert.equal((await row("b")).unavailable,"trash");
  await local.set({["swipefotos:v2:"+scope+":global"]:{d:{orphan:"del"}}});
  await sync.record(scope,[{id:"orphan"},{id:"unknown"}],"trash",job);
  assert.equal((await row("orphan")).location,"trash");
  assert.equal(await row("unknown"),undefined);
  assert.equal(await row("unknown"),undefined);
  Object.assign(job,{run:"r2",full:false});
  await sync.record(scope,[b],"photos",job);
  await sync.finish(scope,job);
  assert.equal((await row("b")).unavailable,"");
  assert.equal((await row("a")).unavailable,"");
  job.full=true; job.warnings=["Archivo inaccesible"];
  await sync.finish(scope,job);
  assert.equal((await row("a")).unavailable,"");
  job.warnings=[];
  await sync.record(scope,[a],"archive",job);
  await sync.finish(scope,job);
  assert.equal((await row("a")).location,"archive");
  assert.equal((await row("c")).unavailable,"missing");

  vm.runInNewContext(fs.readFileSync(require.resolve("../extension/background.js"),"utf8"),{chrome,crypto,URL,SwipeLibrary,store:local,SwipeGroups:{prefix:s=>"swipefotos:v2:"+s+":filterGroup:"},SwipeCleanup:require("../extension/cleanup.js"),importScripts(){}});
  await alarm({name:"swipe-sync:"+scope});
  assert.equal(updated,"https://photos.google.com/u/1/");
  const send=(action,id,run)=>new Promise(resolve=>listener({target:"library",scope,action,run},
    {id:"extension",frameId:0,url:updated,tab:{id}},resolve));
  assert.equal(await send("take",32),null);
  const ticket=await send("take",33);
  assert.equal(ticket.scope,scope);
  assert.equal(await send("take",33),null);
  await send("finished",33,"unrelated");
  assert.equal(removed,undefined);
  await send("finished",33,ticket.run);
  assert.equal(removed,33);
  await launch({id:22,url:"https://photos.google.com/u/2/search/test"});
  assert.equal(updated,"https://photos.google.com/u/2/");
  assert.equal((await send("take",33)).task,"panel");
  chrome.tabs.sendMessage=async(id,payload)=>id===22&&payload.target==="open-panel";
  await launch({id:22,url:updated});
  assert.equal(await send("take",33),null);
  const sendBatch=ids=>new Promise(resolve=>listener({target:"library",scope,action:"batch",ids,kind:"del",area:"archive"},
    {id:"extension",frameId:0,url:"https://photos.google.com/u/2/search/query",tab:{id:8}},resolve));
  assert.equal(await sendBatch(["x","x"]),false);
  const jobs=await Promise.all([sendBatch(["x","y"]),sendBatch(["z"]),sendBatch(["x"]),sendBatch(["a"])]);
  assert.ok(jobs[0].created);
  assert.ok(jobs.slice(1).every(job=>job.busy));
  const report=(action,id,state)=>new Promise(resolve=>listener({target:"library",scope,action,state,created:jobs[0].created},
    {id:"extension",frameId:0,url:updated,tab:{id}},resolve));
  assert.equal((await report("batchStatus",8)).state,"preparing");
  assert.equal(await report("batchState",8,"ready"),false);
  const batch=await send("take",33);
  assert.equal(batch.task,"batch");
  assert.equal(batch.ids.join(","),"x,y");
  assert.equal(await send("take",33),null);
  assert.equal(await report("batchState",33,"failed"),true);
  assert.equal((await report("batchStatus",8)).state,"failed");
  assert.equal((await sendBatch(["z"])).busy,true);
  assert.equal(updated,"https://photos.google.com/u/2/archive");
  chrome.tabs.get=async()=>{throw Error("Closed");};
  assert.equal((await report("batchStatus",8)).state,"closed");
  chrome.tabs.get=async()=>({url:updated});
  const retry=await sendBatch(["z"]);
  assert.ok(retry.created);
  assert.ok(await new Promise(resolve=>listener({target:"library",scope,action:"batchState",state:"failed",created:retry.created},
    {id:"extension",frameId:0,url:updated,tab:{id:33}},resolve)));
  assert.equal(await send("take",33),null); // stale ticket cannot restart a failed job
  chrome.tabs.get=async()=>{throw Error("Closed");};
  const sendQueue=(action,id,extra={})=>new Promise(resolve=>listener({target:"library",scope,action,...extra},
    {id:"extension",frameId:0,url:updated,tab:{id}},resolve));
  const part={area:"photos",kind:"del",ids:["a","b"]};
  assert.equal(await sendQueue("batch",8,{...part,queue:[{ids:["b"],area:"photos"}]}),false);
  const queue=[{ids:["c"],area:"photos"},{ids:["d"],area:"archive"},{ids:["e"],area:"archive"}];
  const {created}=await sendQueue("batch",8,{...part,queue});
  chrome.tabs.get=async()=>({url:updated});
  const first=await send("take",33);
  assert.equal(first.total,4);
  assert.equal(first.queueSize,5);assert.equal(first.moved,0);
  assert.equal(first.ids.join(),"a,b");
  assert.equal(first.ahead.join(),"c");
  const advance=(index,count)=>sendQueue("batchAdvance",33,{created,index,count});
  const ready=index=>sendQueue("batchState",33,{created,index,state:"ready",
    timing:{locateMs:123,selectMs:index===1?-1:456,extra:"ignored"}});
  assert.equal(await advance(0,2),false);
  assert.ok(await ready(0));
  assert.equal(await advance(0,3),false);
  assert.equal(await sendQueue("batchAdvance",8,{created,index:0,count:2}),false);
  assert.equal((await advance(0,2)).next.ids.join(),"c");
  assert.equal(await advance(0,2),false);
  assert.ok(await ready(1));
  assert.equal((await advance(1,1)).navigate,"/u/2/archive");
  updated="https://photos.google.com/u/2/archive";
  const archive=await send("take",33);
  assert.equal(archive.ids.join(),"d");
  assert.equal(archive.moved,3);assert.equal(archive.queueSize,5);
  assert.equal(archive.ahead.join(),"e");
  assert.ok(await ready(2));
  assert.equal((await advance(2,1)).next.ids.join(),"e");
  assert.ok(await ready(3));
  assert.ok((await advance(3,1)).finished);
  assert.equal((await sendQueue("batchStatus",8,{created})).index,4);
  assert.equal(await advance(2,1),false);
  const cleanup=require("../extension/cleanup.js");
  const history=(await sendQueue("cleanupReport",8)).rows;
  assert.equal(history.filter(r=>r.state==="confirmed").length,4);
  assert.equal(cleanup.stats(history).count,5);
  const timed=history.find(r=>r.created===created&&r.index===0);
  assert.deepEqual(timed.timing,{locateMs:123,selectMs:456,confirmMs:timed.confirmedAt-timed.readyAt});
  assert.equal(history.find(r=>r.created===created&&r.index===1).timing,undefined);
  assert.equal(history.filter(r=>r.state==="stopped").length,2);
  assert.equal((await cleanup.list("b".repeat(64))).length,0);
  await session.remove("active-batch:"+scope);
  await local.set({[pre+"a1"]:{bytes:150},[pre+"b1"]:{alternateBytes:3000},[pre+"c1"]:{bytes:20}});
  const newer=await sendBatch(["a1","b1","c1"]);
  assert.ok(await sendQueue("batchState",33,{created:newer.created,state:"ready",index:0}));
  const find=async()=> (await sendQueue("cleanupReport",8)).rows.find(r=>r.ids.includes("a1"));
  assert.equal((await find()).state,"ready");
  await session.remove("active-batch:"+scope); // browser restart
  const pending=await find();
  assert.equal(pending.state,"pending");
  assert.equal((await sendBatch(["a1"])).pending,true);
  const checked=pending.readyAt+100;
  await local.set({[pre+"a1"]:{checked,location:"trash",unavailable:"trash"},
    [pre+"b1"]:{checked,location:"photos",seenRun:"new"},
    [pre+"c1"]:{checked,unavailable:"missing"},
    [sync.key(scope)]:{run:"new",last:checked,warnings:[]}});
  const partial=await find();
  assert.deepEqual(cleanup.pending(partial),["c1"]);
  assert.equal(partial.present.length,1);
  assert.deepEqual(cleanup.stats([partial,partial]),{count:1,measured:1,bytes:150});
  await local.set({[pre+"c1"]:{checked,location:"trash",unavailable:"trash"}});
  assert.equal((await find()).state,"partial");
  assert.deepEqual(cleanup.stats([await find()]),{count:2,measured:2,bytes:170});
  const groupKey="swipefotos:v2:"+scope+":filterGroup:test";
  assert.equal(await sendQueue("batch",8,{...part,ids:["check1"],approvals:[[groupKey,["other"]]]}),false);
  const auto=await sendQueue("batch",8,{...part,ids:["check1","check2"],approvals:[[groupKey,["check1","check3"]]],automatic:true,criteria:"demo",queue:[{ids:["check3"],area:"photos"}]});
  const resumeKey="swipefotos:v2:"+scope+":resumeQueue";
  const pendingIds=async()=> (await local.get(resumeKey))[resumeKey]?.ids.join();
  assert.equal(await pendingIds(),"check1,check2,check3");
  const issued=await send("take",33);
  assert.equal(issued.automatic,true);
  assert.equal(issued.approvals[0][1].join(),"check1");
  const params={created:auto.created,index:0};
  assert.equal(await sendQueue("checkTrash",33,params),false);
  await sendQueue("batchState",33,{...params,state:"ready"});
  assert.equal(await sendQueue("checkTrash",8,params),false);
  assert.equal(await sendQueue("checkTrash",33,params),"/u/2/trash");
  updated="https://photos.google.com/u/2/trash";
  assert.equal((await send("take",33)).task,"trashCheck");
  assert.equal(await send("take",33),null);
  const proceed=()=>sendQueue("batchAdvance",33,{...params,count:2});
  const inTrash={location:"trash",unavailable:"trash",checked:auto.created+2000};
  await local.set({[pre+"check1"]:inTrash});
  assert.equal(await proceed(),false);
  await local.set({[pre+"check2"]:inTrash});
  assert.equal((await proceed()).navigate,"/u/2/");
  updated="https://photos.google.com/u/2/";
  const follow=await send("take",33);
  assert.equal(follow.ids.join(),"check3");
  assert.equal(await pendingIds(),"check3");
  assert.equal(follow.moved,2);assert.equal(follow.queueSize,3);
  assert.equal(follow.approvals[0][1].join(),"check3");
  await session.remove("active-batch:"+scope);
  const subset=Array.from({length:40},(_,i)=>"keep"+i);
  const reduced=await sendQueue("batch",8,{...part,ids:subset,automatic:true});
  await send("take",33);
  const trim=ids=>sendQueue("omitUnlocated",33,{created:reduced.created,index:0,ids});
  assert.equal(await trim(["bad"]),false);
  assert.equal(await trim(subset.slice(0,3)),false);
  await local.set(Object.fromEntries(subset.slice(0,25).map(id=>[pre+id,{groupedTile:true,tileLabelChecked:true}])));
  assert.equal(await trim(subset),false);
  assert.equal(await trim(subset.slice(0,28)),false);
  assert.equal((await trim(subset.slice(0,27))).ids.length,13);
  assert.equal(await trim([subset[3]]),false);
  assert.ok(await sendQueue("batchState",33,{created:reduced.created,state:"ready",index:0}));
  assert.equal(await sendQueue("batchAdvance",33,{created:reduced.created,index:0,count:40}),false);
  assert.ok((await sendQueue("batchAdvance",33,{created:reduced.created,index:0,count:13})).finished);
  const receipt=(await sendQueue("cleanupReport",8)).rows.find(r=>r.created===reduced.created);
  assert.deepEqual(receipt.ids,subset.slice(27));assert.equal(receipt.sizes.length,13);
  assert.equal((await sendQueue("batchStatus",8,{created:reduced.created})).omitted.length,27);
  await session.remove("active-batch:"+scope);
  const one={...part,individual:true,ids:["group1"],queue:[{area:"photos",ids:["group2"]},{area:"archive",ids:["group3"]}]};
  assert.equal(await sendQueue("batch",8,{...part,individual:true}),false);
  assert.equal(await sendQueue("batch",8,{...one,automatic:true}),false);
  assert.equal(await sendQueue("batch",8,{...one,includeOld:true}),false);
  const base="https://photos.google.com/u/2";
  updated=base+"/";
  const run=await sendQueue("batch",8,one);
  const single={created:run.created,index:0};
  assert.equal(updated,base+"/photo/group1");
  const review=await send("take",33);
  assert.equal(review.task,"individual");
  assert.equal(review.automatic,false);
  assert.equal(await send("take",33),null);
  assert.equal(await sendQueue("skipIndividual",8,single),false);
  assert.equal((await sendQueue("skipIndividual",33,single)).navigate,"/u/2/photo/group2");
  updated=base+"/photo/group2";
  const two=await send("take",33);
  assert.equal(two.omitted,1);
  single.index=1;
  updated=base+"/photo/wrong";
  assert.equal(await sendQueue("batchState",33,{...single,state:"ready"}),false);
  updated=base+"/photo/group2";
  assert.ok(await sendQueue("batchState",33,{...single,state:"ready"}));
  assert.equal(await sendQueue("batchAdvance",33,{...single,count:1}),false);
  updated="https://photos.google.com/u/1/photo/next";
  assert.equal(await sendQueue("checkTrash",33,single),false);
  updated=base+"/photo/next";
  assert.equal(await sendQueue("checkTrash",33,single),"/u/2/trash");
  updated=base+"/trash";
  assert.equal((await send("take",33)).task,"trashCheck");
  const nextPhoto=()=>sendQueue("batchAdvance",33,{...single,count:1});
  await local.set({[pre+"group1"]:{...inTrash,checked:run.created+150}});
  assert.equal(await nextPhoto(),false);
  await local.set({[pre+"group2"]:{...inTrash,checked:run.created+150}});
  assert.equal((await nextPhoto()).navigate,"/u/2/photo/group3");
  updated=base+"/photo/group3";
  assert.equal((await send("take",33)).moved,1);
  assert.ok((await sendQueue("skipIndividual",33,{...single,index:2})).finished);
  await session.remove("active-batch:"+scope);
  updated=base+"/";
  const groupPart=id=>({area:"photos",detail:true,ids:[id]});
  const combined={...part,ids:["normal"],bulk:true,automatic:true,localGroups:[],criteria:"{}",approvals:[],
    queue:["ambiguous","valid","reserved"].map(groupPart)};
  for(const changes of [{automatic:false},{bulk:false},{includeOld:true},{queue:[groupPart("normal")]},
    {queue:[{...groupPart("bad"),ids:["bad","bad2"]}]},{queue:[groupPart("bad"),{area:"photos",ids:["z"]}]}])
    assert.equal(await sendQueue("batch",8,{...combined,...changes}),false);
  const mixed=await sendQueue("batch",8,combined);
  const args=index=>({created:mixed.created,index});
  const grid=await send("take",33);
  assert.ok(grid.automatic&&grid.bulk&&!grid.individual&&!grid.ahead);
  assert.ok(await sendQueue("batchState",33,{...args(0),state:"ready"}));
  assert.equal((await sendQueue("batchAdvance",33,{...args(0),count:1})).navigate,"/u/2/photo/ambiguous");
  updated=base+"/photo/ambiguous";
  const singleAuto=await send("take",33);
  assert.ok(singleAuto.automatic&&singleAuto.bulk&&singleAuto.individual);
  assert.equal((await sendQueue("skipIndividual",33,args(1))).navigate,"/u/2/photo/valid");
  updated=base+"/photo/valid";
  assert.equal((await send("take",33)).omitted,1);
  assert.ok(await sendQueue("batchState",33,{...args(2),state:"ready"}));
  assert.equal(await sendQueue("checkTrash",33,args(2)),"/u/2/trash");
  updated=base+"/trash";
  assert.equal((await send("take",33)).task,"trashCheck");
  assert.equal(await sendQueue("batchAdvance",33,{...args(2),count:1}),false);
  await local.set({[pre+"valid"]:{...inTrash,checked:mixed.created+200}});
  assert.equal((await sendQueue("batchAdvance",33,{...args(2),count:1})).navigate,"/u/2/photo/reserved");
  updated=base+"/photo/reserved";
  assert.equal((await send("take",33)).moved,2);
  assert.ok(await sendQueue("batchState",33,{...args(3),state:"ready"}));
  assert.equal(await sendQueue("checkTrash",33,args(3)),"/u/2/trash");
  updated=base+"/trash";
  await send("take",33);
  assert.ok((await sendQueue("skipIndividual",33,args(3))).finished);
  const outcomes=(await sendQueue("cleanupReport",8)).rows.filter(r=>r.created===mixed.created);
  assert.equal(outcomes.find(r=>r.index===3).state,"pending");
  assert.equal(outcomes.find(r=>r.index===2).state,"confirmed");
  await session.remove("active-batch:"+scope);
  updated=base+"/";
  const newlyGrouped=await sendQueue("batch",8,{...combined,ids:["main","wasSingle"],queue:undefined});
  await send("take",33);
  const currentStep={created:newlyGrouped.created,index:0};
  await local.set({[pre+"wasSingle"]:{groupedTile:true,tileLabelChecked:true,preview:"saved.jpg"}});
  const routed=await sendQueue("omitUnlocated",33,{...currentStep,ids:["wasSingle"]});
  assert.equal(routed.omitted,0);
  assert.equal(routed.ids.join(","),"main");
  assert.ok(await sendQueue("batchState",33,{...currentStep,state:"ready"}));
  assert.equal((await sendQueue("batchAdvance",33,{...currentStep,count:1})).navigate,"/u/2/photo/wasSingle");
  console.log("Combined grid and detail queue with skipped and pending steps OK");
  console.log("Guided queue checks tab, account, photo URL and exact trash receipt OK");
  console.log("Only verified IDs retained in narrowed receipt.");
  console.log("Recovery from a missing notification requires all selected IDs in trash.");
  console.log("Durable history, partial sync, retry guard, account isolation and deduplicated sizes OK");
  console.log("Ordered queue, scope, count mismatch, single-use steps and archive handoff OK");
  console.log("Reconciliation, recovery, travel grouping, scheduled tab and one-use tickets OK.");
})().catch(e=>{console.error(e);process.exitCode=1;});
