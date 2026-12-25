import type { Cel, FloatingSelection, PixelColor, PixelPoint, Project } from '../types/editor';
import { hexToRgba, scalePixelBufferNearest } from './pixelMath';

export interface StrokePreview {
  layerId: string;
  frameIndex: number;
  pixels: PixelPoint[];
}

// Reusable offscreen canvas cache to prevent per-frame DOM allocations
const offscreenPool = new Map<string, HTMLCanvasElement>();

function getOffscreenCanvas(key: string, width: number, height: number): HTMLCanvasElement {
  let canvas = offscreenPool.get(key);
  if (!canvas) {
    canvas = document.createElement('canvas');
    offscreenPool.set(key, canvas);
  }
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  return canvas;
}

/**
 * Writes a single Cel (plus optional ephemeral stroke preview overrides) into an ImageData buffer.
 */
export function writeCelToImageData(
  cel: Cel,
  imageData: ImageData,
  previewOverrides?: Map<number, PixelColor>
): void {
  const { width, height, pixels } = cel;
  const data = imageData.data;
  const total = width * height;

  for (let i = 0; i < total; i++) {
    const color = previewOverrides && previewOverrides.has(i) ? previewOverrides.get(i)! : pixels[i];
    const offset = i * 4;

    if (!color) {
      data[offset] = 0;
      data[offset + 1] = 0;
      data[offset + 2] = 0;
      data[offset + 3] = 0;
    } else {
      const [r, g, b, a] = hexToRgba(color);
      data[offset] = r;
      data[offset + 1] = g;
      data[offset + 2] = b;
      data[offset + 3] = a;
    }
  }
}

/**
 * Renders all visible layers of a given frameIndex onto an offscreen canvas of size (project.width x project.height).
 */
export function renderCompositeFrame(
  project: Project,
  frameIndex: number,
  targetCanvas?: HTMLCanvasElement,
  strokePreview?: StrokePreview | null,
  poolPrefix = 'composite',
  floatingSelection?: FloatingSelection | null,
  layerFilter: 'all' | 'color' | 'normal' = 'all'
): HTMLCanvasElement {
  const { width, height, layers } = project;
  const out = targetCanvas ?? getOffscreenCanvas(`${poolPrefix}_out`, width, height);
  if (out.width !== width) out.width = width;
  if (out.height !== height) out.height = height;

  const outCtx = out.getContext('2d')!;
  outCtx.imageSmoothingEnabled = false;
  outCtx.clearRect(0, 0, width, height);

  if (frameIndex < 0 || frameIndex >= project.frames.length) {
    return out;
  }

  const layerCanvas = getOffscreenCanvas(`${poolPrefix}_layer`, width, height);
  const layerCtx = layerCanvas.getContext('2d')!;
  layerCtx.imageSmoothingEnabled = false;
  const imgData = layerCtx.createImageData(width, height);

  let previewMap: Map<number, PixelColor> | undefined;
  if (strokePreview && strokePreview.frameIndex === frameIndex && strokePreview.pixels.length > 0) {
    previewMap = new Map<number, PixelColor>();
    for (let i = 0; i < strokePreview.pixels.length; i++) {
      const p = strokePreview.pixels[i];
      const x = Math.trunc(p.x);
      const y = Math.trunc(p.y);
      if (x >= 0 && x < width && y >= 0 && y < height) {
        previewMap.set(y * width + x, p.color);
      }
    }
  }

  let floatMap: Map<number, PixelColor> | undefined;
  if (
    floatingSelection &&
    floatingSelection.frameIndex === frameIndex &&
    floatingSelection.width > 0 &&
    floatingSelection.height > 0
  ) {
    floatMap = new Map<number, PixelColor>();
    if (floatingSelection.originRect) {
      const { x: ox, y: oy, width: ow, height: oh } = floatingSelection.originRect;
      for (let py = oy; py < oy + oh; py++) {
        if (py < 0 || py >= height) continue;
        for (let px = ox; px < ox + ow; px++) {
          if (px < 0 || px >= width) continue;
          floatMap.set(py * width + px, null);
        }
      }
    }
    const scaled = scalePixelBufferNearest(
      floatingSelection.srcPixels,
      floatingSelection.srcWidth,
      floatingSelection.srcHeight,
      floatingSelection.width,
      floatingSelection.height
    );
    const fx = Math.trunc(floatingSelection.x);
    const fy = Math.trunc(floatingSelection.y);
    const fw = Math.trunc(floatingSelection.width);
    const fh = Math.trunc(floatingSelection.height);
    for (let py = 0; py < fh; py++) {
      const dy = fy + py;
      if (dy < 0 || dy >= height) continue;
      for (let px = 0; px < fw; px++) {
        const dx = fx + px;
        if (dx < 0 || dx >= width) continue;
        const c = scaled[py * fw + px];
        if (c !== null) {
          floatMap.set(dy * width + dx, c);
        }
      }
    }
  }

  for (let i = 0; i < layers.length; i++) {
    const layer = layers[i];
    if (!layer.visible || layer.opacity <= 0) continue;
    const lKind = layer.kind ?? 'color';
    if (layerFilter === 'color' && lKind === 'normal') continue;
    if (layerFilter === 'normal' && lKind !== 'normal') continue;

    const frame = layer.frames[frameIndex];
    if (!frame) continue;

    let overrides: Map<number, PixelColor> | undefined;
    if (previewMap && strokePreview?.layerId === layer.id) {
      overrides = previewMap;
    } else if (floatMap && floatingSelection?.layerId === layer.id) {
      overrides = floatMap;
    }

    writeCelToImageData(frame.cel, imgData, overrides);
    layerCtx.putImageData(imgData, 0, 0);

    outCtx.save();
    outCtx.globalAlpha = layer.opacity;
    outCtx.drawImage(layerCanvas, 0, 0);
    outCtx.restore();
  }

  return out;
}

/**
 * Renders a solid-tinted silhouette version of a frame for Onion Skinning.
 */
export function renderTintedFrame(
  project: Project,
  frameIndex: number,
  tintColor: string,
  poolKey: string
): HTMLCanvasElement | null {
  if (frameIndex < 0 || frameIndex >= project.frames.length) return null;

  const { width, height } = project;
  const tinted = getOffscreenCanvas(poolKey, width, height);
  renderCompositeFrame(project, frameIndex, tinted, null, `${poolKey}_src`);

  const ctx = tinted.getContext('2d')!;
  ctx.save();
  ctx.globalCompositeOperation = 'source-atop';
  ctx.fillStyle = tintColor;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();

  return tinted;
}

/**
 * Samples the composite visible color at (x, y) on the given frameIndex.
 * Returns "#rrggbb" or "#rrggbbaa", or null if fully transparent.
 */
export function sampleCompositePixel(
  project: Project,
  frameIndex: number,
  x: number,
  y: number
): PixelColor {
  const px = Math.trunc(x);
  const py = Math.trunc(y);
  if (px < 0 || px >= project.width || py < 0 || py >= project.height) return null;

  const canvas = renderCompositeFrame(project, frameIndex, undefined, null, 'eyedropper');
  const ctx = canvas.getContext('2d')!;
  const pixel = ctx.getImageData(px, py, 1, 1).data;
  const [r, g, b, a] = pixel;
  if (a === 0) return null;

  const hex = (n: number) => n.toString(16).padStart(2, '0');
  return a < 255 ? `#${hex(r)}${hex(g)}${hex(b)}${hex(a)}` : `#${hex(r)}${hex(g)}${hex(b)}`;
}

/**
 * Checks whether a Cel contains at least one non-transparent pixel.
 */
export function celHasContent(cel: Cel): boolean {
  for (let i = 0; i < cel.pixels.length; i++) {
    if (cel.pixels[i] !== null) return true;
  }
  return false;
}
