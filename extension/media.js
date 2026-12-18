// Optional local recognition. Only signed Google media URLs from the index are read.
const SwipeMedia = (() => {
  const cap=64*1024*1024;
  async function download(url, signal, limit) {
    const u=SwipeLibrary.mediaUrl(url);
    if(!u) throw Error("Origen no reconocido.");
    const r=await fetch(u,{credentials:"include",signal:AbortSignal.any([signal,AbortSignal.timeout(45000)])});
    if(!r.ok || Number(r.headers.get("content-length"))>limit) {
      await r.body?.cancel();
      throw Error(r.ok?"Archivo demasiado grande.":"Google no entregó el archivo.");
    }
    const reader=r.body.getReader(), chunks=[];
    let offset=0;
    while(true){
      const {done,value}=await reader.read();
      if(done)break;
      if((offset+=value.length)>limit){await reader.cancel();throw Error("Archivo demasiado grande.");}
      chunks.push(value);
    }
    return new Blob(chunks,{type:r.headers.get("content-type")||""});
  }

  async function analyze(it, conn, sizedUrl, signal) {
    const id=it.id;
    if(!it.video) {
      const bitmap=await createImageBitmap(await download(sizedUrl(it.preview,"w1440-h1440"),signal,8*1024*1024));
      const canvas=document.createElement("canvas");
      try {
        const scale=Math.min(1,1440/Math.max(bitmap.width,bitmap.height));
        canvas.width=Math.round(bitmap.width*scale);canvas.height=Math.round(bitmap.height*scale);
        canvas.getContext("2d").drawImage(bitmap,0,0,canvas.width,canvas.height);
      } finally { bitmap.close(); }
      let dataUrl=canvas.toDataURL("image/jpeg",0.85);
      if(dataUrl.length>1000000)dataUrl=canvas.toDataURL("image/jpeg",0.55);
      const {texts,qrs=[]}=await conn.call("ocr",{items:[{id,dataUrl}]});
      const ocr=texts[id];
      return {ocr,qr:qrs.includes(id),ocrDone:true,...(/\b(factura|recibo|invoice|receipt|subtotal|nit)\b/i.test(ocr)?{category:"document"}:{})};
    }
    const video=await download(sizedUrl(it.preview,"m18"),signal,cap);
    await conn.call("videoStart",{id});
    for(let pos=0;pos<video.size;pos+=524288) {
      signal.throwIfAborted();
      const data=await new Promise((resolve,reject)=>{
        const reader=new FileReader();
        reader.onload=()=>resolve(reader.result.split(",")[1]);
        reader.onerror=()=>reject(reader.error);
        reader.readAsDataURL(video.slice(pos,pos+524288));
      });
      await conn.call("videoPart",{id,data});
    }
    const {frames,sound,hasAudio,dark,duration,videoHash}=await conn.call("videoEnd",{id});
    return {frames,sound,dark,duration,videoHash,mediaDone:frames>0 && (!hasAudio || sound)};
  }

  function show({screen,items,scope,head,home,live,h,btn,note,block,row,sizedUrl,videoOnly=false}){
    const ctl=new AbortController();
    const active=()=>live()&&!ctl.signal.aborted&&state.isConnected;
    const state=note("");
    const bar=h("progress",{value:"0",max:"1"});
    const text=h("input",{type:"checkbox",checked:!videoOnly});
    const all=h("input",{type:"checkbox"});
    const videos=h("input",{type:"checkbox",checked:videoOnly});
    const label=(el,str)=>h("label",{class:"sc-media-option"},el," "+str);
    const start=btn("Analizar pendientes",run,"sf-primary");
    const stop=btn("Detener",()=>ctl.abort());
    stop.hidden=true;
    const pending=()=>items.filter(it=>it.preview && (it.video ? videos.checked&&!it.mediaDone :
      text.checked&&!it.ocrDone&&(all.checked||["document","screenshot","junk"].includes(it.category))));
    function count(){
      all.disabled=!text.checked;
      const n=pending().length;
      start.disabled=!n;
      state.textContent=n+" pendientes · "+items.filter(it=>it.ocrDone).length+" imágenes leídas · "+items.filter(it=>it.mediaDone).length+" videos analizados";
    }
    for(const field of [text,all,videos])field.onchange=count;
    screen.replaceChildren(head("Texto y videos",()=>{ctl.abort();home();}),block(
      note("DigUp busca palabras, escenas y sonidos. El texto reconocido queda en el almacenamiento local de Chrome y en tus copias cifradas."),
      h("div",{class:"sc-media-options"},label(text,"Leer texto en capturas, documentos y memes"),
      label(all,"Incluir las demás fotos"),
      label(videos,"Buscar en escenas y sonido de videos")),
      note("Cada video se descarga temporalmente en este Mac. Se analizan hasta 5 escenas y los primeros 30 segundos de sonido. Se omiten copias mayores de 64 MiB o inaccesibles."),
      bar,state,row(start,stop)));
    screen.scrollTop=0;
    count();
    async function run(){
      const queue=pending(), conn=SwipeDigUp.connect(scope);
      start.disabled=text.disabled=all.disabled=videos.disabled=true;
      stop.hidden=false;
      bar.max=queue.length;
      let ok=0,failed=0,error="",consecutive=0;
      try{
        for(const it of queue){
          if(!active())break;
          state.textContent="Analizando "+(ok+failed+1)+" de "+queue.length+" · "+failed+" sin completar";
          try{
            const result=await analyze(it,conn,sizedUrl,ctl.signal);
            if(!active())break;
            const k=SwipeLibrary.prefix(scope)+it.id;
            const current=(await chrome.storage.local.get(k))[k];
            if(!current||current.unavailable)throw Error("El elemento ya no está disponible.");
            await chrome.storage.local.set({[k]:{...current,...result}});
            Object.assign(it,result);await SwipeInsights.protect(scope,[it]);
            if(result.mediaDone===false)throw Error("Análisis de video parcial.");
            ok++;consecutive=0;
          } catch(e) {
            if(!active())break;
            error=e.message;failed++;
            if(++consecutive>=5)break;
          }
          bar.value=ok+failed;
        }
      } finally {
        conn.close();stop.hidden=true;bar.value=ok+failed;
        state.textContent=ok+" de "+queue.length+" analizados · "+failed+" sin completar. "+error;
        if(!ctl.signal.aborted){text.disabled=videos.disabled=false;all.disabled=!text.checked;start.disabled=!pending().length;}
      }
    }
  }
  async function prepareShare(it, sizedUrl, signal) {
    const data=await download(sizedUrl(it.thumb,it.video?"m18":"w2560-h2560"),signal,cap);
    if(!data.size)throw Error("La copia está vacía.");
    if(it.video){
      if(!/^video\/mp4\b/i.test(data.type) || await data.slice(4,8).text()!=="ftyp")
        throw Error("No se pudo obtener una copia MP4 del video.");
      return {file:new File([data],"Video.mp4",{type:"video/mp4"})};
    }
    if(!/^image\/(jpeg|png|webp|avif)\b/i.test(data.type))throw Error("Formato de imagen no disponible.");
    const image=await createImageBitmap(data);
    const canvas=document.createElement("canvas");
    try{
      const scale=Math.min(1,2560/Math.max(image.width,image.height));
      canvas.width=Math.max(1,Math.round(image.width*scale));
      canvas.height=Math.max(1,Math.round(image.height*scale));
      const ctx=canvas.getContext("2d");
      ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.drawImage(image,0,0,canvas.width,canvas.height);
    }finally{image.close();}
    const encode=type=>new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error("No se pudo convertir la foto.")),type,.93));
    return {file:new File([await encode("image/jpeg")],"Foto.jpg",{type:"image/jpeg"}),png:()=>encode("image/png")};
  }
  return {show,prepareShare};
})();
