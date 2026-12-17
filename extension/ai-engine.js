// Motor de IA local (CLIP) para Swipe Fotos.
// Corre 100 % en tu computador: el modelo se descarga una vez de huggingface.co
// y las fotos nunca salen del navegador.
import {
  env,
  AutoProcessor,
  AutoTokenizer,
  CLIPVisionModelWithProjection,
  CLIPTextModelWithProjection,
  RawImage,
} from "./lib/transformers.min.js";

const MODEL_ID = "Xenova/clip-vit-base-patch32";

let ready = null;
let processor, vision, tokenizer, textModel;
export let device = "wasm";

function l2norm(arr) {
  let s = 0;
  for (const v of arr) s += v * v;
  s = Math.sqrt(s) || 1;
  return Float32Array.from(arr, (v) => v / s);
}
const round = (emb) => Array.from(emb, (v) => Math.round(v * 1e4) / 1e4);

// gpu: usar la tarjeta gráfica (WebGPU) para las fotos. Descarga otro archivo (~176 MB)
// pero analiza bastante más rápido. Si falla, vuelve al modo normal.
export function init({ wasmPaths, onProgress, gpu = false } = {}) {
  if (ready) return ready;
  ready = (async () => {
    env.allowLocalModels = false;
    env.useBrowserCache = true;
    if (wasmPaths) env.backends.onnx.wasm.wasmPaths = wasmPaths;
    env.backends.onnx.wasm.numThreads = 1; // sin aislamiento entre orígenes no hay hilos
    const progress_callback = (p) => onProgress && onProgress(p);
    const cpu = { dtype: "q8", device: "wasm", progress_callback };
    [processor, tokenizer, textModel] = await Promise.all([
      AutoProcessor.from_pretrained(MODEL_ID, { progress_callback }),
      AutoTokenizer.from_pretrained(MODEL_ID, { progress_callback }),
      CLIPTextModelWithProjection.from_pretrained(MODEL_ID, cpu),
    ]);
    vision = null;
    if (gpu && typeof navigator !== "undefined" && navigator.gpu) {
      try {
        vision = await CLIPVisionModelWithProjection.from_pretrained(MODEL_ID, { dtype: "fp16", device: "webgpu", progress_callback });
        device = "webgpu";
      } catch (e) {
        console.warn("WebGPU no disponible, uso el modo normal", e);
      }
    }
    if (!vision) {
      vision = await CLIPVisionModelWithProjection.from_pretrained(MODEL_ID, cpu);
      device = "wasm";
    }
    return true;
  })();
  ready.catch(() => (ready = null));
  return ready;
}

// Vectores de textos (frases de categorías o búsquedas con palabras)
export async function embedText(texts) {
  await init();
  const inputs = tokenizer(texts, { padding: true, truncation: true });
  const { text_embeds } = await textModel(inputs);
  const dim = text_embeds.dims[1];
  return texts.map((_, i) => round(l2norm(text_embeds.data.slice(i * dim, (i + 1) * dim))));
}

// Calidad sin IA: nitidez (varianza del laplaciano) y brillo promedio, sobre la miniatura.
export function quality(raw) {
  const g = raw.clone().grayscale();
  const { data, width: w, height: h } = g;
  let sum = 0;
  for (let i = 0; i < data.length; i++) sum += data[i];
  const bright = sum / data.length;
  let n = 0, m = 0, m2 = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const lap = data[i - w] + data[i + w] + data[i - 1] + data[i + 1] - 4 * data[i];
      n++; const d = lap - m; m += d / n; m2 += d * (lap - m);
    }
  }
  return { sharp: Math.round(n > 1 ? m2 / (n - 1) : 0), bright: Math.round(bright) };
}

// images: [{ id, dataUrl }] → [{ id, emb:number[], sharp, bright } | { id, error }]
export async function analyze(images) {
  await init();
  const out = [];
  for (const im of images) {
    try {
      const raw = await RawImage.fromURL(im.dataUrl);
      const inputs = await processor(raw);
      let res;
      try {
        res = await vision(inputs);
      } catch (e) {
        if (device !== "webgpu") throw e;
        // La GPU falló: seguimos con el modo normal
        console.warn("Falla en GPU, cambio al modo normal", e);
        vision = await CLIPVisionModelWithProjection.from_pretrained(MODEL_ID, { dtype: "q8", device: "wasm" });
        device = "wasm";
        res = await vision(inputs);
      }
      out.push({ id: im.id, emb: round(l2norm(res.image_embeds.data)), ...quality(raw) });
    } catch (e) {
      out.push({ id: im.id, error: String((e && e.message) || e) });
    }
  }
  return out;
}
