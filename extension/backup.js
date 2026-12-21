// Extension page only. Neither the passphrase nor the archive is exposed to the photos page.
const el = id => document.getElementById(id);
const message = text => el("status").textContent = text;
const nonceKey = "backup:" + location.hash.slice(1);
const account = chrome.storage.session.get(nonceKey).then(v => v[nonceKey]);
async function run(importing) {
  const scope=await account, pass=el("password").value;
  if (!scope) return message("Abre este panel desde Swipe Fotos.");
  if (pass.length<12) return message("Usa al menos 12 caracteres.");
  if (importing && !el("file").files.length) return message("Elige un archivo .swipe.");
  el("import").disabled=el("export").disabled=true;
  let db,native;
  try {
    message(importing?"Verificando la copia y la cuenta…":"Preparando el respaldo…");
    db=await clipDb(); if(el("vectors").checked)native=bridge(scope);
    if (importing) {
      const ok=await combine(scope,native,db,el("file").files[0],pass);
      message(ok?"Restauración terminada. Recarga las pestañas de Google Fotos.":"Restauración cancelada.");
    } else {
      const blob=await pack(scope,native,db,pass,message);
      const url=URL.createObjectURL(blob), link=document.createElement("a");
      link.download="Swipe-Fotos-"+new Date().toISOString().slice(0,10)+".swipe";
      link.href=url; link.click(); setTimeout(()=>URL.revokeObjectURL(url),60000);
      message("Copia cifrada preparada. Comprueba la descarga y guarda la contraseña por separado.");
    }
  } catch (e) { message(e.name==="OperationError"?"Cuenta o contraseña incorrecta, o archivo dañado.":e.message); }
  finally { el("password").value=""; el("import").disabled=el("export").disabled=false; db?.close(); native?.close(); }
}
el("export").onclick=()=>run(false);
el("import").onclick=()=>run(true);

async function recover(scope,slot) {
  const native=bridge(scope);
  let db;
  const controls=[...document.querySelectorAll("button")];
  controls.forEach(b=>b.disabled=true);
  try {
    message("Leyendo la copia local…");
    const {secret}=await native.request({op:"vaultOpen",slot});
    const parts=[];
    for(;;) {
      const {data}=await native.request({op:"vaultRead"});
      if(!data)break;
      parts.push(Uint8Array.fromBase64(data));
    }
    db=await clipDb();
    const ok=await combine(scope,native,db,new Blob(parts),secret);
    message(ok?"Datos recuperados. Recarga Swipe Fotos.":"Restauración cancelada.");
  }catch(e){message("No se pudo restaurar la copia. "+e.message);}
  finally{db?.close();native.close();controls.forEach(b=>b.disabled=false);}
}
account.then(async scope=>{
  if(!scope)return;
  const box=el("copies");let n;
  try {
    n=bridge(scope);
    const {copies}=await n.request({op:"vaultList"});
    if(!copies.length)box.textContent="Todavía no hay copias locales.";
    for(const {slot,time} of copies){
      const b=document.createElement("button");
      b.className="sf-btn"; b.textContent="Recuperar · "+new Date(time).toLocaleString("es-CO");
      b.onclick=()=>recover(scope,slot);box.append(b);
    }
  }catch{box.textContent="Comprueba el puente local de Swipe Fotos.";}
  finally{n?.close();}
});
