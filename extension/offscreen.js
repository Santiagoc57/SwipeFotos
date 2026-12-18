// Documento oculto de la extensión donde corre la IA (las páginas de la
// extensión sí pueden ejecutar WebAssembly; la página de Google Fotos no).
import { init, analyze, embedText, device } from "./ai-engine.js";

// Caché de resultados por foto en IndexedDB, para no recalcular.
const DB = new Promise((res, rej) => {
  const r = indexedDB.open("swipefotos-ai", 1);
  r.onupgradeneeded = () => r.result.createObjectStore("emb");
  r.onsuccess = () => res(r.result);
  r.onerror = () => rej(r.error);
});
async function cacheGet(scope, ids) {
  const db = await DB;
  return Promise.all(ids.map((id) => new Promise((res) => {
    const q = db.transaction("emb").objectStore("emb").get([scope, id]);
    q.onsuccess = () => res(q.result || null);
    q.onerror = () => res(null);
  })));
}
async function cachePut(scope, items) {
  const db = await DB;
  const tx = db.transaction("emb", "readwrite");
  for (const it of items) if (!it.error) tx.objectStore("emb").put(it, [scope, it.id]);
  return new Promise((res) => (tx.oncomplete = tx.onerror = () => res()));
}

let lastProgress = null;
let gpu = false;
const startInit = () =>
  init({
    gpu,
    wasmPaths: chrome.runtime.getURL("lib/"),
    onProgress: (p) => { if (p && p.status === "progress") lastProgress = { file: p.file, loaded: p.loaded, total: p.total }; },
  });

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || msg.target !== "offscreen") return;
  (async () => {
    try {
      if (msg.type === "status") return sendResponse({ ok: true, progress: lastProgress, device });
      if (msg.type === "init") { gpu = !!msg.gpu; await startInit(); return sendResponse({ ok: true, device }); }
      if (msg.type === "cached") {
        const hits = await cacheGet(msg.scope, msg.ids);
        // Resultados viejos sin nitidez/brillo se vuelven a analizar
        return sendResponse({ ok: true, results: hits.filter((x) => x && x.sharp != null) });
      }
      if (msg.type === "analyze") {
        await startInit();
        const res = await analyze(msg.images);
        await cachePut(msg.scope, res);
        return sendResponse({ ok: true, results: res });
      }
      if (msg.type === "embedText") {
        await startInit();
        return sendResponse({ ok: true, embs: await embedText(msg.texts) });
      }
      sendResponse({ ok: false, error: "tipo desconocido" });
    } catch (e) {
      sendResponse({ ok: false, error: String((e && e.message) || e) });
    }
  })();
  return true;
});
