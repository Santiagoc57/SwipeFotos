// Intermediario: la página de Google Fotos le pide cosas a la IA a través de aquí.
let creating = null;

async function ensureOffscreen() {
  const url = chrome.runtime.getURL("offscreen.html");
  const existing = await chrome.runtime.getContexts({ contextTypes: ["OFFSCREEN_DOCUMENT"], documentUrls: [url] });
  if (existing.length) return;
  if (!creating) {
    creating = chrome.offscreen.createDocument({
      url: "offscreen.html",
      reasons: ["WORKERS"],
      justification: "Ejecutar el modelo de IA local que clasifica las fotos",
    }).finally(() => (creating = null));
  }
  await creating;
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || msg.target !== "ai") return;
  (async () => {
    try {
      // "restart": cerrar la IA para que vuelva a arrancar con otra configuración (p. ej. GPU)
      if (msg.type === "restart") {
        const url = chrome.runtime.getURL("offscreen.html");
        const ex = await chrome.runtime.getContexts({ contextTypes: ["OFFSCREEN_DOCUMENT"], documentUrls: [url] });
        if (ex.length) await chrome.offscreen.closeDocument();
        return sendResponse({ ok: true });
      }
      await ensureOffscreen();
      // Recién creado, el documento tarda un momento en empezar a escuchar.
      let res, lastErr;
      for (let i = 0; i < 40; i++) {
        try { res = await chrome.runtime.sendMessage({ ...msg, target: "offscreen" }); lastErr = null; break; }
        catch (e) { lastErr = e; await new Promise((r) => setTimeout(r, 250)); }
      }
      if (lastErr) throw lastErr;
      sendResponse(res);
    } catch (e) {
      sendResponse({ ok: false, error: String(e && e.message || e) });
    }
  })();
  return true;
});
