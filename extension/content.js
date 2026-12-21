/*
 * Swipe Fotos — revisa resultados de Google Fotos uno por uno.
 *
 * Reglas de seguridad (no cambiar):
 *  - Solo una cola automática autorizada puede confirmar por sí sola
 *    un traslado recuperable tras validar la selección. Nunca vacía la papelera.
 *  - En revisión individual el usuario abre la papelera y confirma en Google Fotos.
 *  - Mientras la ventana de revisión está abierta, se bloquean los atajos
 *    de teclado de Google Fotos (por ejemplo "#" = borrar).
 */
(() => {
  if (window.__swipeFotosLoaded) return;
  window.__swipeFotosLoaded = true;

  // =====================================================================
  // Almacenamiento (chrome.storage, o localStorage en pruebas)
  // =====================================================================
  const hasChromeStorage = typeof chrome !== "undefined" && chrome.storage && chrome.storage.local;
  const store = {
    async get(key) {
      if (hasChromeStorage) return (await chrome.storage.local.get(key))[key];
      try { return JSON.parse(localStorage.getItem(key) || "null") || undefined; } catch { return undefined; }
    },
    async set(key, value) {
      if (hasChromeStorage) return chrome.storage.local.set({ [key]: value });
      localStorage.setItem(key, JSON.stringify(value));
    },
    async remove(key) {
      if (hasChromeStorage) return chrome.storage.local.remove(key);
      try { localStorage.removeItem(key); } catch {}
    },
  };

  // =====================================================================
  // Lectura de la cuadrícula de Google Fotos
  // =====================================================================
  const TILE_SEL = 'a[href*="/photo/"]';
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function isVisible(el) {
    if (!el || !el.isConnected) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) return false;
    // Google Fotos deja páginas anteriores ocultas en el DOM; las ignoramos.
    let n = el;
    while (n && n !== document.body) {
      const s = getComputedStyle(n);
      if (s.display === "none" || s.visibility === "hidden" || n.getAttribute("aria-hidden") === "true") return false;
      n = n.parentElement;
    }
    return true;
  }
  function photoId(a) {
    const href=a.getAttribute("href")||"";
    const m = href.match(/\/photo\/([^/?#]+)/) ||
      (/\/trash\/?$/.test(location.pathname) && href.match(/\/trash\/([\w-]+)\/?(?:[?#]|$)/));
    return m ? m[1] : null;
  }
  function thumbUrl(a) {
    for (const n of [a, ...a.querySelectorAll("*")]) {
      const bg = n.style && n.style.backgroundImage;
      if (bg && bg.includes("usercontent")) {
        const m = bg.match(/url\(["']?(.*?)["']?\)/);
        if (m) return m[1];
      }
      if(n.tagName==="IMG" && n.currentSrc?.includes("usercontent"))return n.currentSrc;
      if (n.tagName === "IMG" && n.src && n.src.includes("usercontent")) return n.src;
      const pending=n.getAttribute("data-src");
      if(pending && typeof SwipeLibrary!=="undefined" && SwipeLibrary.mediaUrl(pending))return pending;
    }
    return null;
  }
  // Quita el sufijo de tamaño (=w258-h193-no...) y pide otro.
  function sizedUrl(url, size) {
    if (!url) return null;
    const [base, query] = url.split("?");
    return base.replace(/=[^/=]*$/, "") + "=" + size + (query ? "?" + query : "");
  }
  const visibleTiles = () => {
    const trash=/\/trash\/?$/.test(location.pathname);
    const selector=trash ? TILE_SEL+',a[href*="/trash/"]' : TILE_SEL;
    return [...document.querySelectorAll(selector)].filter(a=>!a.closest(".sf-root") && (!trash||photoId(a)) && isVisible(a));
  };
  function getScroller() {
    let el = visibleTiles()[0]?.parentElement;
    while (el && el !== document.body) {
      const s = getComputedStyle(el);
      if (/(auto|scroll)/.test(s.overflowY) && el.scrollHeight > el.clientHeight + 10) return el;
      el = el.parentElement;
    }
    return document.scrollingElement;
  }
  // Desplaza y avisa a la página (si la pestaña no está al frente, el navegador
  // a veces no dispara el evento "scroll" y Google Fotos no carga más fotos).
  function scrollTo(scroller, top) {
    scroller.scrollTop = top;
    scroller.dispatchEvent(new Event("scroll", { bubbles: true }));
  }
  // Busca la casilla de selección que pertenece SOLO a esta foto.
  function checkboxFor(a) {
    let el = a;
    for (let i = 0; i < 4 && el; i++) {
      el = el.parentElement;
      if (!el) break;
      if (el.querySelectorAll(TILE_SEL).length > 1) return null; // contenedor de varias fotos: no es seguro
      const boxes = el.querySelectorAll('[role="checkbox"]');
      if (boxes.length === 1) return boxes[0];
      if (boxes.length > 1) return null;
    }
    return null;
  }
  const isVideo = (a) => /^v[ií]deo/i.test(a.getAttribute("aria-label") || "") || /\bv[ií]deo\b/i.test(a.getAttribute("aria-label") || "");
  // A Photos stack has one checkbox but may move several originals, including
  // people excluded by the profile. An unknown tile is not a single asset.
  // Virtualized tiles initially have a URL but no label. Never infer a stack
  // from this loading state, and never click it while it is ambiguous.
  const pendingLabel=a=>!a?.getAttribute("aria-label")?.trim();
  function singleAsset(a){
    const label=(a.getAttribute("aria-label")||"").trim();
    return /^(?:foto|v[ií]deo|photo)\s*[-–—]/i.test(label)&&
      !/(?:bloque de fotos|en secuencia|apilad|pila de fotos|stack|burst|ráfaga|\d+\s+(?:fotos|photos|elementos|items)\b)/i.test(label);
  }
  // "Foto - Vertical - 18 oct 2021, 13:44:58" → "18 oct 2021, 13:44"
  function tileDate(a) {
    const last = (a.getAttribute("aria-label") || "").split(" - ").pop();
    return /\d{4}/.test(last) ? last : "";
  }

  // =====================================================================
  // Ajustes (categorías, GPU) — se guardan en el navegador
  // =====================================================================
  // An account slot (/u/0) alone can point to a different person after login.
  // If the account menu is unavailable, isolate this page instead of guessing.
  const slot = () => location.pathname.match(/^\/u\/(\d+)(?:\/|$)/)?.[1] || "0";
  function identity() {
    const hidden = new Set();
    for (const el of document.querySelectorAll('a[href*="accounts.google.com/SignOutOptions"], [aria-label*="Cuenta de Google"], [aria-label*="Google Account"]')) {
      const email = [el.getAttribute("aria-label"), el.title].join(" ").match(/[^\s()<>:]+@[^\s()<>:]+/);
      if (!email) continue;
      const normalized = email[0].toLowerCase();
      if (isVisible(el)) return normalized;
      hidden.add(normalized);
    }
    // The selection toolbar can hide the account menu.
    return hidden.size === 1 ? [...hidden][0] : "";
  }
  const pageToken = crypto.randomUUID();
  let scope = "", account = "", accountSlot = "", sessionKey = "", sessionUrl = "";
  const sameAccount = () => accountSlot === slot() && account === identity();
  const storageKey = (name) => "swipefotos:v2:" + scope + ":" + name;
  async function selectAccount() {
    const email = identity(), currentSlot = slot();
    const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(email || pageToken + currentSlot));
    const next = Array.from(new Uint8Array(bytes), n => n.toString(16).padStart(2, "0")).join("");
    if (next !== scope) {
      scope = next;edited.clear();checkedRevision=-1;
      G = emptyGlobal();
      S = null;
      AI.res.clear(); AI.p.clear(); zs.clear();
      AI.mDel = AI.mArch = AI.prompts = null;
      AI.n = AI.sinceTrain = 0; AI.acc = null;
    }
    account = email;
    accountSlot = currentSlot;
    sessionKey = storageKey(searchKey());
    sessionUrl = location.href;
  }
  // Preferences (including GPU) are shared, decisions and indexes are private to the account.
  const SET_KEY = "swipefotos:settings";
  const BUILTIN = [
    { key: "meme", label: "Meme", prompts: ["a meme", "an internet meme with a text caption", "a funny meme image", "a cartoon with text"] },
    { key: "screenshot", label: "Captura de pantalla", prompts: ["a screenshot of a phone screen", "a screenshot of a chat conversation", "a screenshot of a website", "a screenshot of a social media post", "a screenshot of an app"] },
    { key: "text", label: "Texto / documento", prompts: ["a photo of a document", "a receipt", "an image with lots of text", "a photo of a sheet of paper with writing", "a flyer with text"] },
    { key: "greeting", label: "Cadena / saludo", prompts: ["a greeting card image with flowers and text", "a good morning message image", "an inspirational quote image", "a religious image with text"] },
    { key: "photo", label: "Foto real", fixed: "keep", prompts: ["a photo of a car", "a photo of people", "a photo of a person", "a selfie", "a landscape photo", "a photo of a street", "a photo of food", "a photo of an animal", "a photo of a building", "a photo of a sports game", "a family photo", "a portrait photo of a woman", "a portrait photo of a man", "a photo taken with a camera"] },
  ];
  const ACTIONS = { del: "Eliminar", arch: "Archivar", keep: "Solo mostrar (no sugerir)" };
  let SET = { gpu: false, builtin: { meme: "del", screenshot: "del", text: "del", greeting: "del" }, custom: [] };
  async function loadSettings() {
    const s = await store.get(SET_KEY);
    if (s) SET = { ...SET, ...s, builtin: { ...SET.builtin, ...(s.builtin || {}) }, custom: s.custom || [] };
  }
  const saveSettings = () => store.set(SET_KEY, SET);
  function categories() {
    const b = BUILTIN.map((c) => ({ ...c, action: c.fixed || SET.builtin[c.key] || "del" }));
    const c = SET.custom.filter((x) => x.label && (x.text || x.en)).map((x, i) => ({
      key: "custom" + i, label: x.label, action: x.action || "del", custom: true,
      prompts: [...new Set([x.en, x.text, x.en ? `a photo of ${x.en}` : null].filter(Boolean))],
    }));
    return b.concat(c);
  }

  // =====================================================================
  // Memoria global: tus decisiones valen para todas las búsquedas
  // =====================================================================
  const globalKey = () => storageKey("global");
  let decisionRevision=0,checkedRevision=-1;
  const edited=new Set();
  const readDecisions=()=>hasChromeStorage?SwipeLibrary.decisions(scope):store.get(globalKey());
  // d: decisión por foto ('del'|'keep'|'arch'), t: cuándo, cat: categoría IA, why: 'dup'|'quality',
  // m: cuándo se marcó en Google Fotos, info: {date, s(búsqueda)}, searches: resumen por búsqueda
  const emptyGlobal = () => ({ d: {}, t: {}, cat: {}, why: {}, m: {}, info: {}, searches: {}, size: {} });
  let G = emptyGlobal();
  async function loadGlobal() {
    const g = await readDecisions();
    G = {...emptyGlobal(),...g};
    checkedRevision=-1;
  }
  // Write decisions on every action. Do not wait on a debounce that can be lost on reload.
  let pendingWrite = null;
  function saveGlobal() {
    const changes=[...edited];
    const patch={[globalKey()]:G};
    if(hasChromeStorage)for(const id of changes)patch[SwipeLibrary.decisionKey(scope,id)]=SwipeLibrary.photoDecision(G,id);
    const write = hasChromeStorage?chrome.storage.local.set(patch):store.set(globalKey(),G);
    edited.clear();
    pendingWrite = write;
    const done = () => { if (pendingWrite === write) pendingWrite = null; };
    write.then(done, () => {
      done();
      saveWarning();
    });
    return write;
  }
  function saveWarning(reason){
    if(!root||root.querySelector(".sf-save-alert"))return;
    const message=reason || (extensionAlive()?"Chrome no pudo guardar el cambio. Revisa tu respaldo antes de cerrar.":"Se actualizó Swipe Fotos. Recarga esta pestaña para continuar.");
    root.prepend(h("div",{class:"sf-warn sf-row sf-save-alert",role:"alert"},message,
      btn("Exportar decisiones",()=>exportCsv(false)),btn("Recargar pestaña",()=>location.reload())));
  }
  function extensionAlive(){
    try{return !hasChromeStorage||!!chrome.runtime.id;}catch{return false;}
  }
  async function readyForSwipe(active,id=null){
    if(!extensionAlive()){saveWarning();return false;}
    if(!hasChromeStorage)return true;
    try{
      if(pendingWrite)await pendingWrite;
      if(id&&checkedRevision===decisionRevision){
        const key=SwipeLibrary.decisionKey(scope,id);
        const state=await chrome.storage.local.get([key,protectedKey(id)]);
        if(state[protectedKey(id)]||state[key]&&(state[key].d||undefined)!==G.d[id]){
          saveWarning("Una decisión o protección cambió. Vuelve a abrir la revisión.");return false;
        }
        if(checkedRevision===decisionRevision)return sw===active&&mode==="swipe"&&current();
      }
      const before=decisionRevision;
      const latest=await readDecisions();
      if(id&&(await chrome.storage.local.get(protectedKey(id)))[protectedKey(id)]){
        saveWarning("Esta foto está protegida. Vuelve a abrir la revisión.");return false;
      }
      if(before!==decisionRevision||sw!==active||!["swipe","summary"].includes(mode)||!current())return false;
      const persisted=latest?.d||{};
      if([...new Set([...Object.keys(persisted),...Object.keys(G.d)])].some(id=>!locked.has(id)&&persisted[id]!==G.d[id])){
        saveWarning("Otra pestaña cambió tus decisiones. Recarga para verlas. La revisión está en pausa.");
        return false;
      }
      checkedRevision=before;return true;
    }catch{saveWarning();return false;}
  }
  // Roll back only the current swipe if storage rejects the write.
  async function persistSwipe(id,change){
    const before=["d","t","why","m","cat","info"].map(k=>[G[k],G[k][id]]);
    change();
    try{
      if(hasChromeStorage){
        // The per-item write is durable even if Chrome closes immediately.
        const write=store.set(SwipeLibrary.decisionKey(scope,id),SwipeLibrary.photoDecision(G,id));
        pendingWrite=write;
        try{await write;}finally{if(pendingWrite===write)pendingWrite=null;}
        edited.delete(id);
      }else await saveGlobal();
      root?.querySelector(".sf-save-alert")?.remove();return true;
    }catch{
      edited.delete(id);saveWarning();
      for(const [map,v] of before)if(v===undefined)delete map[id];else map[id]=v;
      return false;
    }
  }
  const dec = (id) => locked.has(id) ? "keep" : G.d[id];
  async function allowDiscard(ids){
    if(!account||!hasChromeStorage)return true;
    const view=root;
    try{return await SwipeGroups.allow(scope,ids)&&view===root&&current();}
    catch{alert("No se pudieron comprobar tus personas importantes. Reintenta antes de descartar.");return false;}
  }
  const discardIds=choices=>[...choices].filter(([,v])=>v==="del").map(([id])=>id);
  function setDec(id, kind, why) {
    if (locked.has(id) && kind !== "keep") return;
    edited.add(id);G.d[id] = kind;
    G.t[id] = Date.now();
    if (why) G.why[id] = why; else delete G.why[id];
    const r = AI.res.get(id);
    if (r && AI.prompts) G.cat[id] = classify(r.emb).label;
    const it = S && S.byId && S.byId.get(id);
    if (it) G.info[id] = { date: it.date || "", s: S.label };
    delete G.m[id];
    AI.p.delete(id);
  }
  function clearDec(id) {
    if (locked.has(id)) return;
    edited.add(id);delete G.d[id]; delete G.t[id]; delete G.why[id]; delete G.m[id];
  }

  // =====================================================================
  // Sesión de la búsqueda actual
  // =====================================================================
  // La URL de búsqueda cambia en cada visita (lleva una marca de tiempo), así que
  // guardamos por el texto buscado, que aparece en el título: "carros - Google Fotos".
  const searchLabel = () => document.title.replace(/\s+-\s+Google (Fotos|Photos)\s*$/i, "").trim() || location.pathname;
  function searchKey() {
    // La dirección puede ser /search/... o /u/0/search/... (varias cuentas de Google)
    if (/^(\/u\/\d+)?\/search\//.test(location.pathname)) return "search:" + searchLabel().toLowerCase();
    return location.pathname;
  }
  const keyFor = () => sessionKey;
  let S = null; // { label, items:[{id,thumb,video,date,idx}], history:[id], prior:n, lastMarked:{kind, ids} }
  function indexS() { if (S) S.byId = new Map(S.items.map((it) => [it.id, it])); }
  async function loadState() {
    S = (await store.get(keyFor())) || null;
    if (S && S.decisions) { // formato de la versión 0.3: pasar decisiones a la memoria global
      for (const [id, d] of Object.entries(S.decisions)) if (!G.d[id]) { G.d[id] = d; G.t[id] = S.createdAt || Date.now(); if (S.why && S.why[id]) G.why[id] = S.why[id]; }
      delete S.decisions; delete S.why;
      saveGlobal();
    }
    indexS();
    return S;
  }
  const saveState = () => { if (!S) return; const { byId, ...rest } = S; return store.set(keyFor(), rest); };
  const undecided = () => S.items.filter((it) => !dec(it.id));
  const countIn = (kind) => deck().items.filter((it) => dec(it.id) === kind).length;

  // =====================================================================
  // IA local (ver ai-engine.js / offscreen.js)
  // =====================================================================
  const AI_TH = 0.75; // a partir de esta probabilidad se sugiere
  const AI = { res: new Map(), prompts: null, p: new Map(), mDel: null, mArch: null, n: 0, acc: null, sinceTrain: 0, device: null };
  const aiAvailable = () =>
    typeof window.__swipeFotosAiStub === "function" || (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.id);
  async function aiCall(msg) {
    if (typeof window.__swipeFotosAiStub === "function") return window.__swipeFotosAiStub(msg);
    return chrome.runtime.sendMessage({ ...msg, scope, target: "ai" });
  }
  async function thumbDataUrl(thumb) {
    const r = await fetch(sizedUrl(thumb, "w224-h224-c"), { credentials: "include" });
    if (!r.ok) throw new Error("HTTP " + r.status);
    const b = await r.blob();
    return new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(b); });
  }
  const dot = (a, b) => { let d = 0; for (let i = 0; i < a.length; i++) d += a[i] * b[i]; return d; };

  async function ensurePrompts() {
    if (AI.prompts) return;
    const cats = categories();
    const texts = cats.flatMap((c) => c.prompts);
    const r = await aiCall({ type: "embedText", texts });
    if (!r || !r.ok) throw new Error((r && r.error) || "no se pudieron preparar las categorías");
    let k = 0;
    AI.prompts = cats.map((c) => ({ ...c, embs: c.prompts.map(() => r.embs[k++]) }));
  }
  // La nota de cada categoría es la de su frase más parecida a la foto.
  function classify(emb) {
    if (!AI.prompts) return { label: "", catProb: 0, del: 0, arch: 0 };
    const logits = AI.prompts.map((c) => Math.max(...c.embs.map((e) => 100 * dot(e, emb))));
    const m = Math.max(...logits);
    const ex = logits.map((l) => Math.exp(l - m));
    const sum = ex.reduce((a, b) => a + b, 0);
    const probs = ex.map((e) => e / sum);
    let best = 0;
    probs.forEach((p, i) => { if (p > probs[best]) best = i; });
    let del = 0, arch = 0;
    AI.prompts.forEach((c, i) => { if (c.action === "del") del += probs[i]; if (c.action === "arch") arch += probs[i]; });
    return { label: AI.prompts[best].label, catProb: probs[best], del, arch };
  }
  const zs = new Map(); // caché de classify por foto
  function zsOf(id) {
    if (!zs.has(id)) { const r = AI.res.get(id); zs.set(id, r ? classify(r.emb) : null); }
    return zs.get(id);
  }
  function pOf(id) {
    const z = zsOf(id);
    if (!z) return null;
    if (!AI.mDel && !AI.mArch) return z;
    if (!AI.p.has(id)) {
      const e = AI.res.get(id).emb;
      AI.p.set(id, {
        del: AI.mDel ? SwipeLearn.predict(AI.mDel, e) : z.del,
        arch: AI.mArch ? SwipeLearn.predict(AI.mArch, e) : z.arch,
      });
    }
    return { ...z, ...AI.p.get(id) };
  }
  const pDel = (id) => (pOf(id) || {}).del ?? null;
  const pArch = (id) => (pOf(id) || {}).arch ?? null;

  function aiHint(it) {
    const r = AI.res.get(it.id), p = pOf(it.id);
    if (!r || !p) return "";
    const q = (isBlurry(r) ? " · se ve borrosa" : "") + (isDark(r) ? " · muy oscura" : "");
    const kind = p.arch > p.del ? `${Math.round(p.arch * 100)} % archivar` : `${Math.round(p.del * 100)} % eliminar`;
    if (AI.mDel || AI.mArch) return `Según tu gusto: ${kind} · parece ${p.label.toLowerCase()}${q}`;
    return `Parece ${p.label.toLowerCase()} (${Math.round(p.catProb * 100)} %)${q}`;
  }

  // Aprende de TODAS tus decisiones (de cualquier búsqueda), excepto repetidas/borrosas.
  function retrain() {
    AI.sinceTrain = 0;
    AI.p.clear();
    const ids = Object.keys(G.d).filter((id) => !G.why[id] && AI.res.has(id))
      .sort((a, b) => (G.t[b] || 0) - (G.t[a] || 0)).slice(0, 1500);
    const X = ids.map((id) => AI.res.get(id).emb);
    const yDel = ids.map((id) => (G.d[id] === "del" ? 1 : 0));
    const yArch = ids.map((id) => (G.d[id] === "arch" ? 1 : 0));
    const enough = (y) => { const p = y.filter(Boolean).length; return p >= 8 && y.length - p >= 8; };
    AI.mDel = enough(yDel) ? SwipeLearn.train(X, yDel, { epochs: 150 }) : null;
    AI.mArch = enough(yArch) ? SwipeLearn.train(X, yArch, { epochs: 150 }) : null;
    AI.n = ids.length;
    AI.acc = AI.mDel ? SwipeLearn.holdoutAccuracy(X, yDel) : null;
  }
  // Lo más probablemente basura/archivo primero; lo ya decidido no se mueve.
  function reorderQueue() {
    if (!AI.res.size) return;
    const done = S.items.filter((it) => dec(it.id));
    const rest = undecided();
    const score = (id) => Math.max(pDel(id) ?? -1, pArch(id) ?? -1);
    rest.sort((a, b) => score(b.id) - score(a.id));
    S.items = done.concat(rest);
  }
  const sugDel = () => undecided().filter((it) => (pDel(it.id) ?? 0) >= AI_TH).sort((a, b) => pDel(b.id) - pDel(a.id));
  function sugArch() {
    const d = new Set(sugDel().map((it) => it.id));
    return undecided().filter((it) => !d.has(it.id) && (pArch(it.id) ?? 0) >= AI_TH).sort((a, b) => pArch(b.id) - pArch(a.id));
  }

  // ---------- Calidad (borrosas / oscuras) y repetidas ----------
  const BLUR_TH = 40;  // nitidez de la miniatura por debajo de esto = borrosa
  const DARK_TH = 35;  // brillo promedio (0-255) por debajo de esto = oscura
  const DUP_TH = 0.94; // parecido (coseno) desde el que dos fotos se consideran casi iguales
  // Una foto oscura también tiene poca nitidez medida; solo la llamamos borrosa si tiene luz.
  const isDark = (r) => r && r.bright != null && r.bright < DARK_TH;
  const isBlurry = (r) => r && r.sharp != null && r.sharp < BLUR_TH && !isDark(r);
  const qualityScore = (r) => (r ? Math.log1p(r.sharp || 0) - (isDark(r) ? 3 : 0) : -99);
  const sugIds = () => new Set([...sugDel(), ...sugArch()].map((it) => it.id));
  function lowQuality() {
    const sg = sugIds();
    return undecided().filter((it) => { const r = AI.res.get(it.id); return !sg.has(it.id) && (isBlurry(r) || isDark(r)); });
  }
  // Compara cada foto con las 40 siguientes en el orden de la búsqueda (las ráfagas y repetidas
  // suelen estar juntas). Devuelve grupos con la más nítida primero.
  function dupGroups() {
    const sg = sugIds();
    const cand = undecided().filter((it) => !sg.has(it.id) && AI.res.has(it.id))
      .map((it, k) => ({ it, ord: it.idx ?? k, e: AI.res.get(it.id).emb }))
      .sort((a, b) => a.ord - b.ord);
    const parent = cand.map((_, i) => i);
    const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
    for (let i = 0; i < cand.length; i++)
      for (let j = i + 1; j < Math.min(cand.length, i + 41); j++)
        if (dot(cand[i].e, cand[j].e) >= DUP_TH) parent[find(j)] = find(i);
    const groups = new Map();
    cand.forEach((c, i) => { const r = find(i); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(c.it); });
    return [...groups.values()].filter((g) => g.length > 1)
      .map((g) => g.sort((a, b) => qualityScore(AI.res.get(b.id)) - qualityScore(AI.res.get(a.id))))
      .sort((a, b) => b.length - a.length);
  }
  const pendingAiWork = () => AI.res.size && (sugDel().length || sugArch().length || lowQuality().length || dupGroups().length);
  async function afterGrid() {
    retrain();
    reorderQueue();
    saveGlobal();
    await saveState();
    if (pendingAiWork()) showAiOverview(); else showSwipe();
  }

  // =====================================================================
  // Interfaz: utilidades
  // =====================================================================
  let root = null;
  let mode = null;
  let stopSelection = null;
  let stopMonthly = null;
  let closeDigUp = null;

  function h(tag, attrs = {}, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === "class") el.className = v;
      else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
      else if (k === "value") el.value = v;
      else if (k === "checked") el.checked = !!v;
      else el.setAttribute(k, v === true ? "" : v);
    }
    for (const k of kids.flat()) if (k != null && k !== false) el.append(k.nodeType ? k : document.createTextNode(k));
    return el;
  }
  const btn = (label, onclick, cls = "") => h("button", { class: "sf-btn " + cls, onclick: () => onclick() }, label);

  // Shared line icons. Use SVG nodes so Google Photos' Trusted Types stay intact.
  const paths = {
    play:"M6 4a1 1 0 0 1 1.5-.86l13 8a1 1 0 0 1 0 1.72l-13 8A1 1 0 0 1 6 20Z",
    bin:"M3 6h18M9 6V3h6v3M5 6l1 14a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1l1-14M10 10v7m4-7v7",
    archive:"M3 4h18v5H3zM5 9v11h14V9M10 13h4",
    share:"M12 15V2m-5 5 5-5 5 5M6 10H4v11h16V10h-2",
    download:"M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5",
    star:"m12 2 3 6.4 7 .9-5.1 4.9 1.3 7-6.2-3.4-6.2 3.4 1.3-7L2 9.3l7-.9Z",
    undo:"M9 4 3 10l6 6M3 10h11a7 7 0 0 1 7 7v2",
    check:"m4 12 5 5L20 6",
    people:"M16 21v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2M9 10a4 4 0 1 0 0-8 4 4 0 1 0 0 8M17 3a4 4 0 0 1 0 7.6M22 21v-2a5 5 0 0 0-3-4.6",
    help:"M22 12A10 10 0 1 1 2 12a10 10 0 0 1 20 0ZM9 9a3 3 0 1 1 4 2.8Q12 12 12 14m0 3v.1",
    clock:"M22 12A10 10 0 1 1 2 12a10 10 0 0 1 20 0ZM12 6v6l4 2",
    burst:"M2 7v10M5 5v14M10 4h10q2 0 2 2v12q0 2-2 2H10q-2 0-2-2V6q0-2 2-2Z",
    refresh:"M21 4v6h-6M3 20v-6h6m11.8-4A9 9 0 0 0 4 8m-.8 6A9 9 0 0 0 20 16",
    activity:"M2 12h5l3-8 4 16 3-8h5",
    all: "M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM3 16l5-5 4 4 3-3 6 6M16 8a1 1 0 1 0 0 .01",
    junk: "M10 4l2.4 6.6L19 13l-6.6 2.4L10 22l-2.4-6.6L1 13l6.6-2.4L10 4Zm9-2v6m-3-3h6",
    dup: "M10 8h9a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2ZM4 16a2 2 0 0 1-1-2V5a2 2 0 0 1 2-2h9a2 2 0 0 1 2 1",
    screenshot: "M8 2h8a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2ZM10 5h4m-3 14h2",
    low: "M12 3a9 9 0 1 0 9 9 8 8 0 0 1-9-9Zm6 0v5m-2.5-2.5h5",
    heavy: "M5 5h9a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Zm11 5 5-3v10l-5-3",
    document: "M13 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9l-6-6Zm0 0v6h6M9 13h6m-6 4h5",
    chosen: "M21 12a9 9 0 1 1-9-9 9 9 0 0 1 9 9ZM8 12l3 3 5-6",
    calendar: "M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Zm2-3v6m10-6v6M3 11h18m-13 4h2m4 0h2",
    zoom: "M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5 6 6M7 10h6m-3-3v6",
    search: "M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5 6 6",
    chart: "M4 4v16h16M9 16v-5m5 5V4m5 12V8",
    tune: "M4 7h3m4 0h9M4 17h9m4 0h3M11 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm6 10a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z",
    shield: "M12 2 4 6v5c0 5 4 9 8 11 4-2 8-6 8-11V6l-8-4Zm-3 10 2 2 4-5",
    storage: "M4 7c0-5 16-5 16 0S4 12 4 7Zm0 0v10c0 5 16 5 16 0V7M4 12c0 5 16 5 16 0",
    back: "M20 12H4m7-7-7 7 7 7",
    arrow: "m9 5 7 7-7 7",
    x: "M6 6l12 12M18 6 6 18",
    review: "M4 5h7M4 10h5M4 15h3M11 16l3 3 7-9",
    sort:"M4 6h11M4 12h8M4 18h5M18 5v14m-4-4 4 4 4-4",
    pickAll:"M8 3h8a5 5 0 0 1 5 5v8a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5V8a5 5 0 0 1 5-5ZM7 12l3 3 7-7",
    cards:"M5 6l-3 1 3 13 4-1M19 6l3 1-3 13-4-1M7 3h10v14H7zM10 10h4m-2-2 2 2-2 2",
    minus:"M5 12h14",plus:"M5 12h14M12 5v14",
    clear:"M4 9l7-7 10 10-7 7H9l-7-7 2-3ZM6 7l10 10m-6 4h11",
    face:"M22 12A10 10 0 1 1 2 12a10 10 0 0 1 20 0ZM8 10v1m8-1v1m-8 3q4 5 8 0",
    grid: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  };
  function icon(name) {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg"), path = document.createElementNS(ns, "path");
    const attrs = { viewBox: "0 0 24 24", width: "20", height: "20", fill: "none", stroke: "currentColor",
      "stroke-width": "1.8", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true", class: "sf-icon" };
    for (const [key, val] of Object.entries(attrs)) svg.setAttribute(key, val);
    path.setAttribute("d", paths[name]);
    svg.append(path);
    return svg;
  }
  const brand = onHome => h(account && hasChromeStorage ? "button" : "div",
    account && hasChromeStorage ? {class:"sf-brand",type:"button",title:"Ir al panel principal",
      "aria-label":"Swipe Fotos · Ir al panel principal",onclick:()=>{if(current())onHome();}} : {class:"sf-brand"},
    h("span", {}, icon("all")), "Swipe Fotos");
  const iconBtn = (name, label, fn, cls = "") => btn([icon(name), label], fn, cls);
  const headerWithHome = (onHome,onBack,...actions) => h("div", { class: "sf-header" },
    h("div",{class:"sf-actions"},h("button",{type:"button",class:"sf-btn sf-back","aria-label":"Atrás",title:"Atrás",onclick:onBack},icon("back")),brand(onHome)),
    actions.length?h("div", { class: "sf-actions" }, ...actions):null);
  const headerBar = (...actions) => headerWithHome(()=>showCenter(),closeOverlay,...actions);

  function openOverlay() {
    closeOverlay();
    root = h("div", { class: "sf-root", tabindex: "-1", role: "dialog", "aria-modal": "true", "aria-label": "Swipe Fotos" });
    document.body.append(root);
    root.focus();
  }
  let pruneBin=null;
  function closeOverlay() {
    pruneBin=null;
    closeShare?.(false);
    if (stopSelection) stopSelection();
    if (stopMonthly) stopMonthly();
    if (closeDigUp) { closeDigUp(); closeDigUp = null; }
    if (root) { root.querySelectorAll("video").forEach((v) => v.pause()); root.remove(); }
    root = null;
    subset = sw = null;
    mode = null;
  }
  const panel = (...kids) => { const p = h("div", { class: "sf-panel" }, ...kids); root.append(p); return p; };
  const page = (...kids) => { const p = h("div", { class: "sf-summary" }, ...kids); root.append(p); return p; };

  // Progress panels share a determinate ring. A scanner without a known
  // denominator shows an activity indicator instead of a made-up percentage.
  function activityPanel(title,status,progress,control,detail){
    const face=h("b",{},progress?"0 %":icon("search"));
    const dial=h("div",{class:"sf-dial"+(progress?"":" sf-indeterminate"),"aria-hidden":"true"},face);
    if(progress){
      progress.classList.add("sf-native-progress");
      progress.setAttribute("aria-label","Progreso");
      const update=()=>{
        const pct=Math.max(0,Math.min(100,progress.value/progress.max*100));
        dial.style.setProperty("--turn",pct+"%");
        face.textContent=(pct<100?Math.floor(pct):100)+" %";
      };
      new MutationObserver(update).observe(progress,{attributes:true,attributeFilter:["value","max"]});
      update();
    }
    const p=panel(h("div",{class:"sf-brand"},h("span",{},icon("all")),"Swipe Fotos"),dial,title,
      status,progress,detail,h("div",{class:"sf-task-foot"},control));
    p.classList.add("sf-task");
  }

  // Bloquea atajos de Google Fotos mientras la revisión está abierta.
  window.addEventListener("keydown", (e) => {
    if (!root) return;
    const dialog=root.querySelector("dialog.st-advice[open],dialog.sd-warning[open]");
    if(dialog){
      e.stopImmediatePropagation();
      if(e.key==="Escape"){e.preventDefault();dialog.close();}
      return;
    }
    if(["center","digup"].includes(mode)&&typeof SwipeFlow!=="undefined"&&SwipeFlow.quickLook(root,e,h,sizedUrl)){
      e.stopImmediatePropagation();return;
    }
    if (closeShare) {
      e.stopImmediatePropagation();
      if(e.key==="Escape"){e.preventDefault();closeShare();}
      return;
    }
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test((e.target && e.target.tagName) || "");
    if (e.key === "Escape" && stopMonthly) { e.stopImmediatePropagation(); e.preventDefault(); stopMonthly(); return; }
    // The capture listener prevents Google Photos shortcuts and also runs
    // before the panel's input handlers. Forward only the panel's search Enter.
    if(mode==="center"&&e.key==="Enter"&&e.target.type==="search"&&
       root.contains(e.target)&&typeof e.target.onkeydown==="function"){
      e.stopImmediatePropagation();
      if(e.isComposing)return;
      e.preventDefault();
      if(!e.repeat)e.target.onkeydown(e);
      return;
    }
    if(mode==="digup"&&e.key==="Enter"&&e.target.closest?.(".sf-conditions")&&e.target.type==="text"){
      e.stopImmediatePropagation();e.preventDefault();root.querySelector(".sf-conditions .sf-primary")?.click();return;
    }
    if (typing && e.key === "Enter" && (mode === "digup" || mode === "overview" || mode === "center") && e.target.type === "text") {
      e.stopImmediatePropagation(); e.preventDefault();
      e.target.closest(".sf-row")?.querySelector("button")?.click();
      return;
    }
    e.stopPropagation();
    e.stopImmediatePropagation();
    if (e.key === "Escape" && stopSelection) { e.preventDefault(); stopSelection(); return; }
    if (typing && e.key !== "Escape") return;
    if(e.key==="Escape"&&(mode==="digup"||mode==="center")){
      const viewOptions=root.querySelector(".st-modes [aria-expanded=true]");
      if(viewOptions){e.preventDefault();viewOptions.click();viewOptions.focus();return;}
      const reset=root.querySelector(".sf-clear-selection:not([hidden])");
      if(reset){e.preventDefault();reset.click();return;}
      const exit=root.querySelector(".sc-close");
      if(exit){e.preventDefault();exit.click();return;}
    }
    if (e.key === "Escape" && subset) { e.preventDefault(); return backFromSwipe(); }
    if (e.key === "Escape" && mode !== "swipe") { closeOverlay(); return; }
    if (mode === "swipe") onSwipeKey(e);
  }, true);
  ["keyup", "keypress"].forEach((t) =>
    window.addEventListener(t, (e) => { if (root) { e.stopPropagation(); e.stopImmediatePropagation(); } }, true));

  // =====================================================================
  // Botón flotante y panel de inicio
  // =====================================================================
  const launcher=h("div",{class:"sf-dock"});
  const reviewLaunch=h("button",{class:"sf-launcher",title:"Swipe Fotos"},icon("all"),"Revisar");
  launcher.append(reviewLaunch);
  async function launchPanel() {
    if(root || !hasChromeStorage)return;
    await start();
    if(mode==="hub" && account && current())showCenter();
  }
  const onGrid = () => !/\/(?:trash(?:\/|$)|photo\/|people\/?$)/.test(location.pathname) && visibleTiles().length>0;
  const direct=h("button",{class:"sf-launcher sf-direct",title:"Deslizar las fotos de esta página",onclick:async()=>{
    if(root||!onGrid())return;
    await start();
    if(mode==="hub"&&current()&&onGrid())collect(true,"swipe");
  }},"Swipe");
  if(hasChromeStorage)launcher.append(direct,h("button",{class:"sf-launcher sf-direct",onclick:launchPanel},icon("grid"),"Panel"));
  reviewLaunch.addEventListener("click", () => start());
  setInterval(() => {
    if(!extensionAlive()){
      launcher.remove();
      if(root)saveWarning();
      return;
    }
    const show = !root && !watchingQueue && (visibleTiles().length > 0 || (hasChromeStorage && identity()));
    if(show)direct.hidden=!onGrid();
    if (show && !launcher.isConnected) document.body.append(launcher);
    if (!show && launcher.isConnected) launcher.remove();
  }, 1000);

  // Después de "Revisar por fecha" la página se recarga; arrancamos solos.
  (async () => {
    let flag = null;
    try { flag = sessionStorage.getItem("swipefotos:autostart"); sessionStorage.removeItem("swipefotos:autostart"); } catch {}
    if (!flag) return;
    for (let i = 0; i < 30 && !visibleTiles().length; i++) await sleep(1000);
    if (visibleTiles().length) start(true, flag);
    else { openOverlay(); panel(h("h2", {}, "Sin resultados"), h("p", {}, "Google Fotos no mostró fotos para esa fecha."), btn("Cerrar", closeOverlay)); }
  })();

  async function start(auto, requestedMonth) {
    if (mode === "mark" || mode === "unmark") return;
    if (pendingWrite) await pendingWrite;
    await selectAccount();
    if (requestedMonth && requestedMonth !== "1" && MONTHS.includes(requestedMonth.split(" ")[0])) {
      sessionKey = storageKey("search:" + requestedMonth);
    }
    await Promise.all([loadSettings(), loadGlobal()]);
    await loadProtected();
    await loadState();
    const legacy = account && S ? await store.get("swipefotos:global") : null;
    const recoverable = legacy?.d ? S.items.filter(it => !dec(it.id) && ["keep", "del", "arch"].includes(legacy.d[it.id])) : [];
    openOverlay();
    mode = "hub";
    if (/\/trash(?:\/|$)/.test(location.pathname)) {
      panel(headerBar(), h("h2", {}, "Papelera de Google Fotos"),
        h("p", {}, "Vuelve a la biblioteca para iniciar una revisión."),
        btn("Abrir biblioteca",()=>location.assign(accountPath()+"/"),"sf-primary"),
        account && hasChromeStorage ? btn("Centro de limpieza", showCenter) : null);
      return;
    }
    if (auto && !S) return collect(false);
    const view = root;
    const tools = account && hasChromeStorage;
    const lib = tools ? await SwipeLibrary.overview(scope) : null;
    if (root !== view) return;
    const saved = !!S?.items.length;
    const done = saved ? S.items.length - undecided().length : 0;
    const review = saved ? () => done === S.items.length ? showSummary() : analyzePhase() : () => collect(false);
    const info = saved ? done.toLocaleString("es-CO") + " de " + S.items.length.toLocaleString("es-CO") + " revisadas" :
      "Decide cuáles conservar, archivar o eliminar.";
    const actions = h("div", { class: "sf-shortcuts" });
    const shortcut = (glyph, label, fn) => actions.append(iconBtn(glyph, label, fn, "sf-quiet"));
    if(tools&&onGrid()){
      shortcut("people","Guardar como filtro",saveFilterGroup);
      if(SwipeGroups.path(location.pathname)){
        const sample=[...new Set(visibleTiles().map(photoId).filter(Boolean))];
        const groups=await SwipeGroups.list(scope);
        if(root!==view||!current())return;
        for(const [key,g] of groups){
          if(!g.source&&SwipeGroups.overlaps(sample,g.ids))
            shortcut("people","Vincular "+g.name,()=>readFilterGroup(g.name,key));
        }
      }
    }
    if (tools) shortcut("bin","Papelera local",()=>showCenter(null,"bin"));
    if (tools) shortcut("storage", "Sincronizar Google Fotos", syncOptions);
    if (account && aiAvailable()) shortcut("search", "Buscar con DigUp", showDigUp);
    shortcut("calendar", "Revisar por fecha", showDatePicker);
    shortcut("chart", "Estadísticas", showStats);
    shortcut("shield", "Selección y respaldo", showSafety);
    const home = panel(
      headerBar(iconBtn("tune", "Ajustes", showSettings, "sf-quiet")),
      h("section", { class: "sf-hero" },
        h("div", { class: "sf-kicker" }, "Búsqueda actual"),
        h("h2", {}, S?.label || searchLabel()), h("p", {}, info),
        saved ? h("progress", { max: S.items.length, value: String(done), "aria-label": "Revisión" }) : null,
        h("div", { class: "sf-row" },
          iconBtn("review", saved ? "Continuar" : "Revisar estos resultados", review, "sf-primary"),
          tools && onGrid() ? btn("Swipe directo",()=>collect(true,"swipe"),"sf-ai") : null,
          tools && onGrid() ? btn("Duplicados de esta página",()=>collect(true,"compare")) : null,
          done && done < S.items.length ? btn("Ver resumen", showSummary) : null,
          saved ? btn("Por peso", showBySize) : null)),
      tools ? h("button", { class: "sf-library-link", onclick: showCenter },
        h("span", { class: "sc-glyph" }, icon("grid")),
        h("span", {}, h("b", {}, "Centro de limpieza"),
          h("small", {}, lib.count ? lib.count.toLocaleString("es-CO") + " elementos en el índice de Chrome" : "Empieza por indexar un mes de Google Fotos."),
          lib.pending ? h("small", {}, "Recorrido pausado · " + lib.pending + " meses por completar") : null),
        icon("arrow")) : null,
      !account ? h("p", { class: "sf-warn" }, "No se pudo identificar tu cuenta. Esta revisión solo estará disponible en esta página. Recarga cuando veas el menú de Google.") : null,
      actions,
      h("div", { class: "sf-memory" }, icon("storage"),
        account ? Object.keys(G.d).length.toLocaleString("es-CO") + " decisiones guardadas en este perfil" : "Revisión temporal"));
    home.classList.add("sf-home");
    if (saved) {
      const extra = h("details", { class: "sf-extra" }, h("summary", {}, "Opciones de esta búsqueda"),
        h("div", { class: "sf-row" },
          btn("Volver a leer resultados", () => collect(true)),
          btn("Empezar de cero", resetSession, "sf-danger-outline")));
      home.append(extra);
    }
    if (recoverable.length) home.append(btn("Recuperar decisiones anteriores (" + recoverable.length + ")", async () => {
      if (!sameAccount() || !confirm("¿Recuperar las decisiones de la versión anterior que coinciden con esta búsqueda? Podrás revisarlas en el resumen.")) return;
      for (const it of recoverable) {
        setDec(it.id, legacy.d[it.id], legacy.why?.[it.id]);
        G.t[it.id] = legacy.t?.[it.id] || Date.now();
        S.history.push(it.id);
      }
      await Promise.all([saveGlobal(), saveState()]);
      showSummary();
    }));
  }


  async function resetSession() {
    if (!confirm("¿Olvidar las decisiones de estas fotos en todas las búsquedas de esta cuenta? Tus fotos se conservan.")) return;
    if (S) for (const it of S.items) clearDec(it.id);
    saveGlobal();
    await store.remove(keyFor());
    S = null;
    collect(false);
  }

  // =====================================================================
  // Fase 1: leer todos los resultados
  // =====================================================================
  async function scanGrid(active, update, strict = false, streaming = null, {idsOnly = false} = {}) {
    const items = [], seen = new Set(), missing = new Map(), scroller = getScroller();
    function harvest() {
      const tiles=visibleTiles();
      let waiting=tiles.length===0;
      for (const a of tiles) {
        const id = photoId(a);
        if (!id || seen.has(id)) continue;
        // Los filtros usan el enlace estable, incluso cuando la miniatura no se carga.
        if (idsOnly) { seen.add(id); items.push({id}); continue; }
        if (streaming && items.length>=streaming.limit) break;
        const thumb = streaming?.trash ? null : thumbUrl(a);
        if (!thumb && !streaming?.trash) {
          missing.set(id,{id,thumb:null,date:tileDate(a),video:isVideo(a),groupedTile:pendingLabel(a)?undefined:!singleAsset(a)});
          const r=a.getBoundingClientRect();
          if(r.top<innerHeight && r.bottom>0)waiting=true;
          continue;
        }
        missing.delete(id);
        seen.add(id);
        const row={id,thumb,video:isVideo(a),date:tileDate(a),groupedTile:pendingLabel(a)?undefined:!singleAsset(a),idx:items.length};
        if(streaming&&!streaming.trash){
          const rect=a.getBoundingClientRect();
          const top=scroller===document.scrollingElement?0:scroller.getBoundingClientRect().top;
          row.position={time:Date.now(),width:scroller.clientWidth,extent:scroller.scrollHeight,
            slot:location.pathname.match(/^(\/u\/\d+)/)?.[1]||"",y:scroller.scrollTop+rect.top-top+rect.height/2};
          row.favorite=/\b(?:favorit[ao]|favorite)\b/i.test(a.getAttribute("aria-label")||"");
        }
        items.push(row);
      }
      update(items.length+(streaming?missing.size:0));
      return waiting;
    }
    scrollTo(scroller, 0);
    await sleep(600);
    let stuck = 0, sent = 0;
    while (active()) {
      let waiting=harvest();
      for(let retry=0;(streaming || idsOnly) && active() && waiting && retry<(idsOnly?14:3);retry++){
        await sleep(220);
        waiting=harvest();
      }
      if (idsOnly && waiting && active()) throw Error("Google Fotos no cargó los enlaces. Vuelve a intentarlo.");
      if (streaming && (items.length - sent >= 24 || items.length>=streaming.limit)) {
        await streaming.flush(items.slice(sent)); sent=items.length;
        if (sent>=streaming.limit) break;
      }
      const before = scroller.scrollTop;
      scrollTo(scroller, before + scroller.clientHeight * 0.8);
      await sleep(450);
      if (scroller.scrollTop > before + 2) { stuck = 0; continue; }
      await sleep(700);
      if (!active()) break;
      harvest();
      if (++stuck >= 4) {
        if (strict && scroller.scrollTop + scroller.clientHeight + 3 < scroller.scrollHeight) throw Error(idsOnly ? "Google Fotos dejó de cargar los resultados. Vuelve a intentarlo." : "La cuadrícula dejó de avanzar. Reintenta este mes.");
        break;
      }
    }
    if (active() && streaming && sent < items.length) await streaming.flush(items.slice(sent));
    if (active()) scrollTo(scroller, 0);
    if (streaming && active() && missing.size) {
      const pending=[...missing.values()].slice(0,streaming.limit-items.length);
      for(let i=0;i<pending.length&&active();i+=250)await streaming.flush(pending.slice(i,i+250));
    }
    if (!streaming && strict && missing.size) throw Error("Faltan " + missing.size + " miniaturas. Reintenta este mes.");
    return items;
  }

  async function saveFilterGroup(){
    if(!account||!current()||!onGrid())return;
    const name=prompt("Elige un nombre para este grupo local de fotos. Por ejemplo, Luna o Cartagena. Se guardan solo los identificadores leídos en esta página.")?.trim();
    if(!name)return;
    readFilterGroup(name);
  }

  async function readFilterGroup(name,linkKey){
    if(!current()||!onGrid())return;
    openOverlay();mode="collect";
    const view=root,status=h("p",{role:"status"},"Leyendo esta página…");
    activityPanel(h("h2",{},"Guardar como filtro"),status,null,btn("Cancelar",closeOverlay));
    try{
      const active=()=>view===root&&current();
      const rows=await scanGrid(active,n=>{status.textContent=n+" elementos leídos";},true,null,{idsOnly:true});
      if(!active())return;
      if(!rows.length)throw Error("No hay fotos en esta página.");
      const saved=await tell("filterSave",{key:linkKey||storageKey("filterGroup:"+crypto.randomUUID()),link:!!linkKey,name,ids:rows.map(it=>it.id)});
      if(!saved)throw Error(linkKey?"El grupo no coincide con esta página. Se conservó tu filtro.":"No se pudo guardar el filtro local.");
      if(!active())return;
      view.replaceChildren();
      panel(h("h2",{},"Filtro guardado · "+saved.count+" elementos"),
        saved.auto?h("p",{},"Actualización automática activa · "+name):null,
        h("p",{},"En DigUp abre Filtros y exclusiones y elige Excluir o Incluir solo. Si ya tenías el buscador abierto, pulsa Actualizar grupos."),
        btn("Buscar con DigUp",showDigUp,"sf-primary"),btn("Cerrar",closeOverlay));
    }catch(e){
      if(root!==view)return;
      view.replaceChildren();
      panel(h("h2",{},"No se guardó el filtro"),h("p",{role:"alert"},e.message),
        btn("Reintentar",()=>readFilterGroup(name,linkKey),"sf-primary"),btn("Cerrar",closeOverlay));
    }
  }

  async function refreshFilter(ticket){
    const report=ids=>chrome.runtime.sendMessage({target:"library",action:"filterResult",
      scope:ticket.scope,key:ticket.key,run:ticket.run,ids});
    let ids=[];
    try{
      for(let n=0;n<50&&!identity();n++)await sleep(400);
      await selectAccount();
      const correct=()=>account&&scope===ticket.scope&&current()&&location.href==="https://photos.google.com"+ticket.source;
      if(!correct())return;
      openOverlay();mode="worker";
      document.title="Swipe Fotos · Actualizando filtro";
      const view=root,status=h("p",{role:"status"},"Leyendo el grupo…");
      activityPanel(h("h2",{},"Actualizando filtro"),status,null,btn("Cancelar",closeOverlay));
      const active=()=>view===root&&correct();
      for(let n=0;n<40&&active()&&!visibleTiles().length;n++)await sleep(400);
      if(!active()||!onGrid())return;
      const rows=await scanGrid(active,n=>{status.textContent=n+" elementos leídos";},true,null,{idsOnly:true});
      if(active())ids=rows.map(it=>it.id);
    }catch{ids=[];}
    finally{
      const ok=await report(ids).catch(()=>false);
      await chrome.runtime.sendMessage({target:"library",action:"finished",scope:ticket.scope,run:ticket.run}).catch(()=>{});
      if(root&&mode==="worker"){
        root.replaceChildren();
        panel(h("h2",{},ok?"Filtro actualizado":"Se conservó el filtro anterior"),btn("Cerrar",closeOverlay));
      }
    }
  }

  async function collect(keep, digup = false) {
    openOverlay();
    mode = "collect";
    const status = h("p", {}, "Leyendo resultados… 0 fotos");
    let stop = false;
    panel(h("h2", {}, "Leyendo la búsqueda"), status,
      h("p", { class: "sf-muted" }, "La página se desplaza sola hacia abajo para cargar todas las fotos. Con miles de fotos puede tardar unos minutos."),
      btn("Detener y revisar las que llevo", () => (stop = true)));
    root.classList.add("sf-see-through");

    const view = root;
    const prev = keep && S ? S : null;
    const items = await scanGrid(() => !stop && root === view && current(), n => {
      status.textContent = "Leyendo resultados… " + n + " fotos";
    });
    if (root !== view) return;
    if (!current()) return closeOverlay();
    const seen = new Set(items.map(it => it.id));
    root.classList.remove("sf-see-through");

    if (!items.length) {
      root.replaceChildren();
      panel(h("h2", {}, "No encontré fotos"),
        h("p", {}, "No pude leer fotos en esta página. Puede que Google Fotos haya cambiado su diseño."), btn("Cerrar", closeOverlay));
      return;
    }
    const label = searchLabel();
    S = {
      label, items,
      history: prev ? prev.history.filter((id) => seen.has(id)) : [],
      prior: items.filter((it) => G.d[it.id]).length - (prev ? prev.history.filter((id) => seen.has(id)).length : 0),
      lastMarked: prev ? prev.lastMarked : null,
      createdAt: prev ? prev.createdAt : Date.now(),
    };
    indexS();
    G.searches[searchKey()] = { label, n: items.length, at: Date.now() };
    saveGlobal();
    await saveState();
    if (root !== view) return;
    if (digup==="swipe") return showSwipe();
    if (digup==="compare") return showCenter(new Set(items.map(i=>i.id)));
    if (digup) showDigUp(); else analyzePhase();
  }

  // =====================================================================
  // Fase 1b: análisis con IA
  // =====================================================================
  async function analyzePhase() {
    if (!aiAvailable()) return showSwipe();
    openOverlay();
    mode = "analyze";
    const status = h("p", {}, "Preparando la IA…");
    const bar = h("div", { class: "sf-bar-fill" });
    const view = root;
    let skip = false;
    panel(h("h2", {}, "Analizando con IA"), status, h("div", { class: "sf-bar" }, bar),
      h("p", { class: "sf-muted" }, "La primera vez se descarga el modelo (unos 150 MB" + (SET.gpu ? ", más 176 MB para la GPU" : "") + "). Después queda guardado en Chrome. Tus fotos no salen de tu computador."),
      h("div", { class: "sf-row" }, btn("Saltar la IA", () => (skip = true))));
    try {
      // 1) resultados guardados: los de esta búsqueda y los de tus decisiones anteriores (para aprender)
      const recent = Object.keys(G.d).sort((a, b) => (G.t[b] || 0) - (G.t[a] || 0)).slice(0, 1500);
      const want = [...new Set([...S.items.map((it) => it.id), ...recent])].filter((id) => !AI.res.has(id));
      for (let i = 0; i < want.length && !skip && view === root; i += 300) {
        const r = await aiCall({ type: "cached", ids: want.slice(i, i + 300) });
        if (root !== view) return;
        if (r && r.ok) for (const x of r.results) AI.res.set(x.id, x);
      }
      // 2) cargar el modelo (mostrando la descarga)
      if (view !== root) return;
      if (!skip) {
        let initDone = false;
        const initP = aiCall({ type: "init", gpu: SET.gpu }).then((r) => {
          initDone = true;
          if (!r || !r.ok) throw new Error((r && r.error) || "no se pudo cargar la IA");
          AI.device = r.device;
        });
        while (!initDone && !skip && view === root) {
          const st = await aiCall({ type: "status" }).catch(() => null);
          const pr = st && st.progress;
          status.textContent = pr && pr.total ? `Descargando modelo… ${Math.round(pr.loaded / 1e6)} de ${Math.round(pr.total / 1e6)} MB` : "Cargando el modelo…";
          if (pr && pr.total) bar.style.width = (100 * pr.loaded) / pr.total + "%";
          await Promise.race([initP, sleep(800)]);
        }
        if (view !== root) { initP.catch(() => {}); return; }
        if (!skip) { await initP; await ensurePrompts(); }
      }
      // 3) analizar las que faltan, de a 8
      const todo = S.items.filter((it) => !AI.res.has(it.id));
      const t0 = Date.now();
      for (let i = 0; i < todo.length && !skip && view === root; i += 8) {
        const batch = todo.slice(i, i + 8);
        const images = (await Promise.all(batch.map(async (it) => {
          try { return { id: it.id, dataUrl: await thumbDataUrl(it.thumb) }; } catch { return null; }
        }))).filter(Boolean);
        if (root !== view) return;
        if (images.length) {
          const r = await aiCall({ type: "analyze", images });
          if (root !== view) return;
          if (!r || !r.ok) throw new Error((r && r.error) || "error de la IA");
          for (const x of r.results) if (!x.error) AI.res.set(x.id, x);
        }
        const done = Math.min(i + 8, todo.length);
        const secs = ((Date.now() - t0) / done) * (todo.length - done) / 1000;
        status.textContent = `Analizando fotos… ${done} de ${todo.length}` + (done > 8 ? ` · faltan ~${Math.ceil(secs)} s` : "") + (AI.device === "webgpu" ? " · usando GPU" : "");
        bar.style.width = (100 * done) / todo.length + "%";
      }
    } catch (e) {
      if (view !== root) return;
      root.replaceChildren();
      panel(h("h2", {}, "La IA no pudo arrancar"), h("p", { class: "sf-warn" }, String(e.message || e)),
        h("p", {}, "Puedes seguir revisando sin IA."), btn("Revisar sin IA", showSwipe, "sf-primary"));
      return;
    }
    if (view !== root) return;
    zs.clear();
    if (AI.prompts) for (const it of S.items) { const z = zsOf(it.id); if (z && !G.cat[it.id]) G.cat[it.id] = z.label; }
    retrain();
    reorderQueue();
    await saveState();
    if (!undecided().length) return showSummary(); // todo decidido (p. ej. en otras búsquedas)
    if (skip || !AI.prompts || !AI.res.size) return showSwipe();
    showAiOverview();
  }

  function showDigUp(initialQuery = "", fromCenter = false,initialExclude="") {
    if (!account || !sameAccount() || sessionUrl !== location.href) return start();
    openOverlay();
    mode = "digup";
    const view = root;
    const quit=h("button",{type:"button",title:"Cerrar","aria-label":"Cerrar",class:"sf-btn sc-close",onclick:closeOverlay},icon("x"));
    closeDigUp = SwipeDigUp.open({
      info:G.info,reasons:G.why,
      h, btn, icon, page, scope, accountPath: accountPath(), initialQuery, initialExclude, measure: fetchSize,
      valid: () => view === root && sameAccount() && sessionUrl === location.href,
      items: digItems(S?.items || []),
      collect: () => collect(false, true),
      back: fromCenter ? showCenter : () => start(),
      canSelect:id=>!locked.has(id)&&!G.m[id]&&dec(id)!=="del",
      sendLocal:(items,origin,live)=>saveDecisions(view,new Map(items.map(it=>[it.id,"del"])),items,false,origin,live),
      similar:(it,text,context)=>showCenter(null,{reference:it,context,returnTo:()=>showDigUp(text,fromCenter)}),
      decision:dec, openBin:()=>showCenter(null,"bin"), headerBar:(goBack,...actions)=>headerWithHome(()=>showCenter(),goBack,...actions,quit), review:reviewSubset, returnToGrid:backFromSwipe,
    });
  }

  function showAiOverview() {
    openOverlay();
    mode = "overview";
    const und = undecided();
    const counts = {};
    for (const it of und) { const p = pOf(it.id); if (p) counts[p.label] = (counts[p.label] || 0) + 1; }
    const sd = sugDel(), sa = sugArch(), groups = dupGroups(), lq = lowQuality();
    const extra = groups.reduce((s2, g) => s2 + g.length - 1, 0);
    const any = sd.length || sa.length || groups.length || lq.length;
    const q = h("input", { class: "sf-input", type: "text", placeholder: "Ej.: personas, de noche, mi carro rojo, playa…" });
    const go = () => q.value.trim() && showTextSearch(q.value.trim());
    page(
      h("h2", {}, "Sugerencias de la IA"),
      h("p", {}, `De ${und.length} fotos por revisar` + (S.prior > 0 ? ` (${S.prior} ya las habías decidido en otras búsquedas)` : "") + ":"),
      h("ul", { class: "sf-list" }, Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([k, v]) => h("li", {}, `${k}: ${v}`))),
      AI.mDel ? h("p", { class: "sf-muted" }, `Ya aprendió de ${AI.n} decisiones tuyas` + (AI.acc != null ? ` (acierta ~${Math.round(AI.acc * 100)} % en una prueba).` : ".")) : null,
      h("ul", { class: "sf-list" },
        h("li", {}, sd.length ? `Parecen basura: ${sd.length}` : "No hay fotos claramente basura."),
        sa.length ? h("li", {}, `Para archivar: ${sa.length}`) : null,
        h("li", {}, groups.length ? `Repetidas o casi iguales: ${groups.length} grupos (sobran ${extra})` : "No encontró fotos repetidas."),
        h("li", {}, lq.length ? `Borrosas o muy oscuras: ${lq.length}` : "No encontró fotos borrosas ni oscuras.")),
      h("div", { class: "sf-row" },
        sd.length ? btn(`Basura (${sd.length})`, () => showChoiceGrid({ items: sd, init: "del", title: "La IA sugiere eliminar" }), "sf-primary") : null,
        sa.length ? btn(`Archivar (${sa.length})`, () => showChoiceGrid({ items: sa, init: "arch", title: "La IA sugiere archivar" }), "sf-arch") : null,
        groups.length ? btn(`Repetidas (${extra})`, showDuplicates, "sf-ai") : null,
        lq.length ? btn(`Borrosas u oscuras (${lq.length})`, () => showChoiceGrid({
          items: lq, init: "del", why: "quality", title: "Borrosas o muy oscuras",
          tag: (it) => { const r = AI.res.get(it.id); return [isBlurry(r) ? "Borrosa" : "", isDark(r) ? "Oscura" : ""].filter(Boolean).join(" · "); },
        }), "sf-ai") : null,
        btn("Por peso", showBySize),
        account && aiAvailable() ? btn("Buscar con DigUp", showDigUp, "sf-ai") : null,
        btn("Ir al swipe una por una", showSwipe, any ? "" : "sf-primary")),
      h("h3", {}, "Buscar con palabras dentro de estos resultados"),
      h("div", { class: "sf-row" }, q, btn("Buscar", go)),
      h("p", { class: "sf-muted" }, "La IA entiende mejor el inglés (people, night, red car…), pero también prueba en español."));
  }

  // ---------- Búsqueda con palabras ----------
  async function showTextSearch(text) {
    openOverlay();
    mode = "search";
    panel(h("h2", {}, `Buscando “${text}”…`));
    let emb;
    try {
      const r = await aiCall({ type: "embedText", texts: [text] });
      if (!r || !r.ok) throw new Error((r && r.error) || "error");
      emb = r.embs[0];
    } catch (e) {
      root.replaceChildren();
      panel(h("h2", {}, "No se pudo buscar"), h("p", { class: "sf-warn" }, String(e.message || e)), btn("Volver", showAiOverview));
      return;
    }
    const scored = undecided().filter((it) => AI.res.has(it.id)).map((it) => ({ it, s: dot(emb, AI.res.get(it.id).emb) })).sort((a, b) => b.s - a.s);
    const top = scored.length ? scored[0].s : 0;
    const hits = scored.filter((x) => x.s >= top - 0.06).slice(0, 80).map((x) => x.it);
    showChoiceGrid({
      items: hits, init: null, title: `Parecidas a “${text}”`,
      help: "Toca cada foto para elegir: 🗑 eliminar → ✓ conservar → 📦 archivar → sin decidir. O usa los botones para todas.",
      tag: (it) => `${Math.round(dot(emb, AI.res.get(it.id).emb) * 100)}`,
      extra: (state) => btn("Ver estas primero en el swipe", () => {
        const ids = new Set(hits.map((it) => it.id));
        const done = S.items.filter((it) => dec(it.id));
        const rest = undecided();
        S.items = done.concat(rest.filter((it) => ids.has(it.id)), rest.filter((it) => !ids.has(it.id)));
        saveState();
        showSwipe();
      }),
    });
  }

  // ---------- Cuadrícula de decisión (basura, archivo, borrosas, búsqueda) ----------
  const STATE_UI = { del: ["sf-st-del", "🗑"], keep: ["sf-st-keep", "✓"], arch: ["sf-st-arch", "📦"], null: ["sf-st-none", ""] };
  function showChoiceGrid({ items, init = "del", title, help, tag, why, extra, bytes }) {
    openOverlay();
    mode = "grid";
    const list = items.slice(0, 200);
    const state = new Map(list.map((it) => [it.id, init]));
    const cycle = init == null ? [null, "del", "keep", "arch"] : ["del", "keep", "arch"];
    const tagFn = tag || ((it) => { const p = pOf(it.id); return p ? `${p.label} ${Math.round(Math.max(p.del, p.arch) * 100)}%` : ""; });
    const head = h("h2", {});
    const confirmBtn = h("button", { class: "sf-btn sf-primary" });
    const cells = [];
    const paint = (cell, id) => {
      const [cls, icon] = STATE_UI[state.get(id)];
      cell.className = "sf-cell " + cls;
      cell.querySelector(".sf-state").textContent = icon;
    };
    const upd = () => {
      const c = { del: 0, keep: 0, arch: 0 };
      for (const v of state.values()) if (v) c[v]++;
      head.textContent = `${title}: ${list.length} fotos` + (items.length > list.length ? ` (primeras ${list.length} de ${items.length})` : "");
      let freed = 0;
      if (bytes) for (const [id, v] of state) if (v === "del") freed += bytes(id) || 0;
      confirmBtn.textContent = `Confirmar: 🗑 ${c.del} · ✓ ${c.keep} · 📦 ${c.arch}` + (bytes && freed ? ` · liberas ~${fmtSize(freed)}` : "");
    };
    const grid = h("div", { class: "sf-grid" });
    for (const it of list) {
      const cell = h("div", { class: "sf-cell", title: "Clic para cambiar" },
        h("img", { src: sizedUrl(it.thumb, "w300-h300-c"), alt: "", loading: "lazy" }),
        h("span", { class: "sf-tag" }, tagFn(it)),
        h("span", { class: "sf-state" }));
      cell.onclick = () => {
        const i = cycle.indexOf(state.get(it.id));
        state.set(it.id, cycle[(i + 1) % cycle.length]);
        paint(cell, it.id); upd();
      };
      paint(cell, it.id);
      cells.push([cell, it.id]);
      grid.append(cell);
    }
    const setAll = (v) => { for (const [cell, id] of cells) { state.set(id, v); paint(cell, id); } upd(); };
    confirmBtn.onclick = async () => {
      if(!await allowDiscard(discardIds(state)))return;
      for (const [id, v] of state) if (v) { setDec(id, v, why); S.history.push(id); }
      await afterGrid();
    };
    page(head,
      h("p", { class: "sf-muted" }, help || "Toca una foto para cambiarla: 🗑 eliminar → ✓ conservar → 📦 archivar. Al confirmar solo se guardan tus decisiones; nada se borra todavía."),
      h("div", { class: "sf-row" }, confirmBtn,
        btn("Todas 🗑", () => setAll("del")), btn("Todas ✓", () => setAll("keep")), btn("Todas 📦", () => setAll("arch")),
        extra ? extra(state) : null,
        btn("Volver", () => (AI.res.size ? showAiOverview() : showSwipe()))),
      grid);
    upd();
  }

  // ---------- Repetidas: grupos de fotos casi iguales ----------
  function showDuplicates() {
    openOverlay();
    mode = "dups";
    const all = dupGroups();
    const groups = all.slice(0, 60);
    const choice = new Map();
    groups.forEach((g) => g.forEach((it, i) => choice.set(it.id, i === 0 ? "keep" : "del")));
    const confirmBtn = h("button", { class: "sf-btn sf-primary" });
    const upd = () => {
      const d = [...choice.values()].filter((v) => v === "del").length;
      confirmBtn.textContent = `Confirmar: 🗑 ${d} eliminar · ✓ ${choice.size - d} conservar`;
    };
    const rows = groups.map(g => h("div", { class: "sf-dup" },
      h("div", { class: "sf-dup-row" }, g.map((it, i) => {
        const r = AI.res.get(it.id);
        const cell = h("div", { class: "sf-cell", title: "Clic para cambiar" },
          h("img", { src: sizedUrl(it.thumb, "w300-h300-c"), alt: "", loading: "lazy" }),
          h("span", { class: "sf-tag" }, (i === 0 ? "★ Más nítida" : "Copia") + (isBlurry(r) ? " · borrosa" : "") + (it.date ? " · " + it.date : "")),
          h("span", { class: "sf-state" }));
        const paint = () => {
          const [cls, icon] = STATE_UI[choice.get(it.id)];
          cell.className = "sf-cell " + cls;
          cell.querySelector(".sf-state").textContent = icon;
        };
        cell.onclick = () => { choice.set(it.id, choice.get(it.id) === "keep" ? "del" : "keep"); paint(); upd(); };
        paint();
        return cell;
      }))));
    confirmBtn.onclick = async () => {
      if(!await allowDiscard(discardIds(choice)))return;
      for (const [id, v] of choice) { setDec(id, v, "dup"); S.history.push(id); }
      await afterGrid();
    };
    page(h("h2", {}, `Fotos repetidas: ${groups.length} grupos` + (all.length > groups.length ? ` (primeros ${groups.length} de ${all.length})` : "")),
      h("div", { class: "sf-row" }, confirmBtn, btn("Volver", showAiOverview)),
      rows);
    upd();
  }

  // =====================================================================
  // Por peso: las fotos y videos que más espacio ocupan
  // =====================================================================
  function fmtSize(b) {
    if (!b) return "0 MB";
    if (b >= 1e9) return (b / 1e9).toFixed(1) + " GB";
    if (b >= 1e6) return (b / 1e6).toFixed(b >= 1e8 ? 0 : 1) + " MB";
    return Math.max(1, Math.round(b / 1e3)) + " KB";
  }
  // Pide a Google los encabezados del archivo y cancela la lectura del contenido.
  async function fetchSize(it, signal, alternate=false, stats=null) {
    const source=typeof SwipeLibrary==="undefined"?it.thumb:SwipeLibrary.mediaUrl(it.thumb);
    const url=sizedUrl(source,it.video?"dv":"d");
    if(!url){
      if(stats)stats.reason="Origen de miniatura no compatible";
      return null;
    }
    const urls=alternate?[sizedUrl(source,it.video?"m18":"s0")]:[url];
    for(const address of urls)for(const method of ["HEAD","GET"]){
      if(signal?.aborted)return null;
      const ctl=new AbortController();
      try{
        const r=await fetch(address,{credentials:"include",method,
          signal:AbortSignal.any([ctl.signal,AbortSignal.timeout(9000),...(signal?[signal]:[])])});
        const type=r.headers.get("content-type")||"";
        const len=Number(r.headers.get("content-length"));
        if(r.status!==200||len<=1||!Number.isSafeInteger(len)){
          if(stats)stats.reason=r.status===200?"Sin longitud de archivo":"Respuesta "+r.status+" de Google";
          continue;
        }
        if(stats)stats.reason="Tipo de archivo no compatible";
        if(it.video && !type.startsWith("video/")&&!(address===url&&type.startsWith("application/octet-stream")))continue;
        if(!it.video && !/^(image\/|application\/octet-stream)/.test(type))continue;
        return len;
      }catch(e){if(stats)stats.reason=e.name==="TimeoutError"?"Google tardó demasiado":"Consulta bloqueada por Google";}finally{ctl.abort();}
    }
    return null;
  }
  async function showBySize() {
    if (!S) return;
    openOverlay();
    mode = "size";
    const view = root;
    const todo = S.items.filter((it) => G.size[it.id] == null);
    const status = h("p", {}, todo.length ? `Midiendo el peso… 0 de ${todo.length}` : "");
    const bar = h("div", { class: "sf-bar-fill" });
    let stop = false;
    panel(h("h2", {}, "Midiendo el peso de cada foto"), status, h("div", { class: "sf-bar" }, bar),
      h("p", { class: "sf-muted" }, "Se consultan los encabezados de los archivos y se interrumpe la descarga al recibirlos. Se guarda para la próxima vez."),
      btn("Detener y ver las que llevo", () => (stop = true)));
    let done = 0, fails = 0;
    const queue = [...todo];
    const worker = async () => {
      while (queue.length && !stop && view === root) {
        const it = queue.shift();
        const b = await fetchSize(it);
        if (view !== root) return;
        if (b) G.size[it.id] = b; else fails++;
        done++;
        status.textContent = `Midiendo el peso… ${done} de ${todo.length}`;
        bar.style.width = (100 * done) / todo.length + "%";
      }
    };
    await Promise.all(Array.from({ length: 6 }, worker));
    if (view !== root) return;
    saveGlobal();
    const sized = S.items.filter((it) => G.size[it.id]);
    if (!sized.length) {
      root.replaceChildren();
      panel(h("h2", {}, "No pude medir el peso"),
        h("p", {}, "Google Fotos no informó el tamaño de los archivos. Puede que haya cambiado cómo entrega las fotos."),
        btn("Volver", () => start()));
      return;
    }
    const total = sized.reduce((a, it) => a + G.size[it.id], 0);
    const list = sized.filter((it) => !dec(it.id)).sort((a, b) => G.size[b.id] - G.size[a.id]);
    const vids = sized.filter((it) => it.video).reduce((a, it) => a + G.size[it.id], 0);
    showChoiceGrid({
      items: list, init: null, bytes: (id) => G.size[id],
      title: `Más pesadas primero (esta búsqueda ocupa ~${fmtSize(total)}${vids ? `, ${fmtSize(vids)} en videos` : ""})`,
      help: "Ordenadas de mayor a menor peso. Toca cada una: 🗑 eliminar → ✓ conservar → 📦 archivar → sin decidir. El botón de confirmar te dice cuánto espacio liberas." + (fails ? ` (${fails} no se pudieron medir.)` : ""),
      tag: (it) => fmtSize(G.size[it.id]) + (it.video ? " · ▶ Video" : ""),
      extra: () => btn("Swipe de las más pesadas primero", () => {
        const done2 = S.items.filter((it) => dec(it.id));
        const rest = undecided().sort((a, b) => (G.size[b.id] || 0) - (G.size[a.id] || 0));
        S.items = done2.concat(rest);
        saveState();
        showSwipe();
      }),
    });
  }

  // =====================================================================
  // Fase 2: swipe
  // =====================================================================
  let sw = null;
  const archiveHelp="Archivar oculta la foto de la vista principal. Sigue en búsquedas y álbumes y ocupa espacio.";
  // A search deck never replaces the Google Photos page session or its selection history.
  let subset = null;
  const deck = () => subset || S;
  function reviewSubset(rows,label,refresh,more=null,sessionClock=null){
    if(!current()||subset||!rows.length)return;
    const screen=root.querySelector(".sf-summary");
    const items=rows.filter(i=>i.preview||i.thumb).map(i=>({...i,thumb:i.preview || i.thumb}));
    if(!items.length)return;
    const groups=new Map();
    for(const g of SwipeLibrary.duplicates(items))for(const i of g)groups.set(i.id,g);
    subset={items,label,history:[],groups,prior:0,screen,refresh,more,sessionClock,mode,scroll:screen.scrollTop};
    showSwipe();
  }
  function deckScreen(){
    if(!subset)return openOverlay();
    root.querySelectorAll("video").forEach(v=>v.pause());
    root.classList.remove("sf-zoomed","sf-swipe");
    root.replaceChildren();
    root.focus();
  }
  function backFromSwipe(){
    if(!subset)return start();
    if(!current())return closeOverlay();
    const prev=subset;
    deckScreen();
    mode=prev.mode;
    subset=sw=null;
    root.append(prev.screen);
    prev.refresh();
    prev.screen.scrollTop=prev.scroll;
  }
  const nextUndecided = () => deck().items.findIndex((it) => !dec(it.id));

  let closeShare=null;
  async function shareCurrent(){
    if(mode!=="swipe"||sw.busy||closeShare||!current())return;
    const active=sw,it=deck().items[nextUndecided()];
    if(!it||active.item!==it)return;
    const ctrl=new AbortController(),wasPlaying=!active.video.paused;
    active.video.pause();
    const valid=()=>!ctrl.signal.aborted && active===sw && current() && deck().items[nextUndecided()]===it;
    const status=h("p",{role:"status",class:"sf-muted"},"Preparando una copia…");
    const options=h("div",{class:"sf-share-options"});
    const dialog=h("dialog",{class:"sf-share-sheet","aria-label":"Compartir archivo"},
      h("div",{class:"sf-share-title"},h("h2",{},it.video?"Compartir video":"Compartir foto"),
        iconBtn("x","Volver al swipe",()=>dismiss(),"sf-quiet")),
      h("div",{class:"sf-share-file"},h("img",{src:sizedUrl(it.thumb,"w240-h240"),alt:""}),
        h("div",{},h("strong",{},it.date||"Google Fotos"),status)),
      options,h("p",{class:"sf-muted"},"Para WhatsApp, elige la app en el menú del sistema o arrastra la descarga al chat. Tú eliges el destinatario y confirmas el envío."));
    const dismiss=(resume=true)=>{
      ctrl.abort();closeShare=null;
      dialog.close();dialog.remove();
      if(resume&&wasPlaying&&sw===active&&current())active.video.play().catch(()=>{});
    };
    closeShare=dismiss;
    dialog.addEventListener("cancel",e=>{e.preventDefault();dismiss();});
    root.append(dialog);dialog.showModal();
    try{
      const {file,png}=await SwipeMedia.prepareShare(it,sizedUrl,ctrl.signal);
      if(!valid())return ctrl.signal.aborted?undefined:dismiss(false);
      const payload={files:[file]};
      let native=false;
      try{native=!!navigator.share&&navigator.canShare?.(payload);}catch{}
      const label=file.name+" · "+fmtSize(file.size);
      status.textContent=label;
      const action=(name,title,task)=>iconBtn(name,title,async()=>{
        if(!valid())return ctrl.signal.aborted?undefined:dismiss(false);
        try{await task();}
        catch(e){status.textContent=e.name==="AbortError"?label:"No se pudo completar. Prueba otra opción.";}
      },options.childElementCount?"":"sf-primary");
      if(native)options.append(action("share","Compartir con…",()=>navigator.share(payload)));
      if(png&&navigator.clipboard?.write&&typeof ClipboardItem!=="undefined")
        options.append(action("dup","Copiar foto",async()=>{
          await navigator.clipboard.write([new ClipboardItem({"image/png":png()})]);
          status.textContent="Foto copiada. Pégala en el chat con ⌘V.";
        }));
      options.append(action("download","Descargar "+(it.video?"MP4":"JPG"),()=>{
        const url=URL.createObjectURL(file);
        const link=h("a",{href:url,download:file.name});
        dialog.append(link);link.click();link.remove();
        setTimeout(()=>URL.revokeObjectURL(url),30000);
      }));
    }catch(e){
      if(!valid())return;
      status.textContent="No se pudo preparar la copia (máx. 64 MB). Abre el original y descárgalo desde Google Fotos.";
      options.append(h("a",{class:"sf-btn sf-primary",href:accountPath()+"/photo/"+encodeURIComponent(it.id),target:"_blank",rel:"noopener noreferrer"},"Abrir original"));
    }
  }

  function showSwipe() {
    deckScreen();
    mode = "swipe";
    root.classList.add("sf-swipe");
    const img = h("img", { class: "sf-img", draggable: "false", alt: "" });
    const video = h("video", { class: "sf-img", muted: true, loop: true, playsinline: true, autoplay: true });
    video.muted = true;
    const stage = h("div", { class: "sf-stage" }, img, video);
    sw = {
      img, video, stage, zoom: false,
      counter: h("div", { class: "sf-counter" }), meta: h("div", { class: "sf-meta" }),
      bar: h("div", { class: "sf-bar-fill" }), hint: h("div", { class: "sf-hint" }),
      sugBtn: h("button", { class: "sf-btn sf-ai", onclick: () => showChoiceGrid({ items: sugDel(), init: "del", title: "La IA sugiere eliminar" }) }),
    };
    const action=(glyph,label,run,cls,key)=>{
      const b=iconBtn(glyph,label,run,"sf-tool "+cls);
      if(key)b.append(h("kbd",{"aria-hidden":"true"},key));
      return b;
    };
    sw.undo=action("undo","Deshacer",undo,"sf-tool-undo","Z");
    const arch=action("archive","Archivar",()=>decide("arch"),"sf-tool-archive","↓");
    arch.title=archiveHelp;
    root.append(
      h("div",{class:"sf-swipe-nav"},btn(subset?"← Volver a resultados":"← Volver",backFromSwipe,"sf-ai"),
        subset?.sessionClock?subset.sessionClock():h("strong",{},deck().label),h("div",{class:"sf-actions"},sw.sugBtn,
          !subset && AI.res.size && AI.prompts ? btn("Ver sugerencias", showAiOverview, "sf-ai") : null,
          iconBtn("review","Ver resumen",showSummary),iconBtn("x","Cerrar",closeOverlay,"sf-quiet"))),
      h("div", { class: "sf-top" }, sw.counter, h("div", { class: "sf-bar" }, sw.bar), sw.meta),
      stage, sw.hint,
      h("div", { class: "sf-controls",role:"group","aria-label":"Acciones de revisión" },
        action("bin","Papelera local",()=>decide("del"),"sf-tool-del","←"),
        sw.undo,arch,
        account && hasChromeStorage ? action("shield","Proteger",async()=>{
          const it=deck().items[nextUndecided()];
          if(!it || sw.busy) return;
          const active=sw;
          active.busy=true;
          try { await toggleLock(it.id,it); } finally { active.busy=false; }
          if(mode==="swipe"&&sw===active)renderCurrent();
        },"sf-tool-protect") : null,
        typeof SwipeMedia!=="undefined" ? action("share","Compartir",shareCurrent,"sf-tool-share") : null,
        action("check","Conservar",()=>decide("keep"),"sf-tool-keep","→")),
      h("div",{class:"sf-keys"},"Desliza para decidir · Confirma en Google Fotos",
        h("details",{},h("summary",{},"Atajos y ayuda"),h("div",{},archiveHelp,h("br"),
          "Espacio para ampliar · M para sonido · Z para deshacer · Esc para volver"))));
    enableDrag(stage);
    renderCurrent();
  }

  function renderCurrent() {
    const i = nextUndecided();
    if (i < 0) return showSummary();
    const it = deck().items[i];
    sw.item=it;
    sw.undo.disabled=!deck().history.length;
    const { img, video } = sw;
    img.style.transform = video.style.transform = "";
    img.style.opacity = video.style.opacity = "1";
    const size = sw.zoom ? "w2560-h2560" : "w1600-h1200";
    if (it.video) {
      img.src = sizedUrl(it.thumb, size);
      video.src = sizedUrl(it.thumb, "m18");
      video.style.display = "";
      img.style.display = "none";
      video.onerror = () => { video.style.display = "none"; img.style.display = ""; };
      video.play().catch(() => {});
    } else {
      video.pause(); video.removeAttribute("src"); video.style.display = "none";
      img.style.display = "";
      img.src = sizedUrl(it.thumb, size);
    }
    const total = deck().items.length, done = total - deck().items.filter(it=>!dec(it.id)).length;
    sw.counter.textContent = `${done + 1} / ${total}  ·  ${countIn("del")} para eliminar  ·  ${countIn("arch")} para archivar  ·  ${countIn("keep")} para conservar`;
    sw.meta.textContent = [it.video ? "▶ Video" : "", it.date, G.size[it.id] ? fmtSize(G.size[it.id]) : "", deck().prior > 0 ? `${deck().prior} ya revisadas en otras búsquedas` : ""].filter(Boolean).join("  ·  ");
    sw.bar.style.width = (100 * done) / total + "%";
    sw.hint.textContent = subset ? "" : aiHint(it);
    const ns = !subset && AI.res.size && AI.prompts ? sugDel().length : 0;
    sw.sugBtn.textContent = `Sugeridas (${ns})`;
    sw.sugBtn.style.display = ns >= 3 ? "" : "none";
    // Precarga las siguientes 3
    sw.preload = deck().items.slice(i + 1, i + 4).map((n) => { const p = new Image(); p.src = sizedUrl(n.thumb, size); return p; });
  }

  function confirmLastCopy(group,id){
    return new Promise(resolve=>{
      const heading=h("h3",{},"¿Eliminar la última copia?");
      const message=h("p",{},"Las demás ya están en la papelera local. Esta decisión tampoco modifica Google Fotos.");
      const cancel=btn("Cancelar",()=>finish(),"sf-quiet");
      const proceed=btn("Eliminar igualmente",()=>finish("del"),"sf-trash sd-proceed");
      const inspect=btn("Revisar grupo",()=>{
        const list=h("div",{class:"sd-scroll"},h("div",{class:"sd-set"},group.map(it=>
          h("div",{class:"sf-cell sf-st-"+(it.id===id?"none":"del")},
            h("img",{src:it.preview||it.thumb,alt:it.date||"Foto",loading:"lazy"}),
            h("span",{class:"sf-state"},it.id===id?"Actual":"En papelera local")))));
        message.textContent="Puedes conservar la foto actual o volver al swipe y deshacer tu última decisión.";
        actions.before(list);
        const keep=btn("Conservar esta",()=>finish("keep"),"sf-keep");
        actions.replaceChildren(cancel,keep,proceed);
        keep.focus();
      },"sf-primary sd-inspect");
      const actions=h("div",{class:"sf-row"},cancel,inspect,proceed);
      const dialog=h("dialog",{class:"sd-warning sd-inspecting","aria-label":heading.textContent},heading,message,actions);
      function finish(value){
        dialog.onclose=null;
        dialog.close();
        dialog.remove();
        resolve(value);
      }
      dialog.onclose=()=>finish();
      root.append(dialog);
      dialog.showModal();
      inspect.focus();
    });
  }

  async function decide(kind) {
    if (mode !== "swipe" || closeShare || sw.busy || !sameAccount() || location.href !== sessionUrl) return;
    const i = nextUndecided();
    if (i < 0) return;
    const current = sw;
    current.busy = true;
    const id = deck().items[i].id;
    const group=subset?.groups.get(id);
    if(kind==="del"&&group?.every(it=>it.id===id||dec(it.id)==="del")){
      renderCurrent();
      kind=await confirmLastCopy(group,id);
      if(!["del","keep"].includes(kind)||current!==sw||mode!=="swipe"||current.item?.id!==id){
        current.busy=false;
        return;
      }
    }
    if(kind==="del"&&!await allowDiscard([id])){
      current.busy=false;
      if(sw===current&&mode==="swipe")renderCurrent();
      return;
    }
    if(!await readyForSwipe(current,id)||sw!==current||current.item?.id!==id||dec(id)||mode!=="swipe"){
      current.busy=false;return;
    }
    const saved=await persistSwipe(id,()=>{
      setDec(id, kind);
      if(subset) {
        const it=subset.items[i];
        G.info[id]={date:it.date||"",s:it.month?monthTitle(it.month):"Búsqueda",review:subset.label};
      }
    });
    if(!saved||sw!==current||mode!=="swipe"){current.busy=false;return;}
    deck().history.push(id);
    if (!subset && AI.res.size && ++AI.sinceTrain >= 10) { retrain(); reorderQueue(); }
    const t = { del: "translateX(-120%) rotate(-12deg)", keep: "translateX(120%) rotate(12deg)", arch: "translateY(120%)" }[kind];
    for (const el of [sw.img, sw.video]) { el.style.transform = t; el.style.opacity = "0"; }
    if(!subset)saveState()?.catch(()=>saveWarning("Decisión guardada. No se guardó la posición de esta búsqueda."));
    await sleep(160);
    if (mode !== "swipe" || current !== sw) return;
    current.busy = false;
    renderCurrent();
  }

  async function undo() {
    if (sw?.busy || closeShare || !current()) return;
    const active=sw, list=deck(), id=list.history.at(-1);
    if(!id||locked.has(id)||!extensionAlive()){if(!extensionAlive())saveWarning();return;}
    if(active)active.busy=true;
    try{
      if(!await readyForSwipe(active,id)||!await persistSwipe(id,()=>clearDec(id))||deck()!==list)return;
      list.history.pop();
      if(!subset)saveState()?.catch(()=>saveWarning());
    }finally{if(active)active.busy=false;}
    // Mostrar de nuevo esa foto al frente de las pendientes.
    const idx = deck().items.findIndex((it) => it.id === id);
    const first = nextUndecided();
    if (idx > first && first >= 0) { const [it] = deck().items.splice(idx, 1); deck().items.splice(first, 0, it); }
    if (mode === "swipe") renderCurrent(); else showSwipe();
  }

  function onSwipeKey(e) {
    if (e.repeat) { e.preventDefault(); return; }
    const k = e.key;
    if ((k==="Enter"||k===" ")&&e.target?.closest?.("button,summary"))return;
    if (k === "ArrowLeft") { e.preventDefault(); decide("del"); }
    else if (k === "ArrowUp" || k === "ArrowRight") { e.preventDefault(); decide("keep"); }
    else if (k === "ArrowDown") { e.preventDefault(); decide("arch"); }
    else if (k === "z" || k === "Z" || k === "Backspace") { e.preventDefault(); undo(); }
    else if (k === " ") { e.preventDefault(); sw.zoom = !sw.zoom; root.classList.toggle("sf-zoomed", sw.zoom); renderCurrent(); }
    else if (k === "m" || k === "M") { sw.video.muted = !sw.video.muted; }
    else if (k === "Escape") backFromSwipe();
    else if (k === "Enter") showSummary();
  }

  function enableDrag(stage) {
    let sx = 0, sy = 0, dragging = false;
    const els = () => [sw.img, sw.video];
    stage.addEventListener("pointercancel", () => { dragging=false; if(!sw.busy)for(const el of els())el.style.transform=""; });
    stage.addEventListener("pointerdown", (e) => { if(!e.isPrimary||e.button!==0||sw.busy)return; dragging = true; sx = e.clientX; sy = e.clientY; stage.setPointerCapture(e.pointerId); });
    stage.addEventListener("pointermove", (e) => {
      if (!dragging || !e.isPrimary || sw.busy) return;
      const dx = e.clientX - sx, dy = e.clientY - sy;
      for (const el of els()) el.style.transform = `translate(${dx}px, ${dy}px) rotate(${dx / 30}deg)`;
    });
    stage.addEventListener("pointerup", (e) => {
      if (!dragging || !e.isPrimary || sw.busy) return;
      dragging = false;
      const dx = e.clientX - sx, dy = e.clientY - sy;
      if (Math.abs(dx) > Math.min(110,stage.clientWidth*.23) && Math.abs(dx) > Math.abs(dy)) decide(dx<0?"del":"keep");
      else if (dy < -120) decide("keep");
      else if (dy > 120) decide("arch");
      else for (const el of els()) el.style.transform = "";
    });
  }

  // =====================================================================
  // Fase 3: resumen (rescatar antes de marcar)
  // =====================================================================
  function previewBatch(rows,label,kind="del",options={}){
    if(!current()||!account||!rows.length||mode==="batch"||!hasChromeStorage)return;
    const origin=root.querySelector(".sf-summary"), prior=mode, view=root;
    const valid=()=>view===root&&mode==="batch"&&current();
    const scroll=origin.scrollTop;
    origin.hidden=true;
    mode="batch";
    const screen=page();
    screen.classList.add("sf-center","sf-batch");
    let saved=false,busy=false,changed=false;
    const back=()=>{
      if(busy||root!==view)return;
      stopSelection=null;
      screen.remove();origin.hidden=false;mode=prior;
      if(changed)return showCenter(null,"bin");
      if(saved)options.refresh?.();
      origin.scrollTop=scroll;
    };
    stopSelection=back;
    const dates=new Map(rows.map(it=>[it,SwipeInsights.stamp(it.date)??SwipeSync.dates(it.date)]));
    SwipeBatch.preview({h,btn,icon,screen,rows,label,kind,valid,back,history:options.history,autoAvailable:options.autoAvailable,approvals:options.approvals,groups:options.groups,dateOf:it=>dates.get(it),refreshTrash:()=>{stopSelection=null;return syncOptions(true);},
      check:async created=>{
        const result=await tell("batchStatus",{created});
        if(result?.index)changed=true;
        return result;
      },
      send:async(part,area,queue,automatic=false)=>{
        busy=true;
        try{
          if(pendingWrite)await pendingWrite;
          if(!valid())throw Error("Cambió la página o la cuenta.");
          const requested=[...part.map(it=>it.id),...(queue||[]).flatMap(p=>p.ids)];
          const selected=new Set(requested);
          const approvals=options.approvals?.map(([key,ids])=>[key,ids.filter(id=>selected.has(id))]).filter(([,ids])=>ids.length);
          if(approvals&&!SwipeGroups.approved(await SwipeGroups.important(scope),requested,approvals))
            throw Error("Cambiaron las personas importantes. Vuelve a abrir la papelera.");
          if(kind==="del"&&!await allowDiscard(requested))
            throw Error("Lote cancelado. Revisa las personas importantes.");
          if(!valid())throw Error("Cambió la página o la cuenta.");
          if(!saved&&options.save){await options.save();saved=true;}
          const ids=part.map(it=>it.id);
          await verifyBatch(ids,kind,area,options.includeOld);
          if(!valid())throw Error("Cambió la página o la cuenta.");
          const criteria=automatic?JSON.stringify(await SwipeFilters.recall(scope)):undefined;
          if(automatic&&(!options.autoAvailable||!valid()||JSON.stringify(JSON.parse(criteria).groups.slice().sort())!==JSON.stringify(options.rules.groups.slice().sort())))throw Error("Actualiza la papelera local.");
          const result=await tell("batch",{ids,area,kind,automatic,criteria,approvals,includeOld:!!options.includeOld,...(queue?{queue}:{})});
          if(result?.pending)throw Error("Hay fotos por verificar. Sincroniza antes de repetir el lote.");
          if(result?.busy)throw Error("Ya hay un lote abierto. Termínalo y cierra su pestaña antes de iniciar otro.");
          if(!result?.created)
            throw Error("No se pudo abrir el lote. Vuelve al resumen e inténtalo de nuevo.");
          return result.created;
        }finally{busy=false;}
      }
    });
    root.focus();
  }

  async function verifyBatch(ids,kind,area,includeOld,perTile=false,ticket=null,cache=null){
    const pre=SwipeLibrary.prefix(scope);
    const keys=ids.flatMap(id=>[protectedKey(id),pre+id]);
    // Only per-tile checks may reuse the batch's decision snapshot. Always
    // fetch this tile's media record and lock. Every boundary reads from disk.
    const key=globalKey(),revision=decisionRevision;
    const reuse=perTile&&cache?.key===key&&cache.revision===revision;
    const data=await chrome.storage.local.get(reuse?keys:[...keys,key]);
    const state=reuse?cache.state:await SwipeLibrary.decisions(scope,cache?.ids||ids,data[key]);
    if(cache){
      if(key!==globalKey()||revision!==decisionRevision)
        throw Error("Las decisiones cambiaron durante la comprobación. Revisa el lote.");
      if(!reuse){
        // A change can also affect a photo already selected in this batch.
        if(cache.ids.some(id=>state?.d?.[id]!==kind||(!includeOld&&state.m?.[id])))
          throw Error("Cambiaron las decisiones del lote. Revisa la selección.");
        Object.assign(cache,{key,revision,state:{d:state.d,m:state.m}});
      }
    }
    // Per-tile checks always re-read the actual lock. Group updates publish new
    // locks atomically. Re-evaluate full rules at batch boundaries only.
    const rules=perTile?null:await store.get(storageKey("exclusions"));
    const protectedBy=rules&&await SwipeInsights.exclusions(scope,rules);
    const single=ticket?.task==="individual"&&ticket.individual&&(!ticket.automatic||ticket.bulk)&&kind==="del"&&
      !includeOld&&ids.length===1&&ids[0]===ticket.ids[0]&&location.pathname===ticket.slot+"/photo/"+ids[0];
    if(single||ticket?.automatic||ticket?.approvals){
      if(!SwipeGroups.approved(await SwipeGroups.important(scope),ids,single&&!ticket.bulk?[]:ticket.approvals))
        throw Error("Cambiaron las personas importantes. Revisa la selección.");
    }
    if(ticket?.automatic){
      const prefs=await SwipeFilters.recall(scope);
      if(!ticket.bulk&&!prefs.documents&&!prefs.hideDocs||JSON.stringify(prefs)!==ticket.criteria)
        throw Error("Cambiaron los filtros. Abre de nuevo la papelera.");
      // Re-read the active groups on each click, without listing the entire index.
      const groupRules=[...(prefs.groups||[]),...(ticket.localGroups||[])];
      const selectedKeys=groupRules.map(([k])=>k);
      if(selectedKeys.some(k=>typeof k!=="string"||!k.startsWith(SwipeGroups.prefix(scope))))
        throw Error("Cambió la cuenta de tus filtros.");
      const groups=selectedKeys.length?await chrome.storage.local.get(selectedKeys):{};
      for(const [key,mode] of groupRules){
        const list=groups[key]?.ids;
        if(!Array.isArray(list)||!list.length||!["in","out"].includes(mode))
          throw Error("Falta un grupo de tus filtros.");
        const members=ids.length>1?new Set(list):null;
        if(ids.some(id=>(members?members.has(id):list.includes(id))!==(mode==="in")))
          throw Error("Cambió un grupo de tus filtros.");
      }
      for(const id of ids){
        const it=data[pre+id];
        if(!it||(!it.category&&!it.video)||SwipeFilters.isDocument(it)||prefs.hideDocs&&it.category==="screenshot")
          throw Error("Hay documentos o elementos sin clasificar. Revisa el filtro.");
      }
    }
    for(const id of ids){
      const it=data[pre+id];
      const grouped=it?.groupedTile&&it.tileLabelChecked;
      if(!it||it.refreshPreview||kind==="del"&&it.changedMedia||(single?(!grouped||!it.preview):grouped)||it.unavailable||it.location==="trash"||data[protectedKey(id)]||locked.has(id)||protectedBy?.matches({...it,id})||
         state?.d?.[id]!==kind||(!includeOld&&state.m?.[id])||
         (it.location==="archive"?"archive":"photos")!==area)
        throw Error("Hay fotos protegidas, movidas o con decisiones nuevas. Actualiza el resumen antes de continuar.");
    }
  }

  // Only a fresh tab with a single-use ticket can prepare an across-month batch.
  let watchingQueue=false;
  // A grouped grid checkbox is never clicked. Open only the saved photo URL.
  // Google owns the final confirmation. Only a positive trash ID can advance.
  async function reviewIndividual(ticket){
    const {scope:owner,created,index,total,ids,slot:prefix}=ticket;
    if(!ticket.individual||!!ticket.automatic!==!!ticket.bulk||ticket.kind!=="del"||ids.length!==1||ticket.includeOld)return;
    const target=prefix+"/photo/"+ids[0];
    const title=h("strong",{},"Revisión individual · "+(index+1)+" de "+total);
    const status=h("span",{role:"status"},"Comprobando la foto…");
    const action=(name,fn,cls="")=>h("button",{type:"button",class:"sf-btn "+cls,onclick:e=>{
      if(e.isTrusted&&!busy)run(fn);
    }},name);
    const trash=action("Eliminar esta foto",prepare,"sf-single-trash");
    const check=action("Verificar y seguir",verify,"sf-next");
    const skip=action("Saltar",omit);
    const close=action("Cerrar",async()=>{
      if(!await tell("closeBatch",{created}))status.textContent="Cierra esta pestaña para salir.";
    });
    const controls=[trash,check,skip,close];
    const notice=h("div",{class:"sf-queue-notice sf-individual"},title,status,
      h("div",{class:"sf-individual-actions"},controls));
    let busy=false,ready=false,finished=false,validated=false;
    watchingQueue=true;launcher.remove();document.body.append(notice);
    const same=()=>notice.isConnected&&extensionAlive()&&!!account&&sameAccount()&&scope===owner&&accountPath()===prefix;
    const guard=()=>{
      if(!same()||!current()||location.pathname!==target||location.search||location.hash)
        throw Error("Cambió la foto o la cuenta. Cierra la pestaña y vuelve a la papelera local.");
    };
    const dialogs=()=>[...document.querySelectorAll('[role=dialog],[role=alertdialog],dialog[open]')].filter(isVisible);
    const label=el=>(el.getAttribute("aria-label")||el.getAttribute("data-tooltip")||el.innerText||"").trim();
    const move=/^(?:mover a la papelera|move to (?:trash|bin))$/i;
    const stack=/pila de fotos|apilad|bloque de fotos|ráfaga|secuencia|stack|burst|(?:[2-9]|\d{2,})\s+(?:elementos|fotos|archivos|items|photos|files)\b/i;
    function toolbar(){
      if(document.hidden||dialogs().length||selectionCount()||document.querySelector('[role=checkbox][aria-checked=true]'))return null;
      const buttons=[...document.querySelectorAll("button,[role=button]")].filter(el=>
        !el.closest(".sf-queue-notice,.sf-root,dialog,[role=dialog],[role=menu]")&&isVisible(el)&&
        !el.disabled&&el.getAttribute("aria-disabled")!=="true");
      if(buttons.some(el=>stack.test(label(el))))return null;
      const actions=buttons.filter(el=>move.test(label(el))&&el.getBoundingClientRect().top<160);
      return actions.length===1?actions[0]:null;
    }
    async function validate(){
      guard();
      await verifyBatch(ids,"del",ticket.area,false,false,ticket);
      guard();
    }
    async function run(fn){
      busy=true;controls.forEach(b=>b.disabled=true);
      try{await fn();}
      catch(e){status.textContent=e.message||"Reintenta desde la papelera local.";notice.classList.add("sf-paused");}
      finally{
        busy=false;controls.forEach(b=>b.disabled=false);
        trash.hidden=finished||!validated;
        skip.hidden=finished;
        if(ready)trash.textContent="Reintentar";
        trash.classList.toggle("sf-single-trash",!ready);
        check.hidden=finished||!ready;
      }
    }
    // The single-photo viewer can switch to a different URL after confirmation.
    // Never infer success from that switch. Wait through Undo before a read-only check.
    let timer=null,confirmedAt=0,observed=false;
    const stopWatch=()=>{clearInterval(timer);timer=null;confirmedAt=0;observed=false;};
    const notifications=()=>[...document.querySelectorAll('[role=status],[role=alert]')]
      .filter(el=>!el.closest(".sf-queue-notice,.sf-root")&&isVisible(el)).map(el=>el.innerText.trim());
    const undoVisible=()=>notifications().some(s=>/\b(?:deshacer|undo)\b/i.test(s));
    function wrongCount(counts){
      if(!counts.some(n=>n!==1))return false;
      stopWatch();finished=true;notice.classList.add("sf-paused");
      trash.hidden=check.hidden=skip.hidden=true;
      status.textContent="Google indica otra cantidad. Pulsa Deshacer en Google Fotos y sincroniza la papelera.";
      return true;
    }
    document.addEventListener("click",e=>{
      if(ticket.bulk||!ready||finished||!notice.isConnected||!e.isTrusted)return;
      const button=e.target.closest?.('button,[role=button]');
      if(!button||notice.contains(button))return;
      if(/^(deshacer|undo)$/i.test(label(button))){
        stopWatch();status.textContent="Acción deshecha. Puedes saltar esta foto o volver a la papelera local.";return;
      }
      if(!move.test(label(button))||!button.closest('[role=dialog],[role=alertdialog],dialog')||
         !same()||location.pathname!==target)return;
      stopWatch();confirmedAt=Date.now();
      timer=setInterval(()=>{
        const elapsed=Date.now()-confirmedAt;
        if(!notice.isConnected||!extensionAlive()||elapsed>30000){stopWatch();return;}
        const counts=notifications().map(SwipeBatch.movedCount).filter(n=>n!==null);
        if(wrongCount(counts))return;
        if(counts.includes(1)){
          observed=true;status.textContent="Traslado detectado. Verificaremos la foto al terminar Deshacer.";
        }
        if(observed&&elapsed>3500&&!busy&&same()&&!document.hidden&&!undoVisible()&&!dialogs().length){
          stopWatch();run(verify);
        }
      },350);
    },true);
    // The grid cannot establish that a stack represents one photo. The viewer
    // must independently identify a single recoverable move before we confirm.
    async function automaticPhoto(){
      let stopped=false;
      const stop=btn("Detener",()=>{stopped=true;});
      notice.lastChild.replaceChildren(stop);
      title.textContent="Revisadas "+(ticket.moved+ticket.omitted)+" de "+ticket.queueSize+" · "+ticket.moved+" en papelera";
      status.textContent="Comprobando una foto agrupada…";
      const interrupt=e=>{if(e.isTrusted)stopped=true;};
      document.addEventListener("click",interrupt,true);
      document.addEventListener("keydown",interrupt,true);
      function active(){
        if(stopped||!same()||document.hidden)throw Error("Cola en pausa. Revisa la pestaña y vuelve a la papelera local.");
      }
      const hasSelection=()=>selectionCount()||document.querySelector('[role=checkbox][aria-checked=true]');
      function confirmButton(box){
        if(!box||!isVisible(box)||hasSelection()||!SwipeBatch.singleDialog(box.innerText))return null;
        const actions=[...box.querySelectorAll('button,[role=button]')].filter(isVisible);
        const targets=actions.filter(b=>move.test(label(b))&&!b.disabled&&b.getAttribute("aria-disabled")!=="true");
        if(actions.some(b=>!move.test(label(b))&&!/^(?:cancelar|cancel|cerrar|close)$/i.test(label(b))))return null;
        return targets.length===1?targets[0]:null;
      }
      async function defer(){
        active();guard();
        const result=await tell("skipIndividual",{created,index});
        if(!result)throw Error("No se pudo dejar la foto pendiente.");
        if(result.navigate)return location.replace(result.navigate);
        finished=true;
        title.textContent="Cola terminada";
        status.textContent=ticket.moved+" en papelera · "+(ticket.omitted+1)+" pendientes";
      }
      try{
        active();await validate();
        let button=null;
        for(let i=0;i<12;i++){
          await sleep(250);active();guard();
          if((button=toolbar()))break;
        }
        if(!button||undoVisible())return await defer();
        await sleep(400);await validate();active();
        if(toolbar()!==button||undoVisible())return await defer();
        button.click();
        let box=null;
        for(let i=0;i<12;i++){
          await sleep(200);active();guard();
          const list=dialogs();
          if(list.length===1){box=list[0];break;}
        }
        if(!box)return await defer();
        const text=box.innerText;
        await sleep(650);active();guard();
        const action=confirmButton(box);
        const stable=()=>dialogs().length===1&&dialogs()[0]===box&&box.innerText===text&&
          !!action&&confirmButton(box)===action&&!undoVisible()&&
          !notifications().some(t=>SwipeBatch.movedCount(t)!==null);
        if(!stable())return await defer();
        await validate();active();
        if(!stable())return await defer();
        if(!await tell("batchState",{created,index,state:"ready"}))throw Error("La cola caducó.");
        ready=true;
        await validate();active();
        if(!stable())return await defer();
        action.click();
        status.textContent="Comprobando el traslado…";
        // A toast is never the receipt for a detail page. Even if it says one,
        // require the exact ID in the trash. Do not race Undo or a second move.
        for(let i=0;i<100;i++){
          await sleep(300);active();
          const counts=notifications().map(SwipeBatch.movedCount).filter(n=>n!==null);
          if(counts.some(n=>n!==1)){
            const receipts=[...document.querySelectorAll("[role=status]")].filter(el=>
              isVisible(el)&&SwipeBatch.movedCount(el.innerText)===counts.find(n=>n!==1));
            const undo=receipts.length===1?[...receipts[0].querySelectorAll("button,[role=button]")].filter(el=>
              isVisible(el)&&/^(?:deshacer|undo)$/i.test(label(el))):[];
            if(undo.length===1)undo[0].click();
            throw Error(undo.length===1?"Cantidad inesperada. Se solicitó Deshacer. Comprueba la restauración.":"Cantidad inesperada. Pulsa Deshacer en Google Fotos.");
          }
          if(i>=11&&!undoVisible()&&!dialogs().length)return await verify();
        }
        throw Error("No se pudo confirmar el traslado. Sincroniza antes de reintentar.");
      }catch(e){
        stopWatch();
        await tell("batchState",{created,index,state:"failed"}).catch(()=>{});
        throw e;
      }finally{
        document.removeEventListener("click",interrupt,true);
        document.removeEventListener("keydown",interrupt,true);
        notice.lastChild.replaceChildren(close);
      }
    }
    async function prepare(){
      await validate();
      if(dialogs().length||undoVisible())throw Error("Espera a que termine la acción de Google antes de seguir.");
      if(!ready){
        if(!await tell("batchState",{created,index,state:"ready"}))throw Error("La revisión caducó. Vuelve a la papelera local.");
        ready=true;
      }
      await validate();
      const button=toolbar();
      status.textContent=button?"Confirma en Google solo si se elimina esta foto. Luego pulsa Verificar y seguir.":
        "Elige solo esta foto en Google Fotos y usa su papelera. Si solo ofrece borrar la pila, cancela y salta.";
      if(button)button.click();
    }
    async function omit(){
      guard();
      if(dialogs().length||undoVisible())throw Error("Cancela primero el diálogo o espera a que termine Deshacer.");
      stopWatch();
      const result=await tell("skipIndividual",{created,index});
      if(!result)throw Error("No se pudo saltar la foto. Vuelve a la papelera local.");
      if(result.navigate)return location.replace(result.navigate);
      finished=true;title.textContent="Revisión terminada";
      status.textContent=(ticket.moved||0)+" confirmadas · "+((ticket.omitted||0)+1)+" sin confirmar";
    }
    async function verify(){
      if(!ready||!same()||dialogs().length)throw Error("Cierra el diálogo y comprueba la cuenta antes de verificar.");
      if(wrongCount(notifications().map(SwipeBatch.movedCount).filter(n=>n!==null)))return;
      if(undoVisible())throw Error("Espera a que termine Deshacer antes de verificar.");
      stopWatch();
      const path=await tell("checkTrash",{created,index});
      if(path!==prefix+"/trash"||!same())throw Error("No se pudo verificar. Sincroniza la papelera.");
      location.replace(path);
    }
    await run(async()=>{
      for(let n=0;n<60&&!identity();n++)await sleep(250);
      await selectAccount();
      guard();await loadProtected();
      if(ticket.bulk)return automaticPhoto();
      await validate();validated=true;
      status.textContent="Confirma solo esta foto. Si Google propone borrar toda la pila, cancela.";
    });
  }


  // A missing toast is not a receipt. A single-use ticket rechecks the actual
  // trash grid, without selecting anything or inferring success from absence.
  async function checkTrashGrid(ticket){
    openOverlay();mode="mark";
    const view=root,{ids,index,created}=ticket;
    let stopped=false;
    const status=h("p",{role:"status"});
    stopSelection=()=>{stopped=true;};
    panel(h("h2",{},"Verificando en la papelera"),status,btn("Detener",stopSelection));
    const active=()=>root===view&&!stopped&&account&&scope===ticket.scope&&current()&&location.pathname===ticket.slot+"/trash";
    try{
      for(let i=0;i<60&&!stopped&&(!identity()||!visibleTiles().length);i++)await sleep(300);
      await selectAccount();
      if(!active())throw Error("Se interrumpió la verificación.");
      const missing=new Set(ids),scroller=getScroller();
      scrollTo(scroller,0);
      for(let end=0,steps=0;active()&&missing.size&&end<9&&steps<(ticket.individual?50:600);steps++){
        await sleep(steps===0?600:300);
        const tiles=visibleTiles();
        for(const tile of tiles)missing.delete(photoId(tile));
        status.textContent=(ids.length-missing.size)+" de "+ids.length+" comprobadas";
        if(!missing.size)break;
        if(!tiles.length||!scroller.isConnected){end++;continue;}
        const top=scroller.scrollTop;
        scrollTo(scroller,top+scroller.clientHeight*.76);
        end=scroller.scrollTop<=top+1?end+1:0;
      }
      if(active()&&missing.size&&ticket.individual&&ticket.bulk&&ids.length===1){
        const result=await tell("skipIndividual",{created,index});
        if(!active())throw Error("Se interrumpió la verificación.");
        if(result?.navigate)return location.replace(result.navigate);
        if(result?.finished){
          root.replaceChildren();panel(h("h2",{},"Cola terminada"),h("p",{},ticket.moved+" en papelera · "+(ticket.omitted+1)+" pendientes"),
            btn("Cerrar",()=>tell("closeBatch",{created})));return;
        }
      }
      if(!active()||missing.size)throw Error("Faltan "+missing.size+" por comprobar. Sincroniza antes de repetir.");
      await SwipeSync.record(scope,ids.map(id=>({id})),"trash",{run:crypto.randomUUID(),trash:0});
      if(!active())throw Error("Se interrumpió la verificación.");
      const result=await tell("batchAdvance",{created,index,count:ids.length});
      if(!result||!active())throw Error("Revisa el historial antes de continuar.");
      if(result.navigate)return location.replace(result.navigate);
      status.textContent=queueResult(ticket);
      root.replaceChildren();panel(h("h2",{},"Cola terminada"),status,btn("Cerrar",()=>tell("closeBatch",{created})));
    }catch(e){
      await tell("batchState",{index,created,state:"failed"}).catch(()=>{});
      if(root===view){root.replaceChildren();panel(h("h2",{},"En pausa"),h("p",{},e.message),btn("Cerrar pestaña",()=>tell("closeBatch",{created})));}
    }
  }
  async function followQueue(ticket,done,route){
    const {index,total,created,ids}=ticket;
    const ctrl=new AbortController();
    const text=h("span",{role:"status"},ids.length+" seleccionadas · Pulsa la papelera y confirma");
    const cancel=btn("Detener",()=>ctrl.abort(),"sf-quiet");
    const heading=h("strong",{},ticket.bulk?"Papelera":total>1?"Lote "+(index+1)+" de "+total:"Swipe Fotos");
    const notice=h("div",{class:"sf-queue-notice"},heading,text,cancel);
    const valid=()=>extensionAlive()&&current()&&ticket.scope===scope&&!root&&notice.isConnected;
    const exit=()=>{watchingQueue=false;notice.remove();};
    const closeTab=()=>tell("closeBatch",{created});
    watchingQueue=true;
    launcher.remove();
    document.body.append(notice);
    try{
      const count=await SwipeBatch.watchMove({
        count:ids.length,valid,visible:isVisible,signal:ctrl.signal,
        preflight:ticket.automatic?()=>verifyBatch(ids,"del",ticket.area,false,false,ticket):null,
        selection:()=>externalSelection(visibleTiles(),done)?Number.MAX_SAFE_INTEGER:selectionCount(),
        progress:message=>{text.textContent=message;}
      });
      cancel.disabled=true;
      if(!valid())throw Error("Cambió la sesión de Google Fotos.");
      await verifyBatch(ids,"del",ticket.area,ticket.includeOld);
      if(!valid())throw Error("Cambió la cuenta de Google Fotos.");
      await SwipeSync.record(scope,ids.map(id=>({id})),"trash",{run:crypto.randomUUID(),trash:0});
      if(!valid())throw Error("Actualiza el panel para ver los cambios.");
      const result=await tell("batchAdvance",{created,index,count});
      if(!result||!valid())throw Error("Se actualizó el índice. Revisa el panel antes de continuar.");
      if(result.finished){
        heading.textContent=total>1?"Cola terminada":"Lote terminado";
        text.textContent=queueResult(ticket);
        cancel.replaceWith(btn("Cerrar",closeTab,"sf-primary"));
        watchingQueue=false;
        return;
      }
      exit();
      if(result.navigate)return location.replace(result.navigate);
      return runBatch(result.next,route);
    }catch(e){
      if(e.message==="Verificar por identificador"&&valid()&&!ctrl.signal.aborted&&!selectionCount()){
        const path=await tell("checkTrash",{created,index}).catch(()=>null);
        if(path&&valid()&&!ctrl.signal.aborted)return location.replace(path);
      }
      notice.classList.add("sf-paused");
      heading.textContent="En pausa";
      text.textContent=e.message||"No se pudo confirmar el lote.";
      cancel.replaceWith(btn("Cerrar pestaña",closeTab,"sf-quiet"));
      watchingQueue=false;
      await tell("batchState",{index,created,state:"failed"}).catch(()=>{});
    }
  }
  function queueResult(ticket){
    const moved=(ticket.moved||0)+ticket.ids.length;
    return moved.toLocaleString("es-CO")+" en la papelera de Google Fotos"+
      (ticket.omitted?" · "+ticket.omitted+(ticket.omitted===1?" pendiente":" pendientes"):"");
  }
  function batchMeter(ticket,stop){
    let total=ticket.ids.length;const remove=ticket.kind==="del";
    const caption=h("span",{},"localizadas"),number=h("b",{},"0");
    const ring=h("div",{class:"sf-meter-ring",role:"progressbar","aria-valuemin":"0","aria-valuemax":total},
      h("div",{class:"sf-meter-face"},h("div",{},number,h("span",{}," / "+total)),caption));
    const title=h("h2",{},"Preparando el lote");
    const status=h("p",{class:"sf-muted"},"Comprobando tu cuenta…");
    const phase=h("span",{class:"sf-meter-phase"},"Paso 1 de 2");
    const button=btn(["Detener",h("kbd",{},"Esc")],stop,"sf-meter-stop");
    button.setAttribute("aria-label","Detener (Esc)");
    const badge=remove&&ticket.total>1&&ticket.queueSize?
      ticket.moved.toLocaleString("es-CO")+" de "+ticket.queueSize.toLocaleString("es-CO")+" en papelera":
      remove?"Para eliminar":"Para archivar";
    const overall=remove&&ticket.total>1&&ticket.queueSize>0;
    const progress=h("progress",{class:"sf-batch-progress",max:ticket.queueSize||1,value:ticket.moved||0,"aria-label":"Traslados confirmados"});
    const remaining=h("small",{class:"sf-queue-remaining"});
    const details=h("details",{class:"sf-meter-details"},h("summary",{},"Detalles del lote"));
    const card=panel(
      h("div",{class:"sf-meter-header"},
        h("strong",{},h("span",{},icon("all")),ticket.bulk?"Papelera":ticket.total>1?"Lote "+(ticket.index+1)+" de "+ticket.total:"Lote de "+total+(total===1?" foto":" fotos")),
        h("span",{},icon(remove?"bin":"archive"),badge)),
      ring,phase,title,status,
      h("div",{class:"sf-meter-foot"},h("span",{},"Mantén esta pestaña visible.",h("br"),ticket.automatic?"Traslado automático.":"Tú confirmas en Google Fotos."),button));
    card.classList.add("sf-meter");
    if(overall){
      card.classList.add("sf-meter-overall");
      details.append(ring,phase,status);
      title.after(progress,remaining,details);
    }
    function show(value,selecting){
      const label=selecting?"seleccionadas":"localizadas";
      if(overall){
        const done=ticket.moved+(ticket.omitted||0);
        const left=Math.max(0,ticket.queueSize-done);
        const estimate=ticket.automatic&&ticket.moved&&ticket.created&&Date.now()>ticket.created?
          Math.ceil((Date.now()-ticket.created)/done*left/60000):0;
        remaining.textContent=[value+" / "+total+" "+label,ticket.omitted?ticket.omitted+(ticket.omitted===1?" pendiente":" pendientes"):"",
          estimate&&estimate<1440?"~"+estimate+" min restantes":""].filter(Boolean).join(" · ");
      }
      const percent=value/total*100;
      ring.style.setProperty("--sf-complete",percent+"%");
      ring.setAttribute("aria-label","Fotos "+label);
      ring.setAttribute("aria-valuenow",String(value));
      ring.setAttribute("aria-valuetext",value+" de "+total+" "+label);
      number.textContent=String(value);
      caption.textContent=label;
    }
    show(0,false);
    return {
      narrow(n){
        total=n;
        ring.setAttribute("aria-valuemax",String(n));
        number.nextSibling.textContent=" / "+n;
      },
      message(text){status.textContent=text;if(overall)remaining.textContent=text;},
      locate(value,seen,pass,detail=""){
        show(value,false);
        title.textContent=detail||(value===total?"Verificando el recorrido":"Buscando tus fotos");
        status.textContent=seen.toLocaleString("es-CO")+" fotos revisadas"+(pass?" · Segunda pasada":"");
      },
      select(value){
        show(value,true);
        card.classList.add("sf-meter-select");
        phase.textContent="Paso 2 de 2";
        title.textContent=value===total?"Verificando la selección":"Seleccionando fotos";
        status.textContent=ticket.omitted?ticket.omitted+(ticket.omitted===1?" pendiente":" pendientes")+" en la papelera local":"En Google Fotos";
      }
    };
  }

  async function runBatch(ticket,previous=null){
    const {area,kind,includeOld}=ticket;
    const started=performance.now();
    let selecting=null;
    const ids=ticket.ids.slice();
    openOverlay();mode="mark";
    const view=root, path=ticket.slot+(area==="archive"?"/archive":"/");
    let cancelled=false;
    const stop=()=>{cancelled=true;meter.message("Deteniendo…");};
    stopSelection=stop;
    const meter=batchMeter(ticket,stop);
    const active=()=>root===view&&!cancelled;
    const done=new Set(), positions=new Map(),unsafe=new Set();
    let failedId=null;
    let nextRoute=null;
    const guard=()=>{
      if(!active())throw Error("Proceso detenido.");
      if(!account||!current()||scope!==ticket.scope||location.pathname.replace(/\/$/,"")!==path.replace(/\/$/,""))
        throw Error("La página o la cuenta no coincide con el lote.");
    };
    let error="";
    try{
      for(let i=0;i<80&&active()&&(!identity()||!visibleTiles().length);i++)await sleep(300);
      if(!active())throw Error("Proceso detenido.");
      await selectAccount();guard();
      if(!visibleTiles().length)throw Error("Google Fotos no cargó la cuadrícula.");
      await loadProtected();guard();
      await verifyBatch(ids,kind,area,includeOld,false,ticket);
      const targets=new Set(ids);
      const scroller=getScroller();
      const route=ticket.total>1||ticket.automatic?SwipeBatch.gridRoute(ticket,previous,scroller):null;
      const hintKey=ticket.automatic?SwipeInsights.key(scope,"route2:"+ticket.slot+":"+area):null;
      let resumeTop=0;
      // A fresh Photos grid may omit the counter until the first click.
      // Hints only steer scrolling. Fast selection requires an exact count
      // after every click, including the first one.
      if(ticket.automatic&&(!previous||route.hints.size<ids.length*.85)&&!(selectionCount()>0)&&!externalSelection(visibleTiles(),done)){
        const pre=SwipeLibrary.prefix(scope);
        const stored=await chrome.storage.local.get([hintKey,...ids.map(id=>pre+id)]);
        const data=stored[hintKey];
        const recovered=SwipeBatch.restoreHints(data,[...ids,...(ticket.ahead||[])],scroller);
        for(const id of ids){
          const item=stored[pre+id],pos=item?.position;
          if(!pos||pos.slot!==ticket.slot||item.location!==area||recovered.has(id)&&pos.time<=data.time)continue;
          const hit=SwipeBatch.restoreHints({...pos,entries:[[id,pos.y]]},[id],scroller);
          if(hit.has(id))recovered.set(id,hit.get(id));
        }
        for(const [id,y] of recovered){
          if(targets.has(id)){if(!route.hints.has(id))route.hints.set(id,y);}
          else route.note(id,y);
        }
        if(route.hints.size<ids.length*.85&&data?.partial&&data.slot===ticket.slot&&data.area===area&&
          data.ids?.length===ids.length&&ids.every((id,i)=>id===data.ids[i])&&
          SwipeBatch.restoreHints({...data,entries:[["cursor",data.cursor]]},["cursor"],scroller).size)
          resumeTop=Math.max(0,data.cursor-scroller.clientHeight);
        if(!resumeTop&&route.hints.size<ids.length*.85)route.hints.clear();
      }
      // Preflight without changing any checkbox. Keep positions only as hints, never as identity.
      let bottom=0, pass=0, stalls=0, lastGood=0, stalledAt=-1;
      const height=scroller.clientHeight;
      const pageTop=()=>scroller===document.scrollingElement?0:scroller.getBoundingClientRect().top;
      const seen=new Set();
      let correction=null;
      const inspect=async tiles=>{
        const waiting=a=>{
          const id=photoId(a);
          return targets.has(id)&&!unsafe.has(id)&&!positions.has(id)&&pendingLabel(a);
        };
        for(let retry=0;retry<35&&tiles.some(waiting);retry++){
          await sleep(100);guard();
          tiles=visibleTiles();
        }
        if(selectionCount()>0||externalSelection(tiles,done))throw Error("Ya hay fotos seleccionadas.");
        let last=0;
        const top=pageTop();
        const centers=new Map();
        for(const a of tiles){
          const id=photoId(a),r=a.getBoundingClientRect();
          if(!id)continue;
          seen.add(id);
          last=Math.max(last,r.bottom-top);
          const center=scroller.scrollTop+r.top-top+r.height/2;
          if(route&&!targets.has(id)&&r.height>0)centers.set(id,center);
          if(targets.has(id)&&pendingLabel(a))continue;
          if(targets.has(id)&&(!singleAsset(a)||unsafe.has(id))){
            unsafe.add(id);positions.delete(id);
          }else if(targets.has(id)&&checkboxFor(a)?.getAttribute("aria-checked")==="false"){
            positions.set(id,center);
          }else if(route?.has(id)){
            // No interaction with later batches. Recheck ID and checkbox on their turn.
            route.note(id,center);
          }
        }
        if(fast)correction=route.correction(centers,height);
        if(route?.points.size&&!fast)route.remember(centers);
        return last;
      };
      const narrow=async()=>{
        if(unsafe.size){
          const pre=SwipeLibrary.prefix(scope);
          const old=await chrome.storage.local.get([...unsafe].map(id=>pre+id));
          guard();
          await chrome.storage.local.set(Object.fromEntries(Object.entries(old).map(([key,it])=>[key,{...it,groupedTile:true,tileLabelChecked:true}])));
          guard();
        }
        if(!ticket.automatic||!positions.size||positions.size+unsafe.size<ids.length*.95)
          throw Error("Hay bloques o casillas sin identificar. Se dejaron pendientes para revisión.");
        const keep=ids.filter(id=>positions.has(id));
        ids.splice(0,ids.length,...keep);
        ticket.omitted=(ticket.omitted||0)+ticket.ids.length-ids.length;
        meter.narrow(ids.length);
      };
      // Submit the final subset once, before the move dialog. No click that
      // has already been attempted can ever be skipped in this step.
      const registerSubset=async()=>{
        const missing=ticket.ids.filter(id=>!positions.has(id));
        if(!missing.length)return;
        if(!ticket.automatic||!positions.size||positions.size+unsafe.size<ticket.ids.length*.95||
           done.size!==positions.size||[...done].some(id=>!positions.has(id)))
          throw Error("No se pudo validar el subconjunto seleccionado.");
        const result=await tell("omitUnlocated",{created:ticket.created,index:ticket.index,ids:missing});
        guard();
        if(!result?.ids||result.ids.length!==positions.size||!result.ids.every(id=>positions.has(id))||
           new Set(result.ids).size!==positions.size)throw Error("No se pudo validar el subconjunto.");
        ids.splice(0,ids.length,...result.ids);
        ticket.ids=ids;
        ticket.omitted=result.omitted;
        meter.narrow(ids.length);
      };
      const fast=!!route?.hints.size;
      if(fast){
        // Visit nearby targets together. A hit updates the offset for the next
        // jump. Limit misses on a changed grid, then recover with a normal scan.
        const planned=[...route.hints].sort((a,b)=>b[1]-a[1]);
        let drift=0,misses=0;
        await inspect(visibleTiles());
        for(const [id,y] of planned){
          if(positions.has(id)||unsafe.has(id))continue;
          const tried=new Set();
          const jumps=[drift,drift-height,drift+height];
          let corrected=false;
          for(let jump=0;jump<jumps.length;jump++){
            const offset=jumps[jump];
            guard();
            while(document.hidden){meter.message("En pausa · Vuelve a esta pestaña");await sleep(500);guard();}
            if(!scroller.isConnected)throw Error("Google Fotos cambió la cuadrícula. Vuelve a preparar el lote.");
            const top=Math.max(0,Math.min(scroller.scrollHeight-height,y+offset-height/2));
            if(tried.has(top))continue;
            tried.add(top);
            meter.locate(positions.size,seen.size,0,"Verificando ubicaciones");
            scrollTo(scroller,top);
            for(let retry=0;retry<5;retry++){
              await sleep(retry===0?75:120);guard();
              if(document.hidden)break;
              const last=await inspect(visibleTiles());
              if(positions.has(id)||unsafe.has(id)||last>0&&retry>=1)break;
            }
            if(positions.has(id)||unsafe.has(id))break;
            if(!corrected&&correction!=null&&Math.abs(correction-drift)>height*.35){
              corrected=true;
              jumps.splice(jump+1,0,correction);
            }
          }
          if(positions.has(id)){
            drift=positions.get(id)-y;
            misses=0;
          }else if(!unsafe.has(id)&&++misses>=3)break;
        }
        meter.locate(positions.size,seen.size,0,"Verificando ubicaciones");
      }
      // The automatic queue can defer small gaps under the same coverage rule
      // as a full scan. Only verified IDs continue to the selection stage.
      if(fast&&!resumeTop&&positions.size<ids.length&&
          (positions.size+unsafe.size===ids.length||
           ticket.automatic&&positions.size>0&&positions.size+unsafe.size>=ids.length*.95))await narrow();
      if(positions.size<ids.length){
        let lastSaved=performance.now();
        scrollTo(scroller,resumeTop);await sleep(550);
        while(true){
          guard();
          if(document.hidden){
            meter.message("En pausa · Vuelve a esta pestaña");
            await sleep(500);continue;
          }
          if(!scroller.isConnected)throw Error("Google Fotos cambió la cuadrícula. Vuelve a preparar el lote.");
          let last=await inspect(visibleTiles());
          // The virtual grid can be empty for several seconds. Repeated scroll events
          // restart its loader, so wait first, then back up to the last loaded rows.
          if(last<height*.98 && bottom===0){
            for(let n=0;n<26 && last<height*.98;n++){
              if(n===6)meter.message("Esperando a Google Fotos…");
              await sleep(n<5?120:n<12?300:600);guard();
              if(document.hidden)break;
              last=await inspect(visibleTiles());
              if(last>0&&n>=8)break;
            }
            if(document.hidden)continue;
            if(!last&&scroller.scrollTop+height<scroller.scrollHeight-3){
              stalledAt=Math.max(stalledAt,scroller.scrollTop);
              if(++stalls>3)throw Error("Google Fotos sigue sin cargar. Se localizaron "+positions.size+" de "+ids.length+". Reintenta con la pestaña visible.");
              meter.message("Reintentando · "+stalls+" de 3");
              scrollTo(scroller,Math.max(0,lastGood-height*.25));
              await sleep(800*stalls);guard();
              await inspect(visibleTiles());
              scrollTo(scroller,lastGood+height*.45);
              await sleep(900);continue;
            }
          }
          if(last>0&&scroller.scrollTop>lastGood){lastGood=scroller.scrollTop;if(lastGood>=stalledAt)stalls=0;}
          if(ticket.automatic&&!pass&&performance.now()-lastSaved>=4000&&lastGood>height){
            lastSaved=performance.now();
            const checkpoint={partial:true,time:Date.now(),slot:ticket.slot,area,ids:ids.slice(),cursor:lastGood,
              width:scroller.clientWidth,extent:scroller.scrollHeight,
              entries:[...positions,...route.points].filter(([,v])=>Number.isFinite(v)).slice(0,4000)};
            await chrome.storage.local.set({[hintKey]:checkpoint}).catch(()=>{});
            guard();
          }
          const left=ids.length-positions.size-unsafe.size;
          meter.locate(positions.size,seen.size,pass,fast&&left>0?
            "Buscando "+left+(left===1?" pendiente":" pendientes"):
            !left&&route?.missing?"Ubicando los próximos lotes":"");
          // The first pass also checks for pre-existing offscreen selections.
          // Only a subsequent, confirmed batch may finish recovery early.
          if(fast&&positions.size===ids.length)break;
          const end=scroller.scrollTop+height>=scroller.scrollHeight-3;
          if(bottom>=3&&end){
            if(positions.size===ids.length)break;
            if(resumeTop&&positions.size+unsafe.size<ids.length){
              resumeTop=0;bottom=lastGood=stalls=0;stalledAt=-1;scrollTo(scroller,0);await sleep(550);continue;
            }
            if(unsafe.size&&!ticket.automatic||ticket.automatic&&positions.size+unsafe.size>=ids.length*.95){
              await narrow();
              break;
            }
            if(pass)throw Error("Solo se localizaron "+positions.size+" de "+ids.length+". Actualiza el índice y revisa el lote.");
            pass++;bottom=0;lastGood=stalls=0;stalledAt=-1;scrollTo(scroller,0);await sleep(800);continue;
          }
          const old=scroller.scrollTop;
          const step=pass?height*.72:Math.max(height*.55,Math.min(height*1.55,last-height*.28));
          scrollTo(scroller,old+step);
          // Continue as soon as the next rows render. When Photos is slow,
          // keep the old delay and let the loader recovery above take over.
          if(pass)await sleep(480);
          else{
            await sleep(75);guard();
            if(!visibleTiles().some(a=>!seen.has(photoId(a))&&a.getBoundingClientRect().bottom-pageTop()>=height*.98))
              await sleep(120);
          }
          if(scroller.scrollTop<=old+2){
            if(++bottom>=5)throw Error("No se pudo recorrer toda la cuadrícula.");
            await sleep(550);
          }else bottom=0;
        }
      }
      guard();
      const cache={ids};
      await verifyBatch(ids,kind,area,includeOld,false,ticket,cache);
      if(ticket.automatic){
        const snapshot={time:Date.now(),width:scroller.clientWidth,extent:scroller.scrollHeight,
          entries:[...positions,...route.points].filter(([,y])=>Number.isFinite(y)).slice(0,4000)};
        await chrome.storage.local.set({[hintKey]:snapshot}).catch(()=>{});
      }
      selecting=performance.now();
      meter.select(0);
      const ordered=[...ids].sort((a,b)=>positions.get(b)-positions.get(a));
      for(const id of ordered){
        guard();
        while(document.hidden){meter.message("En pausa · Vuelve a esta pestaña");await sleep(500);guard();}
        const find=()=>visibleTiles().find(a=>photoId(a)===id);
        let a=find();
        if(!a){
          for(const shift of [0,-1,1,-2,2,-3,3]){
            scrollTo(scroller,Math.max(0,positions.get(id)-height/2+shift*height));
            for(let retry=0;retry<(shift?10:42);retry++){
              await sleep(retry===0?75:110);guard();a=find();if(a)break;
            }
            if(a)break;
          }
        }
        for(let retry=0;retry<45&&pendingLabel(a);retry++){
          await sleep(100);guard();a=find();
        }
        if(!a||pendingLabel(a)){
          failedId=id;
          if(!ticket.automatic||document.hidden||positions.size-1+unsafe.size<ticket.ids.length*.95||
             (done.size?selectionCount()!==done.size:selectionCount()>0)||externalSelection(visibleTiles(),done))
            throw Error("No se pudo comprobar la casilla de una foto.");
          positions.delete(id);failedId=null;
          ticket.omitted=(ticket.omitted||0)+1;
          meter.narrow(positions.size);meter.select(done.size);
          continue;
        }
        await verifyBatch([id],kind,area,includeOld,true,null,cache);
        guard();
        if(cache.revision!==decisionRevision)throw Error("Cambiaron las decisiones del lote.");
        a=find();
        const box=a&&checkboxFor(a);
        const count=selectionCount();
        if(externalSelection(visibleTiles(),done)||(count!==null&&count!==done.size)||
            document.hidden||!a?.isConnected||!singleAsset(a)||!box?.isConnected||photoId(a)!==id||checkboxFor(a)!==box||box.getAttribute("aria-checked")!=="false")
          throw Error("La selección cambió o no se pudo verificar una casilla.");
        // Photos may recycle the clicked tile while loading its neighbours.
        // Reacquire the same ID near its last measured position. Never click twice.
        const rect=a.getBoundingClientRect();
        const anchor=scroller.scrollTop+rect.top-pageTop()+rect.height/2;
        failedId=id;
        box.click();
        let checked=false;
        const offsets=[0,-1,1,-2,2,-3,3];
        for(let i=0;i<78;i++){
          await sleep(i===0?20:i===1?50:120);guard();
          const check=find();
          if(i===7)meter.message("Verificando una casilla en Google Fotos…");
          if(!check&&i>=8&&(i-8)%10===0&&!document.hidden){
            scrollTo(scroller,Math.max(0,anchor-height/2+height*offsets[(i-8)/10]));
          }
          if(check&&singleAsset(check)&&checkboxFor(check)?.getAttribute("aria-checked")==="true"){
            const now=selectionCount();
            if((!fast&&now===null)||now===done.size+1){checked=true;break;}
          }
        }
        if(!checked)throw Error("Google Fotos no confirmó una casilla.");
        done.add(id);failedId=null;meter.select(done.size);
      }
      await sleep(300);guard();
      await registerSubset();
      nextRoute=route?.next(positions);
      await verifyBatch(ids,kind,area,includeOld,false,ticket);
      guard();
      if(done.size!==ids.length||selectionCount()!==ids.length||externalSelection(visibleTiles(),done))
        throw Error("No se pudo confirmar el total en Google Fotos.");
    }catch(e){error=e.message||"No se pudo preparar el lote.";}
    finally{if(stopSelection===stop)stopSelection=null;}
    if(root!==view)return;
    const ended=performance.now();
    const timing={locateMs:Math.round((selecting??ended)-started),selectMs:selecting==null?0:Math.round(ended-selecting)};
    const registered=await tell("batchState",{created:ticket.created,index:ticket.index,timing,failedId:cancelled?null:failedId,state:error?"failed":"ready"}).catch(()=>false);
    if(!error&&ticket.total&&!registered)error="La cola ya no está activa.";
    if(root!==view)return;
    root.replaceChildren();
    if(error){
      panel(h("h2",{},"Lote detenido"),h("p",{class:"sf-warn"},error),
        h("p",{}, "No uses la papelera. Cierra esta pestaña para descartar cualquier selección parcial. Las decisiones siguen en la pestaña de origen."),
        btn("Cerrar esta pestaña",()=>tell("closeBatch",{created:ticket.created}),"sf-primary"),
        h("p",{class:"sf-muted"},"En la vista anterior podrás reintentar el mismo lote."));
      return;
    }
    if(ticket.total&&kind==="del"&&registered){
      closeOverlay();
      return followQueue(ticket,done,nextRoute);
    }
    panel(h("h2",{},"Listo · "+done.size+" de "+ids.length+" seleccionadas"),
      h("p",{},"Revisa que Google Fotos muestre "+ids.length+" seleccionadas. "+
        (kind==="del"?"Para terminar, pulsa la papelera de Google y confirma.":"Para terminar, elige Archivar en Google Fotos.")),
      h("p",{class:"sf-muted"},"Comprueba también el total después de confirmar. Si Google mueve más fotos de las previstas, pulsa Deshacer de inmediato."),
      btn("Revisar en Google Fotos",closeOverlay,"sf-primary"),
      btn("Cancelar y cerrar esta pestaña",()=>tell("closeBatch",{created:ticket.created})));
  }


  function showSummary() {
    deckScreen();
    mode = "summary";
    const pending = deck().items.filter(i=>!dec(i.id)).length;
    const section = (kind, title, markLabel) => {
      const fresh = deck().items.filter((it) => dec(it.id) === kind && !G.m[it.id]);
      const old = deck().items.filter((it) => dec(it.id) === kind && G.m[it.id]);
      const head = h("h3", {});
      const local = kind==="del" && account && hasChromeStorage;
      const markBtn = h("button", { class: "sf-btn " + (local ? "sf-quiet" : kind === "del" ? "sf-primary" : "sf-arch") });
      const sendLabel=h("span",{});
      const sendLocal=local?btn([icon("bin"),sendLabel],finishLocal,"sf-primary sf-send-local"):null;
      const summaryView=root, list=deck();
      let checking=false;
      // Decisions were stored per swipe. Verify the saved set, never enqueue it twice.
      async function finishLocal(){
        if(checking||summaryView!==root||!current())return;
        checking=true;upd();
        try{
          if(!await readyForSwipe(sw)||root!==summaryView||deck()!==list||!sendLocal.isConnected)return;
          const n=fresh.filter(it=>dec(it.id)==="del").length;
          if(!n)return;
          if(!subset||subset.mode!=="digup")return showCenter(null,"bin");
          backFromSwipe();
          const status=root?.querySelector(".sf-results-tools .sf-muted");
          if(status)status.textContent=n+(n===1?" foto en papelera local · ":" fotos en papelera local · ")+status.textContent;
        }finally{checking=false;upd();}
      }
      const grid = h("div", { class: "sf-grid" });
      let includeOld = false;
      const ids = () => [...fresh, ...(includeOld ? old : [])].filter((it) => dec(it.id) === kind).map((it) => it.id);
      const upd = () => {
        const n = ids().length;
        head.textContent = `${title}: ${n} fotos`;
        markBtn.textContent = `${markLabel} ${n} en Google Fotos…`;
        markBtn.disabled = checking||n===0;
        if(sendLocal){
          const count=fresh.filter(it=>dec(it.id)==="del").length;
          sendLabel.textContent="Enviar a papelera local ("+count.toLocaleString("es-CO")+")";
          sendLocal.disabled=checking||!count;
          sendLocal.hidden=!fresh.length;
          markBtn.textContent=subset?"Vista previa en Google Fotos":"Marcar en Google Fotos";
          markBtn.hidden=!n;
        }else if(subset){
          markBtn.textContent=(kind==="del"?"Eliminar":"Archivar")+" las "+n+" seleccionadas";
          if(kind==="del")markBtn.className="sf-btn sf-quiet";
        }
      };
      for (const it of fresh) {
        const cell = h("div", { class: "sf-cell " + STATE_UI[kind][0], title: "Clic para cambiar de idea" },
          h("img", { src: sizedUrl(it.thumb, "w300-h300-c"), alt: "", loading: "lazy" }),
          h("span", { class: "sf-state" }, STATE_UI[kind][1]));
        cell.onclick = async () => {
          // eliminar/archivar → conservar → (vuelve)
          if(checking||!current()||locked.has(it.id))return;
          const cur = dec(it.id);
          if(cur!==kind&&kind==="del"&&!await allowDiscard([it.id]))return;
          if(checking||!current()||locked.has(it.id)||dec(it.id)!==cur)return;
          setDec(it.id, cur === kind ? "keep" : kind);
          if(subset)G.info[it.id]={date:it.date||"",s:it.month?monthTitle(it.month):"Búsqueda",review:subset.label};
          cell.className = "sf-cell " + STATE_UI[dec(it.id)][0];
          cell.querySelector(".sf-state").textContent = STATE_UI[dec(it.id)][1];
          saveGlobal(); upd();
        };
        grid.append(cell);
      }
      markBtn.onclick = () => {
        const targets=new Set(ids());
        if(!subset)return confirmAndMark(targets,kind);
        previewBatch(deck().items.filter(i=>targets.has(i.id)),deck().label,kind,{includeOld});
      };
      upd();
      return h("div", { class: "sf-section" }, local&&fresh.length?null:head,
        h("div", { class: "sf-row" }, sendLocal,markBtn,
          old.length ? h("label", { class: "sf-muted" },
            h("input", { type: "checkbox", onchange: (e) => { includeOld = e.target.checked; upd(); } }),
            ` incluir ${old.length} que ya marcaste antes (por si no terminaste de ${kind === "del" ? "borrarlas" : "archivarlas"})`) : null),
        fresh.length ? grid : h("p", { class: "sf-muted" }, "Ninguna nueva."));
    };
    const m = (deck().label || "").toLowerCase().match(/^(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre) (\d{4})$/);
    page(
      h("div",{class:"sf-row"},btn(subset?"← Volver a resultados":"← Volver",backFromSwipe,"sf-ai"),
        subset && deck().history.length ? btn("↶ Deshacer última",undo) : null,
        subset?.more && !pending ? btn("Seguir con más resultados",subset.more,"sf-primary") : null,
        account&&hasChromeStorage ? iconBtn("bin","Ver papelera local",()=>showCenter(null,"bin"),"sf-ai") : null),
      h("h2", {}, `Resumen · ${deck().label || searchLabel()}`),
      pending?h("p",{class:"sf-muted"},pending+" sin revisar"):null,
      h("div", { class: "sf-row" },
        pending ? btn("Seguir revisando", showSwipe) : null,
        m ? btn("Siguiente mes →", () => goDate(nextMonth(m[1], +m[2]))) : null,
        btn("Cerrar", closeOverlay)),
      section("del", "En papelera local", "Marcar"),
      section("arch", "📦 Para archivar", "Marcar"));
  }

  async function confirmAndMark(ids, kind) {
    if (!ids.size||kind==="del"&&!await allowDiscard(ids)) return;
    const what = kind === "del" ? "eliminar (papelera)" : "archivar";
    if (!confirm(`Se van a SELECCIONAR ${ids.size} fotos en Google Fotos para ${what}.\n\nNo se borrará ni archivará nada todavía: después revisas la selección y pulsas TÚ el botón de Google.\n\n¿Continuar?`)) return;
    markInGrid(ids, kind);
  }

  // =====================================================================
  // Fase 4: marcar / desmarcar casillas en la cuadrícula
  // =====================================================================
  function selectionCount() {
    const bars = document.querySelectorAll('header, [role="toolbar"], [role="menubar"], [role="banner"], [role="status"], [aria-live], [aria-label*="seleccionad" i], [aria-label*=" selected" i]');
    for (const bar of bars) {
      if (root?.contains(bar) || bar.closest(".sf-queue-notice") || !isVisible(bar)) continue;
      const label = (bar.getAttribute("aria-label") || "") + " " + (bar.innerText || "");
      const match = label.match(/(\d+)\s+(?:(?:fotos?|elementos?|photos?|items?)\s+)?(?:seleccionad[oa]s?|selected)\b/i);
      if (match) return Number(match[1]);
      const reverse=label.match(/(?:seleccionad[oa]s?|selected)\s*:?\s*(\d+)\b/i);
      if(reverse)return Number(reverse[1]);
    }
    // Photos also renders the count in a plain span next to the trash action.
    for(const action of document.querySelectorAll('[aria-label="Mover a la papelera" i],[aria-label="Move to trash" i],[aria-label="Move to bin" i]')){
      if(root?.contains(action)||!isVisible(action))continue;
      let row=action.parentElement;
      for(let n=0;n<8 && row && row!==document.body;n++,row=row.parentElement){
        const r=row.getBoundingClientRect();
        if(r.height>156||r.top>160)break;
        for(const text of row.querySelectorAll("span")){
          const count=text.textContent.trim().match(/^(\d+)\s+(?:seleccionad[oa]s?|selected)$/i);
          if(count && isVisible(text) && !root?.contains(text))return Number(count[1]);
        }
      }
    }
    // The compact toolbar sometimes exposes the action only via a tooltip.
    for(const text of document.querySelectorAll("span")){
      if(text.childElementCount||root?.contains(text)||text.closest(".sf-queue-notice"))continue;
      const count=text.textContent.trim().match(/^(\d+)\s+(?:seleccionad[oa]s?|selected)$/i);
      if(!count||!isVisible(text))continue;
      const r=text.getBoundingClientRect();
      if(r.top>=0&&r.bottom<115&&!text.closest(TILE_SEL))return Number(count[1]);
    }
    return null;
  }
  function externalSelection(tiles, allowed) {
    return tiles.some(a => {
      const box = checkboxFor(a);
      return box?.getAttribute("aria-checked") === "true" && !allowed.has(photoId(a));
    });
  }

  // A preflight must include off-screen rows in Google's virtualized grid.
  async function walkGrid(ids, action, job) {
    const scroller = getScroller(), checking = action === "check", selecting = action === "mark";
    const done = job.done;
    const seen = new Set();
    if (checking && selectionCount() > 0) {
      job.reason = "Ya hay fotos seleccionadas. Quita la selección en Google Fotos y vuelve a intentarlo.";
      return;
    }
    for (let pass = 0; pass < (checking ? 1 : 2) && !job.stopped(); pass++) {
      scrollTo(scroller, 0);
      await sleep(700);
      let stuck = 0;
      while (!job.stopped()) {
        const tiles = visibleTiles();
        if (action !== "unmark" && externalSelection(tiles, done)) {
          job.reason = "Ya hay fotos seleccionadas. Quita la selección en Google Fotos y vuelve a intentarlo.";
          return;
        }
        for (const a of tiles) {
          const id = photoId(a);
          if (!id || !a.isConnected) continue;
          if(action!=="unmark"&&ids.has(id)&&!singleAsset(a)){job.reason="Hay un bloque de fotos. Revisa sus imágenes por separado.";return;}
          if (checking) seen.add(id);
          const box = checkboxFor(a);
          const state = box?.getAttribute("aria-checked");
          if (!["true", "false"].includes(state)) {
            if (checking) { job.reason = "No pude verificar todas las casillas. No se inició la selección."; return; }
            continue;
          }
          if (checking || !ids.has(id) || done.has(id)) continue;
          if (selecting && state === "true") { job.reason = "La selección cambió durante el proceso."; return; }
          if (state !== String(selecting)) {
            if (job.stopped() || !a.isConnected || photoId(a) !== id) return;
            if (selecting && hasChromeStorage) {
              const keys=[protectedKey(id), SwipeLibrary.prefix(scope)+id];
              const check=await chrome.storage.local.get(keys);
              if (locked.has(id) || check[keys[0]] || check[keys[1]]?.unavailable) {
                job.reason="Hay una foto protegida o no disponible. Revisa el resumen."; return;
              }
              if (job.stopped() || !a.isConnected || photoId(a)!==id || checkboxFor(a)!==box || box.getAttribute("aria-checked")!=="false") return;
            }
            if(selecting&&!singleAsset(a)){job.reason="La casilla ya no es individual.";return;}
            box.click();
            await sleep(100);
          }
          if (box.getAttribute("aria-checked") === String(selecting)) done.add(id);
        }
        if (!checking) {
          job.status.textContent = (selecting ? "Seleccionadas " : "Desmarcadas ") + done.size + " de " + ids.size;
          if (done.size === ids.size) return;
        }
        if (job.stopped()) return;
        const before = scroller.scrollTop;
        scrollTo(scroller, before + scroller.clientHeight * 0.7);
        await sleep(450);
        if (scroller.scrollTop <= before + 2) {
          await sleep(600);
          if (++stuck >= 3 && scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 3) break;
          if (stuck >= 5) { job.reason = "No se pudo recorrer toda la cuadrícula."; return; }
        } else stuck = 0;
      }
    }
    if (checking && !job.stopped() && S.items.some(it => !seen.has(it.id))) {
      job.reason = "Faltan resultados de esta revisión. Vuelve a leer la búsqueda antes de marcar.";
    }
  }

  async function markInGrid(ids, kind, undoMark = false) {
    openOverlay();
    mode = undoMark ? "unmark" : "mark";
    const view = root, url = sessionUrl;
    const job = {
      reason: "", done: new Set(),
      status: h("p", {}, undoMark ? "Quitando selección…" : "Verificando que no haya una selección previa…"),
      stopped() {
        if (!this.reason && (view !== root || location.href !== url || !sameAccount())) this.reason = "Cambió la página o la cuenta.";
        return !!this.reason;
      },
    };
    const stop = () => { job.reason = "Proceso detenido."; job.status.textContent = "Deteniendo…"; };
    stopSelection = stop;
    panel(h("h2", {}, undoMark ? "Quitando la selección" : "Seleccionando en Google Fotos"),
      job.status, btn("Detener (Esc)", stop));
    try {
      // An old summary may include a photo locked or trashed in another tab.
      if (!undoMark && hasChromeStorage) {
        const list=[...ids];
        const latest=await readDecisions();
        for(let n=0;n<list.length && !job.stopped();n+=250){
          const batch=list.slice(n,n+250),pre=SwipeLibrary.prefix(scope);
          const checks=await chrome.storage.local.get(batch.flatMap(id=>[protectedKey(id),pre+id]));
          if(batch.some(id=>latest?.d?.[id]!==kind || locked.has(id) ||
              checks[protectedKey(id)] || checks[pre+id]?.unavailable)){
            job.reason="Hay una decisión nueva o una foto protegida o no disponible. Actualiza el resumen.";
          }
        }
      }
      if (!undoMark && !job.stopped()) await walkGrid(ids, "check", job);
      if (!job.stopped()) await walkGrid(ids, mode, job);
      if (!undoMark && !job.stopped()) {
        const count = selectionCount();
        if (count !== null && count !== job.done.size) job.reason = "El contador de Google Fotos no coincide.";
      }
    } catch { job.reason = "No se pudo completar el recorrido."; }
    finally { if (stopSelection === stop) stopSelection = null; }
    if (view !== root) return;
    const done = job.done, now = Date.now();
    for(const id of done)edited.add(id);
    if (undoMark) {
      for (const id of done) delete G.m[id];
      const left = [...ids].filter(id => !done.has(id));
      S.lastMarked = left.length ? { ...S.lastMarked, ids: left } : null;
    } else if (done.size) {
      for (const id of done) G.m[id] = now;
      S.lastMarked = { kind, ids: [...done], at: now };
    }
    await Promise.all([saveGlobal(), saveState()]);
    if (view !== root) return;
    root.replaceChildren();
    const partial = job.stopped() || done.size !== ids.size;
    panel(h("h2", {}, (partial ? "Revisión necesaria" : "Listo") + " · " + done.size + " de " + ids.size + (undoMark ? " desmarcadas" : " seleccionadas")),
      job.reason ? h("p", { class: "sf-warn" }, job.reason) : null,
      partial ? h("p", {}, "No borres ni archives. Revisa la selección y usa la X de Google Fotos para limpiarla.") :
        h("p", {}, undoMark ? "Se conservaron tus decisiones." :
          "Comprueba que el contador de Google Fotos sea " + done.size + " y revisa las fotos. Si coincide, " +
          (kind === "del" ? "puedes pulsar la papelera." : "puedes elegir Archivar en el menú.")),
      btn("Cerrar y revisar la selección", closeOverlay, "sf-primary"));
  }

  // =====================================================================
  // Panel: revisar por fecha
  // =====================================================================
  const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
  function nextMonth(name, year) {
    const i = MONTHS.indexOf(name);
    return i === 11 ? `enero ${year + 1}` : `${MONTHS[i + 1]} ${year}`;
  }
  function goDate(q) {
    try { sessionStorage.setItem("swipefotos:autostart", q); } catch {}
    closeOverlay();
    const acct = (location.pathname.match(/^\/u\/\d+/) || [""])[0]; // conservar la cuenta (/u/0, /u/1…)
    location.assign("https://photos.google.com" + acct + "/search/" + encodeURIComponent(q));
  }
  function showDatePicker() {
    openOverlay();
    mode = "date";
    const y = new Date().getFullYear();
    const month = h("select", { class: "sf-input" }, h("option", { value: "" }, "Todo el año"), MONTHS.map((m) => h("option", { value: m }, m)));
    const year = h("input", { class: "sf-input", type: "number", min: "1990", max: String(y), value: String(y - 1) });
    panel(h("h2", {}, "Revisar por fecha"),
      h("p", {}, "Abre en Google Fotos la búsqueda de ese mes o año y empieza la revisión sola."),
      h("div", { class: "sf-row" }, month, year),
      h("p", { class: "sf-muted" }, "Consejo: mes por mes es más rápido que un año entero. Al terminar un mes, el resumen te ofrece “Siguiente mes →”."),
      h("div", { class: "sf-row" },
        btn("Ir", () => { const yy = +year.value; if (yy) goDate(month.value ? `${month.value} ${yy}` : String(yy)); }, "sf-primary"),
        btn("Volver", () => start())));
  }

  // =====================================================================
  // Panel: ajustes (categorías propias, acciones, GPU)
  // =====================================================================
  function showSettings() {
    openOverlay();
    mode = "settings";
    const draft = JSON.parse(JSON.stringify(SET));
    const actionSel = (val, onchange) => h("select", { class: "sf-input sf-small", onchange: (e) => onchange(e.target.value) },
      Object.entries(ACTIONS).map(([k, v]) => h("option", { value: k, selected: k === val }, v)));
    const customBox = h("div", {});
    const renderCustom = () => {
      customBox.replaceChildren(...draft.custom.map((c, i) => h("div", { class: "sf-custom" },
        h("input", { class: "sf-input", placeholder: "Nombre (ej.: Pantallas de TV)", value: c.label || "", oninput: (e) => (c.label = e.target.value) }),
        h("input", { class: "sf-input", placeholder: "Descripción en español (ej.: foto de una pantalla de televisor)", value: c.text || "", oninput: (e) => (c.text = e.target.value) }),
        h("input", { class: "sf-input", placeholder: "En inglés, opcional pero recomendado (ej.: a photo of a TV screen)", value: c.en || "", oninput: (e) => (c.en = e.target.value) }),
        h("div", { class: "sf-row" },
          actionSel(c.action || "del", (v) => (c.action = v)),
          S && AI.res.size ? btn("Probar con esta búsqueda", () => testCategory(c)) : null,
          btn("Quitar", () => { draft.custom.splice(i, 1); renderCustom(); }, "sf-danger-outline")))));
    };
    renderCustom();
    const gpu = h("input", { type: "checkbox", checked: draft.gpu, onchange: (e) => (draft.gpu = e.target.checked) });
    page(h("h2", {}, "Ajustes"),
      h("h3", {}, "Qué hacer con cada tipo de foto"),
      h("div", { class: "sf-builtin" }, BUILTIN.filter((c) => !c.fixed).map((c) =>
        h("div", { class: "sf-row" }, h("span", { class: "sf-bl" }, c.label), actionSel(draft.builtin[c.key] || "del", (v) => (draft.builtin[c.key] = v))))),
      h("h3", {}, "Tus propias categorías"),
      h("p", { class: "sf-muted" }, "Describe en pocas palabras lo que quieres que la IA detecte. Funciona mejor en inglés; si no sabes, escríbelo en español y usa “Probar” para ver qué encuentra."),
      customBox,
      btn("+ Agregar categoría", () => { draft.custom.push({ label: "", text: "", en: "", action: "del" }); renderCustom(); }),
      h("h3", {}, "Velocidad"),
      h("label", {}, gpu, " Usar la tarjeta gráfica (GPU) para analizar más rápido — descarga 176 MB más la primera vez"),
      h("div", { class: "sf-row" },
        btn("Guardar", async () => {
          const gpuChanged = draft.gpu !== SET.gpu;
          SET = draft;
          await saveSettings();
          AI.prompts = null; zs.clear(); AI.p.clear();
          if (gpuChanged && aiAvailable()) await aiCall({ type: "restart" }).catch(() => {});
          if (AI.res.size && aiAvailable()) { try { await ensurePrompts(); zs.clear(); retrain(); } catch {} }
          start();
        }, "sf-primary"),
        btn("Cancelar", () => start())));
  }

  async function testCategory(c) {
    const text = c.en || c.text;
    if (!text) return alert("Escribe primero una descripción.");
    let r;
    try { r = await aiCall({ type: "embedText", texts: [text] }); } catch (e) { return alert("No se pudo probar: " + e.message); }
    if (!r || !r.ok) return alert("No se pudo probar.");
    const emb = r.embs[0];
    const top = S.items.filter((it) => AI.res.has(it.id)).map((it) => ({ it, s: dot(emb, AI.res.get(it.id).emb) }))
      .sort((a, b) => b.s - a.s).slice(0, 24);
    const box = h("div", { class: "sf-modal" },
      h("div", { class: "sf-summary" },
        h("h2", {}, `Las 24 fotos más parecidas a “${text}”`),
        h("p", { class: "sf-muted" }, "Si estas fotos se parecen a lo que querías, la categoría funciona. Si no, prueba otras palabras (mejor en inglés)."),
        btn("Cerrar", () => box.remove(), "sf-primary"),
        h("div", { class: "sf-grid" }, top.map(({ it, s }) => h("div", { class: "sf-cell sf-st-none" },
          h("img", { src: sizedUrl(it.thumb, "w300-h300-c"), alt: "" }), h("span", { class: "sf-tag" }, String(Math.round(s * 100))))))));
    root.append(box);
  }

  // =====================================================================
  // Panel: estadísticas
  // =====================================================================
  function showStats() {
    openOverlay();
    mode = "stats";
    const ids = Object.keys(G.d);
    const c = { del: 0, keep: 0, arch: 0 };
    ids.forEach((id) => c[G.d[id]]++);
    const marked = ids.filter((id) => G.m[id]).length;
    const week = ids.filter((id) => (G.t[id] || 0) > Date.now() - 7 * 864e5).length;
    const byCat = {};
    ids.forEach((id) => { if (G.d[id] !== "keep") { const k = G.cat[id] || "Sin categoría"; byCat[k] = (byCat[k] || 0) + 1; } });
    const why = { dup: 0, quality: 0 };
    ids.forEach((id) => { if (G.why[id] && G.d[id] === "del") why[G.why[id]]++; });
    const maxCat = Math.max(1, ...Object.values(byCat));
    const searches = Object.values(G.searches).sort((a, b) => b.at - a.at).slice(0, 30);
    const fmt = (t) => new Date(t).toLocaleDateString("es-CO", { day: "numeric", month: "short", year: "numeric" });
    page(h("h2", {}, "Estadísticas"),
      h("div", { class: "sf-stats" },
        [["Fotos decididas", ids.length], ["🗑 Para eliminar", c.del], ["📦 Para archivar", c.arch], ["✓ Conservadas", c.keep], ["Marcadas en Google Fotos", marked], ["Decididas esta semana", week], ["Espacio de las marcadas para eliminar", fmtSize(ids.filter((id) => G.d[id] === "del").reduce((a, id) => a + (G.size[id] || 0), 0)) ]]
          .map(([k, v]) => h("div", { class: "sf-stat" }, h("b", {}, String(v)), h("span", {}, k)))),
      h("h3", {}, "Para eliminar o archivar por tipo"),
      h("div", {}, Object.entries(byCat).sort((a, b) => b[1] - a[1]).map(([k, v]) =>
        h("div", { class: "sf-barrow" }, h("span", { class: "sf-bl" }, k), h("div", { class: "sf-hbar" }, h("div", { style: `width:${(100 * v) / maxCat}%` })), h("span", {}, String(v))))),
      (why.dup || why.quality) ? h("p", { class: "sf-muted" }, `Para eliminar: ${why.dup} eran repetidas y ${why.quality} borrosas u oscuras.`) : null,
      h("h3", {}, "Búsquedas revisadas"),
      searches.length ? h("table", { class: "sf-table" },
        h("tr", {}, h("th", {}, "Búsqueda"), h("th", {}, "Fotos"), h("th", {}, "Última vez")),
        searches.map((s) => h("tr", {}, h("td", {}, s.label), h("td", {}, String(s.n)), h("td", {}, fmt(s.at))))) : h("p", { class: "sf-muted" }, "Todavía ninguna."),
      h("p", { class: "sf-muted" }, "Solo se cuentan decisiones de Swipe Fotos para esta cuenta. Marcar una foto no confirma que se haya borrado o archivado."),
      btn("Volver", () => start()));
  }

  // =====================================================================
  // Panel: selección y respaldo (seguridad)
  // =====================================================================
  function csvDownload(rows, name) {
    const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const csv = "﻿" + rows.map((r) => r.map(esc).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = h("a", { href: url, download: name });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }
  function exportCsv(onlyThis) {
    const ids = onlyThis && S ? S.items.map((it) => it.id).filter((id) => G.d[id]) : Object.keys(G.d);
    const label = { del: "eliminar", keep: "conservar", arch: "archivar" };
    const rows = [["decision", "enlace", "fecha", "tipo_ia", "motivo", "busqueda", "marcada_en_google", "decidida_el"]];
    for (const id of ids) {
      const inf = G.info[id] || {};
      rows.push([label[G.d[id]], `https://photos.google.com/photo/${id}`, inf.date || "", G.cat[id] || "",
        G.why[id] === "dup" ? "repetida" : G.why[id] === "quality" ? "borrosa/oscura" : "", inf.s || "",
        G.m[id] ? new Date(G.m[id]).toISOString().slice(0, 16).replace("T", " ") : "", G.t[id] ? new Date(G.t[id]).toISOString().slice(0, 10) : ""]);
    }
    csvDownload(rows, `swipe-fotos-${onlyThis ? "busqueda" : "todo"}-${new Date().toISOString().slice(0, 10)}.csv`);
  }
  async function unmarkLast() {
    const lm = S && S.lastMarked;
    if (!lm || !lm.ids.length) return;
    return markInGrid(new Set(lm.ids), lm.kind, true);
  }
  function showSafety() {
    openOverlay();
    mode = "safety";
    const lm = S && S.lastMarked;
    panel(h("h2", {}, "Selección y respaldo"),
      account && hasChromeStorage ? btn("Respaldo completo y restauración",()=>tell("backup"),"sf-primary") : null,
      h("h3", {}, "Quitar la selección"),
      lm && lm.ids.length
        ? h("div", {}, h("p", {}, `La última vez Swipe Fotos seleccionó ${lm.ids.length} fotos de esta búsqueda para ${lm.kind === "del" ? "eliminar" : "archivar"}.`),
            btn(`Quitar la selección de esas ${lm.ids.length} fotos`, unmarkLast, "sf-primary"))
        : h("p", { class: "sf-muted" }, "No hay una selección reciente de Swipe Fotos en esta búsqueda. (También puedes pulsar la X de Google Fotos.)"),
      h("h3", {}, "Exportar lista (CSV para Excel o Google Sheets)"),
      h("p", { class: "sf-muted" }, "Guarda en tu carpeta de Descargas una lista con el enlace de cada foto y lo que decidiste. Sirve de respaldo antes de vaciar la papelera."),
      h("div", { class: "sf-row" },
        btn(`Todas mis decisiones (${Object.keys(G.d).length})`, () => exportCsv(false)),
        S ? btn("Solo esta búsqueda", () => exportCsv(true)) : null),
      btn("Volver", () => start()));
  }

  const MONTH_RUN = "swipefotos:month-run";
  const monthTitle = key => MONTHS[Number(key.slice(5))-1] + " " + key.slice(0,4);
  const accountPath = () => location.pathname.match(/^\/u\/\d+/)?.[0] || "";
  const current = () => sameAccount() && sessionUrl === location.href;
  const digItems = items => items.map(it => ({
    ...it, pending: !dec(it.id), bytes: G.size[it.id], preview: sizedUrl(it.thumb, "w512-h512"),
  }));

  async function saveDecisions(view,draft,items,dup,origin="",live=null){
    if (view !== root || !current()) throw Error("Cambió la cuenta o la página.");
    if(!await allowDiscard(discardIds(draft)))throw Error("Cambios sin guardar. Revisa las personas importantes.");
    if(pendingWrite)await pendingWrite;
    const pre=SwipeLibrary.prefix(scope);
    const keys=origin?items.flatMap(it=>[protectedKey(it.id),pre+it.id]):[];
    const data=await chrome.storage.local.get([globalKey(),...keys]);
    const latest=await SwipeLibrary.decisions(scope,null,data[globalKey()]);
    if(origin){
      if(!live())throw Error("La búsqueda cambió.");
      for(const {id} of items){
        const it=data[pre+id];
        if(!it||it.unavailable||it.location==="trash"||locked.has(id)||data[protectedKey(id)]||latest?.m?.[id]||G.m[id])
          throw Error("Cambió la disponibilidad de una foto. Repite la búsqueda.");
      }
    }
    if (latest) for (const id of locked) latest.d[id]="keep";
    if(!latest&&Object.keys(G.d).some(id=>!locked.has(id)))throw Error("Recarga para actualizar tus decisiones.");
    if (latest && (Object.keys(latest.d).length !== Object.keys(G.d).length ||
        Object.keys(latest.d).some(id => latest.d[id] !== G.d[id]))) {
      throw Error("Se actualizaron las decisiones en otra pestaña. Vuelve a abrir el centro.");
    }
    if (view !== root || !current()) throw Error("Cambió la cuenta o la página.");
    const byId = new Map(items.map(it => [it.id, it]));
    const undo=[];
    for (const [id, choice] of draft) {
      for(const k of ["d","t","why","m","cat","info","size"])undo.push([G[k],id,G[k][id]]);
      const it = byId.get(id);
      if (!it) continue;
      if (!choice) { clearDec(id); continue; }
      setDec(id, choice, dup ? "dup" : undefined);
      G.info[id] = { date: it.date || "", s: it.month ? monthTitle(it.month) : "Centro de limpieza" };
      if(origin)G.info[id].review=origin;
      if (it.bytes) G.size[id] = it.bytes;
    }
    try{await saveGlobal();}
    catch(error){
      for(const [map,id,v] of undo)if(v===undefined)delete map[id];else map[id]=v;
      throw error;
    }
  }

  function showCenter(compareIds=null,initial="") {
    if (!account || !current()) return start();
    openOverlay();
    mode = "center";
    const view = root;
    pruneBin=SwipeCenter.show({
      h, btn, icon, iconBtn, headerWithHome, page, scope, valid: () => view === root && current(), decisions: G.d,
      compareIds,initial,openBin:()=>showCenter(null,"bin"),archiveHelp,swipe:reviewSubset,previewBatch,reasons:G.why,info:G.info,
      comparePage:()=>collect(true,"compare"),swipePage:()=>collect(true,"swipe"),onGrid,
      sizes: G.size, fmtSize, close: closeOverlay, back: () => start(),
      digup: (text,excluded) => showDigUp(text, true,excluded), accountPath: accountPath(), sizedUrl,
      beforeBulk:async()=>{
        if(pendingWrite)await pendingWrite;
        if(!current()||root!==view||!account)throw Error("Actualiza la papelera antes de continuar.");
      },
      tell, history:G.t, marked:G.m, locked, toggleLock, syncOptions, analyze:()=>analyzeLibrary(), backup:()=>tell("backup"), titleOf: monthTitle, goMonth: key => goDate(monthTitle(key)),
      currentSummary: S?.items.length ? showSummary : null,
      launch: async job => {
        if (root !== view || !current()) return;
        if (selectionCount() > 0 || externalSelection(visibleTiles(), new Set())) {
          throw Error("Quita primero la selección de Google Fotos antes de cambiar de página.");
        }
        await visitMonth({ ...job, run: crypto.randomUUID(), message: "" }, view);
      },
      save:(draft,items,dup,label,live)=>saveDecisions(view,draft,items,dup,label,live),
    });
  }

  async function visitMonth(job, view) {
    const name = monthTitle(job.months[job.next]);
    const token = crypto.randomUUID();
    await store.set(SwipeLibrary.jobKey(scope), { ...job, token });
    if (view !== root || !current()) return;
    // Keep only a one-use nonce in the page. Chrome storage holds the account and interval.
    sessionStorage.setItem(MONTH_RUN, token);
    location.assign("https://photos.google.com" + accountPath() + "/search/" + encodeURIComponent(name));
  }

  async function resumeMonth(token) {
    openOverlay();
    mode = "monthly";
    const view = root;
    let stopped = false, conn, key, job;
    const ctl = new AbortController();
    const title = h("h2", {}, "Preparando la indexación");
    const sub = h("p", { class: "sf-muted" }, "Comprobando cuenta y búsqueda…");
    const status = h("p", { role: "status" });
    const progress = h("progress", { max: "100", value: "0", style: "width:100%" });
    const pause = () => {
      stopped = true;
      status.textContent = "Pausando…";
      ctl.abort();
    };
    stopMonthly = pause;
    activityPanel(title,sub,progress,btn("Pausar (Esc)",pause),status);
    const active = () => !stopped && root === view && current();
    const owned = async () => (await store.get(key))?.run === job.run;
    const halt = message => {
      if (root !== view) return;
      stopMonthly = null;
      view.replaceChildren();
      panel(h("h2", {}, "Recorrido en pausa"), h("p", {}, message),
        account && current() ? btn("Centro de limpieza", showCenter, "sf-primary") : null,
        btn("Cerrar", closeOverlay));
    };
    try {
      for (let i = 0; i < 60 && !identity() && !stopped; i++) await sleep(500);
      await selectAccount();
      if (!account) return halt("No pude comprobar la cuenta. Vuelve a abrir el centro con tu cuenta visible.");
      key = SwipeLibrary.jobKey(scope);
      job = await store.get(key);
      if (!job || job.token !== token || job.next >= job.months.length) {
        return halt("La cuenta o el recorrido ya no coinciden. No se indexó la página.");
      }
      const month = job.months[job.next], name = monthTitle(month);
      const matches = () => decodeURIComponent(location.pathname).toLowerCase().endsWith("/search/" + name) ||
        (/\/search\//.test(location.pathname) && searchLabel().toLowerCase() === name);
      if (!matches()) return halt("Google Fotos abrió otra búsqueda. Reintenta el mes desde el centro.");
      title.textContent = "Indexando " + name;
      sub.textContent = "Mes " + (job.next+1) + " de " + job.months.length + " · DigUp local";
      status.textContent = "Esperando resultados…";
      let empty = false;
      for (let i = 0; active() && i < 60 && !visibleTiles().length; i++) {
        if (i >= 4 && /no (?:se encontraron resultados|hay resultados|se encontraron fotos)|sin resultados|no (?:photos|results) found/i.test(document.body.innerText)) {
          empty = true;
          break;
        }
        await sleep(500);
      }
      if (!active()) throw Error("La página o la cuenta cambiaron.");
      if (!visibleTiles().length && !empty) throw Error("Google Fotos no terminó de cargar. Reintenta el mes.");
      await Promise.all([loadGlobal(), loadSettings()]);
      await loadProtected();
      if (empty) {
        job.empty.push(month);
      } else {
        const items = await scanGrid(active, n => { status.textContent = "Leyendo " + n + " elementos…"; }, true);
        if (!active() || !matches() || !(await owned())) throw Error("El recorrido cambió.");
        if (!items.length) throw Error("No pude leer las miniaturas del mes.");
        // Persist the monthly review so global decisions are actionable in its own summary.
        sessionKey = storageKey("search:" + name);
        const prev = await store.get(sessionKey);
        const ids = new Set(items.map(it => it.id));
        S = { label: name, items, history: (prev?.history || []).filter(id => ids.has(id)),
          prior: items.filter(it => dec(it.id)).length, lastMarked: prev?.lastMarked || null,
          createdAt: prev?.createdAt || Date.now() };
        indexS();
        await saveState();
        status.textContent = "Conectando con DigUp…";
        conn = SwipeDigUp.connect(scope);
        await conn.call("status");
        const result = await SwipeDigUp.indexItems({
          scope, items: digItems(items), month, conn, active, signal: ctl.signal,
          measure: job.measure ? fetchSize : null,
          progress: (n, errors) => {
            progress.value = 100 * n / items.length;
            status.textContent = n + " de " + items.length + " elementos · " + errors + " fallidos";
          },
        });
        if (result.failed || result.done !== items.length) throw Error(result.failed + " miniaturas fallaron. Reintenta este mes para completar el índice.");
        await loadGlobal();
        G.searches["search:" + name] = { label: name, n: items.length, at: Date.now() };
        await saveGlobal();
      }
      if (!active() || !(await owned())) throw Error("El recorrido cambió.");
      job.next++;
      stopMonthly = null;
      if (job.next < job.months.length) return await visitMonth(job, view);
      job.message = "Recorrido completado." + (job.empty.length ? " Sin resultados en " + job.empty.map(monthTitle).join(", ") + "." : "");
      await store.set(key, { ...job, token: null });
      if (active()) showCenter();
    } catch (err) {
      const message = stopped ? "Se guardaron los lotes completados. Puedes reanudar este mes." : err.message;
      if (job && key && await owned()) await store.set(key, { ...job, token: null, message });
      halt(message);
    } finally {
      conn?.close();
      if (stopMonthly === pause) stopMonthly = null;
    }
  }

  const tell = (action, extra={}) => chrome.runtime.sendMessage({target:"library", action, scope, ...extra});
  const protectedKey = id => storageKey("protected:"+id);
  let locked = new Set();
  async function loadProtected() {
    locked = new Set();
    if (!hasChromeStorage || !account) return;
    const pre=protectedKey("");
    const keys=await chrome.storage.local.getKeys();
    locked=new Set(keys.filter(k=>k.startsWith(pre)).map(k=>k.slice(pre.length)));
    for (const id of locked) G.d[id]="keep";
  }
  if (hasChromeStorage) chrome.storage.onChanged.addListener((changes,area) => {
    if (area!=="local" || !scope) return;
    if(Object.hasOwn(changes,globalKey()))decisionRevision++;
    const choicePrefix=storageKey("decision:");
    for(const [key,{newValue}] of Object.entries(changes))if(key.startsWith(choicePrefix)){
      const id=key.slice(choicePrefix.length),wasCurrent=checkedRevision===decisionRevision;
      decisionRevision++;
      if(wasCurrent&&newValue&&(newValue.d||undefined)===G.d[id]&&newValue.t===G.t[id]&&newValue.m===G.m[id])
        checkedRevision=decisionRevision;
    }
    if(pruneBin&&current()){
      const prefix=SwipeLibrary.prefix(scope),removed=new Set();
      for(const [k,{newValue:it}] of Object.entries(changes)){
        if(k.startsWith(prefix)&&(it?.location==="trash"||it?.unavailable==="trash"))removed.add(k.slice(prefix.length));
      }
      if(removed.size)pruneBin(removed);
    }
    const pre=protectedKey("");
    for (const [key,change] of Object.entries(changes)) if(key.startsWith(pre)){
      const id=key.slice(pre.length);
      if (change.newValue) { locked.add(id); G.d[id]="keep"; }
      else locked.delete(id);
    }
  });
  async function toggleLock(id, it) {
    if (!current() || !account || !hasChromeStorage) return;
    const latest=await readDecisions();
    if(!current())return;
    if(latest?.d && (Object.keys(latest.d).some(k=>!locked.has(k)&&latest.d[k]!==G.d[k]) ||
      Object.keys(G.d).some(k=>!locked.has(k)&&!latest.d[k]))){
      alert("Las decisiones cambiaron en otra pestaña. Vuelve a abrir Swipe Fotos.");
      return;
    }
    if (locked.has(id)) {
      const row=await store.get(SwipeLibrary.prefix(scope)+id);
      if((await SwipeInsights.exclusions(scope)).matches({...it,...row,id})){
        alert("Esta foto tiene una exclusión permanente. Desactiva la regla en Exclusiones antes de quitar su protección.");return;
      }
      if(!current())return;
      if (!confirm("¿Quitar la protección? La foto se seguirá conservando hasta que cambies su decisión.")) return;
      await store.set(storageKey("exception:"+id),true);
      await store.remove(protectedKey(id)); locked.delete(id);
      setDec(id,"keep");
    } else {
      if (selectionCount()>0 || externalSelection(visibleTiles(),new Set())) {
        alert("Primero quita la selección actual de Google Fotos."); return;
      }
      await store.remove(storageKey("exception:"+id));
      await store.set(protectedKey(id), Date.now());
      locked.add(id); setDec(id,"keep");
      if (it) G.info[id]={date:it.date||"",s:"Protegidas"};
    }
    await saveGlobal();
  }

  async function syncOptions(recent=false) {
    openOverlay(); mode="sync-options";
    const view=root, previous=await SwipeSync.load(scope);
    if(root!==view || !current()) return;
    const daily=h("input",{type:"checkbox",checked:!!previous.daily});
    const status=h("p",{class:"sf-muted",role:"status"},previous.note || "Aún no se ha sincronizado esta cuenta.");
    const date=t=>new Date(t).toLocaleString("es-CO");
    const launch=async type=>{
      try {
        if(!current()||view!==root) return;
        if(selectionCount()>0||externalSelection(visibleTiles(),new Set())) throw Error("Quita primero la selección de Google Fotos.");
        const latest=await SwipeSync.load(scope);
        if(latest.run!==previous.run || latest.phase!==previous.phase)throw Error("El recorrido cambió. Vuelve a abrir esta pantalla.");
        const job = type==="resume" ? {...latest} : {
          phase:"photos",full:type==="full",added:0,reused:0,trash:0,warnings:[],
          last:previous.last,lastFull:previous.lastFull,
        };
        Object.assign(job,{attempt:crypto.randomUUID(),run:job.run||crypto.randomUUID(),acct:accountPath(),daily:daily.checked,note:"Recorrido en curso"});
        if(!await tell("schedule",{enabled:daily.checked})) throw Error("No se pudo actualizar el horario.");
        await nextPhase(job);
      } catch(e){ status.textContent=e.message; }
    };
    daily.onchange=async()=>{
      if (!current()) return;
      const state=await SwipeSync.load(scope);
      if(await tell("schedule",{enabled:daily.checked})) {
        await SwipeSync.save(scope,{...state,acct:accountPath(),daily:daily.checked});
        status.textContent=daily.checked?"Actualización diaria activada.":"Actualización diaria desactivada.";
      }
    };
    panel(headerBar(),h("h2",{},"Sincronizar Google Fotos"),status,
      previous.last ? h("p",{}, "Último recorrido · "+date(previous.last)):null,
      previous.lastFull ? h("p",{}, "Última revisión completa · "+date(previous.lastFull)):null,
      previous.warnings?.length ? h("p",{class:"sf-warn"}, previous.warnings.join(" ")):null,
      h("p",{},"Completa recorre la biblioteca, el archivo y la papelera. Recientes revisa hasta 300 elementos recientes y la papelera. Se reutilizan los análisis guardados."),
      h("p",{class:"sf-muted"},"Al terminar, DigUp analiza las miniaturas pendientes en este Mac. Los elementos ausentes se separan para revisión. No se hacen cambios en Google Fotos."),
      h("label",{},daily," Revisar toda la biblioteca cada 24 horas en Chrome"),
      h("div",{class:"sf-row"},
        previous.phase?btn("Reanudar sincronización",()=>launch("resume"),"sf-primary"):null,
        previous.phase?btn("Cancelar recorrido",async()=>{
          if(!current()||!confirm("¿Cancelar este recorrido y conservar los elementos que ya se leyeron?"))return;
          const state=await SwipeSync.load(scope);
          if(state.run!==previous.run||!state.phase)return syncOptions();
          await SwipeSync.save(scope,{...state,phase:null,run:null,note:"Recorrido cancelado. Se conservaron los elementos leídos."});
          if(current())showCenter();
        }):null,
        btn("Completa",()=>launch("full"),"sf-primary"),btn("Recientes",()=>launch("recent")),
        btn("Volver",showCenter)));
    if(recent===true&&!previous.phase)await launch("recent");
  }
  async function nextPhase(job) {
    if(!current()) throw Error("Cambió la cuenta.");
    await SwipeSync.save(scope,job);
    if(!await tell("ticket",{run:job.run})) throw Error("No se pudo preparar el recorrido.");
    location.assign("https://photos.google.com"+job.acct+SwipeSync.path[job.phase]);
  }
  async function analyzeLibrary(run) {
    if(!account||!current())return;
    openOverlay();mode="analysis";
    const view=root,ctl=new AbortController(),stop=()=>ctl.abort();
    const active=()=>root===view && current()&&!ctl.signal.aborted;
    stopMonthly=stop;
    const status=h("p",{role:"status"},"Preparando el análisis local…");
    const progress=h("progress",{max:"1",value:"0"});
    activityPanel(h("h2",{},"Analizando con DigUp"),status,progress,btn("Pausar y ver el centro",stop),
      h("p",{class:"sf-muted"},"Puedes reanudar desde el panel."));
    let conn,warning="";
    try {
      const state=await SwipeSync.load(scope);
      if(state.phase)throw Error("Termina primero la sincronización.");
      const queue=(await SwipeLibrary.read(scope)).filter(it=>!it.unavailable && it.preview && !it.fp &&
        (!run || state.full || it.seenRun===run));
      progress.max=queue.length||1;
      if(queue.length)conn=SwipeDigUp.connect(scope);
      let failed=0;
      for(let n=0;active()&&n<queue.length;n+=60){
        const latest=await SwipeSync.load(scope);
        if(latest.phase || latest.run!==state.run)throw Error("El recorrido cambió. Se guardaron los lotes completados.");
        const items=queue.slice(n,n+60);
        const result=await SwipeDigUp.indexItems({scope,items,conn,signal:ctl.signal,active,measure:null,
          progress:done=>{
            progress.value=n+done;
            status.textContent=(n+done)+" de "+queue.length+" pendientes revisados · "+failed+" sin analizar";
          }});
        failed+=result.failed;
        if(result.failed===items.length)break;
      }
      if(failed)warning=failed+" miniaturas sin analizar. Actualiza los enlaces con otra sincronización.";
    } catch(e){if(active())warning=e.message;}
    finally{
      conn?.close();
      if(stopMonthly===stop)stopMonthly=null;
    }
    if(root!==view||!current())return;
    if(run && !ctl.signal.aborted)await tell("finished",{run});
    if(warning){
      view.replaceChildren();
      panel(h("h2",{},"Análisis pendiente"),h("p",{class:"sf-warn"},warning),btn("Ver el centro",showCenter));
    }else showCenter();
  }


  async function syncPage(ticket) {
    openOverlay(); mode="sync";
    const view=root, ctl=new AbortController();
    let job;
    const title=h("h2",{},"Sincronizando Google Fotos");
    const status=h("p",{role:"status"},"Comprobando la cuenta…");
    const progress=h("p",{class:"sf-muted"});
    const pause=()=>{ctl.abort(); status.textContent="Pausando…";};
    stopMonthly=pause;
    activityPanel(title,status,null,btn("Pausar (Esc)",pause),progress);
    const active=()=>root===view && !ctl.signal.aborted && current();
    try {
      for(let i=0;i<50 && !identity() && !ctl.signal.aborted;i++)await sleep(500);
      await selectAccount();
      if(!account||ticket.scope!==scope)throw Error("No pude verificar la cuenta del recorrido.");
      job=await SwipeSync.load(scope);
      if(!job.phase || job.run!==ticket.run || job.acct!==accountPath())throw Error("El recorrido cambió.");
      const phase=job.phase;
      const route=location.pathname.slice(job.acct.length).replace(/\/$/,"");
      if(phase==="photos"? !["","/photos"].includes(route):route!==SwipeSync.path[phase])throw Error("Google abrió otra sección.");
      title.textContent="Sincronizando · "+SwipeSync.label[phase];
      await loadGlobal(); await loadProtected(); await loadState();
      let empty=false;
      for(let n=0;n<40 && active() && !visibleTiles().length;n++){
        if(n>4 && /(?:papelera|archivo|biblioteca) (?:está |esta )?vací[oa]|(?:trash|archive) is empty|(?:elementos archivados|fotos archivadas) se guardar[áa]n aqu[íi]|(?:archived items|archived photos) (?:will )?(?:appear|show up) here|no hay (?:fotos|elementos)|nothing in (?:trash|archive)/i.test(document.body.innerText)) {empty=true;break;}
        await sleep(500);
      }
      if (!active()) throw Error("Recorrido interrumpido.");
      const own=async()=>{
        const state=await SwipeSync.load(scope);
        return active() && state.run===job.run && state.phase===phase && state.attempt===job.attempt;
      };
      if(!empty && !visibleTiles().length){
        if(phase==="photos") throw Error("No se reconoció la cuadrícula de Google Fotos.");
        job.warnings.push("No se pudo leer "+SwipeSync.label[phase]+".");
      } else if(!empty) {
        let processed=0;
        const flush=async batch=>{
          if(!batch.length || !await own()) throw Error("El recorrido se pausó o cambió.");
          await SwipeSync.record(scope,digItems(batch),phase,job);
          if(!await own())throw Error("El recorrido cambió.");
          progress.textContent=job.added+" nuevos · "+job.reused+" conocidos";
          processed+=batch.length; job.note="En curso · "+processed+" leídos en "+SwipeSync.label[phase];
          await SwipeSync.save(scope,job);
        };
        await scanGrid(active,n=>{status.textContent=n+" elementos encontrados";},true,
          {flush,trash:phase==="trash",limit:!job.full && phase==="photos"?300:Infinity});
      }
      if(!await own())throw Error("El recorrido se pausó o cambió.");
      if(phase!=="trash") {
        job.phase=phase==="photos" && job.full ? "archive":"trash";
        await nextPhase(job);
      } else {
        await SwipeSync.finish(scope,job);
        stopMonthly=null;
        if(active()){
          const pref=await SwipeInsights.read(scope,"preferences");
          if(job.daily || pref.enabled){
            if(!pref.paused)await tell("pump");
            await tell("finished",{run:job.run});
            if(active())showCenter();
          }else await analyzeLibrary(job.run);
        }
      }
    } catch(e){
      const note=ctl.signal.aborted?"Pausa solicitada. Se conservaron los lotes completados.":e.message;
      const latest=await SwipeSync.load(ticket.scope);
      if(job?.run===ticket.run && latest.run===ticket.run && latest.attempt===job.attempt)
        await SwipeSync.save(ticket.scope,{...latest,note});
      if(view===root){
        stopMonthly=null;
        view.replaceChildren();
        panel(h("h2",{},"Sincronización en pausa"),h("p",{class:"sf-warn"},note),
          current() && account ? btn("Ver sincronización",syncOptions) : null,btn("Cerrar",closeOverlay));
      }
    } finally {
      if(stopMonthly===pause)stopMonthly=null;
    }
  }

  if (hasChromeStorage && typeof SwipeSync !== "undefined") {
    chrome.runtime.onMessage.addListener((msg,sender,respond)=>{
      if(sender.id!==chrome.runtime.id||msg?.target!=="open-panel")return;
      if(mode==="worker"||watchingQueue)return respond(false);
      respond(true);
      if(root)root.focus();
      else launchPanel();
    });
    tell("take").then(async ticket=>{
      if(!ticket || root)return;
      if(ticket.task==="individual")return reviewIndividual(ticket);
      if(ticket.task==="batch")return runBatch(ticket);
      if(ticket.task==="trashCheck")return checkTrashGrid(ticket);
      if(ticket.task==="filter")return refreshFilter(ticket);
      if(ticket.task==="panel"){
        for(let n=0;n<50&&!identity();n++)await sleep(400);
        return launchPanel();
      }
      if(ticket.task!=="pump")return syncPage(ticket);
      for(let n=0;n<50&&!identity();n++)await sleep(400);
      await selectAccount();
      const valid=()=>!!account && scope===ticket.scope && current();
      openOverlay();mode="worker";
      document.title="Swipe Fotos · Análisis automático";
      const view=root,info=h("p",{role:"status"}),bar=h("progress",{max:"1",value:"0"});
      const stop=async()=>{
        const k=SwipeInsights.key(ticket.scope,"preferences");
        await store.set(k,{...await store.get(k),paused:true});
      };
      activityPanel(h("h2",{},"Análisis automático"),info,bar,btn("Pausar",stop),
        h("p",{class:"sf-muted"},"Puedes volver al panel. Deja esta pestaña abierta."));
      stopMonthly=stop;
      await SwipePump.start({scope:ticket.scope,run:ticket.run,measure:fetchSize,valid,
        paint:s=>{
          bar.max=s.total||1;bar.value=s.done||0;
          info.textContent=s.error || (s.status==="paused"?"En pausa":(s.done||0)+" de "+(s.total||0)+" analizados · "+(s.measured||0)+" tamaños · "+(s.status==="done"?"Finalizado":SwipePump.eta(s)));
        },
        finish:async()=>{
          stopMonthly=null;
          if(view===root)view.querySelector("button")?.remove();
          if(valid())await tell("finished",{run:ticket.run});
          if(root===view)panel(btn("Cerrar",closeOverlay));
        }
      });
    }).catch(()=>{});
  }


  const token = sessionStorage.getItem(MONTH_RUN);
  if (token && typeof SwipeLibrary !== "undefined" && hasChromeStorage) {
    sessionStorage.removeItem(MONTH_RUN);
    resumeMonth(token);
  }
})();
