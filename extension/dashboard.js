const SwipeDashboard=(()=>{
  const {read,key,kinds,rules}=SwipeInsights;
  const num=n=>n.toLocaleString("es-CO");
  const time=t=>new Date(t).toLocaleString("es-CO",{dateStyle:"medium",timeStyle:"short"});
  async function mount(ctx,ui){
    const {h,btn,icon,scope,close,back,tell,locked,decisions,fmtSize,backup,syncOptions}=ctx;
    const {screen,main,overview,aside,search,home,live,items,inventory,bin,localBin,categories,review,labels,head,block,note,row,media,sync}=ui;
    const [pref,pump,vault]=await Promise.all(["preferences","pump","vault"].map(s=>read(scope,s)));
    if(!live())return;
    const page=(title,...children)=>{
      screen.replaceChildren(head(title,home),...children.filter(Boolean));
      screen.scrollTop=0;
    };
    const savePref=async patch=>{
      if(!live())return;
      const value={...await read(scope,"preferences"),...patch};
      await chrome.storage.local.set({[key(scope,"preferences")]:value});
      Object.assign(pref,value);
    };
    const title=(name,txt)=>h("h3",{},icon(name),txt);
    const control=(glyph,label,fn,cls="")=>btn([icon(glyph),label],fn,cls);
    function help(){
      page("Guía rápida",h("div",{class:"db-help"},
        ...[
          ["01","Prepara tu biblioteca","En Inicio verás lo que ya está en este Mac. Si faltan fotos, elige Completa en Sincronizar Google Fotos.","Sincronizar Google Fotos",syncOptions],
          ["02","Deja trabajar a DigUp","Pulsa Iniciar análisis en el panel. Puedes cerrar el panel y usar Chrome normalmente. Deja abierta la pestaña auxiliar. El anillo indica qué parte de tu biblioteca ya se analizó.","Ver progreso",home],
          ["03","Desliza los resultados","Busca cerveza con DigUp y pulsa Revisar con swipe. Izquierda marca para eliminar, derecha conserva y Z deshace. Volver a resultados recupera la búsqueda.","Abrir DigUp",()=>ctx.digup("")],
          ["04","Revisa por persona","Elige un rostro en Google Fotos y usa Swipe o Duplicados de esta página.","Personas",people],
          ["05","Empieza con un grupo","Elige la mejor y pulsa A papelera local. Puedes seguir revisando otras búsquedas.","Revisar duplicados",()=>open("dup")],
          ["06","Revisa antes de actuar","En Papelera local puedes restaurar fotos. Al terminar, revisa el total e inicia la cola. Confirma cada lote o autoriza el traslado automático de esa cola.","Papelera local",localBin],
          ["07","Busca y recupera","En Buscador combina fechas y tamaño. Para encontrar texto en recibos, analiza primero los documentos. Guarda una copia portátil si piensas cambiar de equipo.","Configurar análisis",settings]
        ].map(([n,t,d,b,f])=>block(h("b",{class:"db-n"},n),h("h3",{},t),note(d),btn(b,f)))
      ));
    }
    function open(k){
      if(k==="dup"||categories[k]?.length)return review(k);
      page(labels[k][0],block(note("Todavía no hay coincidencias en esta categoría. Comprueba el avance del análisis en Inicio."),
        ["video","short","document"].includes(k)?btn("Analizar texto y videos",media):null,btn("Volver al panel",home)));
    }
    function people(){
      const link=h("a",{class:"sf-btn sf-primary",href:"https://photos.google.com"+ctx.accountPath+"/people",
        target:"_blank",rel:"noopener noreferrer"},"Abrir Personas y mascotas ↗");
      page("Personas",block(title("people","Elige un rostro en Google Fotos"),
        note("Abre Personas y mascotas y selecciona una cara. En la página de esa persona pulsa Swipe para revisar una a una o Revisar → Duplicados de esta página para comparar tomas."),
        row(link),note("Esta opción depende de los grupos de caras disponibles en tu cuenta de Google. Swipe Fotos compara las imágenes ya analizadas y no crea perfiles faciales.")),
        ctx.onGrid()?block(title("dup","¿Ya abriste las fotos de alguien?"),
        note("Estas acciones leen la cuadrícula abierta en esta pestaña. Comprueba primero que sea la persona que quieres revisar."),
        row(btn("Swipe de esta página",ctx.swipePage,"sf-ai"),btn("Duplicados de esta página",ctx.comparePage))):null);
    }
    async function filters(defaults={},prior){
      const previous=screen.firstElementChild;
      const [saved,prefs]=await Promise.all([SwipeGroups.list(scope),SwipeFilters.recall(scope)]).catch(()=>[]);
      if(!live()||previous!==screen.firstElementChild)return;
      if(!saved)return page('Buscador avanzado',note('No se pudieron leer los grupos. Vuelve al panel e inténtalo de nuevo.'));
      const input=(type,extra={})=>h("input",{class:"sf-input",type,...extra});
      const select=(name,options)=>h("select",{class:"sf-input"},h("option",{value:""},name),
        ...Object.entries(options).map(([value,text])=>h("option",{value},text)));
      const fields={
        text:["Texto o etiqueta",input("search",{placeholder:"Factura, viaje, video…"})],
        exclude:["Excluir",input("search",{placeholder:"Grupo, etiqueta o texto…"})],
        from:["Desde",input("date")],to:["Hasta",input("date")],
        category:["Categoría",select("Toda la biblioteca",Object.fromEntries(Object.entries(labels).filter(([k])=>k!=="all").map(([k,v])=>[k,v[0]])))],
        mb:["Mínimo en MB",input("number",{min:"0",step:"any"})],max:["Máximo en MB",input("number",{min:"0",step:"any"})],
        kind:["Documento",select("Todos los tipos",kinds)],
        order:["Orden",select("Más recientes",{old:"Más antiguos",size:"Mayor tamaño",quality:"Mayor calidad"})]
      };
      const result=note("");result.setAttribute("aria-live","polite");
      const facets=SwipeFilters.facets({ctx,rows:items,saved,change:filter});
      const mediaType=h("select",{class:"sf-input"},SwipeFilters.types.map(([value,label])=>h("option",{value},label)));
      const hideDocs=input("checkbox"),documents=input("checkbox");
      const panel=h("details",{class:"sf-conditions",open:!!prior},h("summary",{},"Filtros y exclusiones"));
      const memory=SwipeFilters.shared({h,btn,scope,panel,initial:prefs,facets,media:mediaType,hideDocs,documents,
        from:fields.from[1],to:fields.to[1],exclude:fields.exclude[1],change:filter,local:prior?.local});
      mediaType.oninput=documents.oninput=hideDocs.oninput=filter;
      const show=btn("Ver resultados",()=>review("filtered",{local:memory.local(),back:local=>filters(
        Object.fromEntries(Object.entries(fields).map(([k,[,el]])=>[k,el.value])),{local})}),"sf-primary");
      const matcher=SwipeFilters.matcher(ctx,saved);
      function filter(){
        memory.update();
        const f=Object.fromEntries(Object.entries(fields).map(([k,[,el]])=>[k,el.value]));
        const invalid=f.from&&f.to&&f.from>f.to||f.mb&&f.max&&+f.mb>+f.max||+f.mb<0||+f.max<0;
        const eligible=matcher.test(memory.snapshot());
        const n=facets.size()+Number(!!mediaType.value)+Number(hideDocs.checked||documents.checked)+Object.values(f).filter(Boolean).length-(f.text?1:0);
        panel.querySelector("summary").textContent="Filtros y exclusiones"+(n?" · "+n:"");
        const base={...f,from:"",to:""};
        const matches=(categories[f.category]||items).filter(i=>SwipeInsights.match(i,base,decisions[i.id]));
        const hits=invalid||memory.blocked()?[]:matches.filter(eligible);
        matches.sort((a,b)=>f.order==="size"?b.bytes-a.bytes:f.order==="quality"?SwipeInsights.score(b)-SwipeInsights.score(a):
          f.order==="old"?(a.day??Infinity)-(b.day??Infinity):(b.day||0)-(a.day||0));
        categories.filtered=matches;
        result.textContent=invalid?"Revisa los límites de fecha y tamaño.":num(hits.length)+(hits.length===1?" coincidencia":" coincidencias");
        show.disabled=!hits.length;
      }
      const form=h("div",{class:"db-fields"},Object.entries(fields).map(([k,[label,el]])=>{
        if(!["exclude","from","to"].includes(k))el.value=defaults[k]||"";
        el.oninput=filter;
        return k==="text"?null:h("label",{},label,el);
      }));
      fields.text[1].setAttribute("aria-label","Buscar por texto o etiqueta");
      const visual=btn("Buscar con DigUp",()=>{
        const f=Object.fromEntries(Object.entries(fields).map(([k,[,el]])=>[k,el.value]));
        if(!f.text.trim()){show.click();return;}
        if(memory.blocked()||f.from&&f.to&&f.from>f.to||f.mb&&f.max&&+f.mb>+f.max||+f.mb<0||+f.max<0){
          result.textContent="Revisa los filtros antes de buscar.";return;
        }
        const base={...f,from:"",to:"",text:""};
        const list=(categories[f.category]||items).filter(i=>SwipeInsights.match(i,base,decisions[i.id]));
        if(!list.length){result.textContent="No hay fotos que cumplan esas condiciones.";return;}
        const back=local=>filters(f,{local});
        review("filtered",{list,query:f.text,autoVisual:true,back,returnTo:()=>back(memory.local()),local:memory.local()});
      },"sf-primary");
      fields.text[1].onkeydown=e=>{if(e.key==="Enter")visual.click();};
      form.append(h("label",{},"Tipo de archivo",mediaType));
      panel.append(form,row(h("label",{class:"sf-filter-chip"},documents,icon("document"),"Sin documentos"),h("label",{class:"sf-filter-chip"},hideDocs,icon("document"),"Sin capturas ni documentos")),
        facets.root,btn("Limpiar filtros",()=>{
          for(const [,el] of Object.values(fields))el.value="";
          memory.clear();filter();
        }));
      panel.append(panel.querySelector(".sf-profiles"));
      if(Object.values(defaults).some(Boolean))panel.open=true;
      page("Buscador avanzado",h("div",{class:"st-search"},icon("search"),fields.text[1],visual,show),panel,memory.bar,result,
        note("Enter busca por parecido dentro de los filtros. Ver resultados aplica solo coincidencias locales."),btn("Analizar texto y videos",media));
      filter();
    }
    function section(k){
      const video=k==="video",docs=k==="document";
      const links=video?["video","short","heavy"]:docs?["document","screenshot","old"]:["dup","burst","low","junk","old","short","chosen"];
      page(video?"Videos":docs?"Documentos":"Limpieza inteligente",
        note(video?"Las sugerencias incluyen clips de hasta 3 segundos, imágenes oscuras y copias con la misma descarga. Analiza los videos para comparar escenas y duración.":docs?
          "Activa el reconocimiento local de texto para clasificar tus documentos. Las etiquetas son sugerencias.":"Cada grupo requiere tu revisión. Una sugerencia no cambia tus decisiones."),
        h("div",{class:"sc-cards"},links.map(name=>btn([labels[name][0],h("b",{},num(categories[name].length)),icon("arrow")],()=>open(name),"db-link"))),
        docs?block(title("document","Por tipo"),row(...Object.entries(kinds).map(([kind,t])=>btn(t+" · "+categories.document.filter(i=>i.kind===kind).length,()=>filters({kind}))))):null,
        row(btn("Analizar texto y videos",media,"sf-primary"),video?btn("Videos duplicados",()=>review("dup",{tab:"video"})):null,btn("Buscar con filtros",()=>filters())));
    }
    function disk(full=false){
      const measured=items.filter(i=>i.bytes),sum=list=>list.reduce((n,i)=>n+(i.bytes||0),0);
      const groups=[
        ["Videos",measured.filter(i=>i.video),"#285ce6","video"],
        ["Capturas",measured.filter(i=>!i.video&&i.category==="screenshot"),"#7c62d8","screenshot"],
        ["Otras fotos",measured.filter(i=>!i.video&&i.category!=="screenshot"),"#1dab95","all"]
      ];
      const total=sum(measured);
      const alternates=items.filter(i=>i.alternateBytes&&!i.bytes);
      const meter=h("div",{class:"db-meter"},groups.map(([,list,color])=>{
        const span=h("span",{});span.style.width=(total?sum(list)*100/total:0)+"%";span.style.background=color;return span;
      }));
      return block(title("storage","Almacenamiento"),meter,...groups.map(([name,list,color,k])=>{
        const dot=h("i",{});dot.style.background=color;
        return h("button",{class:"db-stat",onclick:()=>full?reviewSubset(list):storage()},dot,name,h("b",{},list.length?fmtSize(sum(list)):"Sin medir"));
      }),note(num(measured.length)+" de "+num(items.length)+" con tamaño conocido."),
      alternates.length?note("Versiones de vista previa · "+num(alternates.length)+" archivos · "+fmtSize(alternates.reduce((n,it)=>n+it.alternateBytes,0))+". Se excluyen del peso original."):null,
      full?note("Los tamaños son los archivos que Google informa. La cuota recuperada puede variar."):btn("Ver desglose",storage,"sf-quiet"));
    }
    function reviewSubset(list){
      if(!list.length)return;
      categories.filtered=[...list].sort((a,b)=>b.bytes-a.bytes);review("filtered");
    }
    function storage(){
      page("Almacenamiento",disk(true),block(title("chart","Archivos más grandes"),note("Revisa primero los archivos que ocupan más espacio."),
        row(btn("Ordenar por tamaño",()=>filters({order:"size",mb:"0.001"}),"sf-primary"),btn("Videos desde 100 MB",()=>open("heavy")),btn("Ajustar medición",settings))));
    }
    let report=ui.report;
    const pendingRows=()=>report.rows.filter(r=>r.state==="pending");
    function unverified(){
      const sets=new Map(),tracked=new Set(report.rows.flatMap(SwipeCleanup.pending));
      for(const it of bin){
        const at=ctx.marked[it.id];
        if(!at||tracked.has(it.id))continue;
        if(!sets.has(at))sets.set(at,{at,ids:[],confirmed:[],present:[],state:"pending",area:"page"});
        sets.get(at).ids.push(it.id);
      }
      return [...pendingRows(),...sets.values()];
    }
    const pendingCount=()=>new Set(unverified().flatMap(SwipeCleanup.pending)).size;
    const amount=stats=>stats.measured?fmtSize(stats.bytes)+(stats.count>stats.measured?" parcial":""):stats.count?"Sin medir":"0 MB";
    function recovered(compact=false){
      const stats=SwipeCleanup.stats(report.rows);
      const detail=num(stats.measured)+" de "+num(stats.count)+" con tamaño conocido";
      const meter=h("div",{class:"sf-dial db-dial","aria-hidden":"true"},icon("chosen"));
      meter.style.setProperty("--turn",(stats.count?stats.measured/stats.count*100:0)+"%");
      const card=block(h("div",{class:"db-meter-title"},meter,title("chart","Espacio recuperado")),
        h("strong",{class:"db-earned"},amount(stats)),
        note(stats.count?num(stats.count)+" traslados confirmados · "+detail:"Aún no hay traslados confirmados."),
        note("Peso estimado de los originales. La cuota liberada en Google puede variar."),
        compact?row(btn("Ver historial",history,"sf-ai"),pendingCount()?btn("Por verificar · "+num(pendingCount()),verify,"sf-quiet"):null):null);
      card.classList.add("db-recovered");
      return card;
    }
    const states={preparing:"Preparando",ready:"En revisión",stopped:"Detenido",confirmed:"Confirmado",
      pending:"Por verificar",partial:"Parcial",present:"En biblioteca"};
    function lot(r){
      const stats=SwipeCleanup.stats([r]),missing=SwipeCleanup.pending(r);
      const heading=r.area==="page"?"Selección de página":"Lote "+(r.index+1)+" de "+r.total;
      const origin=r.area==="archive"?"Archivo":r.area==="photos"?"Fotos":"Google Fotos";
      const line=[num(r.ids.length)+" elementos",stats.count?num(stats.count)+" en papelera · "+amount(stats):"",
        r.present.length?num(r.present.length)+" en biblioteca":"",r.state==="pending"?num(missing.length)+" por verificar":""].filter(Boolean).join(" · ");
      const details=h("details",{class:"db-lot"},h("summary",{},
        h("span",{},h("b",{},heading+" · "+origin),h("small",{},time(r.at))),
        h("span",{},line),h("b",{class:"db-state db-"+r.state},states[r.state])));
      details.ontoggle=()=>{
        if(!details.open||details.children.length>1)return;
        if(r.timing){
          const duration=ms=>{
            const s=Math.round(ms/1000);
            return ms<1000?"<1 s":s<60?s+" s":Math.floor(s/60)+" min "+s%60+" s";
          };
          const stages=[["Localizar",r.timing.locateMs],["Seleccionar",r.timing.selectMs],
            ["Esperar confirmación",r.timing.confirmMs]].filter(([,ms])=>Number.isFinite(ms));
          if(stages.length)details.append(note(stages.map(([name,ms])=>name+" "+duration(ms)).join(" · ")));
        }
        const byId=new Map([...ui.source,...bin].map(it=>[it.id,it]));
        const confirmed=new Set(r.confirmed),present=new Set(r.present);
        const links=h("div",{class:"db-proof"});
        const ids=r.state==="pending"?missing:r.ids;
        let n=0;
        const more=btn("Mostrar más",append,"sf-more");
        function append(){
          for(const id of ids.slice(n,n+30)){
            const it=byId.get(id);
            const label=confirmed.has(id)?"En papelera":present.has(id)?"En biblioteca":states[r.state];
            links.append(h("a",{target:"_blank",rel:"noopener noreferrer",href:"https://photos.google.com"+ctx.accountPath+"/photo/"+encodeURIComponent(id)},
              it?.preview?h("img",{src:it.preview,loading:"lazy",alt:""}):icon("all"),h("span",{},it?.date||"Abrir foto",h("small",{},label))));
          }
          n+=30;more.hidden=n>=ids.length;
        }
        append();
        details.append(links,more);
      };
      return details;
    }
    function lots(rows){
      const list=h("div",{class:"db-lots"});let n=0;
      const more=btn("Mostrar más",append,"sf-more");
      function append(){
        list.append(...rows.slice(n,n+20).map(lot));n+=20;more.hidden=n>=rows.length;
      }
      append();
      return block(list,more);
    }
    async function refreshReport(){
      const marker=note("Consultando lotes…");
      page("Limpieza",marker);
      const updated=await tell("cleanupReport").catch(()=>null);
      if(!live()||!marker.isConnected)return false;
      if(!updated?.rows){marker.textContent="No se pudo cargar el historial. Vuelve al panel e inténtalo de nuevo.";return false;}
      report=updated;
      return true;
    }
    async function verify(){
      if(!await refreshReport())return;
      const rows=unverified();
      page("Por verificar",
        block(title("clock",rows.length?num(pendingCount())+" pendientes de comprobación":"Todo al día"),
          rows.length?note("Solo se vuelven a habilitar los originales localizados en tu biblioteca o archivo. Los que falten siguen aquí."):note("Sin traslados pendientes de comprobar."),
          report.busy?note("Termina el lote abierto antes de sincronizar."):rows.length?row(btn("Sincronizar",()=>syncOptions(true),"sf-primary"),btn("Revisión completa",()=>syncOptions())):null,
          row(btn("Historial",history),btn("Papelera local",()=>ctx.openBin()))),
        rows.length?lots(rows):null);
    }
    async function exclusions(){
      const marker=note("Leyendo grupos…");
      page("Exclusiones permanentes",marker);
      const [config,groups]=await Promise.all([read(scope,"exclusions"),SwipeGroups.list(scope)]);
      if(!live()||!marker.isConnected)return;
      const status=note("");status.setAttribute("role","status");
      const count=h("strong",{});
      const choice=(k,label,on,subtitle)=>h("label",{class:"db-rule"},
        h("input",{type:"checkbox",value:k,checked:on,onchange:update}),
        h("span",{},label,subtitle?h("small",{},subtitle):null));
      const photos=new Map(inventory.map(it=>[it.id,it]));
      const faces=groups.map(([k,g])=>{
        const field=choice(k,g.name,config.groups?.includes(k),num(g.ids.length)+" · "+(g.auto?"Automático":"Grupo guardado"));
        const photo=g.ids.map(id=>photos.get(id)).find(it=>it?.preview&&!it.video);
        const avatar=h("span",{class:"sf-avatar","aria-hidden":"true"},g.name.slice(0,1).toUpperCase());
        if(photo)avatar.append(h("img",{src:photo.preview,loading:"lazy",alt:"",onerror:e=>e.target.remove()}));
        field.firstChild.after(avatar);
        return field;
      });
      const docs=Object.entries({document:"Todos los documentos",...kinds}).map(([k,t])=>choice(k,t,config.docs?.includes(k)));
      const terms=h("input",{class:"sf-input",type:"text",value:(config.terms||[]).join(", "),maxlength:500,
        placeholder:"Ej. pasaporte, contrato, póliza","aria-label":"Palabras para proteger",oninput:update});
      const selected=list=>list.filter(el=>el.firstChild.checked).map(el=>el.firstChild.value);
      const value=()=>({groups:selected(faces),docs:selected(docs),terms:[...new Set(terms.value.split(",").map(t=>t.trim()).filter(Boolean))]});
      function update(){
        const test=SwipeInsights.exclusionTest(value(),groups);
        const hits=inventory.filter(test.matches);
        const added=hits.filter(it=>!locked.has(it.id)).length;
        count.textContent=num(hits.length)+" en tu biblioteca · "+num(added)+(added===1?" nueva protección":" nuevas protecciones");
        status.textContent="";
      }
      const save=btn("Guardar exclusiones",async()=>{
        if(!live())return;
        save.disabled=true;
        const config=value();
        try{
          if(config.terms.some(t=>t.length>120))throw Error("Usa hasta 120 caracteres por frase.");
          const result=await tell("saveExclusions",{rules:config});
          if(!live()||!save.isConnected)return;
          if(result?.busy)throw Error("Cierra la pestaña del lote al terminar antes de cambiar las exclusiones.");
          if(!result)throw Error("No se guardaron las reglas. Actualiza el panel y vuelve a intentarlo.");
          page("Exclusiones permanentes",block(title("shield","Exclusiones guardadas"),
            note(num(result.count)+" elementos cubiertos por las reglas de esta cuenta."),
            row(btn("Volver al panel",home,"sf-primary"),btn("Editar reglas",exclusions))));
        }catch(e){status.textContent=e.message;}
        finally{save.disabled=false;}
      },"sf-primary");
      page("Exclusiones permanentes",
        block(title("people","Personas, mascotas y grupos"),faces.length?h("div",{class:"db-match"},faces):null,
          note("Guarda un grupo desde Google Fotos con Revisar → Guardar como filtro. Se protegerán sus fotos conocidas y las que se añadan al actualizar el grupo."),btn("Abrir Personas",people,"sf-quiet")),
        block(title("document","Documentos importantes"),h("div",{class:"db-match"},docs),
          h("label",{class:"db-keywords"},"Palabras en el texto detectado",terms),note("Separa las frases con comas. Depende de que el análisis reconozca el documento o su texto.")),
        block(count,note("Se excluyen de DigUp y de las limpiezas. Al quitar una regla, las protecciones ya aplicadas se conservan. Puedes retirarlas en Protegidas."),
          row(save,status)));
      update();
    }
    async function history(){
      if(!await refreshReport())return;
      const waiting=note("Leyendo tus decisiones…");
      page("Historial de limpieza",waiting);
      const pre=key(scope,"log:"),log=[],seen=new Set(),byId=new Map(inventory.map(i=>[i.id,i]));
      const latest=SwipeLibrary.decisionKey(scope);
      const keys=(await chrome.storage.local.getKeys()).filter(k=>k.startsWith(pre)||k.startsWith(latest));
      for(let i=0;i<keys.length;i+=200){
        const rows=await chrome.storage.local.get(keys.slice(i,i+200));
        for(const [k,list] of Object.entries(rows)){
          if(k.startsWith(latest)){
            const id=k.slice(latest.length);seen.add(id);
            log.push({id,at:list.t||list.at,choice:list.d||"undo"});
          }else for(const e of list){seen.add(e.id);log.push(e);}
        }
      }
      for(const [id,at] of Object.entries(ctx.history))if(!seen.has(id)&&decisions[id])log.push({id,at,choice:decisions[id]});
      log.sort((a,b)=>b.at-a.at);
      if(!live()||!waiting.isConnected)return;
      const names={del:"Eliminar",keep:"Conservar",arch:"Archivar",undo:"Decisión retirada"};
      const draw=n=>page("Historial de limpieza",n?null:recovered(),
        n?null:row(title("clock","Lotes de eliminación"),btn("Por verificar · "+num(pendingCount()),verify,"sf-ai")),
        n?null:report.rows.length?lots(report.rows):block(note("Aquí verás los lotes que prepares a partir de la versión 1.11.")),
        block(title("review",num(log.length)+" decisiones registradas"),
        ...log.slice(n,n+30).map(e=>{
          const it=byId.get(e.id);
          return h("div",{class:"db-event"},h("span",{},names[e.choice]),h("small",{},time(e.at)),
            it?h("a",{href:"https://photos.google.com"+ctx.accountPath+"/photo/"+encodeURIComponent(it.id),target:"_blank",rel:"noopener noreferrer"},it.date||"Abrir elemento"):"Fuera de la biblioteca");
        }),row(n?btn("Anterior",()=>draw(n-30)):null,n+30<log.length?btn("Siguiente",()=>draw(n+30)):null,btn("Papelera local",localBin))));
      draw(0);
    }
    const status=note("");status.setAttribute("role","status");
    async function start(){
      await savePref({enabled:true,paused:false});
      status.textContent="Preparando análisis…";
      if(await tell("pump"))return home();
      status.textContent="Termina la sincronización antes de iniciar el análisis.";
    }
    async function pause(){
      await savePref({paused:true});
      status.textContent="Terminando el lote en curso…";
    }
    function settings(){
      const toggle=(text,checked,fn)=>{
        const box=h("input",{type:"checkbox",checked});
        box.onchange=async()=>{await fn(box.checked);status.textContent="Preferencia guardada.";};
        return h("label",{class:"sc-media-option"},box,text);
      };
      const checks=Object.entries(rules).map(([k,name])=>h("label",{class:"db-check"},
        h("input",{type:"checkbox",value:k,checked:pref.rules?.includes(k)}),name));
      const apply=btn("Guardar protección",async()=>{
        const list=checks.filter(el=>el.firstChild.checked).map(el=>el.firstChild.value);
        await savePref({rules:list});
        const n=await SwipeInsights.protect(scope,items);
        status.textContent=n+" elementos nuevos protegidos. Las reglas se aplicarán también a los próximos análisis.";
      },"sf-primary");
      const copy=btn("Crear copia ahora",async()=>{
        copy.disabled=true;status.textContent="Guardando copia local…";
        try{
          await tell("copy");
          const saved=await read(scope,"vault");
          status.textContent=saved.error|| (saved.time?"Copia guardada · "+time(saved.time):"Comprueba el puente local.");
        }finally{copy.disabled=false;}
      });
      page("Configuración",status,block(title("tune","Trabajo automático"),
        note("La tarea usa una pestaña auxiliar con la cuenta verificada. Mantén Chrome abierto."),
        toggle("Ajustar el ritmo según la carga del equipo",pref.adaptive!==false,v=>savePref({adaptive:v})),
        toggle("Medir tamaños durante el análisis",pref.measure!==false,v=>savePref({measure:v})),
        row(btn("Sincronización diaria",syncOptions),btn("Iniciar o reanudar",start),btn("Pausar",pause))),
        block(title("shield","Favoritos inteligentes"),note("Elige categorías para proteger ahora y en futuras revisiones. Al desactivar una regla se mantienen las protecciones anteriores. Quita cada protección desde Protegidas."),
          h("div",{class:"db-rules"},checks),apply),
        block(title("storage","Respaldo local"),toggle("Copia automática cada 24 horas",pref.copies!==false,v=>savePref({copies:v})),
          note(vault.busy?"Copia en curso":vault.error|| (vault.time?"Última copia · "+time(vault.time):"Sin copia automática todavía.")),
          note("Se conservan tres copias cifradas. La clave está en el mismo Mac. Usa la copia portátil para llevarlas a otro equipo."),
          row(copy,btn("Respaldo y restauración",backup))));
    }
    const studio=typeof SwipeStudio!=="undefined"?SwipeStudio.controls(ctx,ui,{people,exclusions,settings,filters}):null;
    const nav=[
      ["grid","Inicio",home],["all","Biblioteca",()=>open("all")],["junk","Limpieza",()=>section("clean")],["dup","Duplicados",()=>open("dup")],
      ["heavy","Videos",()=>section("video")],["document","Documentos",()=>section("document")],["search","Buscador",()=>filters()],
      ["people","Personas",people],["bin","Papelera local",localBin],["clock","Por verificar",verify],["review","Por archivar",()=>open("chosen")],["shield","Exclusiones",exclusions],["shield","Protegidas",()=>open("protected")],["storage","Almacenamiento",storage],["clock","Historial",history],["tune","Configuración",settings]
    ];
    if(studio){
      nav.push(["search","Explorar índice",()=>ctx.digup(studio.hero.querySelector("input").value.trim())]);
      nav.splice(1,0,["search","Sugerencias",()=>studio.open()],["calendar","5 minutos",studio.fiveMinutes]);
      const priority=["Inicio","Sugerencias","5 minutos","Personas","Exclusiones","Papelera local","Por verificar","Historial"];
      nav.sort((a,b)=>(priority.includes(a[1])?priority.indexOf(a[1]):99)-(priority.includes(b[1])?priority.indexOf(b[1]):99));
    }
    const rail=h("nav",{class:"db-rail","aria-label":"Panel principal"},
      h("div",{class:"db-brand-row"},h("button",{class:"sf-btn sf-back",type:"button",onclick:close,title:"Volver a Google Fotos","aria-label":"Atrás"},icon("back")),
      h("button",{class:"db-brand",type:"button",onclick:home,title:"Ir al panel principal","aria-label":"Swipe Fotos · Ir al panel principal"},h("span",{},icon("all")),"Swipe Fotos")),
      h("div",{class:"db-links"},nav.map(([i,t,f],n)=>{
        const b=control(i,t,f,"db-nav"+(n===0?" is-active":""));
        if(i==="bin")b.append(h("span",{class:"sc-bin-count"},num(bin.length)));
        if(f===verify)b.append(h("span",{class:"db-hold-count",hidden:!pendingCount()},num(pendingCount())));
        return b;
      })),
      h("div",{class:"db-tail"},control("help","Guía rápida",help,"db-nav"),h("small",{},"Swipe Fotos 3.4.1 · Chrome")));
    if(studio){
      const links=rail.querySelector(".db-links");
      const extra=h("details",{class:"st-nav-extra"},h("summary",{},"Más herramientas"));
      for(const item of [...links.children].slice(8))extra.append(item);
      links.append(extra);
    }
    const top=studio?null:h("div",{class:"db-top"},search,row(control("tune","Filtros",()=>filters())));
    const progress=block();progress.classList.add("db-progress");
    function update(p){
      const running=["starting","running"].includes(p.status)&&Date.now()-p.updated<180000;
      const done=p.total===inventory.length?Math.max(p.done||0,inventory.filter(i=>i.fp).length):inventory.filter(i=>i.fp).length;
      const measured=Math.max(p.measured||0,inventory.filter(i=>i.bytes).length);
      const ready=inventory.length>0 && done===inventory.length && measured===inventory.length;
      const percent=inventory.length?Math.min(100,done/inventory.length*100):0;
      const shown=percent<100?Math.min(99.99,Number(percent.toFixed(percent>=99.95?2:1))):100;
      const button=running?btn("Pausar",pause):!inventory.length?btn("Sincronizar",syncOptions):ready?null:
        btn(pref.paused?"Reanudar análisis":done===inventory.length?"Medir tamaños":"Iniciar análisis",start);
      const detail=running&&p.rate?num(Math.round(p.rate))+" por min · "+SwipePump.eta(p):
        p.error|| (ready?"Todos los elementos analizados":p.status==="paused"?"Progreso guardado":!inventory.length?"Sincroniza para empezar":done===inventory.length?"Análisis visual completo":running?"Puedes volver al panel más tarde.":"Listo para empezar.");
      const meter=h("div",{class:"sf-dial db-dial",role:"progressbar","aria-label":"Progreso del análisis",
        "aria-valuenow":String(shown),"aria-valuetext":num(done)+" de "+num(inventory.length)},
        h("b",{},num(shown)+" %"));
      meter.style.setProperty("--turn",percent+"%");
      progress.replaceChildren(h("div",{class:"db-meter-title"},meter,
        title("activity",running?"Analizando con DigUp":ready?"Análisis al día":p.status==="done"?"Recorrido finalizado":"Análisis local")),
        h("div",{class:"db-line"},h("div",{},h("b",{},num(done)+" de "+num(inventory.length)),h("small",{},detail),
        h("small",{},num(measured)+" tamaños · "+num(p.failed||0)+" fallos de análisis"),
          running&&p.reused?h("small",{},num(p.reused)+" análisis reutilizados"+(p.slow?" · Ritmo reducido":"")):null,
          p.alternate?h("small",{},num(p.alternate)+" versiones de vista previa"):null,
          p.sizeErrors?h("small",{},num(p.sizeErrors)+" tamaños no disponibles · "+(p.reason||"")):null,
          p.videoBlocked||p.photoBlocked?h("small",{},"Google no informó tamaños de "+[p.videoBlocked?"videos":"",p.photoBlocked?"fotos":""].filter(Boolean).join(" y ")+"."):null),button),status);
    }
    update(pump);
    const refresh=(changes,area)=>{
      if(!live()||!progress.isConnected){chrome.storage.onChanged.removeListener(refresh);return;}
      const change=changes[key(scope,"pump")];
      if(area==="local"&&change?.newValue)update(change.newValue);
      if(area==="local"&&Object.keys(changes).some(k=>k.startsWith(SwipeCleanup.prefix(scope)))){
        tell("cleanupReport").then(result=>{
          if(!result?.rows||!live()||!progress.isConnected)return;
          report=result;
          right.querySelector(".db-recovered")?.replaceWith(recovered(true));
          const badge=rail.querySelector(".db-hold-count");
          badge.hidden=!pendingCount();badge.textContent=num(pendingCount());
        }).catch(()=>{});
      }
    };
    const glyph=(name,label,fn)=>SwipeFilters.glyph(h,icon,btn("",fn),name,label);
    const stats=h("section",{class:"db-stats",tabindex:"-1","aria-label":"Actividad y espacio"},
      title("chart","Actividad y espacio"),
      note(sync.last?"Biblioteca revisada el "+time(sync.last):"Organiza tu biblioteca de Google Fotos."),overview,ui.guidance);
    const hero=h("div",{class:"db-hero"},h("h2",{},"Vista general"),
      row(studio?btn("Guía inicial",studio.setup,"sf-quiet"):null,
        glyph("chart","Actividad y espacio",()=>{stats.focus({preventScroll:true});stats.scrollIntoView({block:"start"});}),
        glyph("help","Guía rápida",help),glyph("refresh","Actualizar panel",()=>home(true))));
    const right=h("aside",{class:"sc-aside"},progress,recovered(true),disk(),...Array.from(aside.children));
    stats.append(right);
    const body=h("div",{class:"db-body"},hero,studio?.hero||top,main,stats,
      row(btn("Volver al inicio",back,"sf-quiet")));
    screen.replaceChildren(h("div",{class:"db-shell"},rail,body));
    if(ui.verifyNow)return verify();
    chrome.storage.onChanged.addListener(refresh);
    screen.scrollTop=0;
  }
  return {mount};
})();
