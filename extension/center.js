// Account-wide review writes decisions only. All changes in Google Photos still
// require a fresh, page-local summary and the existing checkbox preflight.
const SwipeCenter = (() => {
  const labels = {
    dup: ["Duplicados globales", "Entre meses y búsquedas"],
    screenshot: ["Capturas de pantalla", "Chats, apps y sitios web"],
    low: ["Borrosas u oscuras", "Según la miniatura"],
    heavy: ["Videos pesados", "Desde 100 MB"],
    junk: ["Memes y cadenas", "Posibles descartes"],
    document: ["Documentos y recibos", "Para revisar o archivar"],
    events: ["Viajes y eventos", "Fotos de días consecutivos"],
    burst: ["Ráfagas", "Tomas cercanas en el tiempo"],
    old: ["Capturas antiguas", "Más de seis meses"],
    short: ["Videos para revisar", "Cortos, oscuros o repetidos"],
    video: ["Todos los videos", "Grabaciones y clips"],
    protected: ["Protegidas", "Excluidas de las tandas"],
    chosen: ["Por archivar", "Pendientes de archivo"],
    all: ["Biblioteca", "Todos los elementos"],
  };
  const fmt = n => n.toLocaleString("es-CO");
  function show(ctx) {
    const { h, btn, icon, headerWithHome, page, scope, valid, decisions, sizes, fmtSize, close, back, digup,
      launch, save, goMonth, titleOf, accountPath, sizedUrl, currentSummary } = ctx;
    const screen = page();
    screen.classList.add("sf-center");
    const live = () => screen.isConnected && valid();
    const note = (text, cls = "") => h("p", { class: cls || "sc-note" }, text);
    const row = (...kids) => h("div", { class: "sf-row" }, ...kids);
    const block = (...kids) => h("section", { class: "sc-block" }, ...kids);
    const head = (title, onBack,exit=close) => {
      const quit=btn(icon("x"),exit,"sf-quiet sc-close");
      quit.title="Cerrar";
      quit.setAttribute("aria-label","Cerrar");
      return h("div", {class:"sc-subpage"},headerWithHome(onBack||home,onBack||back,quit),h("h2",{},title));
    };
    const total = list => list.reduce((sum, it) => sum + (it.bytes || 0), 0);
    const weight = list => total(list) ? fmtSize(total(list)) + (list.some(it => !it.bytes) ? " parcial" : "") : "Sin medir";
    let source, inventory, bin, items, bursts, events, groups, categories, candidates, job;
    let intelligence=null,onBinChange=null,report={rows:[]},held=new Set(),inProgress=new Set(),excluded=null;
    let compare = ctx.compareIds instanceof Set ? ctx.compareIds : null, initial=ctx.initial;
    const { locked, toggleLock, syncOptions, backup }=ctx;
    const inventoryRead=SwipeFlow.inventory(scope,SwipeLibrary.read);
    let initialScroll=0,previousSummary=null,homeVersion=0,comparison=null;
    screen.addEventListener("click",()=>{
      if(screen.querySelector(".db-shell"))initialScroll=screen.scrollTop;
    },true);
    const summarize=()=>{
      ({active:inventory,visible:items,bin}=SwipeLibrary.partition(source,decisions,ctx.marked,locked,ctx.info,ctx.history,ctx.reasons));
      const protectedItems=items.filter(i=>locked.has(i.id));
      if(excluded)items=items.filter(i=>!excluded.matches(i));
      bin=bin.filter(it=>!held.has(it.id));
      for(const it of bin)if(inProgress.has(it.id))it.issue="En revisión";
      const stamp=JSON.stringify([decisions,[...locked],sizes,items.map(i=>i.id)]);
      if(previousSummary?.rows===source&&previousSummary.stamp===stamp){
        ({groups,bursts,events}=previousSummary);
        categories={...previousSummary.categories,all:items,protected:protectedItems};
        candidates=[...previousSummary.candidates,...bin.filter(it=>!it.issue)];
        return;
      }
      ({ groups, categories, candidates } = SwipeLibrary.summarize(items, decisions, sizes));
      const baseCandidates=candidates.slice();
      candidates.push(...bin.filter(it=>!it.issue));
      bursts=SwipeInsights.prepare(items,categories);
      events=SwipeSync.events(items);
      categories.events=events.flatMap(g=>g.items);
      previousSummary={rows:source,stamp,groups,bursts,events,categories:{...categories},candidates:baseCandidates};
      categories.protected=protectedItems;
    };
    async function home(force=false) {
      const turn=++homeVersion;
      comparison=null;
      onBinChange=null;
      screen.onscroll=null;
      screen.replaceChildren(head("Centro de limpieza"), note("Leyendo el índice local…"));
      try {
        const key = SwipeLibrary.jobKey(scope);
        const [rows, data] = await Promise.all([inventoryRead(force===true), chrome.storage.local.get(key)]);
        if (!live()||turn!==homeVersion) return;
        const sync=await SwipeSync.load(scope);
        if(ctx.tell){
          [report,excluded]=await Promise.all([ctx.tell("cleanupReport"),SwipeInsights.exclusions(scope)]);
          if(!live())return;
          if(!report?.rows)throw Error("No se pudo comprobar el historial. Recarga la extensión y Google Fotos.");
          held=new Set(report.rows.filter(r=>r.state==="pending").flatMap(SwipeCleanup.pending));
          inProgress=new Set(report.rows.filter(r=>r.state==="ready").flatMap(SwipeCleanup.pending));
          for(const it of rows)if(!it.unavailable&&excluded.matches(it)){
            locked.add(it.id);decisions[it.id]="keep";
          }
        }
        const hidden=rows.filter(i=>i.unavailable);
        source=rows;
        job = data[key];
        summarize();
        if(compare){
          const ids=compare;
          compare=null;
          const local=items.filter(it=>ids.has(it.id)&&it.fp&&!it.video);
          const matches=SwipeLibrary.duplicates(local);
          const coverage=fmt(local.length)+" fotos analizadas de "+fmt(ids.size)+" elementos leídos en Google Fotos.";
          if(matches.length)return review("dup",{matches,coverage});
          screen.replaceChildren(head("Duplicados de esta página",home),block(note(coverage),
            note("Sin grupos parecidos entre las fotos ya analizadas. Puedes revisar la página con swipe o continuar el análisis en el panel."),
            row(btn("Swipe de esta página",ctx.swipePage,"sf-primary"),btn("Abrir panel",home))));
          return;
        }
        if(initial){
          const key=initial;initial="";
          if(key.refreshDuplicates)return browseDuplicates(true,key.tab);
          if(key.reference)return showSimilar(key.reference,key.returnTo,items,key.context);
          if(key==="bin")return localBin();
          if(key==="verify")initial=key;
          if(key==="dup"||categories[key]?.length)return review(key);
        }
        const count = inventory.length;
        const analyzed = inventory.filter(i => i.fp).length;
        const measured = inventory.filter(i => i.bytes).length;
        const pending = job && job.next < job.months.length;
        const interval = job ? titleOf(job.months[0]) + " – " + titleOf(job.months.at(-1)) : "";
        const q = h("input", { class: "sf-input", placeholder: "Buscar fotos…",
          maxlength: "500", "aria-label": "Buscar en la biblioteca" });
        const metric = (glyph, title, value, sub) => h("div", { class: "sc-metric sc-" + glyph },
          h("div", { class: "sc-metric-name" }, icon(glyph), title), h("strong", {}, value), h("small", {}, sub));
        const prefs=await SwipeFilters.recall(scope);
        const active=prefs.groups?.length||prefs.reviews?.length||prefs.media||prefs.from||prefs.to||prefs.hideDocs||prefs.documents||prefs.exclude?.trim();
        const savedGroups=await SwipeGroups.list(scope);
        if(!live())return;
        const filtered={...categories};
        const tags=SwipeFilters.describe({...prefs,people:false},new Map(savedGroups));
        if(active){
          const pass=SwipeFilters.matcher(ctx,savedGroups).test(prefs);
          const matches=new Set([...items,...categories.protected].filter(pass).map(it=>it.id));
          for(const [key,list] of Object.entries(categories))filtered[key]=list.filter(it=>matches.has(it.id));
        }
        const cards = Object.entries(labels).filter(([k])=>!["video","short"].includes(k)).map(([key, [title, info]]) => {
          const list = filtered[key];
          const detail = active&&categories[key].length?fmt(list.length)+" de "+fmt(categories[key].length)+" con estos filtros":key === "dup" && groups.length ? fmt(groups.length) + (groups.length === 1 ? " grupo similar" : " grupos similares") : info;
          return h("button", { class: "sc-card sc-" + key, onclick: () => review(key), disabled: key==="dup"?!count:!categories[key].length },
            h("span", { class: "sc-glyph" }, icon(({protected:"shield",events:"calendar",burst:"burst",old:"clock"})[key]||key)),
            h("span", { class: "sc-title" }, h("b", {}, title), h("small", {}, detail)),
            h("span", { class: "sc-amount" }, h("b", {}, fmt(list.length)), list.length ? h("small", {}, weight(list)) : null),
            icon("arrow"));
        });
        const monthRows = new Map();
        for (const it of items) if (it.month) monthRows.set(it.month, (monthRows.get(it.month) || 0)+1);
        const saved = Object.keys(decisions).length;
        const indexPanel = block(
          h("div", { class: "sc-head" }, h("h3", {}, icon("calendar"), "Indexación mensual"),
            job ? h("span", { class: pending ? "sc-chip sc-pending" : "sc-chip" }, pending ? "En pausa" : "Completa") : null),
          job ? note(interval) : note("Elige las fechas que quieres añadir al índice. Puedes pausar y continuar después."),
          job ? h("progress", { max: job.months.length, value: String(job.next), "aria-label": "Meses procesados" }) : null,
          job ? h("b", { class: "sc-step" }, job.next + " de " + job.months.length + " meses") : null,
          job?.message ? note(job.message, pending ? "sf-warn" : "") : null,
          pending ? btn("Reanudar", () => launch(job).catch(e => alert(e.message)), "sf-primary") : null,
          btn(pending ? "Otro intervalo" : "Indexar por meses", configure, pending || (job && count) ? "" : "sf-primary"),
          monthRows.size ? h("details", { class: "sf-extra" }, h("summary", {}, "Fotos y videos por mes"),
            [...monthRows].sort(([a],[b]) => b.localeCompare(a)).map(([k,n]) =>
              h("button", { class: "sc-month", onclick: () => goMonth(k) }, titleOf(k), h("b", {}, fmt(n)), icon("arrow")))) : null);
        const syncPanel = block(h("h3",{},icon("chosen"),"Google Fotos"),
          note(sync.last ? "Última revisión · "+new Date(sync.last).toLocaleString("es-CO") : "Sin sincronización completa registrada."),
          sync.daily ? note("Actualización diaria activada","sc-verified") : null,
          sync.note ? note(sync.note):null,
          sync.warnings?.length ? note(sync.warnings.join(" "),"sf-warn") : null,
          btn(sync.phase ? "Reanudar sincronización":"Sincronizar Google Fotos",syncOptions,"sf-primary"),
          hidden.length ? h("details",{class:"sf-extra"},h("summary",{},hidden.length+" fuera del índice activo"),
            note("Se conservan los datos locales por si vuelven a aparecer."),
            ...hidden.slice(0,60).map(i=>h("a",{class:"sc-month",target:"_blank",rel:"noopener",href:"https://photos.google.com"+accountPath+"/photo/"+encodeURIComponent(i.id)},
              (i.unavailable==="trash"?"Papelera":"Sin confirmar")+" · "+(i.date||i.id.slice(-8))))) : null);
        const media=()=>SwipeMedia.show({screen,items,scope,head,home,live,h,btn,note,block,row,sizedUrl});
        const memoryPanel = block(h("h3", {}, icon("storage"), "Memoria local"),
          h("p", { class: "sc-saved" }, h("b", {}, fmt(saved)), " decisiones guardadas"),
          note("Chrome recuerda tus decisiones por cuenta. DigUp busca en el índice de este Mac."),
          count ? btn("Analizar texto y videos",media) : null,
          btn("Respaldo y restauración",backup),
          h("details", { class: "sf-extra" }, h("summary", {}, "Qué se guarda en tu Mac"),
            note("Chrome guarda revisiones, fechas, enlaces y huellas visuales. DigUp guarda identificadores y vectores en SQLite. No se guardan los originales."),
            note("Sincroniza para actualizar la papelera y detectar fotos nuevas.")));
        const search = h("div", { class: "sf-row sc-search" }, icon("search"), q, btn("Buscar con DigUp", () => digup(q.value.trim()), "sf-primary"));
        const first = ["dup", "junk", "low", "heavy", "screenshot", "document"].find(k => filtered[k].some(i => !decisions[i.id]));
        const guidance = h("details", { class: "sf-extra sc-guide" }, h("summary", {}, "¿Cómo se calcula el espacio potencial?"),
          note("Se suman las fotos que decidiste eliminar y las posibles copias sobrantes, sin repetir elementos. Solo se incluyen pesos conocidos. El ahorro real en Google puede ser distinto."));
        const overview = h("div", { class: "sc-metrics" },
          metric("all", "Elementos indexados", fmt(count), fmt(analyzed) + " analizados para limpieza"),
          metric("chart", "Peso conocido", weight(inventory), fmt(measured) + " con tamaño disponible"),
          metric("chosen", "Espacio potencial", candidates.length ? weight(candidates) : "—", fmt(candidates.length) + (candidates.length===1?" posible descarte":" posibles descartes")));
        intelligence=null;
        const smart=count?await suggestions(filtered.all,savedGroups).catch(()=>note("No se pudieron preparar las sugerencias de hoy.","sf-warn")):null;
        if(!live())return;
        const main = h("div", { class: "sc-main" },smart,
          !count ? h("section", { class: "sc-start" }, h("span", { class: "sc-glyph" }, icon("all")),
            h("h3", {}, "Tu índice está vacío"),
            note("Prueba con un mes. Encontrarás aquí las fotos parecidas, los videos pesados y las capturas que quieras revisar."),
            row(btn(pending ? "Continuar recorrido" : "Indexar por meses", pending ? () => launch(job).catch(e => alert(e.message)) : configure, "sf-primary"),
              btn("Indexar esta búsqueda", () => digup("")))) : null,
          items.some(i=>!i.preview)?note("Sin miniatura · "+fmt(items.filter(i=>!i.preview).length)+". Se buscarán al sincronizar."):null,
          h("div", { class: "sc-head" }, h("h3", {}, "Revisar por categoría"),
            first ? btn("Empezar revisión", () => review(first), "sf-primary") : null),
          h("div", { class: "sc-cards" }, cards));
        const aside=h("aside",{},syncPanel,count||job?indexPanel:null,memoryPanel);
        const verifyNow=initial==="verify";
        initial="";
        await SwipeDashboard.mount(ctx,{screen,main,overview,guidance:count?guidance:null,aside,search,tags,groups,home,live,items,inventory,bin,localBin,categories,review,labels,head,block,note,row,media,sync,report,source,smart:intelligence,showSimilar,verifyNow});
        if(live()&&turn===homeVersion&&screen.querySelector(".db-shell")){
          screen.scrollTop=initialScroll;
          const card=main.querySelector(".sc-dup");
          if(card&&count&&!report.busy){
            const line=card.querySelector(".sc-title small");
            line.textContent="Comparando en este Mac…";
            const pass=SwipeFilters.matcher(ctx,savedGroups).test(prefs);
            prepareDuplicates().then(state=>{
              if(!live()||turn!==homeVersion||!card.isConnected)return;
              const sets=duplicateSets(state);
              const visible=Object.values(sets).flat().map(g=>g.filter(pass)).filter(g=>g.length>1);
              const entries=[...new Set(visible.flat())];
              line.textContent=state.error?"Solo análisis local · Reintentar":fmt(visible.length)+(visible.length===1?" grupo":" grupos")+" · "+SwipeDuplicates.levels[state.mode];
              card.querySelector(".sc-amount").replaceChildren(h("b",{},fmt(entries.length)),...(entries.length?[h("small",{},weight(entries))]:[]));
            });
          }
        }
      } catch (err) { screen.append(note(err.message, "sf-warn")); }
    }

    function configure() {
      const now = new Date(), max = SwipeLibrary.monthKey(now);
      const picker = (label, date) => h("input", { type: "month", class: "sf-input", min: "1980-01", max,
        value: SwipeLibrary.monthKey(date), "aria-label": label });
      const first = picker("Desde", new Date(now.getFullYear(), now.getMonth()-2, 1)), last = picker("Hasta", now);
      const measure = h("input", { type: "checkbox", checked: true });
      const message = note("");
      const begin = btn("Iniciar recorrido", async () => {
        try {
          const months = SwipeLibrary.months(first.value, last.value);
          if (job && job.next < job.months.length && !confirm("¿Reemplazar el recorrido pendiente? Se conservan todas las fotos ya indexadas.")) return;
          begin.disabled = true;
          await launch({ months, next: 0, empty: [], measure: measure.checked });
        } catch (e) { message.textContent = e.message; message.className = "sf-warn"; begin.disabled = false; }
      }, "sf-primary");
      function update() {
        try { message.textContent = SwipeLibrary.months(first.value, last.value).length + " meses en orden cronológico."; }
        catch (e) { message.textContent = e.message; }
      }
      first.onchange = last.onchange = update;
      update();
      screen.replaceChildren(head("Indexar por meses", home), h("section", { class: "sc-block sc-config" }, h("h3", {}, icon("calendar"), "Intervalo de Google Fotos"),
        row(h("label", {}, "Desde ", first), h("label", {}, "Hasta ", last)), message,
        h("label", {}, measure, " Consultar también el tamaño de los archivos en Google"),
        note("Esta pestaña abrirá cada búsqueda por fecha. Déjala abierta. Puedes pausar o cerrar y reanudar después. Se descargan miniaturas y portadas para analizarlas en tu Mac."),
        note("El recorrido no selecciona, archiva ni borra elementos. Si un mes falla, se detendrá para que puedas reintentarlo."),
        row(begin, btn("Cancelar", home))));
    }

    function prepareDuplicates(force=false){
      if(comparison&&!force)return comparison;
      const k=SwipeDuplicates.modeKey(scope);
      comparison=Promise.all([
        chrome.storage.local.get(k),
        ctx.tell?SwipeDuplicates.proofs(scope,items):new Map(),
        ctx.tell?SwipeDuplicates.load(ctx,inventory,force).catch(()=>({edges:[],error:true})):{edges:[]}
      ]).then(([saved,proof,result])=>({...result,proof,mode:SwipeDuplicates.levelOf(saved[k])}))
        .catch(()=>({edges:[],proof:new Map(),mode:"normal",error:true}));
      return comparison;
    }
    function duplicateSets(state){
      const pool=items.filter(i=>!ctx.marked[i.id]&&!held.has(i.id)&&!inProgress.has(i.id)&&decisions[i.id]!=="del");
      return SwipeDuplicates.classify(pool,groups,state.proof,state.edges,state.mode);
    }
    async function browseDuplicates(force=false,tab){
      screen.onscroll=null;
      const loader=note("Comparando las fotos y los videos analizados…");
      screen.replaceChildren(head(labels.dup[0],home),loader);
      screen.scrollTop=0;
      const state=await prepareDuplicates(force);
      if(live()&&loader.isConnected)return review("dup",{state,tab});
    }

    // Explicit, bounded downloads only. A matching thumbnail never proves byte equality.
    async function verify(group, output, button, state, update) {
      const limit = 40 * 1024 * 1024;
      if (group.length > 10 || group.some(it => it.bytes > limit)) {
        output.textContent = "Verificación disponible para grupos de hasta 10 fotos y 40 MiB por archivo."; return;
      }
      if (!confirm("¿Descargar temporalmente en memoria hasta 40 MiB por foto para comparar los archivos que entrega Google?")) return;
      button.disabled = true;
      try {
        const hashes = new Set(), verified={};
        for (const it of group) {
          if (!live() || !output.isConnected) return;
          const url = SwipeLibrary.mediaUrl(sizedUrl(it.preview, "d"));
          if (!url) throw Error();
          const res = await fetch(url, { credentials: "include", signal: AbortSignal.timeout(30000) });
          const n = Number(res.headers.get("content-length"));
          if (res.status !== 200 || !res.headers.get("content-type")?.startsWith("image/") || !n || n > limit || (it.bytes && it.bytes !== n)) {
            await res.body?.cancel(); throw Error();
          }
          const reader = res.body.getReader(), buffer = new Uint8Array(n);
          let offset = 0;
          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            if (offset + value.length > n || !live() || !output.isConnected) { await reader.cancel(); throw Error(); }
            buffer.set(value, offset); offset += value.length;
          }
          if (offset !== n) throw Error();
          const hash=await SwipeLibrary.hash(buffer);
          hashes.add(hash);
          verified[SwipeDuplicates.proofKey(scope,it.id)]={hash,digest:it.fp.digest,bytes:n};
        }
        if(!live()||!output.isConnected)return;
        if(state){
          await chrome.storage.local.set(verified);
          for(const it of group)state.proof.set(it.id,verified[SwipeDuplicates.proofKey(scope,it.id)].hash);
          update();
        }
        output.className = hashes.size === 1 ? "sc-verified" : "sf-warn";
        output.textContent = hashes.size === 1 ? "Archivos idénticos · SHA-256 verificado" : "Los archivos descargados son diferentes.";
      } catch { output.textContent = "Google no permitió verificar todo el grupo. Compara las fotos manualmente."; }
      finally { button.disabled = false; }
    }

    const tool=(name,label,action,cls)=>SwipeFilters.glyph(h,icon,btn("",action,cls),name,label);
    const summary=(panel,n)=>panel.querySelector("summary").textContent="Filtros y exclusiones"+(n?" · "+n+(n===1?" activo":" activos"):"");
    function filterPanel(media,from,to,omit,facets,hideDocs,documents,clear){
      const field=(label,input)=>h("label",{},label,input);
      const root=h("details",{class:"sf-conditions sc-bin-extra"},h("summary",{},"Filtros y exclusiones"),
        h("div",{class:"db-fields"},field("Tipo",media),field("Desde",from),field("Hasta",to)),
        row(h("label",{class:"sf-filter-chip"},documents,icon("document"),"Sin documentos"),h("label",{class:"sf-filter-chip"},hideDocs,icon("document"),"Sin capturas ni documentos")),
        field("Excluir grupos o texto · separa con comas",omit),facets.root,
        row(btn("Ver resultados",()=>{root.open=false;},"sf-primary"),tool("clear","Limpiar filtros",clear)));
      return root;
    }
    async function localBin() {
      screen.onscroll=null;
      const grid=h("div",{class:"sf-grid sc-bin-grid"});
      const more=h("button",{class:"sf-btn sf-more"});
      const status=note("");
      status.setAttribute("role","status");
      const layout=SwipeFilters.layout(ctx,grid,()=>draw());
      const totals=h("strong",{});
      const warning=h("div",{class:"sf-row"});
      let saving=false;
      const current=()=>live()&&grid.isConnected;
      const query=h("input",{type:"search",class:"sf-input sc-bin-query","aria-label":"Buscar en papelera local",placeholder:"Buscar por origen, persona, fecha o texto…"});
      const select=(name,values)=>h("select",{class:"sf-input","aria-label":name},
        values.map(([value,label])=>h("option",{value},label)));
      const type=select("Tipo de archivo",SwipeFilters.types);
      const previous=screen.firstElementChild;
      const [saved,prefs]=await Promise.all([SwipeGroups.list(scope),SwipeFilters.recall(scope)]).catch(()=>[]);
      if(!live()||previous!==screen.firstElementChild)return;
      if(!saved)return screen.replaceChildren(head("Papelera local",home),note("No se pudieron leer los filtros. Vuelve a intentarlo.","sf-warn"));
      const important=ctx.tell?await SwipeGroups.important(scope).catch(()=>null):[];
      if(!live()||previous!==screen.firstElementChild)return;
      if(!important||important.some(([,g])=>!g?.ids?.length)){
        screen.replaceChildren(head("Papelera local",home),note("Revisa las personas importantes antes de preparar un lote.","sf-warn"));return;
      }
      const protectedIds=new Set(important.flatMap(([,g])=>g.ids));
      const members=new Map(saved.map(([k,g])=>[k,new Set(g.ids)]));
      const facets=SwipeFilters.facets({ctx,rows:bin,saved,change:resetSearch,bin:true});
      const from=h("input",{type:"date",class:"sf-input","aria-label":"Desde"});
      const to=h("input",{type:"date",class:"sf-input","aria-label":"Hasta"});
      const exclude=h("input",{type:"search",class:"sf-input sc-bin-exclude","aria-label":"Excluir de la papelera",placeholder:"Ej. mascotas, grupo, búsqueda anterior…"});
      const fields=[query,type,from,to,exclude];
      const hideDocs=h("input",{type:"checkbox"}),documents=h("input",{type:"checkbox"});
      const extra=filterPanel(type,from,to,exclude,facets,hideDocs,documents,()=>reset.click());
      const memory=SwipeFilters.shared({h,btn,scope,panel:extra,initial:prefs,facets,media:type,from,to,exclude,hideDocs,documents,bin:true,change:resetSearch});
      documents.oninput=hideDocs.oninput=resetSearch;
      const groupNames=new Set(saved.map(([,g])=>SwipeInsights.plain(g.name)));
      const namedGroups=()=>{
        const text=SwipeInsights.plain(query.value).trim();
        return saved.filter(([,g])=>text&&SwipeInsights.plain(g.name)===text).map(([k])=>members.get(k));
      };
      let matches=null,lookup=null,stageKey="all";
      const stateOf=it=>SwipeFlow.stage(it,{locked,marked:ctx.marked,decisions,important:protectedIds,
        docs:documents.checked||hideDocs.checked});
      const stages=h("div",{class:"flow-stages",role:"group","aria-label":"Estado de las fotos"});
      const scopeInfo=note("");
      const tabs=Object.entries({all:"Todas",...SwipeFlow.stages}).map(([key,title])=>{
        const tab=btn(title,()=>{
          if(busy()||picked.size)return;
          stageKey=key;draw();
        },"flow-tab");tab.dataset.stage=key;stages.append(tab);
        return {tab,title,key};
      });
      function resetSearch(){
        memory.update();
        const prev=lookup;lookup=null;prev?.close();
        matches=null;draw();
      }
      const visual=btn("Buscar con DigUp",async()=>{
        if(lookup){resetSearch();return;}
        if(saving||!current())return;
        const text=namedGroups().length?"":query.value.trim(),terms=SwipeInsights.plain(exclude.value).split(",").map(t=>t.trim()).filter(t=>t&&!groupNames.has(t));
        if(!text&&!terms.length)return;
        const ids=new Set(visible(true).map(it=>it.id));
        const ranked=new Map();
        const conn=SwipeDigUp.connect(scope);
        lookup=conn;matches=new Map();
        visual.textContent="Cancelar búsqueda";
        draw();status.textContent="Buscando en las imágenes…";
        try{
          let offset=0;
          while(current()&&lookup===conn&&ids.size){
            const result=await conn.call("search",{text:text||"photograph",exclude:terms,offset});
            if(lookup!==conn||!current())return;
            if(terms.length&&!offset&&!result.filters)throw Error("Actualiza DigUp para excluir por imagen.");
            for(const id of result.ids){
              if(ids.delete(id))ranked.set(id,ranked.size);
              if(text&&ranked.size>=40)break;
            }
            if(!result.more||!result.ids.length||text&&ranked.size>=40)break;
            offset+=result.ids.length;
          }
          if(lookup!==conn||!current())return;
          matches=ranked;lookup=null;draw();
          status.textContent=text?"Hasta 40 por parecido · Comprueba los resultados.":"Exclusión visual aproximada · Solo elementos indexados.";
        }catch(e){
          if(current()&&lookup===conn){lookup=null;draw();status.textContent=e.message;}
        }finally{conn.close();}
      },"sf-ai");
      visual.title="Buscar o excluir por parecido en las imágenes indexadas de la papelera";

      const reset=tool("clear","Limpiar",()=>{
        memory.clear();query.value="";resetSearch();
      },"sf-quiet");
      const index=new Map(bin.map(it=>{
        const names=saved.filter(([key])=>members.get(key).has(it.id)).map(([,g])=>g.name);
        const kind=SwipeInsights.documentKind(it);
        const text=SwipeInsights.plain([it.origin,it.date,it.month,it.ocr,it.issue,it.video?"video":"foto",
          SwipeInsights.rules[it.category],SwipeInsights.kinds[kind],...names].join(" "));
        return [it.id,{text,day:SwipeSync.dates(it.date)}];
      }));
      const visible=(candidatesOnly=false,allStages=false)=>{
        if(memory.blocked())return [];
        const exact=namedGroups(),match=facets.test();
        const terms=SwipeInsights.plain(query.value).trim().split(/\s+/);
        const omit=SwipeInsights.plain(exclude.value).split(",").map(w=>w.trim()).filter(Boolean);
        const min=from.valueAsNumber,max=to.valueAsNumber;
        const omittedGroups=saved.filter(([,g])=>omit.includes(SwipeInsights.plain(g.name))).map(([k])=>members.get(k));
        const omittedWords=omit.filter(t=>!groupNames.has(t));
        const rows=bin.filter(it=>{
          if(!allStages&&stageKey!=="all"&&stateOf(it)!==stageKey)return false;
          if(exact.length&&!exact.some(ids=>ids.has(it.id)))return false;
          if(!match(it))return false;
          if(!SwipeFilters.typeMatches(it,type.value)||(documents.checked||hideDocs.checked)&&SwipeFilters.isDocument(it)||hideDocs.checked&&it.category==="screenshot")return false;
          const {text,day}=index.get(it.id);
          if(from.value&&(day==null||day<min)||to.value&&(day==null||day>max))return false;
          if(omittedGroups.some(ids=>ids.has(it.id))||omittedWords.some(t=>text.includes(t)))return false;
          if(candidatesOnly)return true;
          return matches?matches.has(it.id):terms.every(t=>text.includes(t));
        });
        return layout.sort(matches&&!candidatesOnly?rows.sort((a,b)=>matches.get(a.id)-matches.get(b.id)):rows);
      };
      let results=[];
      const syncButton=btn([icon("refresh"),"Sincronizar"],()=>{if(!busy()&&!picked.size)syncOptions(true);},"sf-quiet sc-bin-sync");
      syncButton.title="Comprobar la papelera de Google Fotos y los elementos recientes";
      SwipeFilters.glyph(h,icon,syncButton,"refresh","Sincronizar");
      const canRestore=id=>decisions[id]==="del"&&!locked.has(id);
      const busy=()=>saving||!!lookup||!current();
      const selection=SwipeSelection({h,screen,grid,items:()=>results,live:current,blocked:busy,canSelect:canRestore,
        change:()=>{status.textContent="";update();}});
      const {picked,toggle}=selection;
      const selectAll=tool("pickAll","Seleccionar todas",selection.all,"sf-ai");
      const cancel=tool("x","Cancelar",()=>{
        if(busy())return;
        selection.clear();update();
      },"sf-quiet sf-clear-selection");
      const restorePicked=btn("",()=>restoreRows(results.filter(it=>picked.has(it.id))),"sf-primary sc-bin-restore");
      const eligible=()=>visible().filter(it=>stateOf(it)==="ready");
      const preview=btn("",()=>{
        const rows=eligible();
        if(!busy()&&!picked.size&&rows.length)ctx.previewBatch(rows,"Papelera local","del",{history:report.rows,autoAvailable:(documents.checked||hideDocs.checked)&&!memory.local(),rules:memory.snapshot()});
      },"sf-trash");
      preview.title="Revisar antes de eliminar. Tú confirmas en Google Fotos.";
      function update(){
        const rows=results,ready=eligible(),n=picked.size;
        const filtered=visible(false,true);
        const counts={all:filtered.length,ready:0,sync:0,check:0,safe:0};
        for(const it of filtered)counts[stateOf(it)]++;
        for(const {tab,key,title} of tabs){
          tab.replaceChildren(h("b",{},fmt(counts[key])),h("span",{},title));
          tab.setAttribute("aria-pressed",String(stageKey===key));tab.disabled=busy()||!!n;
        }
        scopeInfo.textContent=fmt(bin.length)+" en papelera · "+fmt(filtered.length)+" visibles"+
          (filtered.length<bin.length?" · "+fmt(bin.length-filtered.length)+" fuera de los filtros":"");
        totals.closest(".sf-results-tools")?.classList.toggle("flow-active",!!n);
        selectAll.hidden=!rows.length||n===rows.length;
        selectAll.title="Seleccionar los "+fmt(rows.length)+" resultados, incluidos los que faltan por mostrar";
        restorePicked.hidden=cancel.hidden=!n;
        selectAll.disabled=cancel.disabled=restorePicked.disabled=saving||!!lookup;
        restorePicked.textContent=!n?"":saving?"Restaurando…":"Restaurar seleccionadas ("+fmt(n)+")";
        preview.hidden=syncButton.hidden=!!n;
        syncButton.disabled=saving||!!lookup;
        grid.classList.toggle("sf-selecting",!!n);
        for(let i=0;i<grid.children.length&&i<rows.length;i++)paint(grid.children[i],rows[Number(grid.children[i].dataset.position??i)]);
        totals.textContent=n?fmt(n)+" de "+fmt(rows.length)+" seleccionadas":fmt(rows.length)+(rows.length===1?" elemento":" elementos")+(rows.length?" · "+weight(rows):"");
        preview.disabled=saving||!!n||!ready.length;
        preview.textContent="Eliminar "+fmt(ready.length);
        preview.setAttribute("aria-description",preview.title);
        for(const field of fields)field.disabled=saving;
        reset.disabled=search.disabled=saving;
        visual.disabled=saving;
        visual.hidden=(!query.value.trim()||namedGroups().length>0)&&!SwipeInsights.plain(exclude.value).split(",").some(t=>t.trim()&&!groupNames.has(t.trim()));
        if(!lookup)visual.textContent="Buscar con DigUp";
        const active=fields.slice(1).filter(field=>field.value).length+facets.size()+Number(hideDocs.checked||documents.checked)+Number(memory.blocked());
        reset.hidden=!active&&!query.value;
        summary(extra,active);
        extra.inert=memory.bar.inert=saving;
        layout.order.inert=saving||!!lookup;
        const blocked=rows.length-ready.length;
        warning.replaceChildren();
        if(blocked)warning.append(note(fmt(blocked)+" fuera del lote · "+({
          sync:"Comprueba los originales y los datos pendientes con Sincronizar.",
          check:"Abre cada bloque en Google Fotos para comprobar sus archivos.",
          safe:"Las protecciones impiden el traslado. Puedes restaurar estas fotos.",
          all:"Solo se preparan las fotos listas."
        })[stageKey]));
        warning.hidden=!blocked;
      }
      async function restoreRows(list){
        if(busy()||!list.length)return;
        const ids=new Set(list.map(it=>it.id));
        const rows=visible().filter(it=>ids.has(it.id)&&canRestore(it.id));
        if(rows.length!==ids.size||picked.size&&picked.size!==ids.size){
          status.textContent="Los resultados cambiaron. Revisa la selección.";return;
        }
        saving=true;update();
        try{
          // One account-checked write, with the same rollback as a single restore.
          await save(new Map(rows.map(it=>[it.id,null])),rows,false);
          if(!current())return;
          try{
            const prev=await SwipeInsights.read(scope,"restored");
            const recent=[...new Set([...ids,...(prev.ids||[])])].slice(0,1000);
            await chrome.storage.local.set({[SwipeInsights.key(scope,"restored")]:{ids:recent}});
          }catch{ /* Restoring decisions already succeeded. */ }
          if(!current())return;
          bin=bin.filter(it=>!ids.has(it.id));
          facets.recount(bin);
          draw(true);
          status.className="sc-note";
          status.textContent=rows.length===1?"Restaurada en Swipe Fotos":fmt(rows.length)+" restauradas en Swipe Fotos";
        }catch(e){status.className="sf-warn";status.textContent=e.message;}
        finally{saving=false;if(current())update();}
      }
      function paint(card,it){
        const on=picked.has(it.id);
        const pick=card.querySelector(".sf-pick");
        card.classList.toggle("sf-picked",on);
        pick.setAttribute("aria-pressed",String(on));
        pick.disabled=saving||!canRestore(it.id);
        pick.title=(on?"Quitar de la selección":"Seleccionar")+" · Mayús + clic para marcar un rango";
        pick.setAttribute("aria-label",pick.title+" · "+(it.date||it.origin));
        const action=card.querySelector(".sc-restore-one");
        action.disabled=saving;
        action.textContent=picked.size?(on?"Desmarcar":"Seleccionar"):"Restaurar";
        action.title=picked.size?pick.title:"Quitar de la papelera local y volver a mostrar";
      }
      function tile(it){
        const restore=btn("Restaurar",()=>picked.size?toggle(it.id,false):restoreRows([it]),"sf-quiet sc-restore-one");
        const link=h("a",{class:"sf-cell sf-st-none",target:"_blank",rel:"noopener noreferrer",
          href:"https://photos.google.com"+accountPath+"/photo/"+encodeURIComponent(it.id),title:it.date||it.origin,
          onclick:e=>{if(!e.metaKey&&!e.ctrlKey){e.preventDefault();toggle(it.id,e.shiftKey);}}},
          it.preview?h("img",{src:it.preview,alt:it.date||it.origin,loading:"lazy"}):h("span",{},"Sin miniatura"),
          stateOf(it)!=="ready"?h("span",{class:"sf-state"},stateOf(it)==="safe"?"Protegida":it.issue||SwipeFlow.stages[stateOf(it)]):null);
        const pick=h("button",{type:"button",class:"sf-pick",onclick:e=>toggle(it.id,e.shiftKey)});
        const open=h("button",{type:"button",class:"sf-open-photo",title:"Abrir en Google Fotos",
          "aria-label":"Abrir en Google Fotos · "+(it.date||it.origin),onclick:()=>window.open(link.href,"_blank","noopener,noreferrer")},"↗");
        const card=h("article",{class:"sf-result"},link,pick,open,h("small",{title:it.origin},it.origin),restore);
        paint(card,it);
        return card;
      }
      function draw(preserve=false){
        const pos=preserve?screen.scrollTop:0;
        const initial=preserve?Math.max(72,grid.childElementCount):72;
        selection.clear();
        results=visible();
        grid.flowStamp=null;grid.style.padding="";grid.replaceChildren();screen.scrollTop=0;status.textContent="";
        update();
        const rows=results;
        if(!rows.length){
          screen.onscroll=null;more.hidden=true;
          if(lookup)return;
          grid.append(note(!bin.length?"Papelera local vacía.":from.valueAsNumber>to.valueAsNumber?
            "Revisa el intervalo de fechas.":"Sin coincidencias. Prueba con otros filtros."));
          return;
        }
        SwipeFlow.windowGrid(screen,grid,more,rows,tile,initial,pos);
        screen.scrollTop=pos;
      }
      onBinChange=()=>{
        if(!current())return;
        const keep=new Set(picked);
        facets.recount(bin);
        draw(true);
        for(const it of results)if(keep.has(it.id)&&canRestore(it.id))picked.add(it.id);
        if(picked.size)update();
      };
      for(const field of fields)field.oninput=resetSearch;
      const search=btn("Buscar",()=>{extra.open=false;resetSearch();},"sf-primary");
      query.onkeydown=e=>{if(e.key==="Enter"&&!lookup)(visual.hidden?search:visual).click();};
      screen.replaceChildren(head("Papelera local",home),
        held.size?row(btn("Por verificar · "+fmt(held.size),()=>{initial="verify";home();},"sf-ai")):"",
        h("div",{class:"sf-row sc-bin-search st-search"},icon("search"),query,visual,search,reset),extra,memory.bar,
        scopeInfo,stages,
        h("div",{class:"sc-head sc-toolbar sc-bin-tools sf-results-tools"},totals,layout.order,layout.columns,syncButton,cancel,selectAll,restorePicked,preview),
        warning,status,grid,h("div",{class:"sf-results-bottom"},more));
      draw();
    }

    async function suggestions(pool,savedGroups){
      const [previous,important,pref,recent]=await Promise.all([
        SwipeInsights.read(scope,"daily"),SwipeGroups.important(scope),SwipeInsights.read(scope,"preferences"),SwipeInsights.read(scope,"restored")]);
      if(!live())return;
      const selected=new Map(important);
      const members=new Set(important.flatMap(([,g])=>g?.ids||[]));
      const restored=new Set(Array.isArray(recent.ids)?recent.ids:[]);
      const memories=new Set(source.filter(i=>restored.has(i.id)&&i.fp?.digest).map(i=>i.fp.digest));
      const pending=pool.filter(i=>i.preview&&!i.refreshPreview&&!i.changedMedia&&!restored.has(i.id)&&!memories.has(i.fp?.digest)&&!locked.has(i.id)&&!members.has(i.id)&&
        !ctx.marked[i.id]&&!decisions[i.id]&&!held.has(i.id)&&!inProgress.has(i.id));
      const eligible=pending.filter(i=>!i.video);
      const plan=SwipeInsights.dayPlan(previous,eligible);
      if(plan.ids.length&&JSON.stringify(previous)!==JSON.stringify(plan))
        await chrome.storage.local.set({[SwipeInsights.key(scope,"daily")]:plan});
      const byId=new Map(eligible.map(i=>[i.id,i]));
      const daily=plan.ids.map(id=>byId.get(id)).filter(Boolean);
      const done=plan.ids.filter(id=>decisions[id]).length;
      const quick=SwipeInsights.rank(source,eligible,groups,ctx,pref.personalize!==false);
      const ranked=new Set(quick.items.map(it=>it.id));
      const bestIds=new Set(groups.map(g=>SwipeInsights.best(g,locked,decisions)?.id));
      const memoriesById=new Map();
      for(const group of events.filter(g=>g.travel))for(const it of group.items)memoriesById.set(it.id,"Posible viaje");
      for(const [,g] of savedGroups)for(const id of g.ids)memoriesById.set(id,"Grupo guardado");
      const recommended=quick.items.concat(pending.filter(i=>!ranked.has(i.id))).filter(i=>!bestIds.has(i.id));
      const priority=i=>memoriesById.has(i.id)?-1:(quick.signals.get(i.id)?.priority||0);
      recommended.sort((a,b)=>priority(b)-priority(a));
      intelligence={pool:recommended,similarPool:pending,why:quick.why,signals:quick.signals,trained:quick.trained,memoriesById};
      const task=(key,glyph,title,sub,list,why)=>h("button",{class:"sc-card sc-"+key,disabled:!list.length,
        onclick:()=>review(key,{list,title,why})},
        h("span",{class:"sc-glyph"},icon(glyph)),h("span",{class:"sc-title"},h("b",{},title),h("small",{},sub)),
        h("span",{class:"sc-amount"},h("b",{},fmt(list.length)),h("small",{},"pendientes")));
      const personalization=h("input",{type:"checkbox",checked:pref.personalize!==false});
      const choices=new Map([...savedGroups,...important].map(([k,g])=>[k,h("input",{type:"checkbox",checked:selected.has(k)})]));
      const message=h("small",{role:"status"});
      const apply=btn("Guardar ajustes",async()=>{
        if(!live())return;
        apply.disabled=true;
        try{
          const latest=await SwipeInsights.read(scope,"preferences");
          const keys=[...choices].filter(([,el])=>el.checked).map(([k])=>k);
          if(!live())return;
          await chrome.storage.local.set({[SwipeGroups.alertKey(scope)]:keys,
            [SwipeInsights.key(scope,"preferences")]:{...latest,personalize:personalization.checked}});
          if(live())home();
        }catch{message.textContent="No se pudo guardar. Reintenta.";apply.disabled=false;}
      },"sf-ai");
      const names=new Map(savedGroups);
      const settings=h("details",{class:"sc-personal"},h("summary",{},icon("shield"),"Personas importantes y aprendizaje",selected.size?" · "+selected.size:""),
        note("Te avisamos antes de descartar coincidencias con estos grupos. También quedan fuera de las sugerencias."),
        h("div",{class:"sf-row"},choices.size?[...choices].map(([key,input])=>
          h("label",{class:"sf-filter-chip"},input,names.get(key)?.name||"Grupo no disponible")):
          note("Abre una persona en Google Fotos y usa Guardar como filtro para añadirla aquí.")),
        h("label",{},personalization," Personalizar la limpieza rápida con mis decisiones"),
        note(quick.trained?"Aprendizaje local · "+fmt(quick.trained)+" decisiones usadas.":"Aprende desde 8 fotos conservadas y 8 descartadas con análisis visual."),
        row(apply,message),restored.size?row(note("Se apartan las últimas "+fmt(restored.size)+" restauraciones y sus miniaturas idénticas."),
          btn("Olvidar restauraciones",async()=>{
            if(live()&&confirm("¿Volver a permitir sugerencias de fotos restauradas?")){await chrome.storage.local.remove(SwipeInsights.key(scope,"restored"));home();}
          },"sf-quiet")):null);
      return h("section",{class:"sc-smart"},h("div",{class:"sc-cards"},
        task("daily","calendar","Limpieza diaria",plan.ids.length?done+" de "+plan.ids.length+" revisadas hoy":"Sin fotos pendientes",daily),
        task("quick","burst","Limpieza rápida",quick.trained?"Según tus decisiones":"Copias, memes y baja calidad",quick.items,quick.why)),settings);
    }

    async function showSimilar(it,returnTo=home,pool=items,context=null){
      const title="Fotos similares",detail=note("Comparando con tu índice local…");
      detail.setAttribute("role","status");
      const reference=h("div",{class:"sc-reference"},h("img",{alt:"Foto de referencia",src:it.preview}),
        h("span",{},h("b",{},"Foto de referencia"),detail));
      let conn,cancelled=false;
      const current=()=>!cancelled&&live()&&reference.isConnected;
      const cancel=next=>()=>{cancelled=true;conn?.close();next();};
      screen.onscroll=null;
      screen.replaceChildren(head(title,cancel(returnTo),cancel(close)),reference);
      screen.scrollTop=0;
      const important=await SwipeGroups.important(scope).catch(()=>null);
      if(!current())return;
      if(!important||important.some(([,g])=>!g?.ids?.length)){
        detail.textContent="Revisa tus grupos importantes antes de buscar similares.";
        return;
      }
      const members=new Set(important.flatMap(([,g])=>g.ids));
      const candidates=pool.filter(i=>i.id!==it.id&&i.preview&&!i.unavailable&&!i.refreshPreview&&!i.changedMedia&&
        i.location!=="trash"&&!members.has(i.id)&&!locked.has(i.id)&&!excluded?.matches(i)&&
        decisions[i.id]!=="del"&&!ctx.marked[i.id]&&!held.has(i.id)&&!inProgress.has(i.id));
      let result;
      try{
        conn=SwipeDigUp.connect(scope);
        result=await conn.call("similar",{id:it.id});
      }catch{
        // Offline or an older native host. Keep the thumbnail comparison available.
      }finally{conn?.close();}
      if(!current())return;
      let list,method;
      if(result?.indexed){
        list=SwipeInsights.related(it,candidates,result.ids,context);
        method="DigUp · Similitud visual";
      }else{
        list=SwipeInsights.similar(it,candidates);
        method=result?"Referencia sin indexar":"DigUp no disponible";
        if(it.fp)method+=" · Solo color y composición";
      }
      detail.textContent=method+" · "+fmt(list.length)+(list.length===1?" coincidencia":" coincidencias");
      if(!list.length){
        screen.append(note(result?.indexed?"No hay fotos parecidas disponibles con estas condiciones. Prueba otra referencia.":
          result?"Indexa la página de esta foto en DigUp y vuelve a intentarlo.":"Comprueba la conexión con el complemento de DigUp en este Mac."));
        return;
      }
      return review("similar",{title,list,reference,returnTo});
    }

    async function review(key,options={}) {
      if(key==="dup"&&!options.matches&&!options.state)return browseDuplicates(false,options.tab);
      const previous=screen.firstElementChild;
      const [saved,prefs]=await Promise.all([SwipeGroups.list(scope),SwipeFilters.recall(scope)]).catch(()=>[]);
      if(!live()||screen.firstElementChild!==previous)return;
      if(!saved){
        screen.replaceChildren(head("Revisión",home),note("No se pudieron leer los filtros guardados. Vuelve al panel y reintenta.","sf-warn"));
        return;
      }
      const burst=key==="burst";
      const dup = key === "dup"||burst;
      const grouped=key==="events";
      const state=options.state;
      const sets=state?duplicateSets(state):null;
      const prefilter=state&&SwipeFilters.matcher(ctx,saved).test(prefs);
      const tab=state&&(options.tab||["near","exact","visual","video"].find(name=>sets[name].some(g=>g.filter(prefilter).length>1))||"near");
      const sourceUnits = burst ? bursts : dup ? (sets?.[tab]||options.matches||groups) : grouped ? events.flatMap(g=>{
        const blocks=[];
        for(let i=0;i<g.items.length;i+=48)blocks.push({event:g,items:g.items.slice(i,i+48)});
        return blocks;
      }) : (options.list||categories[key]).map(it => [it]);
      if (!sourceUnits.length&&!state) return key === "chosen" ? home() : configure();
      const original=categories[key];
      const title=options.title||(options.matches?"Duplicados de esta página":key==="filtered"?"Resultados de búsqueda":labels[key][0]);
      const allRows=sourceUnits.flatMap(unit=>grouped?unit.items:unit);
      let totalRows=allRows.length;
      const matcher=SwipeFilters.matcher(ctx,saved);
      const input=(label,placeholder,cls)=>h("input",{class:"sf-input "+cls,type:"search",maxlength:"500",
        "aria-label":label,placeholder,autocomplete:"off"});
      const q=input("Buscar en "+title,["smart","quick","daily"].includes(key)?"Buscar en sugerencias por persona, fecha o texto…":"Buscar por texto, persona o fecha","sc-query");
      const omit=input("Excluir de "+title,"Excluir grupos o texto, separados por comas","sc-omit");
      const media=h("select",{class:"sf-input","aria-label":"Tipo de archivo"},
        ...SwipeFilters.types.map(([value,n])=>h("option",{value},n)));
      const from=h("input",{type:"date",class:"sf-input","aria-label":"Desde"});
      const to=h("input",{type:"date",class:"sf-input","aria-label":"Hasta"});
      const facets=SwipeFilters.facets({ctx,rows:allRows,saved,change:filter});
      const fields=[q,omit,media,from,to];
      const clear=tool("clear","Limpiar",()=>{
        memory.clear();q.value="";filter();q.focus();
      },"sf-quiet");
      const hideDocs=h("input",{type:"checkbox"}),documents=h("input",{type:"checkbox"});
      const details=filterPanel(media,from,to,omit,facets,hideDocs,documents,()=>clear.click());
      const memory=SwipeFilters.shared({h,btn,scope,panel:details,initial:prefs,facets,media,from,to,exclude:omit,hideDocs,documents,change:filter,local:options.local});
      documents.oninput=hideDocs.oninput=filter;
      let visualRanking=options.ranking||null,request=null;
      const searchState=note("");searchState.setAttribute("role","status");
      const picture=btn("Buscar con DigUp",findVisual,"sf-primary");
      const search=h("div",{class:"sf-row sc-category-search st-search"},icon("search"),q,picture,
        btn("Solo filtros",()=>{filter();details.open=false;}),clear);
      q.onkeydown=e=>{if(e.key==="Enter"&&!request)findVisual();};
      async function findVisual(){
        if(request){filter();return;}
        const term=q.value.trim();
        if(!term){filter();return;}
        if(draft.size||content.querySelector(".sf-picked")){
          searchState.textContent="Guarda tus cambios o desmarca la selección antes de buscar.";return;
        }
        const controller=new AbortController();
        const state=memory.snapshot(),pass=matcher.test(state);
        const candidates=memory.blocked()?[]:allRows.filter(i=>pass(i)&&decisions[i.id]!=="del");
        request=controller;picture.textContent="Cancelar";content.inert=true;
        searchState.textContent="Buscando con DigUp…";
        const current=()=>request===controller&&live()&&content.isConnected;
        try{
          const ranking=await SwipeFlow.search(scope,candidates,term,omit.value,saved,prefs.people,controller.signal);
          if(!current())return;
          visualRanking=ranking;
          filter(0,true);details.open=false;
        }catch(e){
          if(current()){filter();searchState.textContent="Se mantienen los filtros locales. "+e.message;}
        }finally{if(request===controller){request=null;picture.textContent="Buscar con DigUp";content.inert=false;}}
      }
      const tally=h("span",{class:"sc-match-count",role:"status"});
      const content=h("div",{class:"sc-review-content"});
      const layout=SwipeFilters.layout(ctx,content,()=>filter(0,true));
      let units=sourceUnits,visibleRows=allRows,visibleIds=new Set();
      function filter(restoreSize,retainRank=false){
        if(!retainRank){
          request?.abort();request=null;visualRanking=null;
          picture.textContent="Buscar con DigUp";content.inert=false;
        }
        searchState.textContent=visualRanking?"DigUp · Parecido aproximado · Hasta 160 en esta categoría":q.value?"Coincidencias locales · Enter busca por parecido":"";
        memory.update();
        updateTabs(sets);
        const invalid=from.valueAsNumber>to.valueAsNumber;
        const passes=matcher.test(memory.snapshot(),visualRanking?"":q.value);
        const pendingOnly=key==="daily"||key==="quick"||key==="smart";
        const match=it=>!invalid&&decisions[it.id]!=="del"&&(!pendingOnly||!decisions[it.id])&&(!visualRanking||visualRanking.has(it.id))&&passes(it);
        const n=fields.slice(1).filter(el=>el.value).length+facets.size()+Number(hideDocs.checked||documents.checked)+Number(memory.blocked());
        const active=!!n||!!q.value;
        units=active||options.list||totalRows!==allRows.length?sourceUnits.map(unit=>{
          const subset=(grouped?unit.items:unit).filter(match);
          return grouped?{...unit,items:subset}:subset;
        }).filter(unit=>grouped?unit.items.length:unit.length>(state?1:0)):sourceUnits;
        if(visualRanking){
          const score=u=>Math.min(...(grouped?u.items:u).map(i=>visualRanking.get(i.id)));
          units.sort((a,b)=>score(a)-score(b));
        }
        units=layout.sort(units,u=>grouped?u.items[0]:u[0]);
        visibleRows=units.flatMap(unit=>grouped?unit.items:unit);
        visibleIds=new Set(visibleRows.map(it=>it.id));
        clear.hidden=!active;
        summary(details,n);
        tally.dataset.total=invalid?"Revisa las fechas":(active?fmt(visibleRows.length)+" de ":"")+fmt(totalRows)+(totalRows===1?" elemento":" elementos");
        loaded=Number.isInteger(restoreSize)?restoreSize:0;
        draw();
      }
      q.value=options.query||"";
      fields.forEach(el=>el.oninput=filter);
      if(options.expanded)details.open=true;
      const draft = new Map();
      const choice = id => locked.has(id)?"keep":draft.has(id) ? draft.get(id) : decisions[id];
      const assign = (id,value) => {
        if(locked.has(id)||value===(decisions[id]||""))draft.delete(id);
        else draft.set(id,value||null);
      };
      const snapshots=new Map();
      const pickFor=group=>SwipeInsights.best(group,locked,decisions)||SwipeInsights.best(group,locked,{});
      const plan=(group,best)=>{
        if(!snapshots.has(group))snapshots.set(group,new Map(group.map(it=>[it.id,choice(it.id)])));
        SwipeBatch.suggest(group,best,snapshots.get(group),locked,assign);
      };
      let beforeAll=null,loaded=0;
      const batch = grouped ? 2 : dup ? 12 : 48;
      const touched = () => (dup?[...groups,...sourceUnits]:groups).filter(g => g.some(it => draft.has(it.id)));
      const canLeave=()=>!draft.size||confirm("¿Salir sin guardar los cambios de esta revisión?");
      const leave=()=>{if(canLeave()){request?.abort();(options.returnTo||home)();}};
      const exit=()=>{if(canLeave())close();};
      const heading=head(title,leave,exit);
      let updateTabs=()=>{};
      if(state){
        const buttons=new Map(),tabs=h("div",{class:"sd-tabs",role:"group","aria-label":"Grupos de duplicados"});
        const changeTab=name=>{
          if(!live()||!canLeave())return;
          review(key,{state,tab:name,local:memory.local(),query:q.value,expanded:details.open});
        };
        for(const [name,label] of Object.entries(SwipeDuplicates.tabs)){
          const count=h("b",{},"0");
          buttons.set(name,count);
          const button=btn([icon(({exact:"shield",near:"dup",visual:"all",video:"play"})[name]),label,count],()=>changeTab(name),"sd-tab");
          button.dataset.kind=name;
          button.setAttribute("aria-pressed",String(name===tab));
          tabs.append(button);
        }
        updateTabs=(collections=duplicateSets(state))=>{
          const passes=matcher.test(memory.snapshot(),visualRanking?"":q.value);
          for(const [name,count] of buttons){
            const shown=collections[name].filter(group=>group.filter(i=>passes(i)&&(!visualRanking||visualRanking.has(i.id))).length>=2).length;
            count.textContent=fmt(shown);
          }
        };
        const sensitivity=h("select",{class:"sf-input sd-mode","aria-label":"Sensibilidad"},
          ...Object.entries(SwipeDuplicates.levels).map(([value,label])=>h("option",{value},label)));
        sensitivity.value=state.mode;
        const message=note("","sd-message");
        sensitivity.onchange=async()=>{
          if(!canLeave()){sensitivity.value=state.mode;return;}
          const value=sensitivity.value;
          sensitivity.disabled=true;
          try{
            await chrome.storage.local.set({[SwipeDuplicates.modeKey(scope)]:value});
            state.mode=value;
            if(live()&&heading.isConnected)review(key,{state,tab,local:memory.local(),query:q.value,expanded:details.open});
          }catch{message.textContent="No se pudo guardar la sensibilidad.";sensitivity.value=state.mode;sensitivity.disabled=false;}
        };
        const again=tool("refresh","Volver a comparar",()=>{
          if(!canLeave())return;
          initial={refreshDuplicates:true,tab};home(true);
        },"sf-quiet");
        const help={
          exact:"Solo archivos de Google verificados con SHA-256.",
          near:"Compara las miniaturas. Verifica los archivos antes de descartarlos.",
          visual:"Pueden ser tomas distintas. Revisa las marcadas en rojo antes de guardar.",
          video:"La sugerencia se basa en la portada. Pulsa ▶ para comprobar el video y el audio en Google Fotos."
        };
        const extra=h("div",{class:"sd-summary"},note(help[tab]));
        if(tab==="video"){
          const total=items.filter(i=>i.video).length;
          extra.append(note(fmt(state.videos||0)+" de "+fmt(total)+" con escenas comparadas"),
            btn("Analizar videos",()=>{if(canLeave())SwipeMedia.show({screen,items,scope,head,home,live,h,btn,note,block,row,sizedUrl,videoOnly:true});},"sf-ai"));
        }
        if(tab==="exact")extra.append(btn("Verificar en Casi idénticos",()=>changeTab("near"),"sf-ai"));
        if(state.error)message.textContent="Comparación de DigUp pendiente. Se muestran las huellas locales. Actualiza el panel y reintenta.";
        heading.append(h("div",{class:"sd-controls"},tabs,h("div",{class:"sd-settings"},h("label",{},"Sensibilidad ",sensitivity),again)),extra,message);
      }
      screen.replaceChildren(heading,...(options.program?[options.program]:[]),...(options.reference?[options.reference]:[]),search,searchState,details,memory.bar,content);
      function draw(preserve=false) {
        const keepScroll=options.position||(preserve||dup&&loaded?screen.scrollTop:0);
        screen.onscroll=null;
        const status = note("");
        status.setAttribute("aria-live", "polite");
        const grid = h("div", { class: dup||grouped ? "sc-groups" : "sf-grid sc-gallery" });
        const tiles=()=>grid.querySelectorAll(".sf-result");
        const canPick=id=>!locked.has(id)&&!ctx.marked[id]&&visibleIds.has(id);
        const active=()=>live()&&grid.isConnected;
        const selection=dup?null:SwipeSelection({h,screen,grid,tiles,items:()=>visibleRows,live:active,
          blocked:()=>!active(),canSelect:canPick,change:refresh});
        const picked=selection?.picked;
        function mark(value){
          if(!active()||!picked?.size)return;
          if([...picked].some(id=>!canPick(id))){status.textContent="Revisa la selección.";return;}
          for(const id of picked)assign(id,value);
          loaded=Math.max(loaded,grid.childElementCount);
          draw(true);
        }
        const cancel=tool("x","Cancelar",()=>{selection.clear();refresh();},"sf-clear-selection");
        const pickAll=tool("pickAll","Seleccionar todas",()=>selection.all());
        const available=dup?0:visibleRows.filter(it=>canPick(it.id)).length;
        pickAll.title="Seleccionar los "+fmt(available)+" resultados disponibles, también los que faltan por mostrar";
        function findRelated(it){
          if(!active()||!it?.preview)return;
          if(draft.size){status.textContent="Guarda los cambios antes de buscar.";return;}
          const previous={...options,query:q.value,local:memory.local(),expanded:details.open,position:screen.scrollTop,loaded,ranking:visualRanking};
          const revision=JSON.stringify(ctx.history);
          showSimilar(it,()=>revision===JSON.stringify(ctx.history)?review(key,previous):home(),items,visualRanking);
        }
        const referenceItem=()=>picked?.size===1?visibleRows.find(i=>picked.has(i.id)):null;
        const similarPick=btn([icon("search"),"Buscar similares"],()=>findRelated(referenceItem()),"sf-ai sf-picked-similar");
        const bulk=row(cancel,similarPick,tool("chosen","Conservar selección",()=>mark("keep")),
          tool("archive","Archivar selección",()=>mark("arch")),tool("bin","Marcar para papelera local",()=>mark("del"),"sf-send-picked"));
        const counter=tally.dataset.total;
        const commit = btn("Guardar decisiones", async () => {
          if (!draft.size || !active() || screen.inert) return;
          const hidden=[...draft.keys()].filter(id=>!visibleIds.has(id)).length;
          if(hidden){
            status.textContent="Hay "+fmt(hidden)+" cambios fuera del filtro. Limpia los filtros para revisar y guardar.";
            return;
          }
          if (touched().some(g => g.every(it => choice(it.id) === "del"))) {
            status.textContent = "Deja al menos un elemento de cada grupo sin eliminar."; status.className = "sf-warn"; return;
          }
          commit.disabled = true;
          screen.inert=true;
          try {
            const edits=new Map(draft);
            await save(edits, items.filter(it=>edits.has(it.id)), dup&&!burst,title,active);
            if (!live()) return;
            draft.clear();
            await home();
          } catch (e) { status.textContent = e.message; commit.disabled = false; }
          finally { screen.inert=false; }
        }, "sf-primary");
        const toolbar=h("div",{class:"sc-bulk"});
        let refreshSuggestions;
        if(dup){
          // Work on the full filtered set, including cards not rendered yet.
          // Never replace a group's hand-edited draft with a suggestion.
          const availableGroup=group=>group.length>1&&!snapshots.has(group)&&
            !group.some(it=>draft.has(it.id)||ctx.marked[it.id])&&
            group.some(it=>!locked.has(it.id)&&!decisions[it.id]);
          const all=btn([icon("star"),"Conservar todas las sugeridas"],()=>{
            if(!active()||beforeAll)return;
            const eligible=units.filter(availableGroup);
            if(!eligible.length)return;
            beforeAll={draft:new Map(draft),snapshots:new Map(snapshots)};
            for(const group of eligible)plan(group,pickFor(group));
            draw(true);
          },"sf-ai sd-suggest");
          const undo=btn([icon("undo"),"Deshacer selección"],()=>{
            if(!active())return;
            draft.clear();snapshots.clear();
            if(beforeAll){
              for(const [k,v] of beforeAll.draft)draft.set(k,v);
              for(const [k,v] of beforeAll.snapshots)snapshots.set(k,v);
              beforeAll=null;
            }
            draw(true);
          },"sd-undo");
          all.title="Prepara todos los grupos del filtro, incluidos los que aún no se ven. Respeta tus decisiones.";
          toolbar.classList.add("sd-actions");
          toolbar.setAttribute("role","group");
          toolbar.setAttribute("aria-label","Revisar sugerencias");
          toolbar.append(all,undo,commit);
          refreshSuggestions=n=>{
            all.disabled=!!beforeAll||!units.some(availableGroup);
            undo.disabled=!beforeAll&&!draft.size;
            undo.title=beforeAll?"Recuperar el borrador anterior al lote":"Descartar los cambios sin guardar";
            const saveOnly=draft.size>0&&!n;
            commit.className="sf-btn sd-save "+(saveOnly?"sf-primary":"sf-trash");
            commit.replaceChildren(icon(saveOnly?"check":"bin"),saveOnly?"Guardar decisiones":"A papelera local ("+fmt(n)+")");
          };
        }
        function refresh(){
          const selected=picked?.size||0;
          tally.textContent=selected?fmt(selected)+" de "+fmt(visibleRows.length)+" seleccionadas":counter;
          tally.closest(".sf-results-tools")?.classList.toggle("flow-active",!!selected||!!draft.size);
          bulk.hidden=cancel.hidden=!selected;
          similarPick.hidden=selected!==1||!referenceItem()?.preview||!!draft.size;
          pickAll.hidden=!available||selected===available;
          if(swipe)swipe.hidden=!!selected;
          if(selection)for(const node of tiles())paintPick(node);
          const n=[...draft.values()].filter(d=>d==="del").length;
          if(dup)refreshSuggestions(n);
          else commit.textContent=n?"A papelera local ("+fmt(n)+")":"Guardar decisiones";
          commit.disabled = !draft.size;
          commit.hidden = !dup&&(!draft.size||!!selected);
          status.className = "sc-note";
          status.textContent = draft.size ? draft.size + (draft.size === 1 ? " cambio sin guardar." : " cambios sin guardar.") :
            "";
        };
        function paintPick(node){
          const id=node.dataset.id,on=picked.has(id);
          node.classList.toggle("sf-picked",on);
          const button=node.querySelector(".sf-pick");
          button.setAttribute("aria-pressed",String(on));
          button.disabled=!canPick(id);
          button.title=button.disabled?"Protegida o en revisión":on?"Desmarcar":"Seleccionar · Mayús + clic para un rango";
          button.setAttribute("aria-label",button.title+" · "+node.querySelector(".sf-cell").title);
        }
        function card(it,recommended=false,chooseBest=null) {
          const select = h("select", { class: "sf-input", "aria-label": "Decisión para " + (it.date || it.id) },
            ...[["", "Sin decidir"], ["keep", "Conservar"], ["arch", "Archivar"], ["del", "Eliminar"]].map(([value, name]) => h("option", { value }, name)));
          const protectedPhoto=locked.has(it.id);
          select.disabled=protectedPhoto;
          select.value = choice(it.id) || "";
          const badge=h("span",{class:"sf-state"});
          const caption=it.date||it.month||"Foto";
          const compact=!dup?h("button",{type:"button",class:"sf-cell",title:caption,
            onclick:e=>selection.toggle(it.id,e.shiftKey),"aria-label":"Seleccionar · "+caption},
            it.preview?h("img",{src:it.preview,loading:"lazy",alt:""}):h("span",{},"Sin miniatura"),
            it.video?h("span",{class:"sc-video"},icon("play")):null,badge):typeof chooseBest==="function"?h("button",{class:"sf-cell sc-tile",type:"button",
            title:"Elegir como mejor · "+(it.date||"Sin fecha"),onclick:()=>chooseBest(it)},
            it.preview?h("img",{src:it.preview,loading:"lazy",alt:""}):h("span",{},"Sin miniatura"),badge):null;
          function paint() {
            select.dataset.choice = select.value;
            if(!compact)return;
            const state=select.value;
            if(!dup){
              compact.className="sf-cell sf-st-"+(state||"none");
              badge.textContent=protectedPhoto?"Protegida":({keep:"Conservar",arch:"Archivar",del:"Eliminar"})[state]||"";
              if(!badge.textContent&&options.why)badge.textContent=options.why.get(it.id)||"";
              badge.hidden=!badge.textContent;
              return;
            }
            const label=protectedPhoto?"Protegida":({keep:"Se conserva",arch:"Archivar",del:"Eliminar"})[state]||
              (recommended?"★ Sugerida":"Sin decidir");
            compact.className="sf-cell sc-tile sf-st-"+(state||"none");
            compact.setAttribute("aria-label","Elegir como mejor · "+(it.date||"Foto")+" · "+label);
            compact.setAttribute("aria-pressed",String(state==="keep"));
            badge.textContent=label;
          }
          select.onchange = () => {
            assign(it.id,select.value);
            paint(); refresh();
          };
          paint();
          const link = h("a", { href: "https://photos.google.com" + accountPath + "/photo/" + encodeURIComponent(it.id),
            target: "_blank", rel: "noopener noreferrer", title: "Abrir en Google Fotos" },
            it.preview ? h("img", { src: it.preview, loading: "lazy", alt: it.video?"Abrir video en Google Fotos":"Abrir foto en Google Fotos" }) :
              h("span",{class:"sc-missing"},"Abrir en Google Fotos"));
          const related=it.preview?btn("Buscar similares",()=>{
            if(picked?.size&&!picked.has(it.id)){status.textContent="Desmarca la selección para cambiar de referencia.";return;}
            findRelated(it);
          },"sf-ai"):null;
          const controls=h("div",{class:"sc-card-info"},related,
            recommended===true ? h("b",{class:"db-pick"},"★ Sugerida para conservar") : null,
            it.kind?h("small",{},SwipeInsights.kinds[it.kind]):null,
            it.flags?.length?h("small",{},it.flags.join(" · ")):null,
            h("small", {}, [it.date || (it.month && titleOf(it.month)),it.video&&it.duration>0?it.duration.toFixed(1)+" s":null, it.frames ? it.frames+" escenas" : it.video && "Video",it.sound && "Audio",it.ocr && "Texto", it.bytes && fmtSize(it.bytes)].filter(Boolean).join(" · ") || "Sin fecha"),
            typeof chooseBest==="function" ? btn("Elegir como mejor",()=>chooseBest(it),"sf-ai") : null,
            select, btn(protectedPhoto?"Quitar protección":"Proteger",async()=>{
              if (draft.size) {status.textContent="Guarda tus decisiones antes de cambiar la protección.";return;}
              if (!live()) return;
              await toggleLock(it.id,it);
              summarize();
              if(key==="filtered")categories.filtered=original;
              if(options.list||!state&&!categories[key]?.length)return home();
              review(key,{...options,query:q.value,local:memory.local(),expanded:details.open});
            },protectedPhoto?"sf-keep":"sf-quiet"));
          if(dup){
            const play=it.video&&compact?h("a",{class:"sd-play",href:link.href,target:"_blank",rel:"noopener noreferrer",
              title:"Ver en Google Fotos","aria-label":"Ver video en Google Fotos · "+caption},
              icon("play"),it.duration>0?it.duration.toFixed(1)+" s":null):null;
            return h("div",{class:"sc-photo"},compact,play,link,...controls.childNodes);
          }
          link.textContent="Abrir en Google Fotos ↗";
          const pick=h("button",{type:"button",class:"sf-pick",onclick:e=>selection.toggle(it.id,e.shiftKey)});
          const more=h("details",{class:"sc-tile-details"},h("summary",{title:"Detalles y decisión","aria-label":"Detalles y decisión · "+caption},"•••"),controls);
          controls.append(link);
          const node=h("article",{class:"sc-photo sf-result","data-id":it.id},compact,pick,more);
          paintPick(node);
          return node;
        }
        const more=h("button",{class:"sf-btn sf-more"});
        function renderGroup(group,number){
          if (grouped) {
            const g=group.event;
            const fmt=t=>new Date(t).toLocaleDateString("es-CO",{dateStyle:"medium",timeZone:"UTC"});
            const range=fmt(g.from)+(g.to===g.from?"":" – "+fmt(g.to));
            const cardGroup=block(h("h3",{},(g.travel?"Posible viaje":"Evento sugerido")+" · "+range),
              note(fmt(group.items.length)+(group.items.length===1?" elemento":" elementos")),
              h("div",{class:"sf-grid sc-gallery"},group.items.map(it=>card(it))));
            cardGroup.classList.add("sc-wide");
            return cardGroup;
          }
          if (!dup) return card(group[0]);
          if(group.length===1)return block(note("Una coincidencia · Limpia los filtros para comparar."),card(group[0]));
          const identical = group.every(it => it.fp?.digest === group[0].fp?.digest);
          const msg = note(tab==="exact"?"Archivos idénticos · SHA-256 verificado":tab==="video"?
            (group.every(i=>i.videoHash&&i.videoHash===group[0].videoHash)?"Misma copia de video":"Escenas y duración similares"):burst?"Tomas cercanas":identical ? "Miniaturas idénticas" : "Similares");
          const verifyBtn = btn("Verificar archivos", () => verify(group, msg, verifyBtn,state,updateTabs));
          const pick=pickFor(group);
          const cards=h("div",{class:"sc-photos"});
          const outcome=note("");
          const revert=btn("Deshacer grupo",()=>{
            for(const it of group)assign(it.id,snapshots.get(group).get(it.id)||"");
            snapshots.delete(group);
            repaint();refresh();
          },"sf-quiet");
          function repaint(){
            cards.replaceChildren(...group.map(it=>card(it,it===pick,chooseBest)));
            const before=snapshots.get(group);
            revert.hidden=!before;
            const n=group.filter(it=>choice(it.id)==="del").length;
            outcome.textContent=before?n+" de "+group.length+" para papelera local":"";
          }
          function chooseBest(best){
            if(!live())return;
            plan(group,best);
            repaint();refresh();
          }
          repaint();
          const details=btn("•••",()=>{
            const open=groupEl.classList.toggle("sc-expanded");
            details.title=open?"Vista compacta":"Detalles";
            details.setAttribute("aria-label",details.title);
            details.setAttribute("aria-expanded",String(open));
          },"sf-quiet");
          details.classList.add("sc-options");
          details.title="Detalles";details.setAttribute("aria-label","Detalles");
          details.setAttribute("aria-expanded","false");
          const use=btn("Conservar sugerida",()=>chooseBest(pick),"sf-ai");
          const groupEl=block(details,cards,h("div",{class:"sc-head sc-tile-actions"},use,revert),
            h("div",{class:"sc-head sc-info"},msg,burst||tab==="exact"||tab==="video"?null:verifyBtn),outcome);
          if(state&&tab==="near")groupEl.classList.add("sd-near");
          groupEl.classList.add("sc-compact");
          outcome.classList.add("sc-explanation");
          loaded=Math.max(loaded,number+1);
          return groupEl;
        }
        if(units.length&&!dup&&!grouped&&units.length>360)
          SwipeFlow.windowGrid(screen,grid,more,units,renderGroup,batch,keepScroll);
        else if(units.length)SwipeBatch.feed(screen,grid,more,units,renderGroup,batch,loaded||batch);
        else{
          more.hidden=true;
          grid.append(h("div",{class:"sc-empty"},icon("search"),h("b",{},"Sin coincidencias"),
            note(state&&!sourceUnits.length?({exact:"Verifica un grupo desde Casi idénticos.",near:"Prueba la sensibilidad Profunda o abre Visualmente similares.",visual:"Prueba la sensibilidad Profunda.",video:"Analiza los videos que faltan para comparar sus escenas."})[tab]:"Cambia la búsqueda o quita un filtro.")));
        }
        const downloads = key === "chosen" ? [...new Set(units.map(([i]) => i.month).filter(Boolean))].sort() : [];
        const swipe=!dup&&key!=="chosen"&&key!=="protected"?btn("Revisar con swipe",()=>{
          if(draft.size){status.textContent="Guarda los cambios antes de iniciar el swipe.";return;}
          const rows=visibleRows.filter(i=>i.preview&&!ctx.marked[i.id]&&!locked.has(i.id));
          if(!rows.length){status.textContent="No hay fotos disponibles para revisar.";return;}
          const pageSize=grid.childElementCount,scroll=screen.scrollTop;
          ctx.swipe(rows,title,()=>{
            if(!live())return;
            matcher.refresh();
            const remaining=allRows.filter(it=>key==="daily"||key==="quick"||key==="smart"?!decisions[it.id]:decisions[it.id]!=="del");
            totalRows=remaining.length;
            facets.recount(remaining);
            options.position=scroll;filter(pageSize,true);options.position=0;
            screen.scrollTop=scroll;
          });
        },"sf-ai"):null;
        if(swipe){
          const pending=visibleRows.filter(i=>i.preview&&!ctx.marked[i.id]&&!locked.has(i.id)&&!decisions[i.id]).length;
          SwipeFilters.glyph(h,icon,swipe,"cards","Revisar con swipe ("+fmt(pending)+")");
          swipe.classList.add("sf-primary");
          swipe.disabled=!pending;
        }
        content.replaceChildren(options.coverage?note(options.coverage):"",
          h("div", { class: "sc-head sc-toolbar sf-results-tools" },tally,status,
          row(options.back?btn("← Volver a filtros",()=>{if(canLeave())options.back(memory.local());}):null,layout.order,dup?null:layout.columns,selection?bulk:null,selection?pickAll:null,swipe,dup?null:commit),toolbar), key === "chosen" ? block(h("details",{},h("summary",{},"Opcional · Abre el mes de origen"),note("También puedes marcar desde la búsqueda correspondiente."),
            row(currentSummary ? btn("Resumen de esta búsqueda", currentSummary) : null,
              ...downloads.map(month => btn(titleOf(month), () => goMonth(month)))))) : "", grid,h("div",{class:"sf-results-bottom"},more));
        refresh(); screen.scrollTop = keepScroll;
      }
      filter(options.loaded,true);
      if(options.autoVisual){options={...options,autoVisual:false};findVisual();}
      if(options.position)screen.scrollTop=options.position;
      options={...options,position:0};
    }
    home();
    // A confirmed move may come from the queue tab or a recent sync.
    // Do not interpret missing tiles or ordinary selections as deletions.
    return ids=>{
      if(!live()||!bin)return;
      const before=bin.length;
      bin=bin.filter(it=>!ids.has(it.id));
      if(before===bin.length)return;
      previousSummary=null;
      for(const it of source)if(ids.has(it.id))it.location=it.unavailable="trash";
      const counter=screen.querySelector(".sc-bin-count");
      if(counter)counter.textContent=fmt(bin.length);
      onBinChange?.();
    };
  }
  return { show };
})();
