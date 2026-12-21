// An explicit set of IDs, never a new text search or the account's entire history.
const SwipeBatch = (() => {
  const limit=500;
  // Only accept a completed move. Never infer a count from a toolbar or a missing tile.
  function movedCount(text){
    const value=text.replace(/\s+/g," ").trim().replace(/(?:\s+(?:deshacer|undo|cerrar|close))+$/i,"").replace(/[.!]$/,"");
    const number=value.match(/^(?:(?:se (?:han? (?:enviado|movido)|movieron|enviaron|movió|envió) )?(\d+) (?:fotos?|v[ií]deos?|elementos?|archivos?)(?: (?:enviad[oa]s?|movid[oa]s?))? a la papelera|(\d+) (?:photos?|videos?|items?|files?) (?:were |was )?moved to (?:the )?(?:trash|bin))$/i);
    return number?Number(number[1]||number[2]):null;
  }
  const trashLabel=/^(mover a la papelera|move to (?:trash|bin))$/i;
  function canConfirm(text,count,toolbarCount=null){
    const s=text.replace(/\s+/g," ").trim();
    if(/permanente|definitiv|para siempre|permanent|forever|no (?:se )?(?:puede|podr[aá])|cannot|can't|empty trash|vaciar/i.test(s))return false;
    const numbers=[...s.matchAll(/(\d+)\s+(?:elementos?|fotos?|v[ií]deos?|archivos?|items?|photos?|files?)\b/gi)];
    // Google Photos in Spanish may put the count only in the selection toolbar.
    // Accept only its exact account-removal wording, both actions and no extras.
    if(!numbers.length&&count>0&&toolbarCount===count&&
      /^¿Quitar de tu cuenta de Google, de los dispositivos con copia de seguridad activada y de los sitios que hayas compartido dentro de Google Fotos\?(?: Recuperarás [0-9.,]+ (?:bytes|[KMGT]B) del almacenamiento de tu cuenta de Google\.)? Cancelar Mover a la papelera$/i.test(s))return true;
    return numbers.length===1&&Number(numbers[0][1])===count&&
      /(?:mover|enviar|move)\b/i.test(s)&&/(?:papelera|trash|bin)\b/i.test(s)&&
      /(?:\b(?:30|60)\s+(?:días|days)|restaurar|restore)\b/i.test(s);
  }
  function singleDialog(text){
    const s=text.replace(/\s+/g," ").trim();
    if(/pila|bloque|grupo|ráfaga|secuencia|stack|burst|group|todos|todas|\ball\b|permanente|definitiv|para siempre|permanent|forever|empty|vaciar|sin posibilidad|no se puede|cannot|can't/i.test(s))return false;
    // A generic account-removal prompt without a count is insufficient here.
    return /^(?:¿?(?:mover|enviar) (?:1 (?:foto|elemento|v[ií]deo|archivo)|esta foto|este (?:elemento|v[ií]deo|archivo)) a la papelera|move (?:1|this) (?:photo|item|video|file) to (?:the )?(?:trash|bin))[?.!]?\s*(?:(?:puedes restaurar(?:la|lo)? (?:durante |en )?(?:30|60) días|you can restore (?:it|this (?:photo|item|video|file)) (?:for|within) (?:30|60) days)[.!]?\s*)?(?:(?:cancelar|cancel)\s*)?(?:mover a la papelera|move to (?:trash|bin))(?:(?:\s+cancelar|\s+cancel))?$/i.test(s);
  }
  function watchMove({count,valid,selection,visible,progress,signal,preflight}){
    return new Promise((resolve,reject)=>{
      let armed=false,confirmedAt=0,observedAt=0,settled=false,attentionAt=0;
      const notices=()=>{
        const nodes=new Set(document.querySelectorAll('[role="status"],[role="alert"],[aria-live]'));
        // Some Google Photos versions render the toast outside the live region.
        for(const b of document.querySelectorAll('button,[role=button]')){
          if(!/^(deshacer|undo)$/i.test((b.getAttribute("aria-label")||b.innerText||"").trim()))continue;
          let el=b;
          for(let i=0;el&&i<5;i++,el=el.parentElement){
            if(el.innerText?.length>360)break;
            if(movedCount(el.innerText||"")!==null){nodes.add(el);break;}
          }
        }
        return [...nodes]
        .filter(el=>!el.closest(".sf-queue-notice,.sf-root")&&visible(el)).map(el=>el.innerText||"").filter(v=>v.length<360);
      };
      const finish=error=>{
        if(settled)return;
        settled=true;
        clearInterval(timer);
        document.removeEventListener("click",click,true);
        signal.removeEventListener("abort",cancel);
        error?reject(Error(error)):resolve(count);
      };
      const cancel=()=>finish("Proceso detenido. Comprueba la papelera antes de repetir.");
      let ownClick=null,manual=false,dismissed=false,autoConfirmed=false;
      const click=e=>{
        const target=e.target.closest?.("button,[role=button],[role=checkbox]");
        if(!target||target.closest(".sf-queue-notice")||(!e.isTrusted&&target!==ownClick))return;
        if(e.isTrusted)manual=true;
        const labels=(target.getAttribute("aria-labelledby")||"").split(/\s+/).filter(Boolean)
          .map(id=>document.getElementById(id)?.textContent||"").join(" ").trim();
        const label=(target.getAttribute("aria-label")||labels||target.getAttribute("data-tooltip")||target.innerText||"").trim();
        if(/^(deshacer|undo)$/i.test(label))return finish("Acción deshecha. La cola se detuvo.");
        if(target.matches('[role=checkbox]'))return finish("Cambió la selección.");
        if(!trashLabel.test(label))return;
        if(!valid()||confirmedAt)return finish("No se pudo verificar la operación.");
        if(target.closest('[role="dialog"],[role="alertdialog"],dialog')){
          if(!armed||notices().some(x=>movedCount(x)!==null))return finish("No se pudo verificar la confirmación.");
          autoConfirmed=target===ownClick;
          confirmedAt=Date.now();
          progress("Comprobando el resultado…");
        }else if(selection()===count)armed=true;
        else finish("El total seleccionado cambió.");
      };
      const tick=()=>{
        if(!valid())return finish("Cambió la página o la cuenta.");
        if(!confirmedAt){
          if(attentionAt&&Date.now()-attentionAt>=60000)
            return finish("Se agotó la espera. Cancela cualquier diálogo abierto y revisa Por verificar.");
          if(!document.hidden&&selection()!==count&&!document.querySelector('[role=dialog],[role=alertdialog],dialog[open]'))
            finish("Selección modificada. Se detuvo la preparación.");
          return;
        }
        const messages=notices();
        if(messages.some(x=>/restaurando|restaurad[ao]s?|restor(?:ing|ed)|error|no se (?:pudo|han podido)|couldn.t/i.test(x)))
          return finish("No se confirmó el traslado a la papelera.");
        const totals=messages.map(movedCount).filter(n=>n!==null);
        const wrong=totals.find(n=>n!==count);
        if(wrong!==undefined){
          const mismatch="Google informó "+wrong+" de "+count+". ";
          const receipt=[...document.querySelectorAll('[role=status]')].filter(el=>visible(el)&&movedCount(el.innerText)===wrong);
          if(autoConfirmed&&!manual&&receipt.length===1){
            const undo=[...receipt[0].querySelectorAll('button,[role=button]')].filter(el=>visible(el)&&
              /^(deshacer|undo)$/i.test((el.getAttribute("aria-label")||el.innerText).trim()));
            if(undo.length===1){
              finish(mismatch+"Se solicitó Deshacer. Comprueba la restauración y sincroniza.");
              undo[0].click();
              return;
            }
          }
          return finish(mismatch+"Pulsa Deshacer en Google Fotos.");
        }
        if(totals.length&&!observedAt){
          observedAt=Date.now();
          progress(count+" en papelera · Esperando por si deshaces");
        }
        // A focused snackbar can stay open indefinitely. Leave Undo available
        // for 15 seconds, then dismiss only this exact receipt in automatic mode.
        if(preflight&&observedAt&&!dismissed&&!document.hidden&&Date.now()-observedAt>15000&&totals.length){
          const matching=[...document.querySelectorAll('[role=status]')].filter(el=>visible(el)&&movedCount(el.innerText)===count);
          if(matching.length===1){
            const close=[...matching[0].querySelectorAll('button,[role=button]')].filter(el=>
              visible(el)&&/^(cerrar|close)$/i.test((el.getAttribute("aria-label")||el.innerText).trim()));
            if(close.length===1){dismissed=true;close[0].click();}
          }
        }
        if(observedAt&&Date.now()-observedAt>=10000&&!totals.length&&
           !messages.some(x=>/deshacer|undo/i.test(x))&&!document.hidden){
          if(selection()>0)return finish("Hay otra selección activa.");
          return finish();
        }
        if(!observedAt&&Date.now()-confirmedAt>18000&&!document.hidden&&!selection()&&
           !document.querySelector('[role=dialog],[role=alertdialog],dialog[open]')&&
           !messages.some(t=>/deshacer|undo/i.test(t)))return finish("Verificar por identificador");
        if(Date.now()-confirmedAt>90000)finish("No se confirmó el total. Sincroniza la papelera.");
      };
      const timer=setInterval(tick,250);
      document.addEventListener("click",click,true);
      signal.addEventListener("abort",cancel,{once:true});
      if(signal.aborted)cancel();
      if(preflight&&!settled)runAutomatic().catch(e=>finish(e.message||"No se pudo comprobar el lote."));
      async function runAutomatic(){
        const dialogs=()=>[...document.querySelectorAll('[role=dialog],[role=alertdialog],dialog[open]')].filter(visible);
        const action=parent=>[...parent.querySelectorAll('button,[role=button]')].filter(el=>
          !el.closest(".sf-queue-notice,.sf-root")&&visible(el)&&!el.disabled&&el.getAttribute("aria-disabled")!=="true"&&
          trashLabel.test((el.getAttribute("aria-label")||el.getAttribute("data-tooltip")||el.innerText||"").trim()));
        const trigger=button=>{
          ownClick=button;
          try{button.click();}finally{ownClick=null;}
        };
        const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
        progress(count+" seleccionadas · Verificando el lote automático");
        await wait(1700);
        if(settled||manual)return;
        await preflight();
        if(settled||manual)return;
        if(!valid()||document.hidden||selection()!==count||dialogs().length)return finish("Cambió la selección o la pestaña.");
        const tools=action(document);
        const needAttention=()=>{
          attentionAt=Date.now();
          progress("La cola se pausará en 1 minuto. Revisa Google Fotos y confirma solo si indica "+count+".");
        };
        if(tools.length!==1)return needAttention();
        // A modal can hide the toolbar from assistive technology. Pin its
        // rendered counter before opening it. Never infer a count from a dialog.
        const renderedCount=el=>{
          if(!el.isConnected||el.childElementCount||el.closest(".sf-root,.sf-queue-notice,[role=dialog],dialog"))return null;
          const match=el.textContent.trim().match(/^(\d+)\s+(?:seleccionad[oa]s?|selected)$/i);
          if(!match)return null;
          const r=el.getBoundingClientRect();
          return r.width>4&&r.height>4&&r.top>=0&&r.bottom<115&&r.left>=0&&r.right<=innerWidth&&
            el.checkVisibility({opacityProperty:true,visibilityProperty:true})?Number(match[1]):null;
        };
        const counters=()=>[...document.querySelectorAll("span")].filter(el=>renderedCount(el)!==null);
        const beforeOpen=counters();
        const toolbar=()=>{
          const current=selection();
          if(current!=null)return current;
          const now=counters();
          if(beforeOpen.length===1&&now.length===1&&beforeOpen[0]===now[0]&&now[0].closest('[aria-hidden=true]'))
            return renderedCount(now[0]);
          return null;
        };
        trigger(tools[0]);
        if(!armed||settled)return;
        for(let i=0;i<35;i++){
          await wait(160);
          if(settled||manual||confirmedAt)return;
          if(!valid()||document.hidden)return finish("Cambió la pestaña durante la confirmación.");
          const list=dialogs();
          if(list.length!==1||!action(list[0]).length)continue;
          const box=list[0],buttons=action(box);
          const readable=()=>canConfirm(box.innerText,count,toolbar());
          if(buttons.length!==1||!readable())continue;
          // The storage estimate may replace the entire dialog after first paint.
          // Reacquire it on the next iteration, never click a detached action.
          const before=box.innerText;
          await wait(600);
          if(settled||manual||confirmedAt)return;
          if(!box.isConnected||box.innerText!==before)continue;
          await preflight();
          if(settled||manual||confirmedAt)return;
          if(!valid()||document.hidden)return finish("Cambió la pestaña durante la confirmación.");
          if(toolbar()!==count||dialogs().length!==1||dialogs()[0]!==box||box.innerText!==before||
             !readable()||action(box).length!==1||action(box)[0]!==buttons[0])continue;
          trigger(buttons[0]);
          return;
        }
        if(!settled&&!manual&&!confirmedAt)needAttention();
      }
    });
  }
  // Positions are short-lived scroll hints, never evidence of identity. Only
  // pass this map to the next confirmed batch in this tab and this grid.
  function gridRoute(ticket,previous,scroller){
    const {scope,slot,created,area,index}=ticket;
    const resume=previous&&previous.scope===scope&&previous.slot===slot&&
      previous.created===created&&previous.area===area&&previous.index+1===index;
    const points=resume?previous.points:new Map((ticket.ahead||[]).map(id=>[id,null]));
    // Landmarks are only for this chain in this tab. Never persist unrelated IDs.
    const landmarks=resume?previous.landmarks:new Map();
    const width=scroller.clientWidth,extent=scroller.scrollHeight;
    if(resume){
      // Earlier removals shift the rows below them. Use measured shrinkage,
      // distributed by the number of removed tiles above each remaining tile.
      const removed=previous.removed,delta=previous.extent-extent;
      const project=y=>{
        let lo=0,hi=removed.length;
        while(lo<hi){
          const mid=(lo+hi)>>>1;
          if(removed[mid]<y)lo=mid+1;else hi=mid;
        }
        const offset=width===previous.width&&delta>=0?
          delta*lo/removed.length:delta*y/previous.extent;
        return Math.max(0,y-offset);
      };
      for(const [id,y] of points)if(y!=null)points.set(id,project(y));
      for(const [id,y] of landmarks)landmarks.set(id,project(y));
    }
    let missing=0;
    for(const y of points.values())if(y==null)missing++;
    const hints=new Map();
    for(const id of ticket.ids){
      const y=points.get(id);
      if(Number.isFinite(y))hints.set(id,y);
      else if(points.has(id))missing--;
      points.delete(id);
    }
    return {
      hints,points,
      // Compare the current neighbours with the last scan. Only correct a
      // jump when several distinct IDs agree, even if a single tile moved.
      correction(centers,height){
        const offsets=[];
        for(const [id,y] of centers){
          if(landmarks.has(id))offsets.push(y-landmarks.get(id));
        }
        if(offsets.length<3)return null;
        offsets.sort((a,b)=>a-b);
        const median=offsets[Math.floor(offsets.length/2)];
        return offsets.filter(d=>Math.abs(d-median)<height*.25).length>=Math.max(3,offsets.length*.65)?median:null;
      },
      remember(centers){
        for(const [id,y] of centers){
          if(landmarks.size>=50000)break;
          if(!landmarks.has(id))landmarks.set(id,y);
        }
      },
      get missing(){return missing;},
      has:id=>points.has(id),
      note(id,y){
        if(!points.has(id))return;
        if(points.get(id)==null)missing--;
        points.set(id,y);
      },
      next(centers){
        if(!points.size)return null;
        return {scope,slot,created,area,index,points,landmarks,width:scroller.clientWidth,
          extent:scroller.scrollHeight,removed:[...centers.values()].sort((a,b)=>a-b)};
      }
    };
  }

  // Isolate specific failures. A stopped batch must not throttle the entire bin.
  function recovery(rows,report=[],now=Date.now()){
    const ids=new Set(rows.map(it=>it.id)), deferred=new Set();
    for(const r of report){
      if(!r.at||r.at>now||now-r.at>7*86400000)continue;
      for(const id of r.deferred||[])if(ids.has(id))deferred.add(id);
    }
    return {deferred,limit};
  }
  function restoreHints(data,ids,grid,now=Date.now()){
    const map=new Map();
    if(!data||!Array.isArray(data.entries)||!Number.isFinite(data.time)||data.time>now||
        now-data.time>24*3600000||!data.extent||data.width!==grid.clientWidth||
        Math.abs(grid.scrollHeight/data.extent-1)>.08)return map;
    const eligible=new Set(ids);
    for(const entry of data.entries){
      if(!Array.isArray(entry))continue;
      const [id,y]=entry;
      if(eligible.has(id)&&Number.isFinite(y)&&y>0&&y<=data.extent)
        map.set(id,y*grid.scrollHeight/data.extent);
    }
    return map;
  }
  function split(items,dateOf,limit=500){
    if(![50,100,250,500].includes(limit))limit=500;
    const result=[];
    for(const area of ["photos","archive"]){
      const rows=items.filter(it=>(it.location==="archive"?"archive":"photos")===area);
      // Oldest first keeps later targets above earlier deletions in Photos.
      if(dateOf&&rows.length>limit){
        const dates=new Map(rows.map(it=>[it,dateOf(it)??Infinity]));
        rows.sort((a,b)=>dates.get(a)-dates.get(b));
      }
      for(let i=0;i<rows.length;i+=limit)result.push({area,rows:rows.slice(i,i+limit)});
    }
    return result;
  }
  // Run the same rule for one group and across all pages. Leave explicit choices alone.
  function suggest(group, best, prior, locked, assign){
    for(const it of group){
      const value=prior.get(it.id);
      if(locked.has(it.id))continue;
      assign(it.id,it===best?"keep":value==="keep"||value==="arch"?value:it.favorite?"keep":"del");
    }
  }
  function candidates(rows, choice, locked, marked){
    return rows.filter(it=>!it.unavailable&&!locked.has(it.id)&&!marked[it.id]&&choice(it.id)==="del");
  }

  // Keep the first paint small. The same button is a keyboard fallback for scrolling.
  function feed(screen,grid,more,units,render,size=24,initial=size){
    let end=0;
    const append=(n=size)=>{
      const nodes=document.createDocumentFragment();
      const stop=Math.min(units.length,end+n);
      while(end<stop){nodes.append(render(units[end],end));end++;}
      grid.append(nodes);
      more.hidden=end===units.length;
      more.textContent="Mostrar más · "+end+" de "+units.length;
      if(more.hidden)screen.onscroll=null;
    };
    more.onclick=()=>append();
    screen.onscroll=()=>{
      if(!grid.isConnected||more.hidden||screen.hidden)return;
      if(screen.scrollTop+screen.clientHeight>=screen.scrollHeight-700)append();
    };
    append(initial);
  }

  function preview({h,btn,screen,rows,label,kind,history,autoAvailable,approvals,back,send,groups,valid,check,icon,refreshTrash,dateOf}){
    const protectedIds=new Set((approvals||[]).flatMap(([,ids])=>ids));
    const plan=recovery(rows,kind==="del"?history:[]);
    const included=new Set(rows.filter(it=>!plan.deferred.has(it.id)).map(it=>it.id));
    const size=h("select",{class:"sf-input sf-batch-size","aria-label":"Tamaño de lote"},
      [50,100,250,500].map(n=>h("option",{value:n},n===plan.limit?"Recomendado · "+n:n+" por lote")));
    size.value=String(plan.limit);
    const retry=btn("Solo reintentos ("+plan.deferred.size+")",()=>{
      if(active||busy||started||!valid())return;
      included.clear();
      for(const id of plan.deferred)included.add(id);
      size.value="50";drawGrid();update("Revisa estas fotos antes de continuar.");
    },"sf-ai");
    retry.hidden=!plan.deferred.size;
    const verb=kind==="del"?"Eliminar":"Archivar";
    const title=h("h2",{}), controls=h("div",{class:"sf-parts",role:"group","aria-label":"Lotes de Google Fotos"});
    const note=h("p",{class:"sf-muted",role:"status"});
    const sync=kind==="del"&&refreshTrash?btn("Sincronizar",()=>{if(!active&&!busy&&valid())refreshTrash();},"sf-quiet"):null;
    const status=h("div",{class:"sf-queue-status"},note,...(sync?[sync]:[]));
    const grid=h("div",{class:"sf-grid"});
    const leave=btn(icon?[icon("arrow"),"Volver"]:"← Volver",back,"sf-ai sf-back");
    const progress=h("progress",{class:"sf-queue-progress",max:rows.length,value:"0","aria-label":"Progreso de lotes",hidden:true});
    const summary=h("div",{class:"sf-queue-summary"});
    const detail=h("details",{class:"sf-queue-details"});
    const removed=new Set();
    let busy=false, started=false, active=null;
    const reviewed=new Set(), completed=new Set(),omitted=new Set();
    const update=(message="")=>{
      const selected=rows.filter(it=>included.has(it.id));
      const parts=split(selected,kind==="del"?dateOf:null,Number(size.value));
      size.disabled=retry.disabled=!!active||busy||started;
      const n=selected.length-removed.size;
      title.textContent=n.toLocaleString("es-CO")+" por "+verb.toLowerCase();
      progress.max=selected.length||1;progress.value=removed.size;progress.hidden=!removed.size;
      if(sync)sync.hidden=!!active||(!reviewed.size&&!omitted.size)||!n;
      controls.replaceChildren();
      const remaining=parts.map((_,i)=>i).filter(i=>!completed.has(i));
      const pendingRows=remaining.flatMap(i=>parts[i].rows);
      const count=pendingRows.length.toLocaleString("es-CO");
      const protectedCount=pendingRows.filter(it=>protectedIds.has(it.id)).length;
      const canAuto=autoAvailable&&kind==="del"&&remaining.length&&!reviewed.size;
      const grouped=kind==="del"&&(parts.length>1||canAuto);
      const batches=h("div",{class:"sf-queue-list"});
      const batchLabel=parts.length===1?"Lote 1":parts.length+" lotes";
      detail.replaceChildren(h("summary",{},batchLabel+" · Opciones"),batches);
      summary.textContent=active?"Lote "+active+" de "+parts.length:
        !remaining.length||kind!=="del"?"":(canAuto?"Traslado automático":"Tú confirmas en Google Fotos")+
        (protectedCount?" · "+protectedCount+" protegidas incluidas":"");
      if(!canAuto&&approvals&&!autoAvailable&&remaining.length&&!active)
        summary.textContent+=" · Para automatizar, activa «Sin documentos» en los filtros compartidos.";
      note.textContent=message||(!selected.length?"Selecciona una foto.":"");
      async function start(indices,automatic=false){
        if(busy||active||!valid()||indices.some(i=>completed.has(i)))return;
        size.disabled=retry.disabled=busy=leave.disabled=true;
        for(const child of controls.querySelectorAll("button"))child.disabled=true;
        note.textContent="Comprobando la cuenta y las decisiones…";
        const chained=indices.length>1;
        const name=i=>"Lote "+(i+1);
        try{
          const first=parts[indices[0]];
          const queue=chained?indices.slice(1).map(i=>({area:parts[i].area,ids:parts[i].rows.map(it=>it.id)})):undefined;
          const created=await send(first.rows,first.area,queue,automatic);
          if(!valid())return;
          started=true;
          active=indices[0]+1;
          update(name(indices[0])+" en curso");
          const poll=async()=>{
            if(!valid()||!screen.isConnected)return;
            const result=await check(created).catch(()=>null);
            if(!valid()||!screen.isConnected)return;
            const index=result?.index||0;
            const i=indices[index];
            const prior=completed.size;
            for(const id of result?.omitted||[])omitted.add(id);
            for(const n of indices.slice(0,index)){
              completed.add(n);
              for(const item of parts[n].rows)if(!omitted.has(item.id))removed.add(item.id);
            }
            if(prior!==completed.size)drawGrid();
            if(index===indices.length){
              active=null;
              update(omitted.size?removed.size+" en papelera · "+omitted.size+" pendientes en la papelera local":completed.size===parts.length?"Todo listo · "+removed.size+" en la papelera":name(indices.at(-1))+" confirmado. Cierra la pestaña de selección.");
              return;
            }
            if(result?.state==="closed"||result?.state==="other"){
              active=null;
              reviewed.add(i);
              update(name(i)+" sin confirmar. Sincroniza antes de repetirlo.");
              return;
            }
            if(active!==i+1){active=i+1;update();}
            note.textContent=result?.state==="failed"?name(i)+" detenido · Revisa Google Fotos.":
              result?.state==="ready"?name(i)+(automatic?" · Verificando en Google Fotos":" listo · Confirma en Google Fotos."):
              result?.state==="preparing"?name(i)+" en curso":
              "Sin conexión con el lote. Comprueba la pestaña de Google Fotos.";
            setTimeout(poll,1200);
          };
          setTimeout(poll,800);
        }catch(e){update(e.message);}
        finally{busy=leave.disabled=false;size.disabled=retry.disabled=!!active||started;}
      }
      if(canAuto){
        const auto=h("button",{type:"button",class:"sf-btn sf-trash",disabled:!!active,onclick:e=>{
          if(!e.isTrusted||busy||active||!valid()||!controls.contains(auto))return;
          if(confirm((protectedCount?"Incluye "+protectedCount+" de personas importantes. ":"")+"¿Mover "+count+" elementos a la papelera de Google Fotos en "+remaining.length+
             " lote(s)? Se usará el total de la barra de selección si el diálogo habitual de Google no lo repite. Los bloques, las copias parciales y las fotos sin identificar quedarán pendientes. Si Google informa otro total, se intentará deshacer. La papelera no se vaciará."))
            start(remaining,true);
        }},active?"Cola activa":"Mover todo ("+count+")");
        controls.append(auto);
      }
      if(kind==="del"&&remaining.length&&(parts.length>1||canAuto)){
        const label=active?"Cola activa":canAuto?"Confirmar por lote":(completed.size?"Continuar":"Preparar todo")+" ("+count+")";
        const chain=btn(icon?[icon("play"),label]:label,()=>start(remaining),"sf-primary sf-chain");
        chain.disabled=!!active;
        (canAuto?batches:controls).append(chain);
      }
      parts.forEach(({area,rows:part},i)=>{
        const target=area==="archive"?"Archivo":"Fotos";
        const name="Lote "+(i+1);
        const done=completed.has(i);
        const count=done?part.filter(it=>!omitted.has(it.id)).length:part.length;
        const go=btn([h("span",{},(done?"✓ ":"")+name),h("span",{},count+(area==="archive"?" · Archivo":""))],
          ()=>start([i]),"sf-part"+(active===i+1?" sf-primary":""));
        go.title=(done?"Confirmado · ":"Preparar ")+name.toLowerCase()+" · "+count+" en "+target;
        go.setAttribute("aria-label",go.title);
        go.disabled=!!active||done;
        if(done)go.dataset.done="true";
        if(reviewed.has(i))go.dataset.opened="true";
        (grouped?batches:controls).append(go);
      });
      if(grouped)controls.append(detail);
    };
    const cell=(it,keeper=false)=>{
      const b=h("button",{type:"button",class:"sf-cell",title:it.date||"Sin fecha",disabled:keeper},
        it.preview||it.thumb?h("img",{loading:"lazy",src:it.preview||it.thumb,alt:it.date||"Foto"}):h("span",{},"Sin miniatura"),
        h("span",{class:"sf-state"}));
      function paint(){
        const on=included.has(it.id);
        b.className="sf-cell sf-st-"+(on?kind:keeper?"keep":"none");
        b.setAttribute("aria-pressed",String(on));
        b.lastChild.textContent=on?protectedIds.has(it.id)?"Protegida · "+verb:verb:keeper?"Se conserva":"Fuera del lote";
        b.setAttribute("aria-label",b.lastChild.textContent+" · "+(it.date||"Foto"));
      }
      b.onclick=()=>{
        if(keeper||busy||started||!valid())return;
        if(included.has(it.id))included.delete(it.id);else included.add(it.id);
        paint();update();
      };
      paint();
      return b;
    };
    const rowsById=new Set(included);
    const more=h("button",{class:"sf-btn sf-more"});
    function drawGrid(){
      grid.replaceChildren();
      screen.scrollTop=0;
      if(groups){
        grid.className="sc-groups";
        const visible=groups.map(g=>g.filter(it=>!removed.has(it.id)))
          .filter(g=>g.some(it=>rowsById.has(it.id)));
        feed(screen,grid,more,visible,items=>h("section",{class:"sc-block"},
          h("div",{class:"sf-grid"},items.map(it=>cell(it,!rowsById.has(it.id))))),16);
      }else feed(screen,grid,more,rows.filter(it=>!removed.has(it.id)),it=>cell(it),96);
    }
    const help=h("details",{class:"sf-batch-help"},h("summary",{},"Cómo funciona"),
      h("p",{},"Antes de empezar, toca las fotos que quieras excluir. El verde indica qué se conserva. Revisa los documentos parecidos."),
      autoAvailable?h("p",{},"Mover todo autoriza solo esta cola. Si el diálogo cambia o la cantidad no coincide, revisa la selección."):null,
      h("p",{},"La cola agrupa por fecha y reutiliza ubicaciones. Para revisar un solo lote, abre Opciones y pulsa su número. Si el total cambia, pulsa Deshacer en Google Fotos."));
    size.onchange=()=>{if(!started&&!busy&&!active)update();};
    screen.replaceChildren(h("div",{class:"sf-batch-top"},
      h("div",{class:"sf-batch-nav"},leave,h("strong",{},label),kind==="del"&&rows.length>50?size:null,retry,help),
      h("div",{class:"sf-lot-line"},title,controls),summary,progress,status),grid,more);
    drawGrid();
    update(plan.deferred.size?plan.deferred.size+" reintentos apartados. Se conservan en la papelera local.":"");
  }
  return {recovery,restoreHints,singleDialog,canConfirm,movedCount,watchMove,feed,gridRoute,split,suggest,candidates,preview,limit};
})();
if(typeof module!=="undefined")module.exports=SwipeBatch;
