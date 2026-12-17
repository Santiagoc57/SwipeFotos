/*
 * Swipe Fotos — revisa resultados de Google Fotos uno por uno.
 *
 * Reglas de seguridad (no cambiar):
 *  - Esta extensión NUNCA pulsa el botón de borrar/papelera ni el de archivar.
 *  - Solo hace clic en casillas de selección (role="checkbox") de fotos
 *    que el usuario marcó, y solo después de que confirme.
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
      try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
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
    const m = (a.getAttribute("href") || "").match(/\/photo\/([^/?#]+)/);
    return m ? m[1] : null;
  }
  function thumbUrl(a) {
    for (const n of [a, ...a.querySelectorAll("*")]) {
      const bg = n.style && n.style.backgroundImage;
      if (bg && bg.includes("usercontent")) {
        const m = bg.match(/url\(["']?(.*?)["']?\)/);
        if (m) return m[1];
      }
      if (n.tagName === "IMG" && n.src && n.src.includes("usercontent")) return n.src;
    }
    return null;
  }
  // Quita el sufijo de tamaño (=w258-h193-no...) y pide otro.
  function sizedUrl(url, size) {
    if (!url) return null;
    const [base, query] = url.split("?");
    return base.replace(/=[^/=]*$/, "") + "=" + size + (query ? "?" + query : "");
  }
  const visibleTiles = () => [...document.querySelectorAll(TILE_SEL)].filter(isVisible);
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
  // "Foto - Vertical - 18 oct 2021, 13:44:58" → "18 oct 2021, 13:44"
  function tileDate(a) {
    const last = (a.getAttribute("aria-label") || "").split(" - ").pop();
    return /\d{4}/.test(last) ? last.replace(/:\d\d$/, "") : "";
  }

  // =====================================================================
  // Ajustes (categorías, GPU) — se guardan en el navegador
  // =====================================================================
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
  const G_KEY = "swipefotos:global";
  // d: decisión por foto ('del'|'keep'|'arch'), t: cuándo, cat: categoría IA, why: 'dup'|'quality',
  // m: cuándo se marcó en Google Fotos, info: {date, s(búsqueda)}, searches: resumen por búsqueda
  let G = { d: {}, t: {}, cat: {}, why: {}, m: {}, info: {}, searches: {}, size: {} };
  async function loadGlobal() {
    const g = await store.get(G_KEY);
    if (g) G = { d: {}, t: {}, cat: {}, why: {}, m: {}, info: {}, searches: {}, size: {}, ...g };
  }
  let gTimer = null;
  function saveGlobal(now) {
    clearTimeout(gTimer);
    if (now) return store.set(G_KEY, G);
    gTimer = setTimeout(() => store.set(G_KEY, G), 400);
  }
  const dec = (id) => G.d[id];
  function setDec(id, kind, why) {
    G.d[id] = kind;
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
    delete G.d[id]; delete G.t[id]; delete G.why[id]; delete G.m[id];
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
  const keyFor = () => "swipefotos:" + searchKey();
  let S = null; // { label, items:[{id,thumb,video,date,idx}], history:[id], prior:n, lastMarked:{kind, ids} }
  function indexS() { if (S) S.byId = new Map(S.items.map((it) => [it.id, it])); }
  async function loadState() {
    S = (await store.get(keyFor())) || null;
    if (S && S.decisions) { // formato de la versión 0.3: pasar decisiones a la memoria global
      for (const [id, d] of Object.entries(S.decisions)) if (!G.d[id]) { G.d[id] = d; G.t[id] = S.createdAt || Date.now(); if (S.why && S.why[id]) G.why[id] = S.why[id]; }
      delete S.decisions; delete S.why;
      saveGlobal(true);
    }
    indexS();
    return S;
  }
  const saveState = () => { if (!S) return; const { byId, ...rest } = S; return store.set(keyFor(), rest); };
  const undecided = () => S.items.filter((it) => !dec(it.id));
  const countIn = (kind) => S.items.filter((it) => dec(it.id) === kind).length;

  // =====================================================================
  // IA local (ver ai-engine.js / offscreen.js)
  // =====================================================================
  const AI_TH = 0.75; // a partir de esta probabilidad se sugiere
  const AI = { res: new Map(), prompts: null, p: new Map(), mDel: null, mArch: null, n: 0, acc: null, sinceTrain: 0, device: null };
  const aiAvailable = () =>
    typeof window.__swipeFotosAiStub === "function" || (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.id);
  async function aiCall(msg) {
    if (typeof window.__swipeFotosAiStub === "function") return window.__swipeFotosAiStub(msg);
    return chrome.runtime.sendMessage({ ...msg, target: "ai" });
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
    if (AI.mDel || AI.mArch) return `🤖 Según tu gusto: ${kind} · parece ${p.label.toLowerCase()}${q}`;
    return `🤖 Parece ${p.label.toLowerCase()} (${Math.round(p.catProb * 100)} %)${q}`;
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
    saveGlobal(true);
    await saveState();
    if (pendingAiWork()) showAiOverview(); else showSwipe();
  }

  // =====================================================================
  // Interfaz: utilidades
  // =====================================================================
  let root = null;
  let mode = null;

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

  function openOverlay() {
    closeOverlay();
    root = h("div", { class: "sf-root", tabindex: "-1" });
    document.body.append(root);
    root.focus();
  }
  function closeOverlay() {
    if (root) { root.querySelectorAll("video").forEach((v) => v.pause()); root.remove(); }
    root = null;
    mode = null;
  }
  const panel = (...kids) => { const p = h("div", { class: "sf-panel" }, ...kids); root.append(p); return p; };
  const page = (...kids) => { const p = h("div", { class: "sf-summary" }, ...kids); root.append(p); return p; };

  // Bloquea atajos de Google Fotos mientras la revisión está abierta.
  window.addEventListener("keydown", (e) => {
    if (!root) return;
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test((e.target && e.target.tagName) || "");
    e.stopPropagation();
    e.stopImmediatePropagation();
    if (typing) return;
    if (mode === "swipe") onSwipeKey(e);
    else if (e.key === "Escape") closeOverlay();
  }, true);
  ["keyup", "keypress"].forEach((t) =>
    window.addEventListener(t, (e) => { if (root) { e.stopPropagation(); e.stopImmediatePropagation(); } }, true));

  // =====================================================================
  // Botón flotante y panel de inicio
  // =====================================================================
  const launcher = h("button", { class: "sf-launcher", title: "Swipe Fotos" }, "🔥 Revisar");
  launcher.addEventListener("click", () => start());
  setInterval(() => {
    const show = !root && visibleTiles().length > 0;
    if (show && !launcher.isConnected) document.body.append(launcher);
    if (!show && launcher.isConnected) launcher.remove();
  }, 1000);

  // Después de "Revisar por fecha" la página se recarga; arrancamos solos.
  (async () => {
    let flag = null;
    try { flag = sessionStorage.getItem("swipefotos:autostart"); sessionStorage.removeItem("swipefotos:autostart"); } catch {}
    if (!flag) return;
    for (let i = 0; i < 30 && !visibleTiles().length; i++) await sleep(1000);
    if (visibleTiles().length) start(true);
    else { await loadGlobal(); openOverlay(); panel(h("h2", {}, "Sin resultados"), h("p", {}, "Google Fotos no mostró fotos para esa fecha."), btn("Cerrar", closeOverlay)); }
  })();

  async function start(auto) {
    await Promise.all([loadSettings(), loadGlobal()]);
    await loadState();
    openOverlay();
    mode = "hub";
    if (auto && !S) return collect(false);
    const tools = h("div", { class: "sf-row" },
      btn("📅 Revisar por fecha", showDatePicker),
      btn("⚙️ Ajustes", showSettings),
      btn("📊 Estadísticas", showStats),
      btn("🛟 Selección y respaldo", showSafety),
      btn("Cerrar", closeOverlay));
    if (S && S.items && S.items.length) {
      const done = S.items.length - undecided().length;
      panel(h("h2", {}, `Swipe Fotos · ${S.label || searchLabel()}`),
        h("p", {}, `Revisión guardada: ${done} de ${S.items.length} fotos decididas.`),
        h("div", { class: "sf-row" },
          btn("Continuar", () => (done >= S.items.length ? showSummary() : analyzePhase()), "sf-primary"),
          btn("⚖️ Por peso", showBySize),
          btn("Volver a leer resultados", () => collect(true)),
          btn("Empezar de cero", resetSession, "sf-danger-outline")),
        tools);
    } else {
      const n = Object.keys(G.d).length;
      panel(h("h2", {}, `Swipe Fotos · ${searchLabel()}`),
        n ? h("p", { class: "sf-muted" }, `Llevas ${n} fotos decididas en total; las que ya decidiste no se vuelven a preguntar.`) : null,
        h("div", { class: "sf-row" }, btn("Revisar estos resultados", () => collect(false), "sf-primary")),
        tools);
    }
  }

  async function resetSession() {
    if (!confirm("¿Olvidar las decisiones de ESTA búsqueda? (Tus fotos no se tocan; las decisiones de otras búsquedas se mantienen.)")) return;
    if (S) for (const it of S.items) clearDec(it.id);
    saveGlobal(true);
    await store.remove(keyFor());
    S = null;
    collect(false);
  }

  // =====================================================================
  // Fase 1: leer todos los resultados
  // =====================================================================
  async function collect(keep) {
    openOverlay();
    mode = "collect";
    const status = h("p", {}, "Leyendo resultados… 0 fotos");
    let stop = false;
    panel(h("h2", {}, "Leyendo la búsqueda"), status,
      h("p", { class: "sf-muted" }, "La página se desplaza sola hacia abajo para cargar todas las fotos. Con miles de fotos puede tardar unos minutos."),
      btn("Detener y revisar las que llevo", () => (stop = true)));
    root.classList.add("sf-see-through");

    const prev = keep && S ? S : null;
    const items = [];
    const seen = new Set();
    const harvest = () => {
      for (const a of visibleTiles()) {
        const id = photoId(a);
        if (!id || seen.has(id)) continue;
        const thumb = thumbUrl(a);
        if (!thumb) continue; // aún sin cargar; se recoge en la siguiente pasada
        seen.add(id);
        items.push({ id, thumb, video: isVideo(a), date: tileDate(a), idx: items.length });
      }
    };
    const scroller = getScroller();
    scrollTo(scroller, 0);
    await sleep(600);
    let stuck = 0;
    while (!stop) {
      harvest();
      status.textContent = `Leyendo resultados… ${items.length} fotos`;
      const before = scroller.scrollTop;
      scrollTo(scroller, before + scroller.clientHeight * 0.8);
      await sleep(450);
      if (scroller.scrollTop <= before + 2) { stuck++; await sleep(700); harvest(); if (stuck >= 4) break; } else stuck = 0;
    }
    harvest();
    scrollTo(scroller, 0);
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
    saveGlobal(true);
    await saveState();
    analyzePhase();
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
    let skip = false;
    panel(h("h2", {}, "🤖 Analizando con IA"), status, h("div", { class: "sf-bar" }, bar),
      h("p", { class: "sf-muted" }, "La primera vez se descarga el modelo (unos 150 MB" + (SET.gpu ? ", más 176 MB para la GPU" : "") + "). Después queda guardado en Chrome. Tus fotos no salen de tu computador."),
      h("div", { class: "sf-row" }, btn("Saltar la IA", () => (skip = true))));
    try {
      // 1) resultados guardados: los de esta búsqueda y los de tus decisiones anteriores (para aprender)
      const recent = Object.keys(G.d).sort((a, b) => (G.t[b] || 0) - (G.t[a] || 0)).slice(0, 1500);
      const want = [...new Set([...S.items.map((it) => it.id), ...recent])].filter((id) => !AI.res.has(id));
      for (let i = 0; i < want.length && !skip; i += 300) {
        const r = await aiCall({ type: "cached", ids: want.slice(i, i + 300) });
        if (r && r.ok) for (const x of r.results) AI.res.set(x.id, x);
      }
      // 2) cargar el modelo (mostrando la descarga)
      if (!skip) {
        let initDone = false;
        const initP = aiCall({ type: "init", gpu: SET.gpu }).then((r) => {
          initDone = true;
          if (!r || !r.ok) throw new Error((r && r.error) || "no se pudo cargar la IA");
          AI.device = r.device;
        });
        while (!initDone && !skip) {
          const st = await aiCall({ type: "status" }).catch(() => null);
          const pr = st && st.progress;
          status.textContent = pr && pr.total ? `Descargando modelo… ${Math.round(pr.loaded / 1e6)} de ${Math.round(pr.total / 1e6)} MB` : "Cargando el modelo…";
          if (pr && pr.total) bar.style.width = (100 * pr.loaded) / pr.total + "%";
          await Promise.race([initP, sleep(800)]);
        }
        if (!skip) { await initP; await ensurePrompts(); }
      }
      // 3) analizar las que faltan, de a 8
      const todo = S.items.filter((it) => !AI.res.has(it.id));
      const t0 = Date.now();
      for (let i = 0; i < todo.length && !skip; i += 8) {
        const batch = todo.slice(i, i + 8);
        const images = (await Promise.all(batch.map(async (it) => {
          try { return { id: it.id, dataUrl: await thumbDataUrl(it.thumb) }; } catch { return null; }
        }))).filter(Boolean);
        if (images.length) {
          const r = await aiCall({ type: "analyze", images });
          if (!r || !r.ok) throw new Error((r && r.error) || "error de la IA");
          for (const x of r.results) if (!x.error) AI.res.set(x.id, x);
        }
        const done = Math.min(i + 8, todo.length);
        const secs = ((Date.now() - t0) / done) * (todo.length - done) / 1000;
        status.textContent = `Analizando fotos… ${done} de ${todo.length}` + (done > 8 ? ` · faltan ~${Math.ceil(secs)} s` : "") + (AI.device === "webgpu" ? " · usando GPU" : "");
        bar.style.width = (100 * done) / todo.length + "%";
      }
    } catch (e) {
      root.replaceChildren();
      panel(h("h2", {}, "La IA no pudo arrancar"), h("p", { class: "sf-warn" }, String(e.message || e)),
        h("p", {}, "Puedes seguir revisando sin IA."), btn("Revisar sin IA", showSwipe, "sf-primary"));
      return;
    }
    zs.clear();
    if (AI.prompts) for (const it of S.items) { const z = zsOf(it.id); if (z && !G.cat[it.id]) G.cat[it.id] = z.label; }
    retrain();
    reorderQueue();
    await saveState();
    if (!undecided().length) return showSummary(); // todo decidido (p. ej. en otras búsquedas)
    if (skip || !AI.prompts || !AI.res.size) return showSwipe();
    showAiOverview();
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
    q.addEventListener("keydown", (e) => { if (e.key === "Enter") go(); });
    page(
      h("h2", {}, "🤖 Lo que vio la IA"),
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
        btn("⚖️ Por peso", showBySize),
        btn("Ir al swipe una por una", showSwipe, any ? "" : "sf-primary")),
      h("h3", {}, "🔎 Buscar con palabras dentro de estos resultados"),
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
    const rows = groups.map((g, gi) => h("div", { class: "sf-dup" },
      h("div", { class: "sf-muted" }, `Grupo ${gi + 1} · ${g.length} fotos`),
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
      for (const [id, v] of choice) { setDec(id, v, "dup"); S.history.push(id); }
      await afterGrid();
    };
    page(h("h2", {}, `Fotos repetidas: ${groups.length} grupos` + (all.length > groups.length ? ` (primeros ${groups.length} de ${all.length})` : "")),
      h("p", { class: "sf-muted" }, "En cada grupo quedó en VERDE la foto más nítida (se conserva); las demás, en rojo, se marcan para eliminar. Toca cualquiera para cambiarla. Nada se borra todavía."),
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
  // Pide a Google solo el tamaño del archivo original (sin descargarlo).
  async function fetchSize(it) {
    const url = sizedUrl(it.thumb, it.video ? "dv" : "d");
    try {
      const r = await fetch(url, { method: "HEAD", credentials: "include" });
      const len = +r.headers.get("content-length");
      if (r.ok && len > 1) return len;
    } catch {}
    try {
      const ctl = new AbortController();
      const r = await fetch(url, { credentials: "include", headers: { Range: "bytes=0-0" }, signal: ctl.signal });
      const m = (r.headers.get("content-range") || "").match(/\/(\d+)/);
      const len = m ? +m[1] : r.status === 200 ? +r.headers.get("content-length") : 0;
      ctl.abort();
      if (len > 1) return len;
    } catch {}
    return null;
  }
  async function showBySize() {
    if (!S) return;
    openOverlay();
    mode = "size";
    const todo = S.items.filter((it) => G.size[it.id] == null);
    const status = h("p", {}, todo.length ? `Midiendo el peso… 0 de ${todo.length}` : "");
    const bar = h("div", { class: "sf-bar-fill" });
    let stop = false;
    panel(h("h2", {}, "⚖️ Midiendo el peso de cada foto"), status, h("div", { class: "sf-bar" }, bar),
      h("p", { class: "sf-muted" }, "Solo se le pregunta a Google el tamaño del archivo original; no se descarga nada. Se guarda para la próxima vez."),
      btn("Detener y ver las que llevo", () => (stop = true)));
    let done = 0, fails = 0;
    const queue = [...todo];
    const worker = async () => {
      while (queue.length && !stop) {
        const it = queue.shift();
        const b = await fetchSize(it);
        if (b) G.size[it.id] = b; else fails++;
        done++;
        status.textContent = `Midiendo el peso… ${done} de ${todo.length}`;
        bar.style.width = (100 * done) / todo.length + "%";
      }
    };
    await Promise.all(Array.from({ length: 6 }, worker));
    saveGlobal(true);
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
  const nextUndecided = () => S.items.findIndex((it) => !dec(it.id));

  function showSwipe() {
    openOverlay();
    mode = "swipe";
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
    root.append(
      h("div", { class: "sf-top" }, sw.counter, h("div", { class: "sf-bar" }, sw.bar), sw.meta),
      stage, sw.hint,
      h("div", { class: "sf-controls" },
        btn("← Eliminar", () => decide("del"), "sf-del"),
        btn("↓ Archivar", () => decide("arch"), "sf-arch"),
        btn("↶ Deshacer (Z)", undo),
        btn("↑ Conservar", () => decide("keep"), "sf-keep"),
        sw.sugBtn,
        AI.res.size && AI.prompts ? btn("🤖 IA", showAiOverview, "sf-ai") : null,
        btn("Terminar / resumen", showSummary),
        btn("Pausar (Esc)", closeOverlay)),
      h("div", { class: "sf-keys" }, "Teclas: ← eliminar · ↑ o → conservar · ↓ archivar · Z deshacer · Espacio ampliar · M sonido del video · Enter resumen"));
    enableDrag(stage);
    renderCurrent();
  }

  function renderCurrent() {
    const i = nextUndecided();
    if (i < 0) return showSummary();
    const it = S.items[i];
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
    const total = S.items.length, done = total - undecided().length;
    sw.counter.textContent = `${done + 1} / ${total}  ·  🗑 ${countIn("del")}  ·  📦 ${countIn("arch")}  ·  ✓ ${countIn("keep")}`;
    sw.meta.textContent = [it.video ? "▶ Video" : "", it.date, G.size[it.id] ? fmtSize(G.size[it.id]) : "", S.prior > 0 ? `${S.prior} ya revisadas en otras búsquedas` : ""].filter(Boolean).join("  ·  ");
    sw.bar.style.width = (100 * done) / total + "%";
    sw.hint.textContent = aiHint(it);
    const ns = AI.res.size && AI.prompts ? sugDel().length : 0;
    sw.sugBtn.textContent = `🤖 Sugeridas (${ns})`;
    sw.sugBtn.style.display = ns >= 3 ? "" : "none";
    // Precarga las siguientes 3
    sw.preload = S.items.slice(i + 1, i + 4).map((n) => { const p = new Image(); p.src = sizedUrl(n.thumb, size); return p; });
  }

  async function decide(kind) {
    const i = nextUndecided();
    if (i < 0) return;
    const id = S.items[i].id;
    setDec(id, kind);
    S.history.push(id);
    if (AI.res.size && ++AI.sinceTrain >= 10) { retrain(); reorderQueue(); }
    const t = { del: "translateX(-120%) rotate(-12deg)", keep: "translateY(-120%)", arch: "translateY(120%)" }[kind];
    for (const el of [sw.img, sw.video]) { el.style.transform = t; el.style.opacity = "0"; }
    saveGlobal(); saveState();
    await sleep(140);
    renderCurrent();
  }

  function undo() {
    const id = S.history.pop();
    if (!id) return;
    clearDec(id);
    saveGlobal(); saveState();
    // Mostrar de nuevo esa foto al frente de las pendientes.
    const idx = S.items.findIndex((it) => it.id === id);
    const first = nextUndecided();
    if (idx > first && first >= 0) { const [it] = S.items.splice(idx, 1); S.items.splice(first, 0, it); }
    if (mode === "swipe") renderCurrent(); else showSwipe();
  }

  function onSwipeKey(e) {
    const k = e.key;
    if (k === "ArrowLeft") { e.preventDefault(); decide("del"); }
    else if (k === "ArrowUp" || k === "ArrowRight") { e.preventDefault(); decide("keep"); }
    else if (k === "ArrowDown") { e.preventDefault(); decide("arch"); }
    else if (k === "z" || k === "Z" || k === "Backspace") { e.preventDefault(); undo(); }
    else if (k === " ") { e.preventDefault(); sw.zoom = !sw.zoom; root.classList.toggle("sf-zoomed", sw.zoom); renderCurrent(); }
    else if (k === "m" || k === "M") { sw.video.muted = !sw.video.muted; }
    else if (k === "Escape") closeOverlay();
    else if (k === "Enter") showSummary();
  }

  function enableDrag(stage) {
    let sx = 0, sy = 0, dragging = false;
    const els = () => [sw.img, sw.video];
    stage.addEventListener("pointerdown", (e) => { dragging = true; sx = e.clientX; sy = e.clientY; stage.setPointerCapture(e.pointerId); });
    stage.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      const dx = e.clientX - sx, dy = e.clientY - sy;
      for (const el of els()) el.style.transform = `translate(${dx}px, ${dy}px) rotate(${dx / 30}deg)`;
    });
    stage.addEventListener("pointerup", (e) => {
      if (!dragging) return;
      dragging = false;
      const dx = e.clientX - sx, dy = e.clientY - sy;
      if (dx < -120 && Math.abs(dx) > Math.abs(dy)) decide("del");
      else if (dy < -120) decide("keep");
      else if (dy > 120) decide("arch");
      else for (const el of els()) el.style.transform = "";
    });
  }

  // =====================================================================
  // Fase 3: resumen (rescatar antes de marcar)
  // =====================================================================
  function showSummary() {
    openOverlay();
    mode = "summary";
    const pending = undecided().length;
    const section = (kind, title, markLabel) => {
      const fresh = S.items.filter((it) => dec(it.id) === kind && !G.m[it.id]);
      const old = S.items.filter((it) => dec(it.id) === kind && G.m[it.id]);
      const head = h("h3", {});
      const markBtn = h("button", { class: "sf-btn " + (kind === "del" ? "sf-primary" : "sf-arch") });
      const grid = h("div", { class: "sf-grid" });
      let includeOld = false;
      const ids = () => [...fresh, ...(includeOld ? old : [])].filter((it) => dec(it.id) === kind).map((it) => it.id);
      const upd = () => {
        const n = ids().length;
        head.textContent = `${title}: ${n} fotos`;
        markBtn.textContent = `${markLabel} ${n} en Google Fotos…`;
        markBtn.disabled = n === 0;
      };
      for (const it of fresh) {
        const cell = h("div", { class: "sf-cell " + STATE_UI[kind][0], title: "Clic para cambiar de idea" },
          h("img", { src: sizedUrl(it.thumb, "w300-h300-c"), alt: "", loading: "lazy" }),
          h("span", { class: "sf-state" }, STATE_UI[kind][1]));
        cell.onclick = () => {
          // eliminar/archivar → conservar → (vuelve)
          const cur = dec(it.id);
          setDec(it.id, cur === kind ? "keep" : kind);
          cell.className = "sf-cell " + STATE_UI[dec(it.id)][0];
          cell.querySelector(".sf-state").textContent = STATE_UI[dec(it.id)][1];
          saveGlobal(); upd();
        };
        grid.append(cell);
      }
      markBtn.onclick = () => confirmAndMark(new Set(ids()), kind);
      upd();
      return h("div", { class: "sf-section" }, head,
        h("div", { class: "sf-row" }, markBtn,
          old.length ? h("label", { class: "sf-muted" },
            h("input", { type: "checkbox", onchange: (e) => { includeOld = e.target.checked; upd(); } }),
            ` incluir ${old.length} que ya marcaste antes (por si no terminaste de ${kind === "del" ? "borrarlas" : "archivarlas"})`) : null),
        fresh.length ? grid : h("p", { class: "sf-muted" }, "Ninguna nueva."));
    };
    const m = (S.label || "").toLowerCase().match(/^(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre) (\d{4})$/);
    page(
      h("h2", {}, `Resumen · ${S.label || searchLabel()}`),
      h("p", { class: "sf-muted" },
        pending ? `Aún te faltan ${pending} fotos por revisar (no se marcarán). ` : "",
        "Toca una foto para cambiar de idea. Al marcar, las fotos quedan SELECCIONADAS en Google Fotos y TÚ pulsas el botón final. Marca una tanda a la vez (primero eliminar, luego archivar)."),
      h("div", { class: "sf-row" },
        pending ? btn("Seguir revisando", showSwipe) : null,
        m ? btn("Siguiente mes →", () => goDate(nextMonth(m[1], +m[2]))) : null,
        btn("Cerrar", closeOverlay)),
      section("del", "🗑 Para eliminar", "Marcar"),
      section("arch", "📦 Para archivar", "Marcar"));
  }

  async function confirmAndMark(ids, kind) {
    if (!ids.size) return;
    const what = kind === "del" ? "eliminar (papelera)" : "archivar";
    if (!confirm(`Se van a SELECCIONAR ${ids.size} fotos en Google Fotos para ${what}.\n\nNo se borrará ni archivará nada todavía: después revisas la selección y pulsas TÚ el botón de Google.\n\n¿Continuar?`)) return;
    markInGrid(ids, kind);
  }

  // =====================================================================
  // Fase 4: marcar / desmarcar casillas en la cuadrícula
  // =====================================================================
  async function walkGrid(ids, wantChecked, onStatus, isStopped) {
    const done = new Set();
    const scroller = getScroller();
    // Hasta 2 pasadas de arriba abajo: la segunda recoge las que se escaparon.
    for (let pass = 1; pass <= 2 && !isStopped() && done.size < ids.size; pass++) {
      scrollTo(scroller, 0);
      await sleep(700);
      let stuck = 0;
      while (!isStopped() && done.size < ids.size) {
        for (const a of visibleTiles()) {
          const id = photoId(a);
          if (!id || !ids.has(id) || done.has(id)) continue;
          const box = checkboxFor(a);
          if (!box) continue; // no hay casilla segura para esta foto: no tocamos nada
          const is = box.getAttribute("aria-checked") === "true";
          if (is !== wantChecked) { box.click(); await sleep(80); }
          if ((box.getAttribute("aria-checked") === "true") === wantChecked) done.add(id);
        }
        onStatus(done.size, pass);
        const before = scroller.scrollTop;
        scrollTo(scroller, before + scroller.clientHeight * 0.7);
        await sleep(450);
        if (scroller.scrollTop <= before + 2) { stuck++; await sleep(600); if (stuck >= 3) break; } else stuck = 0;
      }
    }
    return done;
  }

  async function markInGrid(ids, kind) {
    openOverlay();
    mode = "mark";
    root.classList.add("sf-see-through");
    const status = h("p", {}, "Marcando…");
    let stop = false;
    panel(h("h2", {}, "Seleccionando en Google Fotos"), status, btn("Detener", () => (stop = true)));
    const marked = await walkGrid(ids, true, (n, pass) => (status.textContent = `Seleccionadas ${n} de ${ids.size}…` + (pass > 1 ? " (segunda pasada)" : "")), () => stop);
    const now = Date.now();
    for (const id of marked) G.m[id] = now;
    S.lastMarked = { kind, ids: [...marked], at: now };
    saveGlobal(true);
    await saveState();
    root.classList.remove("sf-see-through");
    root.replaceChildren();
    const missing = ids.size - marked.size;
    const howTo = kind === "del"
      ? "Si todo está bien, pulsa TÚ el icono de la papelera (🗑) arriba a la derecha. Quedan 60 días en la papelera."
      : "Si todo está bien, abre TÚ el menú ⋮ (arriba a la derecha) y elige “Archivar” (o pulsa Mayús + A).";
    panel(h("h2", {}, `Listo: ${marked.size} fotos seleccionadas`),
      missing ? h("p", { class: "sf-warn" }, `${missing} no se pudieron seleccionar (no aparecieron en la página o no encontré su casilla con seguridad).`) : null,
      h("p", {}, "Revisa el contador de seleccionadas arriba en Google Fotos. " + howTo),
      h("p", { class: "sf-muted" }, "Si algo no cuadra: pulsa la X de Google Fotos, o “🛟 Selección y respaldo → Quitar la selección”."),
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
    try { sessionStorage.setItem("swipefotos:autostart", "1"); } catch {}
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
    panel(h("h2", {}, "📅 Revisar por fecha"),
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
    page(h("h2", {}, "⚙️ Ajustes"),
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
    page(h("h2", {}, "📊 Estadísticas"),
      h("div", { class: "sf-stats" },
        [["Fotos decididas", ids.length], ["🗑 Para eliminar", c.del], ["📦 Para archivar", c.arch], ["✓ Conservadas", c.keep], ["Marcadas en Google Fotos", marked], ["Decididas esta semana", week], ["Espacio de las marcadas para eliminar", fmtSize(ids.filter((id) => G.d[id] === "del").reduce((a, id) => a + (G.size[id] || 0), 0)) ]]
          .map(([k, v]) => h("div", { class: "sf-stat" }, h("b", {}, String(v)), h("span", {}, k)))),
      h("h3", {}, "Eliminadas o archivadas por tipo"),
      h("div", {}, Object.entries(byCat).sort((a, b) => b[1] - a[1]).map(([k, v]) =>
        h("div", { class: "sf-barrow" }, h("span", { class: "sf-bl" }, k), h("div", { class: "sf-hbar" }, h("div", { style: `width:${(100 * v) / maxCat}%` })), h("span", {}, String(v))))),
      (why.dup || why.quality) ? h("p", { class: "sf-muted" }, `De las eliminadas: ${why.dup} eran repetidas y ${why.quality} borrosas u oscuras.`) : null,
      h("h3", {}, "Búsquedas revisadas"),
      searches.length ? h("table", { class: "sf-table" },
        h("tr", {}, h("th", {}, "Búsqueda"), h("th", {}, "Fotos"), h("th", {}, "Última vez")),
        searches.map((s) => h("tr", {}, h("td", {}, s.label), h("td", {}, String(s.n)), h("td", {}, fmt(s.at))))) : h("p", { class: "sf-muted" }, "Todavía ninguna."),
      h("p", { class: "sf-muted" }, "Google Fotos tiene en total ~15.000 fotos tuyas; esto cuenta solo las que pasaron por Swipe Fotos."),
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
    openOverlay();
    mode = "unmark";
    root.classList.add("sf-see-through");
    const status = h("p", {}, "Quitando selección…");
    let stop = false;
    panel(h("h2", {}, "Quitando la selección"), status, btn("Detener", () => (stop = true)));
    const ids = new Set(lm.ids);
    const done = await walkGrid(ids, false, (n) => (status.textContent = `Desmarcadas ${n} de ${ids.size}…`), () => stop);
    for (const id of done) delete G.m[id];
    S.lastMarked = null;
    saveGlobal(true); await saveState();
    root.classList.remove("sf-see-through");
    root.replaceChildren();
    panel(h("h2", {}, `Listo: ${done.size} fotos desmarcadas`),
      h("p", {}, "Tus decisiones siguen guardadas; puedes volver a marcarlas desde el resumen."), btn("Cerrar", closeOverlay, "sf-primary"));
  }
  function showSafety() {
    openOverlay();
    mode = "safety";
    const lm = S && S.lastMarked;
    panel(h("h2", {}, "🛟 Selección y respaldo"),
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
})();
