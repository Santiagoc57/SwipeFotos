const assert=require("node:assert/strict");
global.SwipeSync=require("../extension/sync.js");
const x=require("../extension/insights.js");
for(const [ocr,kind] of [["Factura 2026","bill"],["Transacción exitosa","receipt"],["Capítulo 2","note"],["Asiento D4","ticket"],["Código QR","qr"]]){
  assert.equal(x.documentKind({ocr}),kind);
}
assert.equal(x.documentKind({qr:true}),"qr");
const shots=[0,3,6,54].map((n,i)=>({id:String(i),date:"15 de marzo de 2024, 09:22:"+String(n).padStart(2,"0"),category:"screenshot",fp:{sharp:i*100,bright:135,contrast:80},bytes:10e6}));
const cats={screenshot:shots};
const vids=[{video:true,duration:1.5,videoHash:"same"},{video:true,dark:true,videoHash:"same"}];
const bursts=x.prepare([...shots,...vids],cats,new Date("2025-01-01"));
assert.equal(bursts.length,1);
assert.equal(bursts[0].length,3);
assert.equal(cats.old.length,4);
assert.equal(cats.short.length,2);
assert.deepEqual(vids[1].flags,["Escenas negras","Copia de video"]);
assert.equal(x.best(bursts[0],new Set(),{}).id,"2");
assert.equal(x.best(bursts[0],new Set(["0"]),{}).id,"0");
assert.ok(x.match(shots[0],{from:"2024-01-01",to:"2024-04-01",decision:"keep",mb:8,max:12,text:"capturas"},"keep"));
assert.ok(!x.match(shots[0],{from:"2025-01-01"}));
assert.ok(!x.match(shots[0],{max:2}));
assert.ok(!x.match(shots[0],{decision:"none"},"del"));
console.log("Burst, old screenshots, favorites, document types, video flags and combined filters OK.");

assert.equal(typeof x.stamp("21 may 2021, 07:44"),"number");
