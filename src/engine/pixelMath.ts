import type {
  Cel,
  GridPoint,
  PixelBuffer,
  PixelColor,
  PixelPoint,
  SelectionRect,
  SymmetryConfig,
} from '../types/editor';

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
 * Generates integer pixel coordinates for an axis-aligned ellipse inside bounding box (x0, y0)..(x1, y1).
 */
export function ellipsePixels(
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
  const w = maxX - minX + 1;
  const h = maxY - minY + 1;

  if (w <= 2 || h <= 2) {
    return rectanglePixels(minX, minY, maxX, maxY, true);
  }

  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const rx = w / 2;
  const ry = h / 2;
  const inside = new Uint8Array(w * h);

  for (let py = 0; py < h; py++) {
    const dy = (minY + py - cy) / ry;
    const dy2 = dy * dy;
    for (let px = 0; px < w; px++) {
      const dx = (minX + px - cx) / rx;
      if (dx * dx + dy2 <= 1.0) {
        inside[py * w + px] = 1;
      }
    }
  }

  const points: GridPoint[] = [];
  for (let py = 0; py < h; py++) {
    for (let px = 0; px < w; px++) {
      const idx = py * w + px;
      if (!inside[idx]) continue;
      if (filled) {
        points.push({ x: minX + px, y: minY + py });
      } else {
        const onEdge =
          px === 0 ||
          px === w - 1 ||
          py === 0 ||
          py === h - 1 ||
          !inside[idx - 1] ||
          !inside[idx + 1] ||
          !inside[idx - w] ||
          !inside[idx + w];
        if (onEdge) {
          points.push({ x: minX + px, y: minY + py });
        }
      }
    }
  }
  return points;
}

/**
 * Constrains drag endpoint to a 1:1 square/circle bounding box (Illustrator/CorelDRAW Shift behavior).
 */
export function constrainSquareEnd(
  x0: number,
  y0: number,
  x1: number,
  y1: number
): GridPoint {
  const dx = Math.trunc(x1) - Math.trunc(x0);
  const dy = Math.trunc(y1) - Math.trunc(y0);
  const side = Math.max(Math.abs(dx), Math.abs(dy));
  return {
    x: Math.trunc(x0) + (dx < 0 ? -side : side),
    y: Math.trunc(y0) + (dy < 0 ? -side : side),
  };
}

/**
 * Snaps a line endpoint to the nearest 45-degree increment (0°, 45°, 90°, ...).
 */
export function constrainLine45End(
  x0: number,
  y0: number,
  x1: number,
  y1: number
): GridPoint {
  const sx = Math.trunc(x0);
  const sy = Math.trunc(y0);
  const dx = Math.trunc(x1) - sx;
  const dy = Math.trunc(y1) - sy;
  if (dx === 0 && dy === 0) return { x: sx, y: sy };

  const angle = Math.atan2(dy, dx);
  const snapped = Math.round(angle / (Math.PI / 4)) * (Math.PI / 4);
  const dist = Math.hypot(dx, dy);
  const cos = Math.cos(snapped);
  const sin = Math.sin(snapped);

  // For exact 45° diagonals keep equal |dx| == |dy| so Bresenham renders a true 1:1 diagonal
  if (Math.abs(Math.abs(cos) - Math.abs(sin)) < 0.01) {
    const step = Math.round(dist / Math.SQRT2);
    return {
      x: sx + (cos >= 0 ? step : -step),
      y: sy + (sin >= 0 ? step : -step),
    };
  }
  return {
    x: sx + Math.round(cos * dist),
    y: sy + Math.round(sin * dist),
  };
}

/**
 * Expands pixel edits across active horizontal/vertical canvas symmetry axes.
 */
export function expandSymmetricPixels(
  pixels: PixelPoint[],
  canvasW: number,
  canvasH: number,
  symmetry: SymmetryConfig
): PixelPoint[] {
  if (!symmetry.horizontal && !symmetry.vertical) return pixels;

  const map = new Map<string, PixelPoint>();
  const add = (x: number, y: number, color: PixelColor) => {
    if (x < 0 || x >= canvasW || y < 0 || y >= canvasH) return;
    map.set(`${x},${y}`, { x, y, color });
  };

  for (let i = 0; i < pixels.length; i++) {
    const { x, y, color } = pixels[i];
    const mx = canvasW - 1 - x;
    const my = canvasH - 1 - y;
    add(x, y, color);
    if (symmetry.horizontal) add(mx, y, color);
    if (symmetry.vertical) add(x, my, color);
    if (symmetry.horizontal && symmetry.vertical) add(mx, my, color);
  }
  return Array.from(map.values());
}

/**
 * Extracts a rectangular pixel buffer from a Cel.
 */
export function extractPixelBuffer(cel: Cel, rect: SelectionRect): PixelBuffer {
  const width = Math.max(1, Math.trunc(rect.width));
  const height = Math.max(1, Math.trunc(rect.height));
  const rx = Math.trunc(rect.x);
  const ry = Math.trunc(rect.y);
  const pixels = new Array<PixelColor>(width * height).fill(null);

  for (let py = 0; py < height; py++) {
    const sy = ry + py;
    if (sy < 0 || sy >= cel.height) continue;
    for (let px = 0; px < width; px++) {
      const sx = rx + px;
      if (sx < 0 || sx >= cel.width) continue;
      pixels[py * width + px] = cel.pixels[sy * cel.width + sx] ?? null;
    }
  }
  return { width, height, pixels };
}

/**
 * Scales a pixel buffer using crisp nearest-neighbor resampling (zero blur).
 */
export function scalePixelBufferNearest(
  srcPixels: PixelColor[],
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number
): PixelColor[] {
  const safeDstW = Math.max(1, Math.trunc(dstW));
  const safeDstH = Math.max(1, Math.trunc(dstH));
  if (safeDstW === srcW && safeDstH === srcH) {
    return srcPixels.slice();
  }

  const out = new Array<PixelColor>(safeDstW * safeDstH).fill(null);
  for (let y = 0; y < safeDstH; y++) {
    const sy = Math.min(srcH - 1, Math.floor((y * srcH) / safeDstH));
    for (let x = 0; x < safeDstW; x++) {
      const sx = Math.min(srcW - 1, Math.floor((x * srcW) / safeDstW));
      out[y * safeDstW + x] = srcPixels[sy * srcW + sx] ?? null;
    }
  }
  return out;
}

/**
 * Flips a pixel buffer horizontally or vertically.
 */
export function flipPixelBuffer(
  srcPixels: PixelColor[],
  width: number,
  height: number,
  axis: 'horizontal' | 'vertical'
): PixelColor[] {
  const out = new Array<PixelColor>(width * height).fill(null);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const nx = axis === 'horizontal' ? width - 1 - x : x;
      const ny = axis === 'vertical' ? height - 1 - y : y;
      out[ny * width + nx] = srcPixels[y * width + x] ?? null;
    }
  }
  return out;
}

/**
 * Rotates a pixel buffer 90 degrees clockwise or counter-clockwise.
 */
export function rotatePixelBuffer90(
  srcPixels: PixelColor[],
  width: number,
  height: number,
  direction: 'cw' | 'ccw'
): PixelBuffer {
  const nextW = height;
  const nextH = width;
  const out = new Array<PixelColor>(nextW * nextH).fill(null);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const color = srcPixels[y * width + x] ?? null;
      if (direction === 'cw') {
        const nx = height - 1 - y;
        const ny = x;
        out[ny * nextW + nx] = color;
      } else {
        const nx = y;
        const ny = width - 1 - x;
        out[ny * nextW + nx] = color;
      }
    }
  }
  return { width: nextW, height: nextH, pixels: out };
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
