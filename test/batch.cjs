const assert=require("node:assert/strict");
const {split,suggest,candidates}=require("../extension/batch.js");
const rows=Array.from({length:1004},(_,id)=>({id:String(id),location:id<1001?"photos":"archive"}));
const batches=split(rows);
assert.deepEqual(batches.map(b=>[b.area,b.rows.length]),[["photos",500],["photos",500],["photos",1],["archive",3]]);
assert.deepEqual(batches.flatMap(b=>b.rows),rows);
const group=rows.slice(0,7), locked=new Set(["1"]);
const prior=new Map([["2","arch"],["3","keep"]]);
const draft=new Map(prior), assign=(id,value)=>draft.set(id,value);
suggest(group,group[4],prior,locked,assign);
assert.deepEqual(group.map(i=>draft.get(i.id)),["del",undefined,"arch","keep","keep","del","del"]);
suggest(group,group[5],prior,locked,assign);
assert.deepEqual(group.map(i=>draft.get(i.id)),["del",undefined,"arch","keep","del","keep","del"]);
group[6].unavailable="trash";
assert.deepEqual(candidates(group,id=>draft.get(id),locked,{"0":1}).map(i=>i.id),["4"]);
console.log("Group choices, locks, prior decisions, marked items, archive separation and chunk boundaries OK.");
const {gridRoute}=require("../extension/batch.js");
const grid={scrollHeight:2000,clientWidth:600};
const first={scope:"one",slot:"/u/0",area:"photos",created:123,index:0,ids:["a","b"],ahead:["c","d","e","f","g"]};
const second={...first,index:1,ids:["c","d","e"],ahead:[]};
const route=gridRoute(first,null,grid);
for(const [id,y] of [["c",125],["d",550],["e",1200],["f",1450],["not-in-queue",22]])route.note(id,y);
assert.equal(route.missing,1);
const previous=route.next(new Map([["a",225],["b",650]]));
assert.equal(previous.points.size,5);
for(const changed of [{scope:"other"},{created:456},{area:"archive"},{slot:"/u/1"},{index:2}]){
  assert.equal(gridRoute({...second,...changed},previous,grid).hints.size,0);
}
assert.equal(gridRoute(second,structuredClone(previous),{scrollHeight:1000,clientWidth:400}).hints.get("e"),600);
grid.scrollHeight=1800;
const follow=gridRoute(second,previous,grid);
assert.deepEqual([...follow.hints],[["c",125],["d",450],["e",1000]]);
assert.equal(follow.missing,1);
follow.note("g",888);
const third=gridRoute({...second,index:2,ids:["f","g"]},follow.next(follow.hints),grid);
assert.deepEqual([...third.hints],[["f",1250],["g",888]]);
assert.equal(third.next(third.hints),null);
const dated=Array.from({length:501},(_,id)=>({id,x:id===1?null:-id}));
const sorted=split(dated,r=>r.x);
assert.equal(sorted[0].rows[0].id,500);
assert.equal(sorted[1].rows[0].id,1);
assert.equal(dated[0].id,0);
console.log("Grid changes, queue and account isolation, date grouping and position invalidation OK");

const {movedCount}=require("../extension/batch.js");
assert.equal(movedCount("Se movieron 500 elementos a la papelera. Deshacer"),500);
assert.equal(movedCount("Se envió 1 foto a la papelera"),1);
assert.equal(movedCount("¿Mover 500 elementos a la papelera?"),null);
assert.equal(movedCount("No se movieron 500 elementos a la papelera"),null);

const {canConfirm}=require("../extension/batch.js");
const msg="¿Mover 500 elementos a la papelera? Puedes restaurar los elementos durante 60 días. Mover a la papelera";
assert.equal(canConfirm(msg,500),true);
assert.equal(canConfirm(msg,499),false);
assert.equal(canConfirm(msg+" Eliminar permanentemente",500),false);
assert.equal(canConfirm("¿Mover 500 elementos a la papelera?",500),false);
assert.equal(canConfirm("¿Mover a la papelera? Se pueden restaurar en 60 días.",500),false);

assert.equal(movedCount("Se han enviado 500 fotos a la papelera\nDeshacer\nCerrar\nCerrar"),500);
assert.equal(movedCount("No se han enviado 500 fotos a la papelera\nDeshacer\nCerrar"),null);
assert.equal(movedCount("Moviendo 500 a la papelera..."),null);
const spanish="¿Quitar de tu cuenta de Google, de los dispositivos con copia de seguridad activada y de los sitios que hayas compartido dentro de Google Fotos? Recuperarás 16,6 MB del almacenamiento de tu cuenta de Google.\nCancelar\nMover a la papelera";
assert.equal(canConfirm(spanish,500,500),true);
assert.equal(canConfirm(spanish,500,499),false);
assert.equal(canConfirm(spanish,500),false);
assert.equal(canConfirm(spanish+" Advertencia",500,500),false);
assert.equal(canConfirm(spanish.replace("Mover a la papelera","Eliminar definitivamente"),500,500),false);
const {singleDialog}=require("../extension/batch.js");
for(const prompt of ["¿Mover 1 foto a la papelera?","¿Mover esta foto a la papelera? Puedes restaurarla durante 60 días.","¿Mover este elemento a la papelera?"])
  assert.ok(singleDialog(prompt+" Cancelar Mover a la papelera"));
assert.ok(singleDialog("Move this photo to trash? Cancel Move to trash"));
for(const prompt of ["¿Mover 2 fotos a la papelera?", "¿Mover 1 pila de fotos a la papelera?", "Mover 1 foto a la papelera y eliminar definitivamente", "¿Quitar de tu cuenta de Google?", "¿Mover esta foto a la papelera? Incluye todas las del grupo."])
  assert.equal(singleDialog(prompt+" Cancelar Mover a la papelera"),false);
