import type { GridPoint, PixelColor } from '../types/editor';

const rgbaCache = new Map<string, [number, number, number, number]>();

export function normalizeColor(color: PixelColor | undefined): PixelColor {
  if (!color) return null;
  const trimmed = color.trim().toLowerCase();
  if (!trimmed || trimmed === 'transparent' || trimmed === 'none') return null;

  if (trimmed.startsWith('#')) {
    const hex = trimmed.slice(1);
    if (hex.length === 3) {
      const r = hex[0] + hex[0];
      const g = hex[1] + hex[1];
      const b = hex[2] + hex[2];
      return `#${r}${g}${b}`;
    }
    if (hex.length === 4) {
      const r = hex[0] + hex[0];
      const g = hex[1] + hex[1];
      const b = hex[2] + hex[2];
      const a = hex[3] + hex[3];
      if (a === '00') return null;
      return a === 'ff' ? `#${r}${g}${b}` : `#${r}${g}${b}${a}`;
    }
    if (hex.length === 6 && /^[0-9a-f]{6}$/.test(hex)) {
      return `#${hex}`;
    }
    if (hex.length === 8 && /^[0-9a-f]{8}$/.test(hex)) {
      if (hex.slice(6, 8) === '00') return null;
      return hex.slice(6, 8) === 'ff' ? `#${hex.slice(0, 6)}` : `#${hex}`;
    }
  }

  return trimmed;
}

export function hexToRgba(color: string): [number, number, number, number] {
  const cached = rgbaCache.get(color);
  if (cached) return cached;

  const norm = normalizeColor(color);
  if (!norm || !norm.startsWith('#')) {
    return [0, 0, 0, 0];
  }

  const hex = norm.slice(1);
  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);
  const a = hex.length === 8 ? parseInt(hex.slice(6, 8), 16) : 255;

  const tuple: [number, number, number, number] = [r, g, b, a];
  rgbaCache.set(color, tuple);
  return tuple;
}

export function rgbToHex(r: number, g: number, b: number, a = 255): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  const toHex = (n: number) => clamp(n).toString(16).padStart(2, '0');
  const base = `#${toHex(r)}${toHex(g)}${toHex(b)}`;
  const alpha = clamp(a);
  return alpha < 255 ? `${base}${toHex(alpha)}` : base;
}

export function hslToHex(h: number, s: number, l: number): string {
  const hue = ((h % 360) + 360) % 360;
  const sat = Math.max(0, Math.min(100, s)) / 100;
  const light = Math.max(0, Math.min(100, l)) / 100;

  const c = (1 - Math.abs(2 * light - 1)) * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = light - c / 2;

  let r = 0;
  let g = 0;
  let b = 0;

  if (hue < 60) {
    r = c; g = x; b = 0;
  } else if (hue < 120) {
    r = x; g = c; b = 0;
  } else if (hue < 180) {
    r = 0; g = c; b = x;
  } else if (hue < 240) {
    r = 0; g = x; b = c;
  } else if (hue < 300) {
    r = x; g = 0; b = c;
  } else {
    r = c; g = 0; b = x;
  }

  return rgbToHex((r + m) * 255, (g + m) * 255, (b + m) * 255);
}

export function hexToHsl(hex: string): { h: number; s: number; l: number } {
  const [rRaw, gRaw, bRaw] = hexToRgba(hex);
  const r = rRaw / 255;
  const g = gRaw / 255;
  const b = bRaw / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;

  let h = 0;
  const l = (max + min) / 2;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));

  if (d !== 0) {
    if (max === r) {
      h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
    } else if (max === g) {
      h = ((b - r) / d + 2) * 60;
    } else {
      h = ((r - g) / d + 4) * 60;
    }
  }

  return {
    h: Math.round(h),
    s: Math.round(s * 100),
    l: Math.round(l * 100),
  };
}

/**
 * Bresenham's line algorithm returning all integer pixel coordinates from (x0, y0) to (x1, y1).
 */
export function bresenhamLine(x0: number, y0: number, x1: number, y1: number): GridPoint[] {
  const points: GridPoint[] = [];
  let cx = Math.trunc(x0);
  let cy = Math.trunc(y0);
  const tx = Math.trunc(x1);
  const ty = Math.trunc(y1);

  const dx = Math.abs(tx - cx);
  const dy = Math.abs(ty - cy);
  const sx = cx < tx ? 1 : -1;
  const sy = cy < ty ? 1 : -1;
  let err = dx - dy;

  while (true) {
    points.push({ x: cx, y: cy });
    if (cx === tx && cy === ty) break;
    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      cx += sx;
    }
    if (e2 < dx) {
      err += dx;
      cy += sy;
    }
  }

  return points;
}

/**
 * Generates integer pixel coordinates for an axis-aligned rectangle from (x0, y0) to (x1, y1).
 */
export function rectanglePixels(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  filled = false
): GridPoint[] {
  const minX = Math.min(Math.trunc(x0), Math.trunc(x1));
  const maxX = Math.max(Math.trunc(x0), Math.trunc(x1));
  const minY = Math.min(Math.trunc(y0), Math.trunc(y1));
  const maxY = Math.max(Math.trunc(y0), Math.trunc(y1));

  const points: GridPoint[] = [];
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      if (filled || x === minX || x === maxX || y === minY || y === maxY) {
        points.push({ x, y });
      }
    }
  }
  return points;
}

/**
 * Contiguous 4-directional flood fill returning modified pixel indices.
 */
export function computeFloodFillIndices(
  pixels: PixelColor[],
  width: number,
  height: number,
  startX: number,
  startY: number,
  replacementColor: PixelColor
): number[] {
  if (startX < 0 || startX >= width || startY < 0 || startY >= height) return [];

  const normReplacement = normalizeColor(replacementColor);
  const startIdx = startY * width + startX;
  const targetColor = normalizeColor(pixels[startIdx]);

  if (targetColor === normReplacement) return [];

  const visited = new Uint8Array(width * height);
  const queue = new Int32Array(width * height);
  let head = 0;
  let tail = 0;

  queue[tail++] = startIdx;
  visited[startIdx] = 1;

  const filled: number[] = [];

  while (head < tail) {
    const idx = queue[head++];
    if (normalizeColor(pixels[idx]) !== targetColor) continue;

    filled.push(idx);
    const x = idx % width;
    const y = (idx - x) / width;

    if (x > 0) {
      const left = idx - 1;
      if (!visited[left]) {
        visited[left] = 1;
        queue[tail++] = left;
      }
    }
    if (x < width - 1) {
      const right = idx + 1;
      if (!visited[right]) {
        visited[right] = 1;
        queue[tail++] = right;
      }
    }
    if (y > 0) {
      const up = idx - width;
      if (!visited[up]) {
        visited[up] = 1;
        queue[tail++] = up;
      }
    }
    if (y < height - 1) {
      const down = idx + width;
      if (!visited[down]) {
        visited[down] = 1;
        queue[tail++] = down;
      }
    }
  }

  return filled;
}
