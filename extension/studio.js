// Suggestion plans are read-only. Neither a query nor an AI answer can mark photos.
const SwipeStudio=(()=>{
  const kinds={all:"Todo",screenshot:"Capturas",junk:"Memes",dup:"Duplicados",low:"Borrosas",video:"Videos",events:"Viajes",document:"Documentos",promo:"Ofertas",short:"Clips"};
  const normalize=s=>String(s||"").toLowerCase().normalize("NFD").replace(/\p{M}/gu,"").trim();
  const numbers={"un":"1","una":"1","dos":"2","tres":"3","seis":"6","doce":"12"};
  const defaults={kind:"all",text:"",exclude:"",months:0,mb:0,goal:0,order:"rank"};
  function clean(p){
    if(!p||typeof p!=="object"||!(Object.hasOwn(kinds,p.kind))||!["rank","size","old","new"].includes(p.order))throw Error("Revisa la categoría y el orden.");
    let plan={kind:p.kind,order:p.order};
    if(p.any?.length){
      if(!Array.isArray(p.any)||p.any.some(k=>!Object.hasOwn(kinds,k)||k==="all"))throw Error("Combinación de categorías inválida.");
      const others=[...new Set(p.any.filter(k=>k!==p.kind))];
      if(others.length&&p.kind!=="all")plan.any=others;
    }
    for(const k of ["text","exclude"]){
      if(typeof p[k]!=="string"||p[k].length>500)throw Error("Revisa la consulta.");
      plan[k]=p[k].trim();
    }
    for(const k of ["months","mb","goal"]){
      if(!Number.isFinite(p[k])||p[k]<0||p[k]>(k==="months"?1440:10000000))throw Error("Revisa la antigüedad o los tamaños.");
      plan[k]=Math.floor(p[k]);
    }
    if(p.lens&&Object.hasOwn(lenses,p.lens))plan.lens=p.lens;
    if(p.safe===true)plan.safe=true;
    if(p.years){
      if(!Array.isArray(p.years)||p.years.length!==2||p.years.some(y=>!Number.isInteger(y)||y<1800||y>2200)||p.years[1]<p.years[0])throw Error("Revisa el intervalo de años.");
      plan.years=p.years.slice();
    }
    return plan;
  }
  function parse(input){
    const p={...defaults};
    const shared=String(input).trim().match(/^SF2-([a-z]+)-([a-z]+)-(\d+)-(\d+)-(\d+)$/);
    if(shared)return clean({...p,kind:shared[1],order:shared[2],months:+shared[3],mb:+shared[4],goal:+shared[5]});
    const parts=normalize(input).split(/\b(?:sin|excepto|menos|excluye|excluir|salvo)\b/);
    let q=parts.shift().replace(/\b(un|una|dos|tres|seis|doce)\s+(?=anos?|mes(?:es)?|[gm]b\b)/g,(_,n)=>numbers[n]+" ");
    p.exclude=parts.join(",").replace(/\s+(?:y|ni|o)\s+/g,",").replace(/\b(?:las?|los?|de|mis|fotos?|con|a|que|aparezca)\b/g," ").split(",").map(t=>t.trim().replace(/\s+/g," ")).filter(Boolean).join(", ");
    q=q.replace(/(?:mas de |hace |mayores de |anteriores a )?(\d+)\s+(anos?|mes(?:es)?)\b/g,(_,n,u)=>{p.months=Number(n)*(u.startsWith("a")?12:1);return " ";});
    if(/\b(?:liberar|libera|ahorrar|recuperar|objetivo)\b/.test(q))p.order="size";
    q=q.replace(/(\d+(?:[.,]\d+)?)\s*([gm])b\b/g,(_,n,u)=>{p[p.order==="size"?"goal":"mb"]=Math.ceil(Number(n.replace(",","."))*(u==="g"?1024:1));p.order="size";return " ";});
    const types=[["screenshot",/\b(?:capturas?|pantallazos?|screenshots?)\b/],["junk",/\b(?:memes?|cadenas?|stickers?)\b/],["dup",/\b(?:duplicad[ao]s?|repetid[ao]s?|copias?)\b/],["low",/\b(?:borros[ao]s?|oscur[ao]s?)\b/],["events",/\b(?:viajes?|eventos?)\b/],["document",/\b(?:documentos?)\b/],["promo",/\b(?:publicidad|promociones|ofertas?)\b/],["short",/\b(?:clips?|videos? cortos?)\b/],["video",/\bvideos?\b/]];
    const chosen=[];
    for(const [k,re] of types)if(re.test(q)){chosen.push(k);q=q.replace(re," ");}
    if(chosen.length)p.kind=chosen.shift();
    if(chosen.length){p.any=chosen;q=q.replace(/[,;+]|\b(?:y|o)\b/g," ");}
    if(/\b(?:antigu[oa]s?|viej[oa]s?)\b/.test(q)){p.order="old";if(!p.months&&p.kind==="screenshot")p.months=6;}
    if(/\b(?:pesad[ao]s?|grandes|mayor tamano|por peso)\b/.test(q)){p.order="size";if(!p.mb&&p.kind==="video")p.mb=100;}
    if(/\brecientes\b/.test(q))p.order="new";
    p.text=q.replace(/\b(?:busca|buscar|muestra|muestrame|quiero|ver|eliminar|limpiar|liberar|libera|ahorrar|recuperar|objetivo|fotos?|todos?|todas?|ordenar|primero|las?|los?|de|mis|que|tengan|hace|mas|del|con|por|en|pantalla|pesad[ao]s?|grandes|mayor|tamano|peso|antigu[oa]s?|viej[oa]s?|recientes)\b/g," ").replace(/\s+/g," ").trim();
    return clean(p);
  }
  // These constraints are evaluated locally, including after a proposed cloud plan.
  const lenses={closed:"Posibles ojos cerrados",similarDrops:"Como las que borré",temporary:"Posible contenido temporal",personal:"Según tus descartes",best:"Mejor calidad primero",papers:"Por tipo de documento"};
  function intent(input){
    if(/^SF2-/.test(input.trim()))return parse(input);
    let q=normalize(input),lens="",safe=false;
    q=q.replace(/\b(?:sin (?:perder|tocar|borrar) (?:mis |los )?recuerdos|protegiendo (?:mis |los )?recuerdos|limpieza segura)\b/g,()=>{safe=true;return " ";});
    const past=/\b(?:como las que (?:borre|he borrado|descarte|elimine)|(?:fotos )?parecidas a (?:mis descartes|las que (?:borre|descarte|elimine)))\b/;
    if(past.test(q)){
      lens="similarDrops";q=q.replace(past," ");
    }else if(/\b(?:posibles )?ojos cerrados\b/.test(q)){
      lens="closed";q=q.replace(/\b(?:posibles )?ojos cerrados\b/," ");
    }else if(/\b(perdio utilidad|ya no (?:sirve|necesito|me sirve)|temporal(?:es)?|caducad[oa]s?|vencid[oa]s?)\b/.test(q)){
      lens="temporary";
      q=q.replace(/\b(?:(?:limpia|quita|muestrame|busca) )?(?:todo )?(?:lo )?(?:que )?(?:ya )?(?:perdio utilidad|no (?:sirve|necesito|me sirve)|contenido temporal|temporal(?:es)?|caducad[oa]s?|vencid[oa]s?)\b/g," ");
    }else if(/\b(no me aportan|suelo descartar|segun mis (?:decisiones|descartes)|como las que borro)\b/.test(q)){
      lens="personal";
      q=q.replace(/\b(?:realmente )?(?:no me aportan(?: nada)?|suelo descartar|segun mis (?:decisiones|descartes)|como las que borro)\b/g," ");
    }else if(/\b(mejores|mas nitidas|mejor calidad)\b/.test(q)){
      lens="best";q=q.replace(/\b(conserva|elige|selecciona|mejores|mas nitidas|mejor calidad|momentos|tomas)\b/g," ");
    }else if(/\b(organiza(?:me|r)?|clasifica(?:me|r)?|agrupa(?:me|r)?)\b/.test(q)&&/\bdocumentos?\b/.test(q)){
      lens="papers";q=q.replace(/\b(organiza(?:me|r)?|clasifica(?:me|r)?|agrupa(?:me|r)?|tipo)\b/g," ");
    }
    q=q.replace(/\b(?:excluyendo|evitando|a excepcion de|dejando fuera)\b/g,"sin").replace(/\b(?:muestrame|ensename|encuentra|dame|por favor|primero)\b/g," ").replace(/[¿?¡!]/g," ").replace(/\s+/g," ").trim();
    let years;
    q=q.replace(/\b(?:entre (\d{4}) y (\d{4})|de (\d{4}) a (\d{4}))\b/,(_,a,b,c,d)=>{years=[+(a||c),+(b||d)];return " ";});
    const p=parse(q);
    if(years)p.years=years;
    const single=p.text.match(/^(.*?)\s+((?:18|19|20|21)\d\d)$/);
    if(!years&&single){p.years=[+single[2],+single[2]];p.text=single[1].trim();}
    if(lens==="temporary"&&!p.months)p.months=6;
    if(safe)p.safe=true;
    if(lens)p.lens=lens;
    return clean(p);
  }
  function complex(query,p){
    if(!query.trim()||/^SF2-/.test(query))return false;
    const leftover=normalize(p.text+" "+p.exclude);
    return /\b(?:pero|aunque|salvo que|a menos que|siempre que|solamente si|entre|antes del?|despues del?|parezcan|necesit[eo]|podria|conviene|deberia|prefiero|importantes?|merece|sirv[ea]n?|sin que|a partir|priori[cz]\w*|quitando|deja fuera|no aparezca\w*|ocupa[nr]?|conservar|ordenalas|incluye|evita)\b/.test(leftover)||
      p.text.split(/\s+/).length>=8||/\b\d{4}\b/.test(p.text)&&!/^(\d{4})$/.test(p.text);
  }
  function combine(base,remote,manual=[]){
    const next=clean(remote);
    if(base.years)next.years=base.years;
    if(base.safe)next.safe=true;
    if(base.lens)next.lens=base.lens;
    if(base.exclude)next.exclude=[...new Set((base.exclude+","+next.exclude).split(",").map(s=>s.trim()).filter(Boolean))].join(", ");
    for(const key of manual){
      if(key==="exclude")continue;
      next[key]=base[key];
      if(key==="kind")delete next.any;
    }
    return clean(next);
  }
  function paper(it){
    return /\b(contrato|contratante|arrendamiento|clausula)\b/.test(normalize(it.ocr))?"Contratos":SwipeInsights.kinds[it.kind]||"Otros documentos";
  }
  function localTest(p,smart){
    return it=>{
      if(p.years){
        const y=it.day==null?NaN:new Date(it.day).getUTCFullYear();
        if(!Number.isFinite(y)||y<p.years[0]||y>p.years[1])return false;
      }
      const signal=smart.signals.get(it.id);
      if(p.safe&&(smart.memoriesById.has(it.id)||SwipeFilters.isDocument(it)||signal?.affinity==="keep"))return false;
      if(p.lens==="closed")return !!SwipeInsights.faceData(it)?.closed;
      if(p.lens==="similarDrops")return !!signal?.resembles&&!smart.memoriesById.has(it.id)&&!it.favorite;
      if(p.lens==="personal")return signal?.affinity==="drop"&&!it.favorite;
      if(p.lens==="temporary")return it.kind==="qr"||it.qr||/\b(ofertas?|promocion|descuento|cupon|vigencia|vence|noticias?|titulares|escribiendo|ultimo acceso|en linea|mensaje eliminado|whatsapp|reenviado|codigo qr)\b/.test(normalize(it.ocr));
      return true;
    };
  }
  async function verifyRows(rows,{scope,ctx,active,available,prefs,saved,read,results}){
    const pre=SwipeInsights.key(scope,"protected:");
    const [importantNow,rules,stored,latest,groups]=await Promise.all([
      SwipeGroups.important(scope),SwipeInsights.exclusions(scope),
      chrome.storage.local.get(rows.map(it=>pre+it.id)),SwipeFilters.recall(scope),SwipeGroups.list(scope)
    ]);
    if(JSON.stringify(saved)!==JSON.stringify(groups))throw Error("Los grupos cambiaron. Vuelve a abrir Sugerencias.");
    const test=SwipeFilters.matcher(ctx,groups).test({...latest,exclude:[latest.exclude,read().exclude].filter(Boolean).join(",")});
    if(!active()||JSON.stringify(latest)!==JSON.stringify(prefs)||
       importantNow.some(([,g])=>!g?.ids?.length||rows.some(it=>g.ids.includes(it.id)))||
       rows.some(it=>!available(it.id)||!results.includes(it)||stored[pre+it.id]||rules.matches(it)||!test(it)))
      throw Error("Cambió una protección o un filtro. Vuelve a abrir Sugerencias.");
  }
  function estimate(d){
    if(!d?.configured)throw Error("OpenAI desactivado. Puedes seguir en local o abrir Configurar IA.command en tu Mac.");
    if(d.used>=d.limit)throw Error("Has alcanzado el límite mensual. La búsqueda local sigue disponible.");
    if(![d.budget,d.estimate,d.used,d.limit].every(Number.isFinite)||Math.round((d.budget-d.estimate)*1e6)<10000)
      throw Error("Presupuesto insuficiente. La búsqueda local sigue disponible.");
    const usd=n=>n.toFixed(3).replace(".",",");
    return "Reserva estimada de USD 0,01 · 1 consulta. Este mes llevas "+d.used+" de "+d.limit+" consultas. Quedan USD "+usd(d.budget-d.estimate)+" de "+usd(d.budget)+". El importe final depende del consumo.";
  }
  function select(list,p,groups,pass,now=Date.now()){
    const cutoff=new Date(now);
    cutoff.setUTCMonth(cutoff.getUTCMonth()-p.months);
    const categories=[p.kind,...(p.any||[])];
    const rows=list.filter(i=>pass(i)&&categories.some(k=>k==="all"||(k==="promo"?
      /\b(ofertas?|descuentos?|promo|promocion|cupon|vence|vigencia)\b/i.test(normalize(i.ocr)):groups[k]?.has(i.id)))&&
      (!p.months||i.day!=null&&i.day<cutoff.getTime())&&(!p.mb||i.bytes>=p.mb*1048576));
    if(p.order==="rank"&&p.lens==="best")rows.sort((a,b)=>SwipeInsights.score(b)-SwipeInsights.score(a));
    if(p.order==="rank"&&p.lens==="papers")rows.sort((a,b)=>paper(a).localeCompare(paper(b)));
    if(p.order==="old"||p.order==="new")rows.sort((a,b)=>a.day==null?Number(b.day!=null):b.day==null?-1:(a.day-b.day)*(p.order==="old"?1:-1));
    if(p.order==="size"||p.goal){
      const priority=it=>p.safe&&p.goal&&["junk","dup","screenshot","low","short"].some(k=>groups[k]?.has(it.id))?1:0;
      rows.sort((a,b)=>priority(b)-priority(a)||(b.bytes||0)-(a.bytes||0));
    }
    if(!p.goal)return rows;
    let sum=0;
    return rows.filter(it=>{
      if(!it.bytes||sum>=p.goal*1048576)return false;
      sum+=it.bytes;return true;
    });
  }
  // Cache bounded native result prefixes in memory only. Intersect again on
  // every call so changing a local filter cannot bring a hidden ID back.
  const rankings=new Map();
  async function visualRank(conn,ids,text,exclude,current,cap=160,scope="",prefer=[]){
    const eligible=new Set(ids),rank=new Map();
    const epoch=scope?SwipeFlow.epoch():0;
    const key=scope&&JSON.stringify([scope,epoch,text,exclude,prefer]);
    const previous=rankings.get(key);
    if(previous&&current()&&Date.now()-previous.at<60000){
      const cached=new Map();
      for(const id of previous.ids){
        if(eligible.has(id))cached.set(id,cached.size);
        if(cached.size===cap||cached.size===eligible.size)return cached;
      }
      if(previous.complete)return cached;
    }
    let offset=0,complete=false;
    const prefix=[];
    while(current()&&eligible.size&&rank.size<cap){
      const page=await conn.call("search",{text:text||"photograph",exclude,offset,...(!offset&&prefer.length?{prefer}:{})});
      if(!current())return null;
      if(exclude.length&&!offset&&!page.filters)throw Error("Actualiza el complemento de DigUp para aplicar las exclusiones.");
      if(key&&prefix.length<2400)prefix.push(...page.ids.slice(0,2400-prefix.length));
      complete=!page.more&&offset+page.ids.length===prefix.length;
      for(const id of page.ids){
        if(eligible.delete(id))rank.set(id,rank.size);
        if(rank.size===cap)break;
      }
      if(!page.more||!page.ids.length)break;
      offset+=page.ids.length;
    }
    if(key&&current()&&epoch===SwipeFlow.epoch()){
      rankings.delete(key);
      if(rankings.size>=8)rankings.delete(rankings.keys().next().value);
      rankings.set(key,{ids:prefix,complete,at:Date.now()});
    }
    return rank;
  }
  function controls(ctx,ui,tools){
    const {h,btn,scope,icon,tell,fmtSize}=ctx;
    const {screen,head,home,live,note,block,row,review,inventory,categories,smart}=ui;
    const {people,exclusions,settings,filters}=tools;
    const num=n=>n.toLocaleString("es-CO");
    const k=SwipeInsights.key(scope,"studio");

    const panel=(name,...content)=>{screen.onscroll=null;screen.replaceChildren(head(name,home),...content);screen.scrollTop=0;};
    const settingsStore=async()=> (await chrome.storage.local.get(k))[k]||{};
    const save=async value=>{
      const state=await settingsStore();
      if(!live())throw Error("La cuenta cambió.");
      await chrome.storage.local.set({[k]:{...state,...value}});
    };
    const ask=(op,extra={})=>tell("advisor",{op,...extra}).then(reply=>{
      if(!reply?.ok)throw Error(reply?.error||"El complemento opcional no está disponible. Usa la búsqueda local.");return reply;
    });
    const label=(t,el)=>h("label",{class:"st-label"},t,el);
    function setup(){
      const info=note("Comprobando componentes…");
      const meter=h("div",{class:"st-install"},h("b",{},"Chrome · "+chrome.runtime.getManifest().version),info);
      const step=(n,title,text,action)=>h("section",{class:"st-step"},h("span",{class:"st-step-no"},n),h("h3",{},title),note(text),action);
      panel("Configura tu biblioteca",h("div",{class:"st-steps"},
        step("1","Sincroniza",inventory.length?num(inventory.length)+" elementos en este perfil.":"Lee las fotos de esta cuenta sin cambiar los originales.",btn("Sincronizar Google Fotos",ctx.syncOptions,"sf-primary")),
        step("2","Protege tus recuerdos","Guarda personas y mascotas desde Google Fotos. Las exclusiones permanentes se aplican al índice local.",row(btn("Personas y mascotas",people),btn("Exclusiones",exclusions))),
        step("3","Prueba con cinco","Revisa las sugerencias. Mover a la papelera local es reversible.",btn("Ver cinco sugerencias",()=>open("",5),"sf-primary"))),
        block(h("h3",{},"Diagnóstico del equipo"),meter,row(btn("Volver a comprobar",setup),btn("Configuración",settings),btn("Ir a Inicio",home))));
      ask("diagnostics").then(r=>{
        info.textContent="Puente Mac activo · DigUp "+(r.digup?"instalado":"no detectado")+" · Multimedia "+(r.media?"disponible":"sin instalar")+" · OpenAI "+(r.configured?r.used+" de "+r.limit+" consultas · USD "+r.estimate.toFixed(3)+" estimados de "+r.budget.toFixed(2)+" este mes":"opcional, sin clave")+".";
      }).catch(()=>{info.textContent="Modo básico de Chrome. Para usar DigUp o el asistente opcional en Mac, consulta la guía de instalación. La revisión manual funciona sin el complemento.";});
    }
    const search=ui.search.querySelector("input");
    search.type="search";search.maxLength=500;
    search.placeholder="Ej. Capturas de hace 2 años sin documentos";
    search.setAttribute("aria-label","Buscar sugerencias desde Inicio");
    search.onkeydown=e=>{if(e.key==="Enter"){e.preventDefault();open(search.value,0,{visual:true});}};
    const count=smart?.pool.length||0;
    const tags=ui.tags||[];
    const edit=()=>filters({text:search.value.trim()},{});
    const clear=SwipeFilters.glyph(h,icon,btn("",()=>{search.value="";search.focus();}),"clear","Limpiar búsqueda");
    const hero=h("section",{class:"st-hero"},
      h("div",{class:"st-search db-search"},search,btn("Buscar",()=>open(search.value,0,{visual:true}),"sf-primary"),clear),
      btn([icon("tune"),"Filtros y exclusiones"+(tags.length?" · "+tags.length+(tags.length===1?" activo":" activos"):""),icon("arrow")],edit,"db-filters"),
      tags.length?h("div",{class:"sf-shared"},h("span",{class:"sf-shared-tags"},
        tags.map(name=>h("span",{title:name,"data-out":name.startsWith("− ")},name)))):null,
      h("div",{class:"db-actions"},
        note(inventory.length?num(inventory.length)+" en la biblioteca · "+num(count)+" por revisar":"Configura tu cuenta y elige qué quieres conservar."),
        row(btn(inventory.length?"Revisar sugerencias":"Empezar",inventory.length?()=>open():setup,"sf-ai"))));
    const viewKey=SwipeInsights.key(scope,"suggestionView");
    let viewWrite=Promise.resolve();
    async function loadView(){
      await viewWrite;
      return (await chrome.storage.local.get(viewKey))[viewKey]||{};
    }
    const fiveMinutes=()=>open("",300,null,{end:0,done:new Set(),current:[]});
    async function open(initial="",take=0,album=null,session=null){
      const previous=screen.firstElementChild;
      const [state,saved,prefs,important,view]=await Promise.all([settingsStore(),SwipeGroups.list(scope),SwipeFilters.recall(scope),SwipeGroups.important(scope),loadView()]).catch(()=>[]);
      if(!live()||previous!==screen.firstElementChild)return;
      if(!saved||!smart||important.some(([,g])=>!g?.ids?.length)){
        panel("Sugerencias",block(note(!inventory.length?"Sincroniza tu biblioteca para ver sugerencias.":"No se pudo comprobar una protección. Actualiza los grupos antes de continuar."),btn("Configurar biblioteca",setup)));
        return;
      }
      const protectedIds=new Set(important.flatMap(([,g])=>g.ids));
      const available=id=>!ctx.decisions[id]&&!ctx.locked.has(id)&&!protectedIds.has(id)&&!ctx.marked[id];
      const source=smart.pool.filter(i=>available(i.id));
      const sets=Object.fromEntries(Object.entries(categories).map(([name,rows])=>[name,new Set(rows.map(i=>i.id))]));
      const matcher=SwipeFilters.matcher(ctx,saved);
      let plan;
      try{plan=album?.plan?clean(album.plan):intent(initial);}catch{plan={...defaults,text:initial};}
      let albums=Array.isArray(state.albums)?state.albums:[],revision=0;
      const box=h("input",{class:"sf-input",type:"search","aria-label":"Buscar en sugerencias",placeholder:"Buscar por tema, persona, fecha o texto…",maxlength:"500",value:initial});
      const selectBox=(choices,name)=>h("select",{class:"sf-input","aria-label":name},Object.entries(choices).map(([value,t])=>h("option",{value},t)));
      const kind=selectBox(kinds,"Categoría inteligente"),order=selectBox({rank:"Sugeridas primero",size:"Mayor tamaño",new:"Más recientes",old:"Más antiguas"},"Orden inteligente");
      const text=h("input",{class:"sf-input",type:"search",maxlength:"500",placeholder:"Texto, grupo o año"});
      const exclude=h("input",{class:"sf-input",type:"search",maxlength:"500",placeholder:"Personas o texto, separados por comas"});
      const amount=()=>h("input",{class:"sf-input",type:"number",min:"0",step:"1"});
      const months=amount(),mb=amount(),goal=amount();
      const status=h("div",{role:"status",class:"st-status"}),info=note(""),grid=h("div",{class:"st-grid"});
      const history=h("div",{class:"st-chips"}),alert=note("","sf-warn");
      alert.hidden=true;
      const fields={kind,text,exclude,months,mb,goal,order};
      const manual=new Set();
      let others=[],lens="",safe=false,years=null;
      const caution=h("input",{type:"checkbox",checked:!!(album?.caution??state.caution)});
      const protect=h("label",{class:"sf-filter-chip",title:"Aparta grupos guardados y posibles viajes en Sugerencias"},caution,"Apartar recuerdos");
      caution.onchange=()=>{render(ranked);save({caution:caution.checked}).catch(()=>{alert.hidden=false;alert.textContent="No se pudo guardar esta preferencia.";});};
      const reviewPrefs=h("div",{class:"st-chips"},protect,note(smart.trained?
        "Orden personalizado · "+num(smart.trained)+" decisiones":"Orden según señales locales"));
      const read=()=>clean({any:others,lens,safe,years,...Object.fromEntries(Object.entries(fields).map(([n,el])=>[n,el.type==="number"?Number(el.value):el.value]))});
      const more=h("details",{class:"st-extra"},h("summary",{},"Ajustar condiciones"),
        h("div",{class:"db-fields"},label("Incluir texto",text),label("Excluir",exclude),label("Antigüedad mínima en meses",months),label("Mínimo en MB",mb),label("Objetivo en MB",goal)));
      const chips=h("div",{class:"st-chips st-presets"},["Capturas antiguas","Como las que borré","Ojos cerrados","Según mis descartes","Contenido temporal","Organizar documentos","Liberar 1 GB sin perder recuerdos"].map(q=>btn(q,()=>{manual.clear();box.value=q;change();runSearch();},"sf-quiet")));
      let results=[],shown=0,ranked=null,connection=null,typingTimer;
      const names=new Set(saved.map(([,group])=>normalize(group.name)));
      const visual=btn("Buscar",runSearch,"sf-primary");
      visual.title="Busca por parecido entre las sugerencias. Usa el índice local de este Mac.";
      const clearQuery=SwipeFilters.glyph(h,icon,btn("",()=>{manual.clear();if(!session)take=0;box.value="";change();if(visualOmissions(read()).length)lookup();box.focus();}),"clear","Limpiar búsqueda");
      function stopSearch(){
        const old=connection;connection=null;old?.close();
        visual.textContent="Buscar";
      }
      function visualOmissions(p){
        const terms=[...new Set([prefs.exclude,p.exclude].filter(Boolean).join(",").split(",")
          .map(x=>x.trim()).filter(x=>x&&!names.has(normalize(x))&&!/^documentos?$/i.test(x)))];
        if(prefs.people)terms.push("people, a person or a human face");
        return terms;
      }
      async function lookup(){
        clearTimeout(typingTimer);
        if(connection){render();return;}
        if(!active())return;
        let conn;
        try{
          const p=read();
          const topic=names.has(normalize(p.text))||/^\d{4}$/.test(p.text)?"":p.text;
          const terms=visualOmissions(p);
          if(!topic&&!terms.length){render();return;}
          const candidates=matched(p,topic?"":p.text,null,true);
          if(!candidates.length){render(new Map());return;}
          conn=SwipeDigUp.connect(scope);
          connection=conn;revision++;
          visual.textContent="Cancelar";
          clearResults();
          status.textContent="Buscando con DigUp…";info.textContent="Solo en las sugerencias que cumplen los filtros.";
          const current=()=>active()&&conn===connection;
          const words=normalize(topic).trim().split(/\s+/);
          const prefer=topic?candidates.filter(it=>it.ocr&&words.every(w=>normalize(it.ocr).includes(w))).slice(0,10000).map(it=>it.id):[];
          const ranking=await visualRank(conn,candidates.map(it=>it.id),topic,terms,current,topic?160:Infinity,scope,prefer);
          if(!current()||!ranking)return;
          render(ranking);
        }catch(err){
          if(active()&&(!conn||connection===conn)){
            render();alert.hidden=false;
            alert.textContent="DigUp no completó la búsqueda. "+err.message;
          }
        }finally{if(conn&&conn===connection)stopSearch();else conn?.close();}
      }
      const resume=()=>{
        const returnState={plan:{...plan},visual:!!ranked,ranking:ranked,scroll:screen.scrollTop,shown,expanded:more.open,caution:caution.checked,reference:picked.size===1?[...picked][0]:null};
        const query=box.value;
        return ()=>open(query,take,returnState,session);
      };
      const launch=btn("Revisar resultados",()=>{
        if(!results.length||!active())return;
        const hold={...plan},query=box.value;
        review("smart",{title:"Sugerencias",list:results.slice(),why:smart.why,program,sessionClock,returnTo:resume(),coverage:"Resultados del plan · "+describe(hold)});
      },"sf-primary");
      const active=()=>live()&&grid.isConnected;
      const next=btn("Mostrar más",()=>paint(24),"sf-more sf-primary");
      const above=btn("Mostrar más",()=>paint(24),"sf-ai st-more");
      const tool=(name,label,fn,cls)=>SwipeFilters.glyph(h,icon,btn("",fn,cls),name,label);
      const layout=SwipeFilters.layout(ctx,grid,()=>{
        manual.add("order");
        render(ranked,Math.max(16,shown));
      },order);
      let saving=false,total="";
      // The selection spans loaded pages, even when only nearby tiles are mounted.
      const pageRows=[];
      const loaded=()=>pageRows;
      let windowed=null,scrollFrame=0;
      const options={reason:"Categoría",date:"Fecha",size:"Tamaño",priority:"Prioridad",personal:"Motivo personal",review:"Revisar",ai:"Explicar con IA"};
      const enabled=new Set(Array.isArray(view.fields)?view.fields.filter(k=>Object.hasOwn(options,k)):["reason","priority"]);
      let details=view.details===true&&enabled.size>0;
      const photosOnly=btn("Solo fotos",()=>setView(false),"st-mode");
      const withInfo=btn("Detalles",()=>setView(true),"st-mode");
      const customize=tool("tune","Personalizar detalles",()=>toggleOptions(choices.hidden));
      const modes=h("div",{class:"st-modes",role:"group","aria-label":"Vista de sugerencias"},photosOnly,withInfo,customize);
      const choices=h("div",{class:"st-options",hidden:true,role:"group","aria-label":"Mostrar en cada foto"},
        ...Object.entries(options).map(([k,name])=>{
          const check=h("input",{type:"checkbox",value:k,checked:enabled.has(k)});
          check.onchange=()=>{
            if(check.checked)enabled.add(k);else enabled.delete(k);
            setView(enabled.size>0,true);
          };
          return h("label",{class:"sf-filter-chip"},check,name);
        }),btn("Listo",()=>toggleOptions(false),"sf-quiet"));
      function toggleOptions(open){
        choices.hidden=!open;
        customize.setAttribute("aria-expanded",String(open));
      }
      function syncModes(){
        photosOnly.setAttribute("aria-pressed",String(!details));
        withInfo.setAttribute("aria-pressed",String(details));
        grid.classList.toggle("st-photos",!details);
      }
      function setView(show,editing=false){
        if(!active()||saving)return;
        const edge=tools.getBoundingClientRect().bottom;
        const anchor=shown&&grid.getBoundingClientRect().top<edge?
          [...grid.children].find(el=>el.getBoundingClientRect().bottom>edge):null;
        const index=anchor?Number(anchor.dataset.position):-1;
        details=show&&!!enabled.size;
        toggleOptions(editing||show);
        syncModes();
        if(shown){
          const limit=shown;
          resetGrid();paint(limit);
          if(index>=0){
            const top=tools.getBoundingClientRect().bottom;
            const node=grid.children[index];
            if(node&&!windowed)screen.scrollTop+=node.getBoundingClientRect().top-top;
            else if(windowed){
              const css=getComputedStyle(grid),cols=css.gridTemplateColumns.split(/\s+/).length;
              const stride=grid.firstElementChild.getBoundingClientRect().height+parseFloat(css.rowGap);
              windowed.restore(screen.scrollTop+grid.getBoundingClientRect().top-top+Math.floor(index/cols)*stride);
            }
          }
        }
        const config={details,fields:[...enabled]};
        viewWrite=viewWrite.then(()=>chrome.storage.local.set({[viewKey]:config})).catch(()=>{
          if(active()){alert.hidden=false;alert.textContent="Chrome no pudo guardar esta vista.";}
        });
      }
      syncModes();toggleOptions(false);
      function resetGrid(){
        cancelAnimationFrame(scrollFrame);scrollFrame=0;
        windowed?.destroy();windowed=null;
        screen.onscroll=null;grid.replaceChildren();pageRows.length=shown=0;
      }
      function loadNearEnd(){
        scrollFrame=0;
        if(blocked()||shown>=results.length||grid.classList.contains("sf-dragging")||!screen.clientHeight)return;
        if(screen.scrollHeight-screen.scrollTop-screen.clientHeight<=Math.min(480,screen.clientHeight/2))paint(24);
      }
      function scheduleLoad(){
        if(!scrollFrame&&shown<results.length)scrollFrame=requestAnimationFrame(loadNearEnd);
      }
      layout.columns.querySelector("select").addEventListener("input",()=>{windowed?.refresh();scheduleLoad();});
      grid.addEventListener("pointerup",scheduleLoad);
      const blocked=()=>saving||!!connection||!active()||!shown;
      const selection=SwipeSelection({h,screen,grid,live:active,items:loaded,blocked,canSelect:available,change:updateTools});
      const {picked}=selection;
      const all=tool("pickAll","Seleccionar todas las visibles",selection.all);
      const cancel=tool("x","Cancelar selección",()=>{selection.clear();updateTools();},"sf-clear-selection");
      const sync=tool("refresh","Sincronizar Google Fotos",()=>{if(!saving&&!picked.size&&!connection)ctx.syncOptions(true);});
      const swipe=tool("cards","Revisar con swipe",()=>{
        if(blocked())return;
        const rows=loaded().filter(it=>available(it.id)&&(!picked.size||picked.has(it.id)));
        if(rows.length)ctx.swipe(rows,"Sugerencias",()=>{
          if(active()){matcher.refresh();render(ranked,shown);}
        },null,sessionClock);
      },"sf-primary");
      const send=btn("A papelera local",async()=>{
        if(blocked()||!picked.size)return;
        const rows=loaded().filter(it=>picked.has(it.id));
        if(rows.length!==picked.size||rows.some(it=>!available(it.id))){
          status.textContent="Cambió la selección. Actualiza los resultados.";return;
        }
        if(ui.groups.some(g=>g.some(it=>picked.has(it.id))&&g.every(it=>picked.has(it.id)||ctx.decisions[it.id]==="del"))){
          status.textContent="Deja una foto de cada grupo de duplicados.";return;
        }
        if(!confirm("¿Enviar "+num(rows.length)+" a la papelera local? Podrás restaurarlas. Google Fotos no se modifica."))return;
        saving=true;screen.inert=true;
        try{
          await ctx.save(new Map(rows.map(it=>[it.id,"del"])),rows,false,"Sugerencias",active);
          if(!active())return;
          matcher.refresh();render(ranked,shown);
          status.textContent=num(rows.length)+" en papelera local · "+status.textContent;
        }catch(err){if(active())status.textContent=err.message;}
        finally{saving=false;screen.inert=false;}
      },"sf-trash");
      const selectedPhoto=()=>picked.size===1?loaded().find(it=>picked.has(it.id)):null;
      const related=btn([icon("search"),"Buscar similares"],()=>{
        const it=selectedPhoto();
        if(blocked()||!it?.id||!available(it.id))return;
        const matchesFilters=matcher.test({...prefs,exclude:[prefs.exclude,plan.exclude].filter(Boolean).join(",")});
        const eligible=localTest({safe:plan.safe},smart);
        const allowed=visualOmissions(plan).length?new Set(results.map(i=>i.id)):null;
        const omit=normalize(plan.exclude).split(",").map(t=>t.trim());
        const skipDocs=omit.some(t=>/^(documentos?|facturas?|comprobantes?|recibos?)$/.test(t));
        const skipTrips=omit.some(t=>/^viajes?$/.test(t));
        const pool=(smart.similarPool||source).filter(i=>available(i.id)&&matchesFilters(i)&&eligible(i)&&
          (!allowed||allowed.has(i.id))&&(!caution.checked||!smart.memoriesById.has(i.id))&&
          (!skipTrips||!sets.events?.has(i.id))&&(!skipDocs||!SwipeFilters.isDocument(i)));
        ui.showSimilar(it,resume(),pool,plan.text?ranked:null);
      },"sf-ai sf-picked-similar");
      const analyze=h("button",{type:"button",class:"sf-btn sf-ai st-analyze",hidden:true,onclick:e=>{
        if(e.isTrusted&&!blocked()&&picked.size&&picked.size<=4)advice(loaded().filter(it=>picked.has(it.id)));
      }},"Analizar selección");
      // A timed session counts saved decisions, not clicks or loaded thumbnails.
      // Keep the same deadline across filters, swipe, undo and return navigation.
      const sessionClock=session?()=>{
        const clock=h("span",{class:"st-clock",role:"timer"});
        const tick=()=>{
          if(!clock.isConnected)return;
          const left=Math.max(0,Math.ceil((session.end-Date.now())/1000));
          clock.textContent=left?Math.floor(left/60)+":"+String(left%60).padStart(2,"0"):"Tiempo cumplido";
          if(left)setTimeout(tick,1000);
        };
        setTimeout(tick,0);
        return clock;
      }:null;
      const program=session?h("div",{class:"st-session"}):null;
      function timedRows(rows){
        for(const id of session.current)if(ctx.decisions[id])session.done.add(id);
        for(const id of session.done)if(!ctx.decisions[id])session.done.delete(id);
        const done=session.done.size;
        const remaining=rows.slice(0,Math.max(0,take-done));
        session.current=remaining.map(i=>i.id);
        if(remaining.length&&!session.end)session.end=Date.now()+5*60*1000;
        const goal=done+remaining.length;
        const discarded=[...session.done].filter(id=>ctx.decisions[id]==="del").length;
        program.replaceChildren();
        if(goal){
          if(remaining.length)program.append(sessionClock());
          program.append(h("progress",{max:goal,value:done,"aria-label":"Fotos revisadas"}),
            h("span",{},num(done)+" de "+num(goal)+" revisadas · "+num(discarded)+" en papelera local"));
        }
        return remaining;
      }
      const tools=h("div",{class:"st-result sf-results-tools"},status,program,modes,
        row(layout.order,layout.columns,sync,all,cancel,related,analyze,swipe,above,launch,send),choices);
      function clearResults(){
        selection.clear();results=[];resetGrid();
        suggestion.hidden=related.hidden=analyze.hidden=next.hidden=above.hidden=all.hidden=cancel.hidden=send.hidden=swipe.hidden=true;
        launch.hidden=false;launch.disabled=true;alert.hidden=true;
        tools.classList.remove("flow-active");
        order.disabled=sync.disabled=!!connection;
      }
      function updateTools(append=false){
        const n=picked.size;
        const count=shown;
        tools.classList.toggle("flow-active",!!n);
        status.textContent=n?num(n)+(n===1?" seleccionada":" seleccionadas")+" de "+num(shown)+" cargadas":(shown<results.length?num(shown)+" de ":"")+total;
        next.hidden=above.hidden=shown>=results.length;
        next.title=above.title="Cargar "+num(Math.min(24,results.length-shown))+" más";
        related.hidden=n!==1||!ui.showSimilar;
        related.disabled=!related.hidden&&!selectedPhoto()?.id;
        related.title="Buscar por contenido visual con DigUp en este Mac";
        analyze.hidden=!n||n>4;
        launch.hidden=!!n;cancel.hidden=send.hidden=!n;
        send.textContent="A papelera local ("+num(n)+")";
        sync.disabled=order.disabled=!!n;
        all.hidden=count===n;
        all.title="Seleccionar las "+num(count)+" fotos cargadas";
        swipe.hidden=!count;
        swipe.title="Revisar con swipe · "+num(n||count);
        if(!append)for(const card of grid.children)paintSelection(card);
      }
      function paintSelection(card){
        const selected=picked.has(card.dataset.id);
        card.classList.toggle("sf-picked",selected);
        const mark=card.querySelector(".sf-pick");
        mark.disabled=!available(card.dataset.id);
        mark.setAttribute("aria-pressed",String(selected));
      }
      const share=btn("Compartir filtro",async()=>{
        try{
          const p=read();
          if(p.any?.length||p.safe||p.lens||p.years){info.textContent="Este filtro personalizado solo se puede guardar en tu cuenta.";return;}
          const code="SF2-"+[p.kind,p.order,p.months,p.mb,p.goal].join("-");
          if(!confirm("Solo se copiarán la categoría, el orden, los meses y los tamaños. Se omiten los textos, personas y exclusiones. ¿Copiar código?"))return;
          try{await navigator.clipboard.writeText(code);info.textContent="Código copiado. Pégalo en Sugerencias en el otro equipo.";}
          catch{prompt("Copia el código para compartir",code);}
        }catch{info.textContent="Revisa las condiciones.";}
      },"sf-quiet");
      const describe=p=>[[p.kind,...(p.any||[])].map(k=>kinds[k]).join(" o "),lenses[p.lens],p.years?.join("–"),p.safe&&"Sin recuerdos ni documentos",p.order!=="rank"&&({size:"Mayor tamaño",new:"Recientes primero",old:"Antiguas primero"})[p.order],p.text,p.exclude&&"Sin "+p.exclude,p.months&&"Más de "+p.months+" meses",p.mb&&"Desde "+p.mb+" MB",p.goal&&"Objetivo "+p.goal+" MB"].filter(Boolean).join(" · ");
      function paint(n){
        if(!active()||shown>=results.length)return;
        const from=shown;
        pageRows.push(...results.slice(from,from+n));
        shown=pageRows.length;
        if(!details&&shown>360){
          if(windowed)windowed.refresh();
          else windowed=SwipeFlow.windowGrid(screen,grid,next,pageRows,makeCard,16,screen.scrollTop,loadNearEnd);
        }else{
          const fragment=document.createDocumentFragment();
          for(let i=from;i<shown;i++)fragment.append(makeCard(pageRows[i],i));
          grid.append(fragment);
          screen.onscroll=shown<results.length?scheduleLoad:null;
          if(shown<results.length&&screen.scrollHeight<=screen.clientHeight+1)scheduleLoad();
        }
        updateTools(true);
      }
      function makeCard(it,index){
        const reason=(lens==="papers"&&paper(it))||smart.why.get(it.id)||it.flags?.[0]||SwipeInsights.kinds[it.kind]||SwipeInsights.rules[it.category]||(it.video?"Video":"Sin revisar");
        const thumbnail=h("img",{src:it.preview,loading:"lazy",draggable:"false",alt:it.date||"Miniatura"});
        const preview=h("button",{class:"st-preview",type:"button",title:"Clic o arrastra para seleccionar · Espacio para ampliar",
          "aria-label":"Marcar foto · "+(it.date||reason),onclick:e=>selection.toggle(it.id,e.shiftKey)},thumbnail);
        const zoom=h("button",{class:"sf-open-photo st-zoom",type:"button",title:"Ampliar · Espacio","aria-label":"Ampliar foto",
          onclick:()=>thumbnail.dispatchEvent(new KeyboardEvent("keydown",{key:" ",bubbles:true}))},icon("zoom"));
        const mark=h("button",{class:"sf-pick",type:"button","aria-label":"Seleccionar · "+(it.date||reason),
          title:"Seleccionar · Mayús + clic para un rango",onclick:e=>selection.toggle(it.id,e.shiftKey)});
        const card=h("article",{class:"st-card sf-result","data-id":it.id,"data-position":index},preview,mark,zoom);
        paintSelection(card);
        if(!details)return card;
        if(enabled.has("reason")){
          const info=SwipeInsights.evidence(it);
          card.append(h("b",{},info.type||reason));
          const reasons=smart.signals.get(it.id)?.reasons||info.reasons;
          if(reasons.length)card.append(h("small",{},reasons.join(" · ")));
          if(SwipeInsights.faceData(it)?.count)card.append(h("small",{},SwipeInsights.faceLabel(it)));
        }
        const metadata=[enabled.has("date")&&(it.date||it.month),enabled.has("size")&&it.bytes&&fmtSize(it.bytes)].filter(Boolean);
        if(metadata.length)card.append(h("small",{},metadata.join(" · ")));
        const memory=smart.memoriesById.get(it.id),signal=smart.signals.get(it.id);
        const evidence=h("span",{class:"flow-confidence"+(memory?" flow-care":"")},
          memory?"♥ "+memory:signal?"Prioridad "+signal.confidence.toLowerCase():"Revisión manual");
        evidence.title="Prioridad orientativa de revisión. Comprueba cada foto.";
        if(enabled.has("priority"))card.append(evidence);
        if(enabled.has("personal")&&signal?.personal)card.append(h("small",{class:"flow-personal"},signal.personal));
        const one=enabled.has("review")&&btn("Revisar",()=>review("smart",{title:"Sugerencias",list:[it],why:smart.why,program,sessionClock,returnTo:resume()}),"sf-quiet");
        const ai=enabled.has("ai")&&h("button",{type:"button",class:"sf-btn sf-quiet",title:"Explicar esta miniatura con OpenAI",onclick:async e=>{
          if(e.isTrusted)advice([it],false,true);
        }},"Explicar con IA");
        if(one||ai)card.append(row(one,ai));
        return card;
      }
      function matched(p,query,ranking,preflight=false){
        const pass=matcher.test({...prefs,exclude:[prefs.exclude,p.exclude].filter(Boolean).join(",")},query);
        const noDocs=normalize(p.exclude).split(",").some(w=>/^(documentos?|recibos?|facturas?|comprobantes?)$/.test(w.trim()));
        const omitTrips=normalize(p.exclude).split(",").some(w=>/^viajes?$/.test(w.trim()));
        const permitted=localTest(p,smart);
        const rows=select(source,preflight?{...p,goal:0}:p,sets,it=>
          available(it.id)&&permitted(it)&&(!omitTrips||!sets.events?.has(it.id))&&(!caution.checked||!smart.memoriesById.has(it.id))&&(!ranking||ranking.has(it.id))&&pass(it)&&(!noDocs||!SwipeFilters.isDocument(it)));
        if(ranking&&p.order==="rank"&&!p.goal&&!p.lens)rows.sort((a,b)=>ranking.get(a.id)-ranking.get(b.id));
        return rows;
      }
      function render(ranking=null,limit=16){
        const scroll=screen.scrollTop;
        clearTimeout(typingTimer);stopSearch();ranked=ranking;
        revision++;clearResults();
        try{
          plan=read();
          showHint();
          if(!ranking&&visualOmissions(plan).length){
            status.textContent="Pulsa Buscar para aplicar las exclusiones visuales.";info.textContent=describe(plan);return;
          }
          results=matched(plan,ranking?"":plan.text,ranking);
          if(session)results=timedRows(results);
          else if(take)results=results.slice(0,take);
          const bytes=results.reduce((n,i)=>n+(i.bytes||0),0);
          const measured=results.filter(i=>i.bytes).length;
          status.textContent=total=num(results.length)+" resultados"+(measured?" · "+fmtSize(bytes)+(measured<results.length?" parcial":""):"");
          info.textContent=(ranking?"DigUp · Parecido aproximado · ":"Filtros locales · ")+describe(plan)+(plan.goal&&bytes<plan.goal*1048576?" · No se alcanza el objetivo con los pesos disponibles.":"");
          launch.disabled=!results.length;
          if(lens==="papers"){
            const counts=new Map();
            for(const it of results){const label=paper(it);counts.set(label,(counts.get(label)||0)+1);}
            if(counts.size)info.textContent+=" · "+[...counts].map(([label,n])=>label+" ("+num(n)+")").join(" · ");
          }
          if(lens==="temporary")info.textContent+=" · Según texto y antigüedad. Comprueba la vigencia.";
          if(lens==="best")info.textContent+=" · Selecciona de 2 a 4 tomas para compararlas.";
          if(session?.done.size&&!results.length){
            const complete=session.done.size>=take;
            status.textContent=complete?"Sesión completada":"Sin más pendientes con estos filtros";
            grid.append(h("div",{class:"st-session-end"},complete?btn("Otras "+num(take)+" fotos",fiveMinutes,"sf-primary"):null,
              ctx.openBin?btn("Papelera local",ctx.openBin,"sf-ai"):null));
          }else if(!results.length)grid.append(note(lens==="closed"?"Sin coincidencias. En Inicio abre Analizar texto y videos y activa Evaluar nitidez y posibles ojos cerrados.":
            lens==="similarDrops"?(smart.personalize===false?"Activa el aprendizaje en Inicio → Personas importantes y aprendizaje.":"Sin parecidos cercanos con tus descartes manuales en este filtro."):
            lens==="papers"&&(prefs.documents||prefs.hideDocs)?"Tu filtro excluye documentos. Sigue activo.":lens==="personal"&&!smart.trained?"El aprendizaje necesita 8 fotos conservadas y 8 descartadas con análisis visual. Comprueba que esté activo.":!ranking&&plan.text?
            "Sin coincidencias de texto. Pulsa Enter para buscar con DigUp.":
            "Sin coincidencias. Prueba otra consulta o revisa los filtros activos."));
          else {
            paint(session?results.length:limit);
            if(windowed)windowed.restore(scroll);
          }
        }catch(err){status.textContent="Revisa los filtros";info.textContent=err.message;}
      }
      function apply(p,typing=false){
        others=p.any||[];lens=p.lens||"";safe=!!p.safe;years=p.years||null;
        for(const [k,el] of Object.entries(fields))el.value=p[k];
        layout.order.title=order.title="Ordenar · "+order.selectedOptions[0].textContent;
        if(!typing||source.length<1000){render();return;}
        // Invalidate old actions immediately. Batch expensive scans while typing.
        clearTimeout(typingTimer);stopSearch();revision++;ranked=null;
        clearResults();
        status.textContent="Filtrando…";info.textContent="";
        typingTimer=setTimeout(()=>{if(active())render();},150);
      }
      function change(typing=false){
        try{
          suggestedFor=approvedFor="";
          const nextPlan=intent(box.value);
          for(const key of manual)if(nextPlan[key]===defaults[key])nextPlan[key]=read()[key];
          apply(nextPlan,typing);
        }
        catch{apply({...defaults,text:box.value});alert.hidden=false;alert.textContent="Introduce tamaños y fechas válidos.";}
      }
      box.oninput=()=>change(true);box.onkeydown=e=>{if(e.key==="Enter"&&!connection){e.preventDefault();runSearch();}};
      for(const [key,el] of Object.entries(fields))if(key!=="order")el.oninput=()=>{manual.add(key);if(key==="kind"){others=[];lens="";}render();};
      function listAlbums(){
        history.replaceChildren(...albums.map(a=>h("span",{},btn(a.name,()=>{manual.clear();if(!session)take=0;box.value=a.query||"";caution.checked=a.caution??caution.checked;apply(clean(a.plan));if(a.visual)lookup();more.open=true;},"sf-ai"),
          btn("×",async()=>{if(!confirm("¿Quitar el álbum inteligente «"+a.name+"»? Las fotos se conservan."))return;
            const rest=albums.filter(x=>x!==a);await save({albums:rest});albums=rest;listAlbums();},"sf-quiet"))));
      }
      const remember=btn("Guardar álbum",async()=>{
        const name=prompt("Nombre para este filtro dinámico local")?.trim().slice(0,60);
        if(!name||!active())return;
        try{
          const rest=albums.filter(a=>a.name!==name);
          if(rest.length>=30)throw Error("Ya tienes 30 álbumes.");
          if(rest.length!==albums.length&&!confirm("¿Actualizar el filtro guardado con ese nombre?"))return;
          const nextAlbums=[{name,query:box.value,plan:read(),visual:!!ranked,caution:caution.checked},...rest];
          await save({albums:nextAlbums});albums=nextAlbums;listAlbums();
        }catch(err){alert.hidden=false;alert.textContent=err.message;}
      },"sf-ai");
      const suggestion=h("div",{class:"st-hint",hidden:true});
      let suggestedFor="",approvedFor="";
      function showHint(){
        const q=box.value.trim();
        suggestion.hidden=true;
        if(!q||!active()||names.has(normalize(q))||!complex(q,read())||approvedFor===q||suggestedFor!==q)return;
        const assist=h("button",{class:"sf-btn sf-ai",type:"button",onclick:e=>{
          if(e.isTrusted&&box.value.trim()===q)advice([],true);
        }},"Ver propuesta con OpenAI");
        suggestion.replaceChildren(note("Algunas condiciones pueden quedar fuera de la búsqueda local."),assist,
          btn("Seguir en local",()=>{suggestion.hidden=true;suggestedFor="";},"sf-quiet"));
        suggestion.hidden=false;
      }
      function runSearch(){
        if(connection){render();return;}
        suggestedFor=box.value.trim();
        return lookup();
      }
      const recheck=rows=>verifyRows(rows,{scope,ctx,active,available,prefs,saved,read,results});
      // Nothing leaves the Mac until the user approves this exact payload.
      async function advice(rows,asPlan=false,one=false){
        if(!active()||connection||saving||screen.querySelector("dialog.st-advice[open]"))return;
        const at=revision,query=box.value.trim(),base=read();
        if(asPlan?(!query||!complex(query,base)):(!rows.length||rows.length>4))return;
        const close=btn("Cancelar",()=>dialog.close(),"sf-quiet");
        const title=h("h3",{},asPlan?"Afinar tu búsqueda":one?"Explicar la foto":"Analizar tu selección");
        const detail=note(asPlan?"OpenAI recibirá solo este texto. Revisa los filtros propuestos antes de aplicarlos.":
          "OpenAI recibirá "+rows.length+(rows.length===1?" miniatura":" miniaturas")+" de hasta 512 px. Revisa si hay datos privados. En los videos solo se analiza la portada.");
        const budget=note("Comprobando el presupuesto local…");
        const output=h("div",{class:"st-answer",role:"status"});
        const mode=selectBox({...(rows.length>1?{quality:"Comparar calidad"}:{}),utility:"Detectar contenido temporal",papers:"Clasificar documentos"},"Tipo de análisis");
        mode.value=base.lens==="papers"||base.kind==="document"?"papers":rows.length>1&&(base.lens==="best"||base.kind==="dup")?"quality":"utility";
        const figures=rows.map((it,i)=>h("figure",{},h("img",{src:it.preview,alt:"Miniatura "+(i+1)}),h("figcaption",{},"Foto "+(i+1))));
        const submit=h("button",{type:"button",disabled:true,class:"sf-btn sf-primary"},"Enviar a OpenAI");
        const actions=row(close,submit);
        const localBest=!asPlan&&!one&&rows.length>1&&rows.every(it=>it.fp&&!it.video)?
          rows.map((it,i)=>({number:i+1,score:SwipeInsights.score(it)})).sort((a,b)=>b.score-a.score):null;
        const hint=localBest&&localBest[0].score>localBest[1].score?
          note("Calidad local · Foto "+localBest[0].number+" destaca por sus indicadores de imagen."):null;
        const dialog=h("dialog",{class:"st-advice","aria-label":title.textContent},title,detail,
          asPlan?h("blockquote",{},query):h("div",{class:"st-samples"},figures),
          hint,asPlan||one?null:mode,budget,output,actions);
        let approvedImages;
        const abort=new AbortController();
        dialog.onclose=()=>{abort.abort();dialog.remove();};
        screen.append(dialog);dialog.showModal();close.focus();
        const current=()=>dialog.open&&active()&&revision===at&&query===box.value.trim()&&
          (one||asPlan||rows.length===picked.size&&rows.every(it=>picked.has(it.id)));
        function fail(err){
          if(!dialog.open)return;
          budget.hidden=true;submit.hidden=true;close.textContent="Cerrar";
          output.replaceChildren(note(err.message,"sf-warn"));
        }
        try{
          if(!asPlan)await recheck(rows);
          const state=await ask("diagnostics");
          const estimateText=estimate(state);
          if(!asPlan){
            const previews=await Promise.all(rows.map(async it=>(await SwipeDigUp.jpeg(it,abort.signal)).dataUrl));
            if(!current())return;
            for(const [i,figure] of figures.entries())figure.querySelector("img").src=previews[i];
            approvedImages=previews;
          }
          budget.textContent=estimateText;
          submit.disabled=!current();
        }catch(err){fail(err);return;}
        submit.onclick=async e=>{
          if(!e.isTrusted||!current()||submit.disabled)return;
          submit.disabled=true;mode.disabled=true;
          const task=mode.value;
          output.textContent="Preparando consulta…";
          try{
            let data;
            if(!asPlan){
              const images=approvedImages;
              if(!images||images.length!==rows.length)throw Error("No se pudieron comprobar las miniaturas.");
              await recheck(rows);
              data=one?{image:images[0]}:{images,task};
            }
            if(!current())return;
            output.textContent="Consultando OpenAI…";close.textContent="Cerrar";
            const result=await ask(asPlan?"plan":one?"vision":"compare",asPlan?{query}:data);
            if(!current())return;
            submit.hidden=budget.hidden=true;
            if(asPlan){
              const proposal=combine(base,result.plan,manual);
              const applyPlan=btn("Aplicar filtros",async()=>{
                if(!current())return;
                approvedFor=query;
                dialog.close();suggestion.hidden=true;
                apply(proposal);more.open=true;
                await lookup();
              },"sf-primary");
              output.replaceChildren(h("b",{},"Filtros propuestos"),note(describe(proposal)),note("Comprueba las condiciones y el orden. Se mantienen tus protecciones."));
              actions.append(applyPlan);
            }else if(one)output.textContent=result.description;
            else{
              output.replaceChildren(...result.notes.map((t,i)=>h("p",{},h("b",{},"Foto "+(i+1)+(result.preferred===i+1?" · Sugerida":""))," — "+t)));
              output.append(note("Tu selección sigue igual. Revisa cada foto antes de decidir."));
            }
          }catch(err){fail(err);}
        };
      }
      const tags=SwipeFilters.describe({...prefs,people:false},new Map(saved)).join(" · ");
      panel(session?"5 minutos":"Sugerencias",h("section",{class:"st-tools"},
        h("div",{class:"st-search"},icon("search"),box,visual,clearQuery),suggestion,
        chips,row(kind,remember,share),more,
        reviewPrefs,history,note("Solo pendientes · Protecciones activas"+(prefs.people?" · «Sin personas» requiere DigUp":"")+(tags?" · "+tags:"")),info,alert),
        tools,grid,h("div",{class:"sf-results-bottom"},next));
      listAlbums();apply(plan);box.focus({preventScroll:true});
      if(album?.ranking)render(album.ranking);
      else if(album?.visual||visualOmissions(read()).length)await runSearch();
      if(active()&&album?.shown){
        more.open=!!album.expanded;
        if(album.shown>shown&&results.length)paint(album.shown-shown);
        if(album.reference&&available(album.reference)&&pageRows.some(i=>i.id===album.reference))selection.toggle(album.reference,false);
        if(windowed)windowed.restore(album.scroll);
        else screen.scrollTop=album.scroll;
      }
    }
    return {hero,setup,open,fiveMinutes};
  }
  return {parse,select,clean,controls,visualRank,intent,complex,combine,estimate,localTest,verifyRows};
})();
if(typeof module!=="undefined")module.exports=SwipeStudio;
