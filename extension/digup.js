// Optional local search. Keep these vectors separate from CLIP and its learned classifier.
const SwipeDigUp = (() => {
  const setup = "No se pudo conectar con DigUp. Comprueba el modelo y ejecuta python3 native/install.py --id ";
  function connect(scope) {
    const port = chrome.runtime.connect({ name: "swipe-digup" });
    let pending, closed = false;
    function close() {
      if (closed) return;
      closed = true;
      port.disconnect();
      pending?.reject(new Error(setup + chrome.runtime.id));
      pending = null;
    }
    port.onDisconnect.addListener(() => { void chrome.runtime.lastError; close(); });
    port.onMessage.addListener(result => {
      if (!pending) return;
      if (result.ok) pending.resolve(result);
      else pending.reject(new Error(result.error || "DigUp no pudo completar la operación."));
      pending = null;
    });
    function call(op, fields = {}) {
      if (closed || pending) throw new Error(setup + chrome.runtime.id);
      return new Promise((resolve, reject) => {
        const timer = setTimeout(close, 90000);
        pending = {
          resolve: result => { clearTimeout(timer); resolve(result); },
          reject: err => { clearTimeout(timer); reject(err); },
        };
        port.postMessage({ scope, op, ...fields });
      });
    }
    return { call, close };
  }

  async function jpeg(it, signal) {
    const response = await fetch(it.preview, { credentials: "include", signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]) });
    if (!response.ok) throw new Error("No se pudo cargar la miniatura");
    const bitmap = await createImageBitmap(await response.blob());
    try {
      const canvas = document.createElement("canvas");
      const scale = Math.min(1, 512 / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      return { id: it.id, dataUrl: canvas.toDataURL("image/jpeg", 0.88), fp: await SwipeLibrary.signature(canvas) };
    } finally { bitmap.close(); }
  }

  // Both single searches and month ranges commit only completed batches. A restart
  // can repair old 0.5 metadata while reusing the stored EmbeddingGemma vectors.
  async function indexItems({ scope, items, conn, signal, active, progress, measure, month }) {
    const cache = chrome.storage.local, key = id => SwipeLibrary.prefix(scope) + id;
    let done = 0, failed = 0, reused = 0;
    for (let i = 0; i < items.length && active(); i += 300) {
      const chunk = items.slice(i, i + 300);
      const { ids } = await conn.call("cached", { ids: chunk.map(it => it.id) });
      const cached = new Set(ids);
      const old = await cache.get(chunk.map(it => key(it.id)));
      for (let j = 0; j < chunk.length && active(); j += 6) {
        const batch = chunk.slice(j, j+6);
        const rows = await Promise.all(batch.map(async it => {
          const prior = old[key(it.id)] || {};
          const recheck=prior.refreshPreview||SwipeSync.previewChanged(prior,it);
          const img = cached.has(it.id) && prior.fp && !recheck ? null : await jpeg(it, signal).catch(() => null);
          const changed=recheck&&img&&(img.fp.digest!==prior.fp?.digest||!!it.video!==!!prior.video);
          if(recheck&&(!img||changed))cached.delete(it.id);
          const bytes = prior.bytes || it.bytes || (measure && active() ? await measure(it, signal) : 0);
          return { it, prior, img, bytes, changed };
        }));
        if (!active()) break;
        const images = rows.filter(r => r.img && !cached.has(r.it.id)).map(r => ({ id: r.img.id, dataUrl: r.img.dataUrl }));
        const { indexed } = images.length ? await conn.call("index", { items: images }) : { indexed: [] };
        const ready = rows.filter(r => (cached.has(r.it.id) || indexed.includes(r.it.id)) && (r.img || r.prior.fp));
        const classify = ready.filter(r => !r.it.video && (!r.prior.category||r.changed)).map(r => r.it.id);
        const { categories } = classify.length ? await conn.call("classify", { ids: classify }) : { categories: {} };
        const meta = {};
        const refreshed=new Set();
        for (const { it, prior, img, bytes, changed } of ready) {
          if(changed)refreshed.add(key(it.id));
          if (cached.has(it.id)) reused++;
          meta[key(it.id)] = { ...prior, refreshPreview:false, unavailable:month?"":prior.unavailable||"", preview: it.preview, date: it.date, video: it.video, bytes: bytes || 0,
            month: month || prior.month || "", fp: img?.fp || prior.fp,
            category: categories[it.id] || prior.category || (it.video ? "video" : "photo") };
        }
        if (ready.length && active()) {
          const latest=await cache.get(Object.keys(meta));
          for(const k of Object.keys(meta)){
            const now=latest[k];
            if(now?.location==="trash"||now?.unavailable==="trash"||now?.unavailable&&!month){delete meta[k];continue;}
            if(now?.faceQuality?.digest&&now.faceQuality.digest===meta[k].fp?.digest)meta[k].faceQuality=now.faceQuality;
            if(now?.ocrDone)meta[k]={...meta[k],ocr:now.ocr,qr:now.qr,ocrDone:true,category:now.category};
            if(now?.frames)meta[k]={...now,...meta[k]};
          }
          for(const k of Object.keys(meta)){
            const current=latest[k];
            if(current?.preview&&current.preview!==old[k]?.preview&&current.preview!==meta[k].preview){
              delete meta[k];continue;
            }
            if(refreshed.has(k)){
              for(const field of ["faceQuality","ocr","qr","ocrDone","frames","sound","mediaDone","videoHash","dark","duration"])delete meta[k][field];
              meta[k].changedMedia=true;
            }
          }
          if(!active())break;
          await cache.set(meta);
          await SwipeInsights.protect(scope,Object.entries(meta).map(([k,v])=>({...v,id:k.slice(SwipeLibrary.prefix(scope).length)})));
        }
        failed += batch.length - ready.length;
        done += batch.length;
        progress(done, failed);
      }
    }
    return { done, failed, reused };
  }

  const {glyph}=SwipeFilters;
  function conditions({h,btn,icon,scope,accountPath,info,reasons,change,apply}){
    const tool=(name,label,fn)=>glyph(h,icon,btn("",fn),name,label);
    const chip=(name,label,box)=>h("label",{class:"sf-filter-chip"},box,icon(name),label);
    const field=(name,control)=>h("label",{},name,control);
    const input=(type,placeholder)=>h("input",{type,placeholder,class:type==="checkbox"?"":"sf-input"});
    const select=arr=>h("select",{class:"sf-input"},arr.map(([value,name])=>h("option",{value},name)));
    const reviews=SwipeFilters.reviews({h,btn,icon,info,reasons,change:update});
    const people=input("checkbox"), hideDocs=input("checkbox"),documents=input("checkbox");
    const media=select(SwipeFilters.types);
    const from=input("date"),to=input("date"),exclude=input("text","Ej. mascotas, playa, nombre del grupo…");
    const saved=h("div",{class:"sf-group-rules"});
    const root=h("details",{class:"sf-conditions"},
      h("summary",{},"Filtros y exclusiones"),
      h("div",{class:"sf-row"},chip("face","Sin personas",people),chip("document","Sin documentos",documents),chip("document","Sin capturas ni documentos",hideDocs)),
      h("div",{class:"db-fields"},field("Tipo",media),field("Desde",from),field("Hasta",to)),
      field("Excluir personas, objetos, lugares o texto · separa con comas",exclude),
      h("p",{class:"sf-muted"},"Las exclusiones visuales son aproximadas."),
      reviews.root,h("strong",{},"Personas, mascotas y lugares"),saved,
      h("div",{class:"sf-row sf-filter-foot"},btn("Aplicar filtros",apply,"sf-primary"),tool("clear","Limpiar filtros",reset),tool("refresh","Actualizar grupos",()=>load(true)),
        h("a",{href:"https://photos.google.com"+accountPath+"/people",title:"Abre un rostro y usa Revisar → Guardar como filtro",target:"_blank",rel:"noopener noreferrer"},"Personas y mascotas ↗")));
    const entries=new Map();
    let memory;
    root.inert=true;
    const key=SwipeInsights.key(scope,"filterGroup:");
    function update(){
      memory?.update();
      change();
      const n=[people.checked,hideDocs.checked||documents.checked,media.value,from.value,to.value,exclude.value.trim(),
        ...[...entries.values()].map(r=>r.control.value)].filter(Boolean).length+reviews.size();
      root.querySelector("summary").textContent="Filtros y exclusiones"+(n?" · "+n+(n===1?" activo":" activos"):"");
    }
    root.oninput=e=>{if(!e.target.closest(".sf-auto-group,.sf-reviews,.sf-profiles"))update();};
    function reset(){
      memory.clear();
      update();
    }
    async function load(refresh=false){
      const keys=(await chrome.storage.local.getKeys()).filter(k=>k.startsWith(key));
      const groups=await chrome.storage.local.get(keys);
      const before=new Map(entries);
      entries.clear();saved.replaceChildren();
      for(const [k,g] of Object.entries(groups)){
        if(!Array.isArray(g?.ids))continue;
        const control=select([["","Ignorar"],["out","Excluir"],["in","Incluir solo"]]);
        control.value=before.get(k)?.control.value||"";
        entries.set(k,{control,name:g.name,ids:new Set(g.ids)});
        const action=(action,extra={})=>chrome.runtime.sendMessage({target:"library",scope,key:k,action,...extra});
        const auto=h("input",{type:"checkbox",checked:g.auto});
        auto.onchange=async()=>{
          auto.disabled=true;
          if(!await action("filterAuto",{enabled:auto.checked}))auto.checked=!auto.checked;
          auto.disabled=false;sync.hidden=!auto.checked;
        };
        const sync=btn("Actualizar ahora",async()=>{
          sync.disabled=true;
          const ok=await action("filterNow");
          glyph(h,icon,sync,"refresh",ok?"Actualizando…":"Reintentar");
          sync.disabled=ok;
        },"sf-quiet");
        const time=g.updated?new Date(g.updated).toLocaleString("es-CO",{dateStyle:"short",timeStyle:"short"}):"";
        const remove=tool("bin","Quitar grupo",async()=>{
          if(!confirm("¿Quitar este filtro local? Tus fotos se conservan."))return;
          if(await action("filterRemove"))await load(true);
          else alert("Desactiva el grupo en Personas importantes o en Exclusiones permanentes antes de quitarlo.");
        });
        glyph(h,icon,sync,"refresh","Actualizar ahora");
        sync.hidden=!g.auto;
        const more=h("details",{class:"sf-group-more"},h("summary",{title:"Opciones de "+g.name,"aria-label":"Opciones de "+g.name},icon("tune")),
          h("div",{class:"sf-row"},
            g.source?h("label",{class:"sf-auto-group"},auto,"Automático"):null,
            g.source?sync:null,remove,time?h("small",{class:"sf-muted"},"Actualizado "+time):null));
        entries.get(k).paint=SwipeFilters.face({h,icon,btn,scope,g,control,saved,more});
      }
      if(!entries.size)saved.append(h("p",{class:"sf-muted"},"Aún no hay grupos guardados en esta cuenta."));
      if(refresh)update();
    }
    async function initialize(){
      const [,initial]=await Promise.all([load(),SwipeFilters.recall(scope)]);
      memory=SwipeFilters.shared({h,btn,scope,panel:root,initial,facets:{groups:entries,reviews},media,from,to,exclude,people,hideDocs,documents,change:update});
      root.after(memory.bar);
      root.inert=false;
      update();
    }
    function read(){
      if(!memory||memory.blocked())throw Error("Revisa los filtros guardados antes de buscar.");
      if(from.value&&to.value&&from.value>to.value)throw Error("Revisa el intervalo de fechas.");
      const terms=[],excludedIds=new Set();
      for(const term of new Set(exclude.value.split(",").map(t=>t.trim()).filter(Boolean))){
        const groups=[...entries.values()].filter(g=>SwipeInsights.plain(g.name)===SwipeInsights.plain(term));
        if(!groups.length)terms.push(term);
        for(const group of groups)for(const id of group.ids)excludedIds.add(id);
      }
      const forbidden=terms.map(SwipeInsights.plain);
      if(people.checked)terms.push("people, a person or a human face");
      if(terms.length>6||terms.some(t=>t.length>80))throw Error("Usa hasta seis exclusiones visuales de 80 caracteres, incluida la opción Sin personas.");
      const rules=[...entries.values()].filter(o=>o.control.value).map(o=>[o.control.value,o.ids]);
      const type=media.value, review=reviews.test(), docs=hideDocs.checked,docsOnly=documents.checked;
      const min=from.valueAsNumber,max=to.valueAsNumber;
      return {terms,match(it,choice){
        if(excludedIds.has(it.id)||forbidden.some(word=>SwipeInsights.plain(it.ocr).includes(word)))return false;
        if(!SwipeFilters.typeMatches(it,type)||!review(it,choice)||(docs||docsOnly)&&SwipeFilters.isDocument(it)||docs&&it.category==="screenshot")return false;
        if(!Number.isNaN(min)||!Number.isNaN(max)){
          const day=SwipeSync.dates(it.date);
          if(day==null||day<min||day>max)return false;
        }
        return rules.every(([action,ids])=>ids.has(it.id)===(action==="in"));
      }};
    }
    function watch(changes,area){
      if(area!=="local")return;
      const changed=Object.keys(changes).filter(k=>k.startsWith(key));
      if(!changed.length)return;
      // Never silently replace the result grid or a user's range selection.
      const stale=changed.some(k=>entries.has(k)&&(entries.get(k).control.value||exclude.value.trim())&&changes[k].newValue?.ids?.length!==entries.get(k).ids.size);
      load().then(()=>{
        if(stale)root.querySelector("summary").textContent="Grupo actualizado · Vuelve a aplicar los filtros";
      });
    }
    chrome.storage.onChanged?.addListener(watch);
    return {root,read,load:initialize,exclude,close:()=>chrome.storage.onChanged?.removeListener(watch)};
  }


  function open({ h, btn, icon, page, scope, valid, items, collect, review, decision, canSelect, sendLocal, openBin, similar, returnToGrid, headerBar, back, accountPath, info:historyInfo, reasons, initialQuery, initialExclude, measure }) {
    const conn = connect(scope);
    const ctl = new AbortController();
    const active = () => !ctl.signal.aborted && valid();
    const status = h("p", { class: "sf-muted", role: "status" }, "Conectando con el modelo local…");
    const query = h("input", { class: "sf-input", maxlength: "500", placeholder: "Ej. comprobantes de pago, fotos en la playa", "aria-label": "Buscar en DigUp" });
    const grid = h("div", { class: "sf-grid" });
    const layoutKey=SwipeInsights.key(scope,"digupColumns");
    const columns=h("select",{class:"sf-input sf-columns","aria-label":"Fotos por fila",title:"Tamaño de las fotos"},
      [3,4,5,6,7,8].map(n=>h("option",{value:String(n)},n+" por fila")));
    function layout(value){
      const n=[3,4,5,6,7,8].includes(+value)?+value:5;
      columns.value=String(n);
      grid.style.setProperty("--sf-columns",String(n));
    }
    columns.onchange=()=>{
      layout(columns.value);
      chrome.storage.local.set({[layoutKey]:+columns.value}).catch(()=>{columns.title="No se pudo recordar el tamaño";});
    };
    const actions = h("div", { class: "sf-row" });
    const footer=h("div",{class:"sf-results-bottom"});
    const bar = h("div", { class: "sf-bar-fill" });
    let stopped = false, busy = false;
    const stop = btn("Detener al terminar este lote", () => { stopped = true; });
    const taskRow=h("div",{class:"sf-row",hidden:true},stop);
    const progress=h("div",{class:"sf-bar",hidden:true},bar);
    const add = btn(items.length ? "Indexar página de Google Fotos (" + items.length + ")" : "Leer resultados para indexar", () => items.length ? run(index) : collect(), "sf-ai");
    const find = btn("Buscar", () => run(search), "sf-primary");
    const clear = btn("Vaciar índice", () => run(clearIndex), "sf-danger-outline");
    const info = h("p", {});
    const filters=conditions({h,btn,icon,scope,accountPath,info:historyInfo,reasons,change:()=>query.oninput(),apply:()=>find.click()});
    const screen = page(headerBar(back,openBin?btn("Papelera local",openBin,"sf-quiet"):null), h("h2", {}, "Buscar con DigUp"), info,
      h("div", { class: "sf-row" }, query, find),filters.root,
      h("details", {class:"sf-extra"}, h("summary", {}, "Administrar índice local"),
        h("p",{class:"sf-muted"},"Añade la página abierta en Google Fotos al buscador de este Mac. Se reutilizan los análisis guardados."),
        h("div", { class: "sf-row" }, add, clear)),
      taskRow,progress,
      h("div",{class:"sf-results-tools"},status,actions), grid,footer);
    screen.classList.add("sf-digup");
    let revision=0;
    query.oninput = () => {
      revision++;
      grid.replaceChildren(); actions.replaceChildren(); footer.replaceChildren();
      if (stop.hidden) status.textContent = "Pulsa Buscar o Enter para ver resultados.";
    };

    async function refresh() {
      const { count, model } = await conn.call("status");
      info.textContent = model + " · " + count + " elementos indexados en esta cuenta";
      return count;
    }
    async function run(task) {
      if (busy || !active()) return;
      busy = true;
      stopped = false;
      add.disabled = clear.disabled = find.disabled = true;
      taskRow.hidden = progress.hidden = stop.hidden = task !== index;
      bar.style.width = "0";
      status.className = "sf-muted";
      grid.replaceChildren(); actions.replaceChildren(); footer.replaceChildren();
      try { await task(); }
      catch (err) {
        status.className = "sf-warn";
        status.textContent = err.message;
      } finally {
        busy = false;
        taskRow.hidden = progress.hidden = stop.hidden = true;
        add.disabled = clear.disabled = find.disabled = false;
      }
    }

    async function index() {
      const { done, failed, reused } = await indexItems({
        scope, items, conn, signal: ctl.signal, active: () => active() && !stopped, measure,
        progress: n => {
          status.textContent = "Indexando " + n + " de " + items.length + "…";
          bar.style.width = (100 * n / items.length) + "%";
        },
      });
      if (!active()) return;
      await refresh();
      status.textContent = (stopped ? "Pausa. " : "") + (done - failed - reused) + " nuevos · " + reused + " ya indexados · " + failed + " fallidos." +
        (failed ? " Vuelve a leer resultados si las miniaturas caducaron." : "");
      if (failed) status.className = "sf-warn";
      bar.style.width = (100 * done / items.length) + "%";
    }

    async function search() {
      const text = query.value.trim(), token = ++revision;
      const live = () => active() && token === revision && text === query.value.trim();
      if (!text) { status.textContent = "Escribe qué quieres encontrar."; return; }
      status.textContent = "Buscando…";
      const filter=filters.read(),exclude=filter.terms;
      const rows=await SwipeLibrary.read(scope);
      if (!live()) return;
      const plain=s=>s.normalize("NFD").replace(/\p{M}/gu,"").toLowerCase();
      const words=plain(text).split(/\s+/);
      const excluded=await SwipeInsights.exclusions(scope);
      if(!live())return;
      const library=new Map(rows.filter(i=>!excluded.matches(i)&&!i.unavailable&&i.location!=="trash"&&decision(i.id)!=="del"&&i.preview&&filter.match(i,decision(i.id))).map(i=>[i.id,i]));
      const exact=new Set();
      for(const it of library.values()) if(it.ocr){
        const line=plain(it.ocr);
        if(words.every(w=>line.includes(w)))exact.add(it.id);
      }
      const first=await conn.call("search",{text,exclude,prefer:exclude.length?[...exact].slice(0,10000):[]});
      if(!live())return;
      if(exclude.length&&!first.filters)throw Error("Actualiza el puente local de DigUp y vuelve a buscar.");
      const priority=exclude.length?[]:[...exact];
      const seen=new Set(priority), queue=[...priority], moments=new Map(), loaded=[];
      // Count every result shown, even after a local deletion. The native service
      // ranks the full index, so a search can keep returning very weak matches.
      let offset=0, more=false, shown=0, cap=160;
      const canContinue=()=>shown<cap&&(queue.length>0||more);
      function receive(page){
        offset+=page.ids.length;
        more=!!page.more && page.ids.length>0;
        for(const id of page.ids){
          if(seen.has(id)||!library.has(id))continue;
          seen.add(id); queue.push(id);
          if(page.moments?.[id])moments.set(id,page.moments[id]);
        }
      }
      receive(first);
      async function continueReview(){
        returnToGrid();
        const before=loaded.length;
        await append(120);
        if(live()&&loaded.length>before)openReview();
      }
      function openReview(){
        if(live())review(loaded,"DigUp · "+text,refreshActions,canContinue()?continueReview:null);
      }
      const swipe=btn("Revisar con swipe",openReview,"sf-primary");
      const end=h("span",{class:"sf-results-note",role:"status"});
      const next=btn("Mostrar más",()=>{
        if(blocked())return;
        if(shown>=cap)cap=cap===160?500:Infinity;
        append(120);
      });
      // Selection is scoped to this search and only includes loaded thumbnails.
      let saving=false,loading=false;
      const order=h("select",{class:"sf-input sf-order","aria-label":"Ordenar resultados cargados",title:"Ordenar las fotos cargadas"},
        h("option",{value:"rank"},"Relevancia"),h("option",{value:"new"},"Más recientes"),h("option",{value:"old"},"Más antiguas"));
      const rank=new Map();
      function sortGrid(){
        const nodes=new Map(loaded.map((item,i)=>[item,grid.children[i]]));
        const time=new Map();
        if(order.value!=="rank")for(const it of loaded)time.set(it,SwipeInsights.stamp(it.date)??SwipeSync.dates(it.date));
        loaded.sort((a,b)=>{
          const x=time.get(a),y=time.get(b);
          if(x!=null&&y!=null&&x!==y)return order.value==="new"?y-x:x-y;
          return Number(x==null)-Number(y==null)||rank.get(a.id)-rank.get(b.id);
        });
        const fragment=document.createDocumentFragment();
        for(const it of loaded)fragment.append(nodes.get(it));
        grid.replaceChildren(fragment);
      }
      order.onchange=()=>{if(!blocked()){sortGrid();refreshActions();}};
      const blocked=()=>!live()||saving||loading;
      const selection=SwipeSelection({h,screen,grid,items:()=>loaded,live,blocked,canSelect,change:refreshActions});
      const {picked,toggle}=selection;
      const all=btn("Seleccionar todas",selection.all,"sf-ai");
      const selectedPhoto=()=>picked.size===1?loaded.find(it=>picked.has(it.id)):null;
      const findRelated=btn([icon("search"),"Buscar similares"],()=>{
        const reference=selectedPhoto();
        if(!blocked()&&reference?.id&&similar)similar(reference,text,rank);
      },"sf-ai sf-picked-similar");
      const reset=btn("Cancelar",()=>{
        if(blocked())return;
        selection.clear();refreshActions();
      },"sf-quiet sf-clear-selection");
      const send=btn("Enviar a papelera local",async()=>{
        if(blocked()||!picked.size)return;
        const selected=loaded.filter(it=>picked.has(it.id));
        if(selected.some(it=>!canSelect(it.id))){
          refreshActions();status.textContent="La selección cambió. Revisa las fotos protegidas.";return;
        }
        const prior=selected.filter(it=>decision(it.id)).length;
        const groups=SwipeLibrary.duplicates(loaded).filter(group=>group.every(it=>picked.has(it.id))).length;
        const warnings=[];
        if(prior)warnings.push("Cambiarás "+prior+(prior===1?" decisión anterior.":" decisiones anteriores."));
        if(groups)warnings.push("Incluyes todas las fotos de "+groups+(groups===1?" grupo similar.":" grupos similares."));
        if(warnings.length&&!confirm(warnings.join(" ")+" ¿Enviar "+selected.length+" a la papelera local?"))return;
        saving=true;lockTools(true);
        let message;
        try{
          await sendLocal(selected,"DigUp · "+text,live);
          selection.clear();
          message=selected.length+(selected.length===1?" foto en papelera local":" fotos en papelera local");
        }catch(e){message=e.message;}
        finally{
          saving=false;lockTools(false);
          if(live()){refreshActions();status.textContent=message+" · "+status.textContent;}
        }
      },"sf-primary sf-send-picked");
      function lockTools(value){
        order.disabled=all.disabled=reset.disabled=send.disabled=swipe.disabled=next.disabled=find.disabled=clear.disabled=add.disabled=value;
      }
      function refreshActions(){
        for(let i=loaded.length-1;i>=0;i--){
          const {id}=loaded[i];
          if(!canSelect(id))picked.delete(id);
          if(decision(id)!=="del")continue;
          grid.children[i]?.remove();
          loaded.splice(i,1);
        }
        const count=loaded.filter(i=>!decision(i.id)).length;
        const available=loaded.filter(i=>canSelect(i.id)).length;
        const n=picked.size;
        glyph(h,icon,swipe,"cards","Revisar con swipe ("+count+")");
        swipe.hidden=!!n||!count;
        next.hidden=!queue.length&&!more;
        next.textContent=shown<cap?"Mostrar más":cap===160?"Mostrar más · Ampliar a 500":"Mostrar más · Quitar límite";
        end.textContent=next.hidden?"Fin de los resultados · "+loaded.length+" visibles":
          shown>=cap?"Puedes seguir explorando resultados menos parecidos.":"";
        next.title=shown<cap?"Cargar hasta "+Math.min(120,cap-shown)+" resultados más":
          "Las siguientes fotos pueden tener menos parecido. Se cargan hasta 120 a la vez.";
        all.hidden=!available||n===available;
        all.title="Seleccionar todas · "+available+" disponibles";
        reset.hidden=send.hidden=!n;
        findRelated.hidden=!similar||!selectedPhoto()?.id;
        glyph(h,icon,send,"bin","Enviar a papelera local ("+n+")");
        grid.classList.toggle("sf-selecting",!!n);
        status.textContent=n?n+(n===1?" seleccionada":" seleccionadas")+" de "+loaded.length:
          loaded.length?loaded.length+" visibles · "+count+" sin revisar."+(exclude.length?" Exclusiones aproximadas.":""):
          !next.hidden?"Sin fotos visibles.":"Sin resultados disponibles.";
        if(!n&&!next.hidden&&Number.isFinite(cap))
          status.textContent+=shown>=cap?" Límite de "+cap+" alcanzado.":" Hasta "+cap+".";
        for(const [i,wrap] of Array.from(grid.children).entries()){
          const {id}=loaded[i],d=decision(id),on=picked.has(id);
          const [cell,pick,fromHere]=wrap.children;
          pick.disabled=!canSelect(id);
          pick.setAttribute("aria-pressed",String(on));
          pick.title=pick.disabled?"Protegida o ya seleccionada en Google Fotos":on?"Quitar de la selección":"Seleccionar";
          pick.setAttribute("aria-label",pick.title+" · "+(i+1)+" · "+cell.title);
          if(!pick.disabled)pick.title+=" · Mayús + clic para marcar un rango";
          wrap.classList.toggle("sf-picked",on);
          fromHere.hidden=!!d||!!n;
          const related=wrap.querySelector(".sf-similar");
          if(related)related.hidden=!!n;
          cell.className="sf-cell sf-st-"+(d||"none");
          cell.lastChild.textContent=({keep:"Conservar",arch:"Archivar"})[d]||"";
        }
      }
      async function append(limit){
        if(blocked())return;
        limit=Math.min(limit,cap-shown);
        if(limit<=0)return;
        loading=true;lockTools(true);
        try{
          while(queue.length<limit&&more&&live()){
            status.textContent="Buscando más resultados…";
            receive(await conn.call("search",{text,offset,exclude}));
          }
          if(!live())return;
          for(const id of queue.splice(0,limit)){
            if(decision(id)==="del")continue;
            const data=library.get(id), tag=moments.get(id)||"";
            rank.set(id,shown);loaded.push(data);shown++;
            const detail=exact.has(id)?"Texto encontrado":tag.startsWith("audio:")?"Sonido · inicio":
              tag.startsWith("frame:")?"Escena · "+Math.round(Number(tag.split(":")[1]))+" s":"";
            const label=[data.video?"Video":"Foto",data.date,detail].filter(Boolean).join(" · ");
            const link=h("a",{class:"sf-cell",href:"https://photos.google.com"+accountPath+"/photo/"+encodeURIComponent(id),
              target:"_blank",rel:"noopener noreferrer",title:label},
              detail||data.video?h("span",{class:"sf-tag"},(data.video?"▶ ":"")+detail):null,h("span",{class:"sf-state"}));
            if(data.preview)link.prepend(h("img",{src:data.preview,alt:"Seleccionar "+label,loading:"lazy"}));
            const fromHere=btn("Swipe desde aquí",()=>{
              if(blocked()||picked.size||decision(id))return;
              const start=loaded.indexOf(data);
              review([...loaded.slice(start),...loaded.slice(0,start)],"DigUp · "+text,refreshActions,canContinue()?continueReview:null);
            },"sf-from-here");
            const pick=h("button",{type:"button",class:"sf-pick",onclick:e=>toggle(id,e.shiftKey)});
            link.onclick=e=>{
              if(!e.metaKey&&!e.ctrlKey){e.preventDefault();toggle(id,e.shiftKey);}
            };
            const open=h("button",{type:"button",class:"sf-open-photo",title:"Abrir en Google Fotos",
              "aria-label":"Abrir en Google Fotos · "+label,onclick:()=>window.open(link.href,"_blank","noopener,noreferrer")},"↗");
            const related=similar&&data.id?SwipeFilters.glyph(h,icon,btn("",()=>{
              if(!blocked()&&!picked.size)similar(data,text,rank);
            },"sf-similar"),"search","Buscar similares · "+label):null;
            grid.append(h("div",{class:"sf-result"},link,pick,fromHere,open,related));
          }
          if(order.value!=="rank")sortGrid();
          refreshActions();
        }catch(e){if(live())status.textContent=e.message;}
        finally{
          loading=false;lockTools(false);
        }
      }
      const menu=SwipeFilters.menu(h,icon);
      glyph(h,icon,all,"pickAll","Seleccionar todas");
      glyph(h,icon,reset,"x","Cancelar");
      actions.append(menu("sort",order,"Ordenar"),menu("grid",columns,"Tamaño"),reset,all,findRelated,swipe,send);
      next.classList.add("sf-more","sf-ai");
      footer.replaceChildren(next,end);
      await append(40);
    }

    async function clearIndex() {
      if (["starting","running"].includes((await SwipeInsights.read(scope,"pump")).status)) {
        status.textContent="Pausa el análisis automático antes de vaciar el índice.";return;
      }
      if ((await SwipeSync.load(scope)).phase) {
        status.textContent="Termina la sincronización antes de vaciar el índice.";
        return;
      }
      if (!confirm("¿Vaciar el índice local de esta cuenta? Se desactivará la sincronización diaria y tendrás que volver a indexar para buscar. Tus fotos y decisiones se conservan.")) return;
      await conn.call("clear");
      await chrome.runtime.sendMessage({target:"library",scope,action:"schedule",enabled:false});
      await chrome.storage.local.remove([SwipeSync.key(scope),SwipeInsights.key(scope,"weights"),SwipeInsights.key(scope,"alternateSizes"),SwipeInsights.key(scope,"pump")]);
      const keys = chrome.storage.local.getKeys ? await chrome.storage.local.getKeys() : Object.keys(await chrome.storage.local.get(null));
      const prefix=SwipeLibrary.prefix(scope);
      await chrome.storage.local.remove([...keys.filter(k => k.startsWith(prefix)||k.startsWith(SwipeDuplicates.proofKey(scope))||
        k.startsWith(SwipeInsights.key(scope,"route2:"))||k===SwipeInsights.key(scope,"neighbors2")),
        SwipeDuplicates.cacheKey(scope),SwipeLibrary.jobKey(scope)]);
      await refresh();
      status.textContent = "Índice de esta cuenta vacío.";
    }
    run(async () => {
      const [count,,pref] = await Promise.all([refresh(),filters.load(),chrome.storage.local.get(layoutKey)]);
      layout(pref[layoutKey]);
      status.textContent = count ? "Listo para buscar en español." : "Añade la primera búsqueda para empezar.";
      if (screen.isConnected) query.focus();
      if(initialExclude){filters.exclude.value=initialExclude;filters.root.open=true;filters.exclude.dispatchEvent(new Event("input",{bubbles:true}));}
      if (initialQuery && active()) { query.value = initialQuery; await search(); }
    });
    return () => { ctl.abort(); filters.close(); conn.close(); };
  }
  return { open, connect, indexItems, jpeg };
})();
