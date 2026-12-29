// Obarví šedý obrázek dina podle masky, která určuje jeho barevné oblasti.
const cache = new Map();
const load = src => {
  if (!cache.has(src)) cache.set(src, new Promise((ok, fail) => {
    const im = new Image();
    im.onload = () => ok(im);
    im.onerror = () => { cache.delete(src); fail(new Error('Obrázek ' + src)); };
    im.src = src;
  }));
  return cache.get(src);
};

export async function paint(canvas, sp, colors, palette) {
  // Zabrání tomu, aby starší požadavek překreslil novější.
  const token = canvas._paint = {};
  if (!sp.img) return;
  const rgb = [0, 1, 2, 3, 4, 5].map(i => sp.regions[i] && palette[colors?.[i]]?.slice(1));
  const colored = sp.mask && rgb.some(Boolean);
  const [img, mask] = await Promise.all([load(`img/${sp.img}.webp`), colored ? load(`img/${sp.img}_m.webp`) : null]);
  if (canvas._paint !== token) return; // mezitím přišel novější požadavek
  const w = canvas.width = img.naturalWidth, h = canvas.height = img.naturalHeight;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (mask) {
    ctx.drawImage(mask, 0, 0, w, h);
    const m = ctx.getImageData(0, 0, w, h).data;
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0);
    const out = ctx.getImageData(0, 0, w, h), d = out.data;
    for (let p = 0; p < d.length; p += 4) {
      if (!d[p + 3]) continue;
      const r = m[p], g = m[p + 1], b = m[p + 2];
      // Podíl bodu v oblastech 0 až 5: červená, zelená, modrá, tyrkysová, žlutá a fialová v masce
      const part = [r - g - b, g - r - b, b - r - g, Math.min(g, b), Math.min(r, g), Math.min(r, b)];
      for (let i = 0; i < 6; i++) {
        if (part[i] <= 0 || !rgb[i]) continue;
        const a = part[i] / 255;
        // Barva se přičte k šedému základu, takže stíny zůstanou vidět.
        for (let c = 0; c < 3; c++) d[p + c] = a * Math.min(255, Math.max(0, d[p + c] + rgb[i][c] - 128)) + (1 - a) * d[p + c];
      }
    }
    ctx.putImageData(out, 0, 0);
  } else ctx.drawImage(img, 0, 0);
}
