export interface NormalMapOptions {
  /** Gradient strength multiplier (default 1.8) */
  strength?: number;
  /** Weight of silhouette alpha-bevel vs luminance height (0..1, default 0.65) */
  bevel?: number;
}

/**
 * Pure CPU Sobel + Alpha-Silhouette Bevel 2D Normal Map generator (zero DOM dependency).
 * Produces OpenGL / Three.js tangent-space RGBA normal map matching Voksa Engine Phase 15.
 */
export function generateNormalMapPixels(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  options?: NormalMapOptions
): Uint8ClampedArray {
  const w = Math.max(0, Math.trunc(width));
  const h = Math.max(0, Math.trunc(height));
  const out = new Uint8ClampedArray(w * h * 4);
  if (w === 0 || h === 0 || rgba.length < w * h * 4) return out;

  const strength = Math.max(0.1, options?.strength ?? 1.8);
  const bevel = Math.max(0, Math.min(1, options?.bevel ?? 0.65));

  const alphaField = new Float32Array(w * h);
  const lumField = new Float32Array(w * h);

  for (let i = 0; i < w * h; i++) {
    const p = i * 4;
    const a = rgba[p + 3] / 255;
    alphaField[i] = a;
    if (a > 0.005) {
      lumField[i] =
        (0.299 * rgba[p] + 0.587 * rgba[p + 1] + 0.114 * rgba[p + 2]) / 255;
    }
  }

  const sampleAlpha = (x: number, y: number): number => {
    const cx = x < 0 ? 0 : x >= w ? w - 1 : x;
    const cy = y < 0 ? 0 : y >= h ? h - 1 : y;
    return alphaField[cy * w + cx];
  };

  const heightField = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      const a = alphaField[idx];
      if (a <= 0.005) {
        heightField[idx] = 0;
        continue;
      }

      const neighborAlphaAvg =
        (sampleAlpha(x - 1, y - 1) +
          sampleAlpha(x, y - 1) +
          sampleAlpha(x + 1, y - 1) +
          sampleAlpha(x - 1, y) +
          a +
          sampleAlpha(x + 1, y) +
          sampleAlpha(x - 1, y + 1) +
          sampleAlpha(x, y + 1) +
          sampleAlpha(x + 1, y + 1)) /
        9;

      const lum = lumField[idx];
      const relief = (1 - bevel) * lum + bevel * (0.42 * lum + 0.58 * neighborAlphaAvg);
      heightField[idx] = a * (0.25 + 0.75 * relief);
    }
  }

  const sampleH = (x: number, y: number): number => {
    const cx = x < 0 ? 0 : x >= w ? w - 1 : x;
    const cy = y < 0 ? 0 : y >= h ? h - 1 : y;
    return heightField[cy * w + cx];
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      const p = idx * 4;
      const srcAlpha = rgba[p + 3];

      if (srcAlpha === 0) {
        out[p] = 128;
        out[p + 1] = 128;
        out[p + 2] = 255;
        out[p + 3] = 0;
        continue;
      }

      const tl = sampleH(x - 1, y - 1);
      const tc = sampleH(x, y - 1);
      const tr = sampleH(x + 1, y - 1);
      const ml = sampleH(x - 1, y);
      const mr = sampleH(x + 1, y);
      const bl = sampleH(x - 1, y + 1);
      const bc = sampleH(x, y + 1);
      const br = sampleH(x + 1, y + 1);

      const dx = (tr + 2 * mr + br - (tl + 2 * ml + bl)) * 0.25;
      const dy = (bl + 2 * bc + br - (tl + 2 * tc + tr)) * 0.25;

      let nx = -dx * strength;
      let ny = dy * strength;
      let nz = 1.0;

      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;
      nz /= len;

      out[p] = Math.max(0, Math.min(255, Math.round((nx * 0.5 + 0.5) * 255)));
      out[p + 1] = Math.max(0, Math.min(255, Math.round((ny * 0.5 + 0.5) * 255)));
      out[p + 2] = Math.max(0, Math.min(255, Math.round((nz * 0.5 + 0.5) * 255)));
      out[p + 3] = srcAlpha;
    }
  }

  return out;
}

/**
 * Generates an offscreen canvas containing the tangent-space normal map of `sourceCanvas`.
 */
export function renderNormalMapCanvas(
  sourceCanvas: HTMLCanvasElement,
  options?: NormalMapOptions
): HTMLCanvasElement {
  const w = sourceCanvas.width;
  const h = sourceCanvas.height;
  const outCanvas = document.createElement('canvas');
  outCanvas.width = w;
  outCanvas.height = h;

  const srcCtx = sourceCanvas.getContext('2d');
  const outCtx = outCanvas.getContext('2d');
  if (!srcCtx || !outCtx || w === 0 || h === 0) return outCanvas;

  outCtx.imageSmoothingEnabled = false;
  const srcImage = srcCtx.getImageData(0, 0, w, h);
  const normalPixels = generateNormalMapPixels(srcImage.data, w, h, options);
  const normalImage = outCtx.createImageData(w, h);
  normalImage.data.set(normalPixels);
  outCtx.putImageData(normalImage, 0, 0);
  return outCanvas;
}
