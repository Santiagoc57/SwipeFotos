// Bind a selection to the displayed order. Items can outnumber rendered cards.
function SwipeSelection({h,screen,grid,items,live,blocked,canSelect,change,tiles=()=>grid.children}){
  const picked=new Set();
  const position=(node,i)=>node?.dataset.position===undefined?i:Number(node.dataset.position);
  let anchor=null;
  function clear(){
    anchor=null;
    picked.clear();
    if(drag){
      cancelAnimationFrame(frame);
      drag.box?.remove();
      grid.classList.remove("sf-dragging");
      drag=null;
    }
  }
  function all(){
    if(blocked())return;
    anchor=null;
    for(const {id} of items())if(canSelect(id))picked.add(id);
    change();
  }
  function toggle(id,range){
    const loaded=items();
    if(blocked()||!canSelect(id))return;
    const first=range&&anchor?loaded.findIndex(it=>it.id===anchor):-1;
    if(first>=0){
      const last=loaded.findIndex(it=>it.id===id);
      const add=picked.has(anchor);
      for(let i=Math.min(first,last);i<=Math.max(first,last);i++){
        const key=loaded[i].id;
        if(canSelect(key)){if(add)picked.add(key);else picked.delete(key);}
      }
    }else{
      if(picked.has(id))picked.delete(id);else picked.add(id);
      anchor=id;
    }
    change();
  }
  // A drag changes only the local selection. Commit the rectangle on release.
  let drag=null,frame=0;
  grid.ondragstart=e=>e.preventDefault();
  grid.onpointerdown=e=>{
    if(blocked()||drag||e.pointerType!=="mouse"||e.button!==0||e.metaKey||e.ctrlKey||
        e.target.closest(".sf-btn,.sf-open-photo,details,select"))return;
    const loaded=items();
    if(!loaded.length)return;
    const tile=e.target.closest(".sf-result");
    const start=tile?position(tile,Array.prototype.indexOf.call(tiles(),tile)):-1;
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,scroll:screen.scrollTop,start,
      remove:start>=0&&picked.has(loaded[start].id),hits:new Set()};
    (e.target.closest("button,a")||grid).setPointerCapture(e.pointerId);
  };
  function dragPaint(scroll){
    const d=drag;
    if(!d?.box||!live())return;
    const bounds=screen.getBoundingClientRect();
    const step=d.my>bounds.bottom-35?15:d.my<bounds.top+58?-15:0;
    if(scroll&&step)screen.scrollTop+=step;
    const delta=screen.scrollTop-d.scroll;
    const loaded=items();
    // The local bin appends more cards as the selection scrolls.
    const nodes=tiles();
    while(d.rects.length<nodes.length){
      const node=nodes[d.rects.length];
      const {left,right,top,bottom}=node.getBoundingClientRect();
      d.rects.push({node,left,right,top:top+delta,bottom:bottom+delta});
    }
    const left=Math.min(d.x,d.mx),right=Math.max(d.x,d.mx);
    const top=Math.min(d.y,d.my+delta),bottom=Math.max(d.y,d.my+delta);
    Object.assign(d.box.style,{left:left+"px",top:top-delta+"px",width:right-left+"px",height:bottom-top+"px"});
    const hits=new Set();
    d.rects.forEach((r,index)=>{
      const i=position(r.node,index);
      const hit=r.left<right&&r.right>left&&r.top<bottom&&r.bottom>top&&canSelect(loaded[i].id);
      if(hit)hits.add(i);
      if(hit!==d.hits.has(i))r.node.classList.toggle("sf-picked",hit?!d.remove:picked.has(loaded[i].id));
    });
    d.hits=hits;
    cancelAnimationFrame(frame);
    if(step&&(step<0?screen.scrollTop>0:screen.scrollTop+screen.clientHeight<screen.scrollHeight))
      frame=requestAnimationFrame(()=>dragPaint(true));
  }
  grid.onpointermove=e=>{
    if(drag?.id!==e.pointerId||!live())return;
    if(!drag.box){
      if(Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<6)return;
      drag.rects=[];
      drag.box=h("div",{class:"sf-marquee","aria-hidden":"true"});
      screen.append(drag.box);
      grid.classList.add("sf-dragging");
    }
    drag.mx=e.clientX;drag.my=e.clientY;
    dragPaint(false);
  };
  grid.onpointerup=grid.onpointercancel=grid.onlostpointercapture=e=>{
    if(drag?.id!==e.pointerId)return;
    const d=drag;drag=null;
    if(!d.box)return;
    cancelAnimationFrame(frame);
    d.box.remove();grid.classList.remove("sf-dragging");
    const suppress=ev=>{
      if(ev.pointerId===d.id&&ev.detail>0){ev.stopImmediatePropagation();ev.preventDefault();}
      grid.removeEventListener("click",suppress,true);
    };
    grid.addEventListener("click",suppress,true);
    setTimeout(()=>grid.removeEventListener("click",suppress,true),0);
    if(blocked())return;
    const loaded=items();
    if(e.type==="pointerup"){
      for(const i of d.hits){
        const id=loaded[i].id;
        if(d.remove)picked.delete(id);else if(canSelect(id))picked.add(id);
      }
      anchor=loaded[d.start]?.id||null;
    }
    change();
  };
  return {picked,all,clear,toggle};
}
