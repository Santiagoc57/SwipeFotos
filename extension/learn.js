// Aprende tu gusto: regresión logística sobre los vectores de la IA.
// Entrada: vectores (512 números) de fotos que ya decidiste; salida: probabilidad de "eliminar".
var SwipeLearn = (() => {
  function train(X, y, { epochs = 200, lr = 0.5, l2 = 1e-3 } = {}) {
    const n = X.length, d = X[0].length;
    const w = new Float64Array(d);
    let b = 0;
    // Pesar las clases para que no domine la más numerosa
    const pos = y.reduce((s, v) => s + v, 0), neg = n - pos;
    const wPos = n / (2 * Math.max(pos, 1)), wNeg = n / (2 * Math.max(neg, 1));
    for (let ep = 0; ep < epochs; ep++) {
      const gw = new Float64Array(d);
      let gb = 0;
      for (let i = 0; i < n; i++) {
        const xi = X[i];
        let z = b;
        for (let j = 0; j < d; j++) z += w[j] * xi[j];
        const p = 1 / (1 + Math.exp(-z));
        const err = (p - y[i]) * (y[i] ? wPos : wNeg);
        for (let j = 0; j < d; j++) gw[j] += err * xi[j];
        gb += err;
      }
      for (let j = 0; j < d; j++) w[j] -= lr * (gw[j] / n + l2 * w[j]);
      b -= lr * (gb / n);
    }
    return { w, b };
  }

  function predict(model, x) {
    let z = model.b;
    for (let j = 0; j < x.length; j++) z += model.w[j] * x[j];
    return 1 / (1 + Math.exp(-z));
  }

  // Exactitud estimada dejando fuera un 20 % (para no presumir de más)
  function holdoutAccuracy(X, y) {
    const n = X.length;
    if (n < 20) return null;
    const idx = [...Array(n).keys()].sort((a, b) => ((a * 7919) % n) - ((b * 7919) % n));
    const cut = Math.floor(n * 0.8);
    const tr = idx.slice(0, cut), te = idx.slice(cut);
    const m = train(tr.map((i) => X[i]), tr.map((i) => y[i]), { epochs: 120 });
    let ok = 0;
    for (const i of te) ok += (predict(m, X[i]) >= 0.5) === (y[i] === 1) ? 1 : 0;
    return ok / te.length;
  }

  return { train, predict, holdoutAccuracy };
})();
