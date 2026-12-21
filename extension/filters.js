// A saved group is a list of Google Photos IDs, scoped to one account.
// Only a Google Photos search path may be reopened by the worker.
const SwipeGroups=(()=>{
  const prefix=scope=>"swipefotos:v2:"+scope+":filterGroup:";
  const path=s=>typeof s==="string"&&/^(?:\/u\/\d+)?\/search\/[^/?#\\\s]+\/?$/.test(s)&&
    new URL(s,"https://photos.google.com").pathname===s;
  async function list(scope){
    const db=chrome.storage.local;
    const keys=(await db.getKeys()).filter(k=>k.startsWith(prefix(scope)));
    return Object.entries(await db.get(keys)).filter(([,g])=>Array.isArray(g?.ids));
  }
  function overlaps(ids,old){
    const known=new Set(old);
    return ids.length>0 && ids.filter(id=>known.has(id)).length>=Math.min(ids.length,old.length)*0.7;
  }
  const alertKey=scope=>"swipefotos:v2:"+scope+":important";
  async function important(scope){
    const db=chrome.storage.local,key=alertKey(scope);
    const keys=(await db.get(key))[key]||[];
    if(!keys.length)return [];
    if(keys.some(k=>!k.startsWith(prefix(scope))))throw Error("Cuenta inválida");
    const groups=await db.get(keys);
    return keys.map(k=>[k,groups[k]]);
  }
  // Capture exact group / item pairs, never a persistent permission for a person.
  function intersections(groups,selected){
    const result=[];
    for(const [key,g] of groups){
      if(!g?.ids?.length)throw Error("Falta un grupo de personas importantes.");
      const ids=g.ids.filter(id=>selected.has(id));
      if(ids.length)result.push([key,ids]);
    }
    return result;
  }
  function approved(groups,ids,exceptions=[]){
    const allowed=new Map(exceptions.map(([key,items])=>[key,new Set(items)]));
    return intersections(groups,new Set(ids)).every(([key,items])=>items.every(id=>allowed.get(key)?.has(id)));
  }
  async function allow(scope,ids,ask=confirm){
    const selected=new Set(ids);
    if(!selected.size)return true;
    const matches=new Set(),names=[];
    for(const [,g] of await important(scope)){
      if(!g?.ids?.length){
        if(!ask("Falta un grupo importante. No se puede verificar esta selección. ¿Continuar de todas formas?"))return false;
        continue;
      }
      const found=g.ids.filter(id=>selected.has(id));
      if(found.length)names.push(g.name);
      for(const id of found)matches.add(id);
    }
    return !matches.size||ask("Personas importantes · "+names.join(", ")+"\n"+matches.size+
      (matches.size===1?" foto coincide":" fotos coinciden")+" con tus grupos. ¿Continuar con el descarte?");
  }
  return {prefix,path,list,overlaps,alertKey,important,intersections,approved,allow};
})();

// Shared controls for indexed collections, the local bin and DigUp.
const SwipeFilters=(()=>{
  function glyph(h,icon,button,name,label){
    button.classList.add("sf-glyph");
    button.setAttribute("aria-label",label);
    button.title=label;
    button.replaceChildren(...[icon(name)].filter(Boolean),h("span",{class:"sf-sr"},label));
    return button;
  }
  function menu(h,icon){
    return (name,select,label)=>{
      const shell=h("label",{class:"sf-glyph sf-menu"},icon(name),select);
      const paint=()=>{shell.title=label+" · "+select.selectedOptions[0]?.textContent;select.title=shell.title;};
      select.addEventListener("change",paint);paint();return shell;
    };
  }
  function face({h,icon,btn,scope,g,control,saved,more}){
    const tool=(name,label,fn)=>glyph(h,icon,btn("",fn),name,label);
    const avatar=h("span",{class:"sf-avatar","aria-hidden":"true"},g.name.trim().split(/\s+/).slice(0,2).map(w=>w[0]).join("").toUpperCase());
    // Use a representative indexed preview, never infer a face or request new media.
    const candidates=g.ids.slice(0,12).map(id=>SwipeLibrary.prefix(scope)+id);
    chrome.storage.local.get(candidates).then(rows=>{
      const img=Object.values(rows).find(i=>i?.preview&&!i.video&&!i.unavailable);
      if(!img)return;
      const pic=h("img",{alt:"",loading:"lazy",src:img.preview,onerror:()=>pic.remove()});
      avatar.append(pic);
    }).catch(()=>{});
    const label=h("small",{});
    const changeTo=mode=>{
      control.value=control.value===mode?"":mode;
      control.dispatchEvent(new Event("input",{bubbles:true}));
    };
    const minus=tool("minus","Excluir a "+g.name,()=>changeTo("out"));
    const plus=tool("plus","Incluir solo a "+g.name,()=>changeTo("in"));
    const main=h("button",{type:"button",class:"sf-person",onclick:()=>changeTo("out")},
      avatar,h("span",{},h("b",{},g.name),label));
    control.hidden=true;
    const card=h("div",{class:"sf-face-card"},main,control,minus,plus,more,g.error?h("small",{class:"sf-warn"},g.error):null);
    const paint=()=>{
      card.dataset.mode=control.value;
      label.textContent=g.ids.length.toLocaleString("es-CO")+" · "+(control.value==="out"?"Excluido":control.value==="in"?"Incluido":"Sin filtrar");
      main.title=control.value==="out"?"Quitar exclusión":"Excluir a "+g.name;
      main.setAttribute("aria-pressed",String(control.value==="out"));
      minus.setAttribute("aria-pressed",String(control.value==="out"));
      plus.setAttribute("aria-pressed",String(control.value==="in"));
    };
    control.oninput=paint;paint();saved.append(card);return paint;
  }

  const origin=({info={},reasons={}})=>it=>it.origin||(reasons[it.id]==="dup"?"Duplicados":info[it.id]?.review||info[it.id]?.s||"");
  function reviewTest(source,selected){
    const include=new Set(),exclude=new Set();
    for(const [key,mode] of selected)(mode==="in"?include:exclude).add(key);
    const hasState=[...include].some(k=>!k.startsWith("src:"));
    const hasSource=[...include].some(k=>k.startsWith("src:"));
    return (it,decision)=>{
      const state=decision||"none",origin="src:"+source(it);
      return (!hasState||include.has(state))&&(!hasSource||include.has(origin))&&!exclude.has(state)&&!exclude.has(origin);
    };
  }
  function reviews({h,btn,info={},reasons={},change,rows,bin=false}){
    const source=origin({info,reasons});
    const counts=new Map();
    function count(list){
      counts.clear();
      for(const it of list){
        const name=source(it);
        if(name)counts.set(name,(counts.get(name)||0)+1);
      }
    }
    count(rows||Object.keys(info).map(id=>({id})));
    const names=[...counts.keys()].sort((a,b)=>a.localeCompare(b,"es"));
    const labels=new Map([...(bin?[]:[["none","Sin revisar"],["keep","Conservar"],["arch","Archivar"]]),
      ...names.map(name=>["src:"+name,name])]);
    const selected=new Map();
    const chips=h("div",{class:"sf-row sf-review-tags"});
    const pick=(mode,label)=>{
      const select=h("select",{class:"sf-input","aria-label":label},
        h("option",{value:""},label),...[...labels].map(([value,name])=>h("option",{value},
          value.startsWith("src:")?name+" · "+counts.get(name):name)));
      select.onchange=()=>{
        if(!select.value)return;
        selected.set(select.value,mode);
        select.value="";paint();change();
      };
      return select;
    };
    function paint(){
      chips.replaceChildren();
      for(const [key,mode] of selected){
        const label=labels.get(key)||key.slice(4);
        const remove=btn((mode==="in"?"+ ":"− ")+label+" ×",()=>{selected.delete(key);paint();change();},"sf-tag-rule");
        remove.dataset.mode=mode;
        remove.title="Quitar filtro · "+label;
        chips.append(remove);
      }
      chips.hidden=!selected.size;
    }
    paint();
    const root=h("div",{class:"sf-reviews"},h("strong",{},bin?"Origen de la revisión":"Estado y revisiones anteriores"),
      h("div",{class:"sf-row"},pick("in","Incluir…"),pick("out","Excluir…")),chips);
    const test=()=>reviewTest(source,selected);
    function recount(list){
      count(list);
      for(const opt of root.querySelectorAll("option"))if(opt.value.startsWith("src:")){
        const name=opt.value.slice(4);
        opt.textContent=name+" · "+(counts.get(name)||0);
      }
    }
    function restore(rules){
      selected.clear();
      for(const [key,mode] of rules)if(!bin||key.startsWith("src:"))selected.set(key,mode);
      paint();
    }
    return {root,test,recount,restore,size:()=>selected.size,snapshot:()=>[...selected]};
  }
  function facets({ctx,rows,saved,change,bin}){
    const {h,icon,btn,scope}=ctx;
    const reviewsUI=reviews({...ctx,rows,change,bin});
    const cards=h("div",{class:"sf-group-rules"});
    const groups=new Map();
    for(const [key,g] of saved){
      const control=h("select",{},["","in","out"].map(v=>h("option",{value:v},v)));
      const paint=face({h,icon,btn,scope,g,control,saved:cards});
      control.addEventListener("input",change);
      groups.set(key,{control,ids:new Set(g.ids),paint,name:g.name});
    }
    const root=h("div",{class:"sf-facets"},reviewsUI.root,
      saved.length?h("strong",{},"Personas, mascotas y lugares"):null,saved.length?cards:null);
    const active=()=>[...groups.values()].filter(g=>g.control.value);
    return {root,groups,reviews:reviewsUI,recount:reviewsUI.recount,size:()=>active().length+reviewsUI.size(),
      test(){
        const match=reviewsUI.test();
        const rules=active().map(g=>[g.ids,g.control.value==="in"]);
        return it=>match(it,ctx.decisions[it.id])&&rules.every(([ids,include])=>ids.has(it.id)===include);
      }};
  }
  function layout(ctx,container,change,customOrder){
    const {h,icon,scope}=ctx;
    const wrap=menu(h,icon);
    const order=customOrder||h("select",{class:"sf-input sf-order","aria-label":"Ordenar resultados"},
      h("option",{value:""},"Orden original"),h("option",{value:"new"},"Más recientes"),h("option",{value:"old"},"Más antiguas"));
    const columns=h("select",{class:"sf-input sf-columns","aria-label":"Fotos por fila"},
      [3,4,5,6,7,8].map(n=>h("option",{value:String(n)},n+" por fila")));
    const key=SwipeInsights.key(scope,"digupColumns");
    const size=n=>{
      columns.value=String([3,4,5,6,7,8].includes(n)?n:5);
      container.style.setProperty("--sf-columns",columns.value);
    };
    size(5);
    let changed=false;
    chrome.storage.local.get(key).then(data=>{
      if(!changed){size(data[key]);columns.dispatchEvent(new Event("change"));}
    }).catch(()=>{});
    order.onchange=change;
    columns.oninput=()=>{
      changed=true;size(+columns.value);
      chrome.storage.local.set({[key]:+columns.value}).catch(()=>{columns.title="No se pudo recordar el tamaño";});
    };
    function sort(items,first=it=>it){
      if(!order.value)return items;
      const time=new Map(items.map(x=>{
        const it=first(x);
        return [x,SwipeInsights.stamp(it.date)??it.day??SwipeSync.dates(it.date)];
      }));
      return [...items].sort((a,b)=>{
        const x=time.get(a),y=time.get(b);
        return x==null||y==null?Number(x==null)-Number(y==null):order.value==="new"?y-x:x-y;
      });
    }
    return {sort,order:wrap("sort",order,"Ordenar"),columns:wrap("grid",columns,"Tamaño")};
  }
  // Only persist filter criteria. Queries, photo IDs, selections and drafts stay in the view.
  const memoryKey=scope=>"swipefotos:v2:"+scope+":sharedFilters";
  const writes=new Map();
  async function recall(scope){
    const key=memoryKey(scope);
    await writes.get(key);
    const data=(await chrome.storage.local.get(key))[key];
    if(!data)return {};
    if(data.version!==1||!Array.isArray(data.groups)||!Array.isArray(data.reviews))
      throw Error("No se pudieron leer los filtros de esta cuenta.");
    return data;
  }
  function remember(scope,value){
    const key=memoryKey(scope);
    const task=(writes.get(key)||Promise.resolve()).then(()=>chrome.storage.local.set({[key]:value}));
    const done=task.catch(()=>{}).finally(()=>{if(writes.get(key)===done)writes.delete(key);});
    writes.set(key,done);
    return task;
  }
  const types=[["","Fotos y videos"],["photo","Solo fotos"],["video","Solo videos"],["screenshot","Capturas"],["document","Documentos"]];
  function isDocument(it){
    return it.category==="document"||!!SwipeInsights.documentKind(it);
  }
  function typeMatches(it,type){
    if(!type)return true;
    return type==="photo"?!it.video:type==="video"?!!it.video:it.category===type;
  }
  function describe(state,groups){
    const labels={none:"Sin revisar",keep:"Conservar",arch:"Archivar"};
    const names=[];
    const rule=(mode,name)=>names.push((mode==="in"?"+ ":"− ")+name);
    for(const [k,mode] of state.groups||[])rule(mode,groups.get(k)?.name||"Grupo no disponible");
    for(const [k,mode] of state.reviews||[])rule(mode,labels[k]||k.slice(4));
    if(state.media)names.push(types.find(([v])=>v===state.media)?.[1]);
    if(state.from)names.push("Desde "+state.from.split("-").reverse().join("/"));
    if(state.to)names.push("Hasta "+state.to.split("-").reverse().join("/"));
    if(state.exclude?.trim())rule("out",state.exclude);
    if(state.people)names.push("Sin personas · DigUp");
    if(state.hideDocs)names.push("Sin capturas ni documentos");
    else if(state.documents)names.push("Sin documentos");
    return names;
  }
  // The overview, advanced search and review grids use the same local criteria.
  function matcher(ctx,saved){
    const plain=SwipeInsights.plain;
    const names=new Map(),byName=new Map(),ids=new Map(),cache=new Map();
    for(const [k,g] of saved){
      const name=plain(g.name).trim();
      ids.set(k,new Set(g.ids));
      if(!byName.has(name))byName.set(name,new Set());
      for(const id of g.ids){
        byName.get(name).add(id);
        names.set(id,(names.get(id)||"")+" "+name);
      }
    }
    function text(it){
      if(!cache.has(it.id)){
        const meta=ctx.info[it.id];
        cache.set(it.id,plain([it.date,it.month,it.ocr,meta?.review,meta?.s,names.get(it.id),
          it.video?"video":"foto",SwipeInsights.kinds[it.kind],SwipeInsights.rules[it.category],...(it.flags||[])].join(" ")));
      }
      return cache.get(it.id);
    }
    function test(state,query=""){
      const term=plain(query).trim(),exact=byName.get(term);
      const words=term.split(/\s+/).filter(Boolean);
      const omit=plain(state.exclude).split(",").map(s=>s.trim()).filter(Boolean);
      const min=Date.parse(state.from),max=Date.parse(state.to);
      const review=reviewTest(origin(ctx),state.reviews||[]);
      const rules=(state.groups||[]).map(([key,mode])=>[ids.get(key),mode==="in"]);
      return it=>{
        if(!typeMatches(it,state.media)||(state.documents||state.hideDocs)&&isDocument(it)||state.hideDocs&&it.category==="screenshot")return false;
        if(!rules.every(([members,include])=>members&&members.has(it.id)===include))return false;
        if(!review(it,ctx.decisions[it.id]))return false;
        if(state.from||state.to){
          const day=it.day??SwipeSync.dates(it.date);
          if(day==null||day<min||day>max)return false;
        }
        if(exact?!exact.has(it.id):words.some(t=>!text(it).includes(t)))return false;
        return !omit.some(t=>byName.has(t)?byName.get(t).has(it.id):text(it).includes(t));
      };
    }
    return {test,refresh:()=>cache.clear()};
  }
  function shared({h,btn,scope,panel,initial,facets,media,from,to,exclude,people,hideDocs,documents,bin=false,change,local}){
    const {groups,reviews}=facets;
    const controls={media,from,to,exclude,hideDocs,documents,people};
    const tags=h("span",{class:"sf-shared-tags"});
    const status=h("span",{class:"sf-filter-message",role:"status"});
    let saved=initial,paused=!!local,missing=[],before,serial=0;
    const pause=btn("",()=>{
      paused=!paused;
      apply(paused?{}:saved);
      const now=snapshot();
      before=JSON.stringify(now);
      paint(now);
      change();
    },"sf-quiet sf-filter-pause");
    const bar=h("div",{class:"sf-shared"},tags,status,pause);
    const setMode=btn("Pausar aquí",()=>pause.click(),"sf-quiet sf-local-mode");
    const hint=h("div",{class:"sf-shared-hint"},h("small",{}),setMode);
    panel.querySelector("summary").after(hint);
    function apply(state){
      for(const [key,el] of Object.entries(controls))if(el){
        if(el.type==="checkbox")el.checked=!!state[key];
        else el.value=state[key]||"";
      }
      const modes=new Map(state.groups);
      missing=[...modes].filter(([key])=>!groups.has(key));
      for(const [key,group] of groups){
        group.control.value=modes.get(key)||"";
        group.paint();
      }
      reviews.restore(state.reviews||[]);
    }
    function snapshot(){
      const state={version:1,groups:[...missing],reviews:reviews.snapshot()};
      for(const [k,g] of groups)if(g.control.value)state.groups.push([k,g.control.value]);
      for(const [k,el] of Object.entries(controls))if(el)
        state[k]=el.type==="checkbox"?el.checked:el.value;
      return state;
    }
    function paint(state){
      const names=describe(state,groups);
      hint.firstChild.textContent=paused?"Cambios solo en esta vista":"Se recuerdan en todas las categorías";
      setMode.textContent=pause.textContent=paused?"Recuperar filtros":"Pausar aquí";
      tags.replaceChildren(...names.map(name=>h("span",{title:name,"data-out":name.startsWith("− ")},name)));
      if(!names.length&&paused)tags.append(h("span",{},"Solo esta vista"));
      if(missing.length)status.textContent="Falta un grupo. Limpia los filtros o pausa esta vista.";
      else if(state.from&&state.to&&state.from>state.to)status.textContent="Revisa las fechas.";
      else status.textContent="";
      bar.hidden=!names.length&&!paused&&!status.textContent;
      pause.hidden=panel.open;
      setMode.hidden=!panel.open;
    }
    panel.addEventListener("toggle",()=>{pause.hidden=panel.open;setMode.hidden=!panel.open;});
    function update(){
      const state=snapshot(),json=JSON.stringify(state);
      if(json===before)return;
      if(before!==null&&picker.value){
        picker.value="";remove.disabled=true;message.textContent="";
      }
      before=json;
      paint(state);
      if(paused||missing.length||state.from&&state.to&&state.from>state.to)return;
      const rev=++serial;
      // The bin edits origins only. Keep review decisions for regular categories.
      if(bin)state.reviews.push(...(saved.reviews||[]).filter(([key])=>!key.startsWith("src:")));
      if(!people)state.people=!!saved.people;
      saved=state;
      remember(scope,state).catch(()=>{
        if(rev!==serial)return;
        status.textContent="Chrome no pudo guardar los filtros. Reintenta.";
        bar.hidden=false;
        before=null;
      });
    }
    // Profiles store criteria only. A paused view stays local.
    const profilesKey=memoryKey(scope)+":profiles";
    const picker=h("select",{class:"sf-input","aria-label":"Aplicar perfil"});
    const name=h("input",{type:"search",class:"sf-input",maxlength:"45",placeholder:"Nombre del perfil","aria-label":"Nombre del perfil"});
    const message=h("small",{role:"status"});
    let profiles=[];
    const drawProfiles=selected=>{
      picker.replaceChildren(h("option",{value:""},"Mis perfiles"),...profiles.map(p=>h("option",{value:p.name},p.name)));
      picker.value=selected||"";
      remove.disabled=!picker.value;
    };
    const readProfiles=async()=>(await chrome.storage.local.get(profilesKey))[profilesKey]||[];
    const saveProfile=btn("Guardar perfil",()=>editProfile(false),"sf-ai");
    const remove=btn("Eliminar perfil",()=>editProfile(true),"sf-quiet");
    async function editProfile(deleting){
      const title=deleting?picker.value:name.value.trim();
      if(!title){message.textContent="Escribe un nombre.";return;}
      const state=snapshot();
      if(!deleting&&(missing.length||state.from&&state.to&&state.from>state.to)){message.textContent="Revisa los filtros.";return;}
      if(bin)state.reviews.push(...(saved.reviews||[]).filter(([k])=>!k.startsWith("src:")));
      if(!people)state.people=!!saved.people;
      saveProfile.disabled=remove.disabled=true;
      try{
        const all=await readProfiles();
        const rest=all.filter(p=>p.name!==title);
        if((deleting||rest.length<all.length)&&!confirm((deleting?"¿Eliminar":"¿Reemplazar")+" el perfil «"+title+"»?"))return;
        if(!deleting)rest.push({name:title,state});
        await chrome.storage.local.set({[profilesKey]:rest});
        profiles=rest;
        drawProfiles(deleting?"":title);
        if(deleting)name.value="";
        message.textContent=deleting?"Perfil eliminado. Los filtros siguen activos.":"Perfil guardado.";
      }catch{message.textContent="No se pudo guardar el cambio.";}
      finally{saveProfile.disabled=false;remove.disabled=!picker.value;}
    }
    picker.onchange=()=>{
      const profile=profiles.find(p=>p.name===picker.value);
      remove.disabled=!profile;
      name.value=picker.value;
      message.textContent="";
      if(!profile)return;
      apply(profile.state);
      if(!paused&&!missing.length)saved=profile.state;
      before=null;
      change();
      if(!missing.length)message.textContent=paused?"Aplicado aquí.":"Perfil aplicado.";
    };
    const box=h("details",{class:"sf-profiles"},h("summary",{},"★ Perfiles de filtros"),
      h("div",{class:"sf-row"},picker,name,saveProfile,remove),message);
    panel.append(box);
    drawProfiles();
    readProfiles().then(all=>{profiles=all;drawProfiles();}).catch(()=>{message.textContent="No se pudieron leer los perfiles.";});
    apply(local||saved);
    const first=snapshot();
    before=JSON.stringify(first);paint(first);
    return {bar,update,snapshot,blocked:()=>!!missing.length,local:()=>paused?snapshot():null,
      clear(){apply({});update();}};
  }
  return {face,glyph,menu,reviews,facets,layout,types,isDocument,typeMatches,recall,shared,describe,matcher};
})();
