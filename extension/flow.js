// Transient, per-tab state. Never reuse a cached selection to authorize a move.
const SwipeFlow=(()=>{
  let generation=0;
  if(typeof chrome!=="undefined")chrome.storage?.onChanged?.addListener((changes,area)=>{
    if(area==="local"&&Object.keys(changes).some(k=>/^swipefotos:v2:[^:]+:(digup:|weights$|alternateSizes$|global$|decision:|protected:|exclusions|group|sync$)/.test(k)))generation++;
  });
  function inventory(scope,read){
    let memo=null,version=-1,since=0;
    return async(force=false)=>{
      if(!force&&memo&&version===generation&&Date.now()-since<60000)return memo;
      const before=generation;
      const rows=await read(scope);
      if(before===generation){memo=rows;version=before;since=Date.now();}
      return rows;
    };
  }
  const stages={ready:"Listas",sync:"Sincronizar",check:"Revisión individual",safe:"Protegidas"};
  function stage(it,{locked,marked,decisions,important,docs}){
    if(locked.has(it.id)||important.has(it.id)||decisions[it.id]!=="del")return "safe";
    if(it.changedMedia||it.issue==="En revisión"||it.groupedTile||marked[it.id]||it.issue==="Revisar en Google Fotos")return "check";
    if(it.refreshPreview||it.issue||!it.preview||it.unavailable||docs&&!it.category&&!it.video)return "sync";
    return "ready";
  }
  // Rank within the caller's scope. Group membership is exact, visual omissions are approximate.
  async function search(scope,rows,query,omit,saved,people,signal){
    const plain=SwipeInsights.plain;
    const names=new Set(saved.map(([,g])=>plain(g.name).trim()));
    const terms=[...new Set(omit.split(",").map(t=>t.trim()).filter(t=>t&&!names.has(plain(t))))];
    if(people)terms.push("people, a person or a human face");
    if(!query.trim()||names.has(plain(query).trim())||/^\d{4}$/.test(query.trim()))return null;
    if(!rows.length)return new Map();
    const conn=SwipeDigUp.connect(scope);
    const stop=()=>conn.close();
    signal.addEventListener("abort",stop,{once:true});
    try{
      return await SwipeStudio.visualRank(conn,rows.map(it=>it.id),query.trim(),terms,()=>!signal.aborted,160,scope);
    }finally{signal.removeEventListener("abort",stop);stop();}
  }
  // Fixed-column grids only. Keep a small overscan and pin mounted nodes while dragging.
  function windowGrid(screen,grid,more,rows,make,initial,scroll=0,onScroll=null){
    const stamp=Symbol();
    grid.flowStamp=stamp;screen.onscroll=null;
    if(rows.length<=360){
      grid.style.paddingTop=grid.style.paddingBottom="";
      SwipeBatch.feed(screen,grid,more,rows,make,initial,initial);
      return;
    }
    if(!onScroll)more.hidden=true;
    let observer;
    let start=-1,stop=-1,frame=0,stride=0,cols=0,width=0;
    const render=(a,b)=>{
      const fragment=document.createDocumentFragment();
      for(let i=a;i<b;i++){
        const node=make(rows[i],i);
        node.dataset.position=i;
        fragment.append(node);
      }
      grid.replaceChildren(fragment);start=a;stop=b;
    };
    grid.style.paddingTop=grid.style.paddingBottom="0px";
    render(0,Math.min(24,rows.length));
    const update=(restore=false)=>{
      frame=0;
      if(grid.flowStamp!==stamp||!grid.isConnected||!grid.clientWidth||grid.classList.contains("sf-dragging"))return;
      if(grid.clientWidth!==width||!stride){
        width=grid.clientWidth;
        const style=getComputedStyle(grid);
        cols=Math.max(1,style.gridTemplateColumns.split(/\s+/).length);
        stride=grid.firstElementChild.getBoundingClientRect().height+(parseFloat(style.rowGap)||0);
        if(!stride)return;
      }
      const delta=screen.getBoundingClientRect().top-grid.getBoundingClientRect().top;
      const offset=restore?delta+scroll-screen.scrollTop:delta;
      const total=Math.ceil(rows.length/cols);
      const first=Math.max(0,Math.min(total-1,Math.floor(offset/stride)-4));
      const last=Math.min(total,first+Math.ceil(screen.clientHeight/stride)+10);
      const a=first*cols,b=Math.min(last*cols,rows.length);
      if(start!==a||stop!==b)render(a,b);
      grid.style.paddingTop=(first*stride)+"px";
      grid.style.paddingBottom=((total-last)*stride)+"px";
      if(restore)screen.scrollTop=scroll;
    };
    const schedule=()=>{if(!frame)frame=requestAnimationFrame(()=>{update();if(grid.flowStamp===stamp)onScroll?.();});};
    screen.onscroll=schedule;
    grid.addEventListener("pointerup",schedule);
    grid.addEventListener("pointercancel",schedule);
    grid.style.overflowAnchor="none";
    requestAnimationFrame(()=>{
      if(grid.flowStamp!==stamp||!grid.isConnected)return;
      update(true);
      observer=new ResizeObserver(()=>{
        if(!grid.isConnected||screen.onscroll!==schedule){observer.disconnect();return;}
        if(width!==grid.clientWidth)schedule();
      });
      observer.observe(grid);
    });
    return {
      restore(value){scroll=value;},
      refresh(){stride=0;schedule();},
      destroy(){
        if(grid.flowStamp!==stamp)return;
        grid.flowStamp=null;observer?.disconnect();cancelAnimationFrame(frame);
        if(screen.onscroll===schedule)screen.onscroll=null;
        grid.removeEventListener("pointerup",schedule);
        grid.removeEventListener("pointercancel",schedule);
        grid.style.paddingTop=grid.style.paddingBottom="";
      }
    };
  }
  // Space opens a read-only preview. The image stays within the current Photos session.
  function quickLook(root,e,h,sizedUrl){
    const dialog=root.querySelector("dialog.sf-look");
    if(dialog){
      if(["Escape"," ","ArrowLeft","ArrowRight"].includes(e.key)){
        e.preventDefault();
        if(!e.repeat||e.key.startsWith("Arrow"))dialog.querySelector(e.key==="ArrowLeft"?".look-prev":e.key==="ArrowRight"?".look-next":".look-close").click();
      }
      return true;
    }
    if(e.key!==" "||e.repeat||e.altKey||e.metaKey||e.ctrlKey||e.target.matches?.("button")||e.target.closest?.("input,textarea,select,[contenteditable=true]"))return false;
    const selector=".sf-result .sf-cell img,.st-card img,.sc-photos .sf-cell img";
    const imgs=[...root.querySelectorAll(selector)].filter(im=>im.getClientRects().length);
    let n=imgs.findIndex(im=>im.closest(".sf-result,.st-card,.sc-photo")?.matches(":hover"));
    if(imgs.includes(e.target))n=imgs.indexOf(e.target);
    if(n<0)n=imgs.findIndex(im=>im.closest(".sf-result,.st-card,.sc-photo")?.contains(e.target));
    if(n<0)return false;
    e.preventDefault();
    const img=h("img",{alt:"Vista ampliada"}),caption=h("span",{});
    const close=()=>{box.close();box.remove();};
    const show=i=>{
      n=i;prev.disabled=n===0;next.disabled=n===imgs.length-1;
      const src=imgs[n].src;
      img.onerror=()=>{img.onerror=null;img.src=src;};
      img.src=/^https:\/\/[^/]+\.googleusercontent\.com\//.test(src)?sizedUrl(src,"w1600-h1200"):src;
      caption.textContent=imgs[n].closest(".sf-cell")?.title||imgs[n].alt||"Vista ampliada";
    };
    const control=(name,t,fn)=>h("button",{class:"sf-btn look-"+name,type:"button",onclick:fn},t);
    const prev=control("prev","← Anterior",()=>show(n-1)),next=control("next","Siguiente →",()=>show(n+1));
    const box=h("dialog",{class:"sf-look","aria-label":"Vista ampliada",oncancel:close},img,h("div",{},prev,caption,next,control("close","Cerrar",close)));
    root.append(box);show(n);box.showModal();return true;
  }
  return {inventory,stage,stages,search,windowGrid,quickLook,epoch:()=>generation};
})();
if(typeof module!=="undefined")module.exports=SwipeFlow;
