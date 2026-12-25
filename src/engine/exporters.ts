import { applyPalette, GIFEncoder, quantize, type GifRgb } from 'gifenc';
import JSZip from 'jszip';
import type { EngineExportConfig, Project } from '../types/editor';
import { renderNormalMapCanvas } from './normalMap';
import { hexToRgba } from './pixelMath';
import { renderCompositeFrame } from './renderer';

export type ExportScale = 1 | 4 | 8;

export interface GameEngineFrameMeta {
  index: number;
  x: number;
  y: number;
  w: number;
  h: number;
  durationMs: number;
}

export interface GameEngineMetadata {
  meta: {
    image: string;
    tileWidth: number;
    tileHeight: number;
    columns: number;
    totalFrames: number;
    padding: number;
  };
  frames: GameEngineFrameMeta[];
  tags: Array<{
    name: string;
    from: number;
    to: number;
  }>;
}

export interface SpritesheetLayout {
  sheetWidth: number;
  sheetHeight: number;
  metadata: GameEngineMetadata;
}

function scaleCanvasNearest(
  source: HTMLCanvasElement,
  scale: ExportScale
): HTMLCanvasElement {
  if (scale === 1) return source;
  const out = document.createElement('canvas');
  out.width = source.width * scale;
  out.height = source.height * scale;
  const ctx = out.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(source, 0, 0, out.width, out.height);
  return out;
}

export function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function sanitizeFilename(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'sprite';
}

export function renderFrameToPngBlob(
  project: Project,
  frameIndex: number,
  scale: ExportScale
): Promise<Blob> {
  const baseCanvas = document.createElement('canvas');
  renderCompositeFrame(project, frameIndex, baseCanvas, null, 'export_png');
  const scaled = scaleCanvasNearest(baseCanvas, scale);

  return new Promise((resolve, reject) => {
    scaled.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Failed to encode PNG'));
    }, 'image/png');
  });
}

export function getEnabledFrameIndices(project: Project): number[] {
  const indices: number[] = [];
  for (let i = 0; i < project.frames.length; i++) {
    if (project.frames[i]?.enabled !== false) {
      indices.push(i);
    }
  }
  // Safe fallback to frame 0 if user muted all frames
  return indices.length > 0 ? indices : [0];
}

export function renderSpritesheetToPngBlob(
  project: Project,
  scale: ExportScale
): Promise<Blob> {
  const activeIndices = getEnabledFrameIndices(project);
  const frameCount = activeIndices.length;
  const frameW = project.width * scale;
  const frameH = project.height * scale;

  const sheet = document.createElement('canvas');
  sheet.width = frameW * frameCount;
  sheet.height = frameH;

  const ctx = sheet.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  const frameCanvas = document.createElement('canvas');
  for (let i = 0; i < frameCount; i++) {
    renderCompositeFrame(project, activeIndices[i], frameCanvas, null, 'export_sheet');
    ctx.drawImage(frameCanvas, i * frameW, 0, frameW, frameH);
  }

  return new Promise((resolve, reject) => {
    sheet.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Failed to encode Spritesheet PNG'));
    }, 'image/png');
  });
}

export function renderAnimatedGifBlob(
  project: Project,
  fps: number,
  scale: ExportScale,
  options?: { transparent?: boolean; backgroundColor?: string }
): Blob {
  const transparent = options?.transparent ?? true;
  const bgRgba = options?.backgroundColor
    ? hexToRgba(options.backgroundColor)
    : [24, 25, 30, 255];

  const activeIndices = getEnabledFrameIndices(project);
  const frameCount = activeIndices.length;
  const outW = project.width * scale;
  const outH = project.height * scale;
  const delayMs = Math.max(20, Math.round(1000 / Math.max(1, fps)));

  const frameCanvas = document.createElement('canvas');
  const scaledCanvas = document.createElement('canvas');
  scaledCanvas.width = outW;
  scaledCanvas.height = outH;
  const scaledCtx = scaledCanvas.getContext('2d')!;
  scaledCtx.imageSmoothingEnabled = false;

  const framesRgba: Uint8ClampedArray[] = [];
  const exactColorMap = new Map<number, number>();
  const exactPalette: GifRgb[] = [];
  let hasTransparency = false;
  let exceeded255 = false;

  if (transparent) {
    // Index 0 reserved for transparent key
    exactPalette.push([0, 0, 0]);
  }

  for (let f = 0; f < frameCount; f++) {
    renderCompositeFrame(project, activeIndices[f], frameCanvas, null, 'export_gif');

    scaledCtx.clearRect(0, 0, outW, outH);
    if (!transparent) {
      scaledCtx.fillStyle = `rgb(${bgRgba[0]}, ${bgRgba[1]}, ${bgRgba[2]})`;
      scaledCtx.fillRect(0, 0, outW, outH);
    }
    scaledCtx.drawImage(frameCanvas, 0, 0, outW, outH);

    const imgData = scaledCtx.getImageData(0, 0, outW, outH).data;
    framesRgba.push(imgData);

    if (!exceeded255) {
      for (let i = 0; i < imgData.length; i += 4) {
        const a = imgData[i + 3];
        if (transparent && a < 128) {
          hasTransparency = true;
          continue;
        }
        const key = (imgData[i] << 16) | (imgData[i + 1] << 8) | imgData[i + 2];
        if (!exactColorMap.has(key)) {
          if (exactPalette.length >= 256) {
            exceeded255 = true;
            break;
          }
          exactColorMap.set(key, exactPalette.length);
          exactPalette.push([imgData[i], imgData[i + 1], imgData[i + 2]]);
        }
      }
    }
  }

  const gif = GIFEncoder();

  if (!exceeded255) {
    if (exactPalette.length === 0) {
      exactPalette.push([0, 0, 0]);
    }
    const totalPixels = outW * outH;
    const indexed = new Uint8Array(totalPixels);

    for (let f = 0; f < frameCount; f++) {
      const data = framesRgba[f];
      for (let p = 0; p < totalPixels; p++) {
        const off = p * 4;
        if (transparent && data[off + 3] < 128) {
          indexed[p] = 0;
        } else {
          const key = (data[off] << 16) | (data[off + 1] << 8) | data[off + 2];
          indexed[p] = exactColorMap.get(key) ?? 0;
        }
      }

      gif.writeFrame(indexed, outW, outH, {
        palette: f === 0 ? exactPalette : undefined,
        delay: delayMs,
        repeat: 0,
        transparent: transparent && hasTransparency,
        transparentIndex: 0,
      });
    }
  } else {
    // Fallback quantization across concatenated opaque pixels when >255 unique colors exist
    const combinedLen = framesRgba.reduce((sum, arr) => sum + arr.length, 0);
    const combined = new Uint8Array(combinedLen);
    let cursor = 0;
    for (let f = 0; f < frameCount; f++) {
      combined.set(framesRgba[f], cursor);
      cursor += framesRgba[f].length;
    }

    const rawPalette = quantize(combined, transparent ? 255 : 256, {
      format: 'rgb565',
    }) as GifRgb[];

    const palette: GifRgb[] = transparent
      ? [[0, 0, 0], ...rawPalette.slice(0, 255)]
      : rawPalette;

    const opaqueLookupPalette = transparent ? palette.slice(1) : palette;

    for (let f = 0; f < frameCount; f++) {
      const data = framesRgba[f];
      const baseIndex = applyPalette(data, opaqueLookupPalette, 'rgb565');
      if (transparent) {
        const shifted = new Uint8Array(baseIndex.length);
        for (let p = 0; p < baseIndex.length; p++) {
          shifted[p] = data[p * 4 + 3] < 128 ? 0 : baseIndex[p] + 1;
        }
        gif.writeFrame(shifted, outW, outH, {
          palette: f === 0 ? palette : undefined,
          delay: delayMs,
          repeat: 0,
          transparent: true,
          transparentIndex: 0,
        });
      } else {
        gif.writeFrame(baseIndex, outW, outH, {
          palette: f === 0 ? palette : undefined,
          delay: delayMs,
          repeat: 0,
          transparent: false,
        });
      }
    }
  }

  gif.finish();
  const bytes = gif.bytes();
  const copy = new Uint8Array(bytes.length);
  copy.set(bytes);
  return new Blob([copy.buffer], { type: 'image/gif' });
}

export function computeSpritesheetLayout(
  project: Project,
  fps: number,
  config: EngineExportConfig
): SpritesheetLayout {
  const activeIndices = getEnabledFrameIndices(project);
  const totalFrames = activeIndices.length;
  const columns =
    config.columns > 0
      ? Math.max(1, Math.min(totalFrames, Math.trunc(config.columns)))
      : totalFrames;
  const rows = Math.max(1, Math.ceil(totalFrames / columns));
  const tileWidth = project.width * config.scale;
  const tileHeight = project.height * config.scale;
  const padding = config.padding;
  const defaultDuration = Math.round(1000 / Math.max(1, fps));

  const sheetWidth = padding + columns * (tileWidth + padding);
  const sheetHeight = padding + rows * (tileHeight + padding);

  const origToPacked = new Map<number, number>();
  const frames: GameEngineFrameMeta[] = [];
  for (let i = 0; i < totalFrames; i++) {
    const origIdx = activeIndices[i];
    origToPacked.set(origIdx, i);
    const col = i % columns;
    const row = Math.floor(i / columns);
    frames.push({
      index: i,
      x: padding + col * (tileWidth + padding),
      y: padding + row * (tileHeight + padding),
      w: tileWidth,
      h: tileHeight,
      durationMs: project.frames[origIdx]?.durationMs ?? defaultDuration,
    });
  }

  const tags: Array<{ name: string; from: number; to: number }> = [];
  for (const t of project.frameTags ?? []) {
    const packedInTag: number[] = [];
    for (let orig = t.from; orig <= t.to; orig++) {
      const packed = origToPacked.get(orig);
      if (packed !== undefined) packedInTag.push(packed);
    }
    if (packedInTag.length > 0) {
      tags.push({
        name: t.name,
        from: packedInTag[0],
        to: packedInTag[packedInTag.length - 1],
      });
    }
  }

  return {
    sheetWidth,
    sheetHeight,
    metadata: {
      meta: {
        image: 'spritesheet.png',
        tileWidth,
        tileHeight,
        columns,
        totalFrames,
        padding,
      },
      frames,
      tags,
    },
  };
}

export function renderGameEngineSpritesheetCanvas(
  project: Project,
  fps: number,
  config: EngineExportConfig,
  targetCanvas?: HTMLCanvasElement,
  layerFilter: 'color' | 'normal' = 'color'
): { canvas: HTMLCanvasElement; layout: SpritesheetLayout } {
  const activeIndices = getEnabledFrameIndices(project);
  const layout = computeSpritesheetLayout(project, fps, config);
  const sheet = targetCanvas ?? document.createElement('canvas');
  sheet.width = layout.sheetWidth;
  sheet.height = layout.sheetHeight;

  const ctx = sheet.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, sheet.width, sheet.height);

  const frameCanvas = document.createElement('canvas');
  for (let i = 0; i < layout.metadata.frames.length; i++) {
    const f = layout.metadata.frames[i];
    renderCompositeFrame(
      project,
      activeIndices[i],
      frameCanvas,
      null,
      `export_engine_${layerFilter}`,
      null,
      layerFilter
    );
    ctx.drawImage(frameCanvas, f.x, f.y, f.w, f.h);
  }

  return { canvas: sheet, layout };
}

export function renderGameEngineNormalSheetCanvas(
  project: Project,
  fps: number,
  config: EngineExportConfig,
  diffuseCanvas: HTMLCanvasElement
): HTMLCanvasElement {
  const hasManualNormal = project.layers.some(
    (l) => l.visible && l.kind === 'normal'
  );
  const manualSheet = hasManualNormal
    ? renderGameEngineSpritesheetCanvas(project, fps, config, undefined, 'normal').canvas
    : null;
  return renderNormalMapCanvas(diffuseCanvas, undefined, manualSheet);
}

export async function exportGameEngineZipBlob(
  project: Project,
  fps: number,
  config: EngineExportConfig
): Promise<Blob> {
  const { canvas, layout } = renderGameEngineSpritesheetCanvas(project, fps, config);
  const normalCanvas = renderGameEngineNormalSheetCanvas(project, fps, config, canvas);

  const pngBlob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Failed to encode spritesheet.png'));
    }, 'image/png');
  });

  const normalBlob = await new Promise<Blob>((resolve, reject) => {
    normalCanvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Failed to encode spritesheet_normal.png'));
    }, 'image/png');
  });

  const zip = new JSZip();
  zip.file('spritesheet.png', pngBlob);
  zip.file('spritesheet_normal.png', normalBlob);
  zip.file('spritesheet.json', JSON.stringify(layout.metadata, null, 2));

  return zip.generateAsync({ type: 'blob' });
}

export async function downloadGameEngineZip(
  project: Project,
  fps: number,
  config: EngineExportConfig
): Promise<string> {
  const zipBlob = await exportGameEngineZipBlob(project, fps, config);
  const filename = `${sanitizeFilename(project.name)}_engine.zip`;
  triggerDownload(zipBlob, filename);
  return filename;
}
