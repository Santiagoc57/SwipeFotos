// Local, read-only inventory. A missing item is never evidence of deletion.
const SwipeSync = (() => {
  const key = scope => "swipefotos:v2:" + scope + ":sync";
  const local = () => chrome.storage.local;
  const load = async scope => (await local().get(key(scope)))[key(scope)] || {};
  const save = (scope, value) => local().set({ [key(scope)]: value });
  const path = { photos: "/", archive: "/archive", trash: "/trash" };
  const label = { photos: "Biblioteca", archive: "Archivo", trash: "Papelera" };

  function reconcile(rows, run, full) {
    const changes = {};
    for (const it of rows) {
      if (it.seenRun === run) continue;
      if (full && !it.unavailable && it.location !== "trash")
        changes[it.id] = { ...it, unavailable: "missing" };
    }
    return changes;
  }

  // Ignore temporary tokens and resize parameters. A new preview path only
  // schedules a digest check, never an action on the photo.
  function previewChanged(old,it){
    if(!old?.fp||!it.preview||!old.preview)return false;
    const key=url=>String(url).split("?")[0].replace(/=[^/=]*$/,"");
    return key(old.preview)!==key(it.preview)||!!old.video!==!!it.video;
  }
  async function record(scope, items, phase, job) {
    const pre = SwipeLibrary.prefix(scope);
    let pending;
    for (let i=0;i<items.length;i+=300) {
      const chunk=items.slice(i,i+300);
      const rows=await local().get(chunk.map(it=>pre+it.id));
      const patch={};
      for(const it of chunk) {
        const k=pre+it.id, old=rows[k];
        const seen=old?.seenRun===job.run && old?.location===phase;
        if(phase==="trash"){
          if(!old){
            // A local decision can outlive its thumbnail or the entire index.
            // Keep a negative inventory record only for known pending IDs.
            pending??=(await SwipeLibrary.decisions(scope))?.d||{};
            if(pending[it.id]!=="del")continue;
          }
          if(!seen)job.trash++;
        }else if(!seen){
          if(old)job.reused++;else job.added++;
        }
        const meta=phase==="trash"?{}:{
          position:it.position||old?.position||null,favorite:it.favorite??old?.favorite??false,
          refreshPreview:!!old?.refreshPreview||previewChanged(old,it),
          groupedTile:it.groupedTile??old?.groupedTile??false,
          tileLabelChecked:it.groupedTile!=null||!!old?.tileLabelChecked,preview:it.preview||old?.preview||null, date:it.date||old?.date||"", video:it.video,
          month:old?.month||dateMonth(it.date), bytes:it.bytes||old?.bytes||0,
        };
        patch[k]={...old,...meta, location:phase,unavailable:phase==="trash"?"trash":"",
          seenRun:job.run,checked:Date.now()};
      }
      if(Object.keys(patch).length)await local().set(patch);
    }
  }

  function dateMonth(date) {
    const ms=dates(date);
    return ms===null?"":new Date(ms).toISOString().slice(0,7);
  }

  async function finish(scope, job) {
    const pre = SwipeLibrary.prefix(scope);
    const rows = await SwipeLibrary.read(scope);
    const gaps = Object.entries(reconcile(rows, job.run, job.full && !job.warnings.length));
    for (let n=0;n<gaps.length;n+=250) {
      const patch = {};
      for (const [id, item] of gaps.slice(n,n+250)) {
        const { id: ignored, ...rest } = item;
        patch[pre+id] = rest;
      }
      await local().set(patch);
    }
    job.noPreview=rows.filter(i=>i.seenRun===job.run && !i.unavailable && !i.preview).length;
    job.phase = null;
    job.last = Date.now();
    if (job.full && !job.warnings.length) job.lastFull = job.last;
    job.note = "Nuevos · " + job.added + "  /  Conocidos · " + job.reused + "  /  En papelera · " + job.trash;
    if(job.noPreview)job.note+=" · "+job.noPreview+" sin miniatura.";
    await save(scope, job);
  }

  function dates(text) {
    const m = String(text).toLowerCase().match(/(\d{1,2})\s+(?:de\s+)?([a-záé]+)\.?\s+(?:de\s+)?(\d{4})/);
    if (m) {
      const i = ["ene","feb","mar","abr","may","jun","jul","ago","sep","oct","nov","dic"].indexOf(m[2].slice(0,3));
      if (i>=0) return Date.UTC(+m[3], i, +m[1]);
    }
    if(!/\d{4}/.test(text))return null;
    const d = Date.parse(text);
    return Number.isFinite(d) ? Math.floor(d/86400000)*86400000 : null;
  }

  function events(items) {
    const dated = items.map(it => ({it, d: dates(it.date)})).filter(o => o.d != null).sort((a,b)=>a.d-b.d);
    const sets = [];
    for (const o of dated) {
      let g = sets.at(-1);
      if (!g || o.d-g.to > 86400000 || o.d-g.from >= 7*86400000) {
        g = { from:o.d, to:o.d, items:[] }; sets.push(g);
      }
      g.to=o.d; g.items.push(o.it);
    }
    return sets.filter(g => g.items.length >= 3).reverse().map(g => ({
      ...g, travel: g.to > g.from && g.items.filter(it=>it.category === "travel").length >= 2,
    }));
  }
  return { key, load, save, path, label, reconcile, record, finish, dates, events, previewChanged };
})();
if (typeof module !== "undefined") module.exports = SwipeSync;
