// Visual signatures refer to decoded previews, never to the bytes of the original.
const SwipeLibrary = (() => {
  const prefix = scope => "swipefotos:v2:" + scope + ":digup:";
  // Existing installations keep their snapshot. A new per-photo row takes
  // precedence, including an explicit undo. No destructive migration on launch.
  const decisionKey=(scope,id="")=>"swipefotos:v2:"+scope+":decision:"+id;
  const fields=["d","t","why","m","cat","info"];
  function photoDecision(g,id){
    const row={at:Date.now(),d:null};
    for(const field of fields)if(g[field]?.[id]!==undefined)row[field]=g[field][id];
    return row;
  }
  async function decisions(scope,ids=null,base){
    const store=chrome.storage.local,prefix=decisionKey(scope),key="swipefotos:v2:"+scope+":global";
    const snapshot=arguments.length>=3?base:(await store.get(key))[key];
    const keys=ids?ids.map(id=>prefix+id):(await store.getKeys()).filter(k=>k.startsWith(prefix));
    if(!keys.length)return snapshot;
    const g={...snapshot};
    for(const f of fields)g[f]={...snapshot?.[f]};
    let found=false;
    for(let n=0;n<keys.length;n+=500){
      const data=await store.get(keys.slice(n,n+500));
      for(const [k,row] of Object.entries(data)){
        if(!row||!k.startsWith(prefix))continue;
        const id=k.slice(prefix.length);
        if(!/^[a-zA-Z0-9_-]{1,512}$/.test(id)||!["del","arch","keep",null].includes(row.d))
          throw Error("Decisión guardada inválida. Revisa el respaldo.");
        found=true;
        for(const f of fields){
          if(row[f]==null)delete g[f][id];else g[f][id]=row[f];
        }
      }
    }
    return found?g:snapshot;
  }
  const jobKey = scope => "swipefotos:v2:" + scope + ":months";
  function mediaUrl(raw){
    if(!raw)return null;
    try{
      const u=new URL(raw,"https://photos.google.com/");
      if(u.protocol!=="https:"||u.username||u.password||u.port)return null;
      if(!u.hostname.endsWith(".googleusercontent.com") && !u.hostname.endsWith(".usercontent.google.com"))return null;
      return u.href;
    }catch{return null;}
  }
  const hash = async data => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", data)),
    n => n.toString(16).padStart(2, "0")).join("");

  async function signature(canvas) {
    const { width, height } = canvas;
    const id = await hash(canvas.getContext("2d").getImageData(0, 0, width, height).data);
    const sample = document.createElement("canvas");
    const ctx = sample.getContext("2d", { willReadFrequently: true });
    function pixels(w, h) {
      sample.width = w; sample.height = h;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(canvas, 0, 0, w, h);
      return ctx.getImageData(0, 0, w, h).data;
    }
    const rgb = pixels(9, 9);
    const gray = Array.from({ length: 81 }, (_, i) =>
      (rgb[i*4] * 3 + rgb[i*4+1] * 6 + rgb[i*4+2]) / 10);
    const bands = [], colors = [];
    for (let y = 0; y < 8; y++) {
      let band = 0;
      for (let x = 0; x < 8; x++) {
        const i = y * 9 + x;
        band = (band << 2) | (gray[i] > gray[i+1] ? 2 : 0) | (gray[i] > gray[i+9] ? 1 : 0);
        colors.push(rgb[i*4], rgb[i*4+1], rgb[i*4+2]);
      }
      bands.push(band);
    }
    const fine = pixels(160, 160);
    const lum = i => (fine[4*i]*3 + fine[4*i+1]*6 + fine[4*i+2]) / 10;
    let energy = 0;
    for (let y = 1; y < 159; y++) for (let x = 1; x < 159; x++) {
      const i = y*160+x;
      energy += (4*lum(i)-lum(i-1)-lum(i+1)-lum(i-160)-lum(i+160)) ** 2;
    }
    const bright = gray.reduce((a,b) => a+b, 0) / gray.length;
    return { digest: width + "x" + height + ":" + id, bands, colors: btoa(String.fromCharCode(...colors)),
      contrast: Math.round(Math.max(...gray)-Math.min(...gray)), bright: Math.round(bright),
      sharp: Math.round(energy / (158*158)), ratio: width / height };
  }

  function closeMatch(a, b) {
    if (Math.abs(a.ratio / b.ratio - 1) > .025 || Math.min(a.contrast,b.contrast) < 36) return false;
    let bits = 0;
    for (let i = 0; i < 8; i++) {
      for (let v = a.bands[i] ^ b.bands[i]; v; v &= v-1) if (++bits > 7) return false;
    }
    const x = atob(a.colors), y = atob(b.colors);
    let delta = 0;
    for (let i = 0; i < x.length; i++) delta += (x.charCodeAt(i)-y.charCodeAt(i)) ** 2;
    return delta < x.length * 100;
  }

  // With at most seven bit differences, at least one of eight bands must match.
  // Compare against a fixed representative so similarity cannot chain across a burst.
  function duplicates(items) {
    const exact = new Map(), buckets = new Map(), groups = [];
    for (const item of items) {
      const fp = item.fp;
      if (item.video || !fp?.digest) continue;
      let group = exact.get(fp.digest);
      const keys = fp.bands.map((n, i) => (i << 16) | n);
      if (!group && fp.contrast >= 36) {
        const tested = new Set();
        outer: for (const key of keys) {
          for (const candidate of buckets.get(key) || []) {
            if (tested.has(candidate)) continue;
            tested.add(candidate);
            if (closeMatch(fp, candidate[0].fp)) { group = candidate; break outer; }
          }
        }
      }
      if (!group) {
        group = [];
        groups.push(group);
        if (fp.contrast >= 36) for (const key of keys) {
          if (!buckets.has(key)) buckets.set(key, []);
          buckets.get(key).push(group);
        }
      }
      group.push(item);
      exact.set(fp.digest, group);
    }
    return groups.filter(g => g.length > 1).sort((a,b) => b.length-a.length);
  }

  async function overview(scope) {
    const storage = chrome.storage.local, key = jobKey(scope);
    const keys = storage.getKeys ? await storage.getKeys() : Object.keys(await storage.get(null));
    const job = (await storage.get(key))[key];
    return { count: keys.filter(k => k.startsWith(prefix(scope))).length, pending: job ? job.months.length-job.next : 0 };
  }

  async function read(scope) {
    const store = chrome.storage.local, pre = prefix(scope);
    const keys = (store.getKeys ? await store.getKeys() : Object.keys(await store.get(null))).filter(k => k.startsWith(pre));
    const items = [];
    for (let i = 0; i < keys.length; i += 500) {
      const rows = await store.get(keys.slice(i, i+500));
      for (const [k, v] of Object.entries(rows)) items.push({ ...v, id: k.slice(pre.length) });
    }
    const wk="swipefotos:v2:"+scope+":weights";
    const weights=(await store.get(wk))[wk]||{};
    const ak="swipefotos:v2:"+scope+":alternateSizes";
    const other=(await store.get(ak))[ak]||{};
    for(const it of items){
      if(weights[it.id])it.bytes=weights[it.id];
      if(!it.bytes&&other[it.id])it.alternateBytes=other[it.id];
    }
    return items;
  }

  const monthKey = date => date.getFullYear() + "-" + String(date.getMonth()+1).padStart(2, "0");
  function months(first, last, max = monthKey(new Date())) {
    const valid = k => /^(19[89]\d|20\d\d)-(0[1-9]|1[0-2])$/.test(k);
    if (!valid(first) || !valid(last) || first > last || last > max) throw new Error("Elige un intervalo válido hasta el mes actual.");
    const [year, month] = first.split("-").map(Number);
    const d = new Date(year, month-1, 1), list = [];
    while (monthKey(d) <= last) { list.push(monthKey(d)); d.setMonth(d.getMonth()+1); }
    return list;
  }
  // The saved decision is the only source of truth for the local bin.
  // Quarantine old selections and missing IDs instead of silently sending them again.
  function partition(rows, decisions, marked, locked, info, history, reasons) {
    const active=[], visible=[], bin=[], seen=new Set();
    const collect=(id,it)=>{
      if(locked.has(id)||decisions[id]!=="del")return;
      const meta=info[id]||{};
      const origin=reasons[id]==="dup"?"Duplicados":meta.review||meta.s||"Otras decisiones";
      const issue=it?.groupedTile&&it.tileLabelChecked?"Revisar en Google Fotos":marked[id]?"Ya seleccionada":!it||it.unavailable||!it.preview?"Por sincronizar":"";
      bin.push({...(it||{id,date:meta.date||""}),origin,issue});
    };
    for(const it of rows){
      if(seen.has(it.id))continue;
      seen.add(it.id);
      if(it.unavailable==="trash"||it.location==="trash")continue;
      if(!it.unavailable){
        active.push(it);
        if(locked.has(it.id)||decisions[it.id]!=="del")visible.push(it);
      }
      collect(it.id,it);
    }
    for(const id of Object.keys(decisions))if(!seen.has(id))collect(id,null);
    bin.sort((a,b)=>(history[b.id]||0)-(history[a.id]||0));
    return {active,visible,bin};
  }

  function summarize(items, decisions, sizes) {
    for (const it of items) it.bytes = sizes[it.id] || it.bytes || 0;
    const groups = duplicates(items);
    const heavy = items.filter(i => i.video && i.bytes >= 100e6).sort((a,b) => b.bytes-a.bytes);
    // Flat, low-detail thumbnails are stronger evidence than low light alone.
    const low = items.filter(({video,fp,favorite}) => {
      if(video||!fp||favorite)return false;
      const {bright,sharp,contrast}=fp;
      return (bright<35&&contrast<70&&sharp<65)||(sharp<40&&contrast<95);
    });
    const categories = {
      junk: items.filter(i => !i.video && i.category === "junk"),
      dup: groups.flat(),
      screenshot: items.filter(i => !i.video && i.category === "screenshot"),
      low, heavy, document: items.filter(i => !i.video && i.category === "document"),
      chosen: items.filter(i => decisions[i.id] === "del" || decisions[i.id] === "arch"),
      all: items,
    };
    // Count only explicit deletions and possible surplus copies. Keep one per group.
    const candidates = new Set(items.filter(i => decisions[i.id] === "del"));
    for (const g of groups) {
      const protectedOne = g.find(i => ["arch","keep"].includes(decisions[i.id])) ||
        g.filter(i => !decisions[i.id]).sort((a,b) => b.bytes-a.bytes)[0];
      for (const it of g) if (!decisions[it.id] && it !== protectedOne) candidates.add(it);
    }
    return { categories, groups, candidates: [...candidates] };
  }
  return { decisions,decisionKey,photoDecision,mediaUrl, prefix, jobKey, overview, hash, signature, duplicates, read, monthKey, months, partition, summarize };
})();
if (typeof module !== "undefined") module.exports = SwipeLibrary;
