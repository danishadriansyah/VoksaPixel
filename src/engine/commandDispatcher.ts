import { ENDESGA_32 } from '../data/palettes';
import type {
  CanvasCommand,
  Cel,
  FrameMeta,
  FrameTag,
  Layer,
  LayerFrame,
  PixelColor,
  Project,
} from '../types/editor';
import {
  bresenhamLine,
  computeFloodFillIndices,
  ellipsePixels,
  extractPixelBuffer,
  flipPixelBuffer,
  normalizeColor,
  rotatePixelBuffer90,
  scalePixelBufferNearest,
} from './pixelMath';

let idCounter = 0;

export function generateId(prefix: string): string {
  idCounter += 1;
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${idCounter}`;
}

export function createEmptyCel(width: number, height: number): Cel {
  return {
    width,
    height,
    pixels: new Array<PixelColor>(width * height).fill(null),
  };
}

export function cloneCel(cel: Cel): Cel {
  return {
    width: cel.width,
    height: cel.height,
    pixels: cel.pixels.slice(),
  };
}

export const MAX_CANVAS_SIZE = 512;

export function createProject(
  width = 32,
  height = 32,
  name = 'Untitled Sprite'
): Project {
  const safeW = Math.max(1, Math.min(MAX_CANVAS_SIZE, Math.trunc(width)));
  const safeH = Math.max(1, Math.min(MAX_CANVAS_SIZE, Math.trunc(height)));
  const frameId = generateId('frame');
  const layerId = generateId('layer');

  const frames: FrameMeta[] = [{ id: frameId, enabled: true }];
  const layers: Layer[] = [
    {
      id: layerId,
      name: 'Layer 1',
      visible: true,
      locked: false,
      opacity: 1,
      frames: [
        {
          frameId,
          cel: createEmptyCel(safeW, safeH),
        },
      ],
    },
  ];

  return {
    id: generateId('proj'),
    name,
    width: safeW,
    height: safeH,
    frames,
    layers,
    frameTags: [],
    palette: ENDESGA_32.slice(),
  };
}

export interface CommandExecutionResult {
  project: Project;
  changed: boolean;
  createdLayerId?: string;
  createdFrameIndex?: number;
  createdTagId?: string;
  activeLayerIdOverride?: string;
  activeFrameIndexOverride?: number;
  fpsOverride?: number;
}

function findCelContentBounds(cel: Cel): { x: number; y: number; width: number; height: number } | null {
  let minX = cel.width;
  let minY = cel.height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < cel.height; y++) {
    const rowOff = y * cel.width;
    for (let x = 0; x < cel.width; x++) {
      if (cel.pixels[rowOff + x] !== null) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) return null;
  return {
    x: minX,
    y: minY,
    width: maxX - minX + 1,
    height: maxY - minY + 1,
  };
}

function updateLayerCel(
  project: Project,
  layerId: string,
  frameIndex: number,
  force: boolean | undefined,
  mutator: (cel: Cel) => PixelColor[] | null
): { project: Project; changed: boolean } {
  if (frameIndex < 0 || frameIndex >= project.frames.length) {
    return { project, changed: false };
  }

  const layerIdx = project.layers.findIndex((l) => l.id === layerId);
  if (layerIdx === -1) return { project, changed: false };

  const layer = project.layers[layerIdx];
  if (layer.locked && !force) return { project, changed: false };

  const layerFrame = layer.frames[frameIndex];
  if (!layerFrame) return { project, changed: false };

  const nextPixels = mutator(layerFrame.cel);
  if (!nextPixels) return { project, changed: false };

  const nextLayerFrames = layer.frames.slice();
  nextLayerFrames[frameIndex] = {
    ...layerFrame,
    cel: {
      ...layerFrame.cel,
      pixels: nextPixels,
    },
  };

  const nextLayers = project.layers.slice();
  nextLayers[layerIdx] = {
    ...layer,
    frames: nextLayerFrames,
  };

  return {
    project: {
      ...project,
      layers: nextLayers,
    },
    changed: true,
  };
}

function applySingleCommand(
  project: Project,
  cmd: CanvasCommand
): CommandExecutionResult {
  switch (cmd.type) {
    case 'DRAW_PIXELS': {
      const { width, height } = project;
      const res = updateLayerCel(project, cmd.layerId, cmd.frameIndex, cmd.force, (cel) => {
        let modified = false;
        const next = cel.pixels.slice();

        for (let i = 0; i < cmd.pixels.length; i++) {
          const p = cmd.pixels[i];
          const x = Math.trunc(p.x);
          const y = Math.trunc(p.y);
          if (x < 0 || x >= width || y < 0 || y >= height) continue;

          const idx = y * width + x;
          const nextColor = normalizeColor(p.color);
          if (next[idx] !== nextColor) {
            next[idx] = nextColor;
            modified = true;
          }
        }

        return modified ? next : null;
      });
      return res;
    }

    case 'DRAW_MATRIX': {
      const { width, height } = project;
      const ox = Math.trunc(cmd.offsetX ?? 0);
      const oy = Math.trunc(cmd.offsetY ?? 0);
      const res = updateLayerCel(project, cmd.layerId, cmd.frameIndex, cmd.force, (cel) => {
        let modified = false;
        const next = cel.pixels.slice();

        for (let r = 0; r < cmd.rows.length; r++) {
          const y = oy + r;
          if (y < 0 || y >= height) continue;
          const row = cmd.rows[r];

          for (let c = 0; c < row.length; c++) {
            const x = ox + c;
            if (x < 0 || x >= width) continue;

            const ch = row[c];
            if (ch === '.') continue;
            if (!(ch in cmd.colorMap)) continue;

            const nextColor = normalizeColor(cmd.colorMap[ch]);
            const idx = y * width + x;
            if (next[idx] !== nextColor) {
              next[idx] = nextColor;
              modified = true;
            }
          }
        }

        return modified ? next : null;
      });
      return res;
    }

    case 'DRAW_RECT': {
      const { width: projW, height: projH } = project;
      const rx = Math.trunc(cmd.x);
      const ry = Math.trunc(cmd.y);
      const rw = Math.trunc(cmd.width);
      const rh = Math.trunc(cmd.height);
      if (rw <= 0 || rh <= 0) {
        return { project, changed: false };
      }
      const filled = cmd.filled !== false;
      const nextColor = normalizeColor(cmd.color);
      const x1 = rx + rw - 1;
      const y1 = ry + rh - 1;

      const res = updateLayerCel(project, cmd.layerId, cmd.frameIndex, cmd.force, (cel) => {
        let modified = false;
        const next = cel.pixels.slice();
        const startY = Math.max(0, ry);
        const endY = Math.min(projH - 1, y1);
        const startX = Math.max(0, rx);
        const endX = Math.min(projW - 1, x1);

        for (let py = startY; py <= endY; py++) {
          for (let px = startX; px <= endX; px++) {
            if (!filled && px !== rx && px !== x1 && py !== ry && py !== y1) {
              continue;
            }
            const idx = py * projW + px;
            if (next[idx] !== nextColor) {
              next[idx] = nextColor;
              modified = true;
            }
          }
        }

        return modified ? next : null;
      });
      return res;
    }

    case 'DRAW_LINE': {
      const { width: projW, height: projH } = project;
      const nextColor = normalizeColor(cmd.color);
      const pts = bresenhamLine(cmd.x0, cmd.y0, cmd.x1, cmd.y1);
      const res = updateLayerCel(project, cmd.layerId, cmd.frameIndex, cmd.force, (cel) => {
        let modified = false;
        const next = cel.pixels.slice();
        for (let i = 0; i < pts.length; i++) {
          const { x, y } = pts[i];
          if (x < 0 || x >= projW || y < 0 || y >= projH) continue;
          const idx = y * projW + x;
          if (next[idx] !== nextColor) {
            next[idx] = nextColor;
            modified = true;
          }
        }
        return modified ? next : null;
      });
      return res;
    }

    case 'DRAW_ELLIPSE': {
      const { width: projW, height: projH } = project;
      const rx = Math.trunc(cmd.x);
      const ry = Math.trunc(cmd.y);
      const rw = Math.trunc(cmd.width);
      const rh = Math.trunc(cmd.height);
      if (rw <= 0 || rh <= 0) {
        return { project, changed: false };
      }
      const filled = cmd.filled !== false;
      const nextColor = normalizeColor(cmd.color);
      const pts = ellipsePixels(rx, ry, rx + rw - 1, ry + rh - 1, filled);
      const res = updateLayerCel(project, cmd.layerId, cmd.frameIndex, cmd.force, (cel) => {
        let modified = false;
        const next = cel.pixels.slice();
        for (let i = 0; i < pts.length; i++) {
          const { x, y } = pts[i];
          if (x < 0 || x >= projW || y < 0 || y >= projH) continue;
          const idx = y * projW + x;
          if (next[idx] !== nextColor) {
            next[idx] = nextColor;
            modified = true;
          }
        }
        return modified ? next : null;
      });
      return res;
    }

    case 'APPLY_OUTLINE': {
      const outlineColor = normalizeColor(cmd.color);
      if (!outlineColor) return { project, changed: false };
      const neighbors: Array<[number, number]> = cmd.includeDiagonals
        ? [
            [-1, 0],
            [1, 0],
            [0, -1],
            [0, 1],
            [-1, -1],
            [1, -1],
            [-1, 1],
            [1, 1],
          ]
        : [
            [-1, 0],
            [1, 0],
            [0, -1],
            [0, 1],
          ];

      const frameIndices = cmd.allFrames
        ? project.frames.map((_, idx) => idx)
        : [cmd.frameIndex];

      let current = project;
      let anyChanged = false;

      for (const fIdx of frameIndices) {
        const res = updateLayerCel(current, cmd.layerId, fIdx, cmd.force, (cel) => {
          const { width, height, pixels } = cel;
          let modified = false;
          const next = pixels.slice();

          for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
              const idx = y * width + x;
              if (pixels[idx] !== null) continue;

              let touchesOpaque = false;
              for (let n = 0; n < neighbors.length; n++) {
                const nx = x + neighbors[n][0];
                const ny = y + neighbors[n][1];
                if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
                if (pixels[ny * width + nx] !== null) {
                  touchesOpaque = true;
                  break;
                }
              }

              if (touchesOpaque) {
                next[idx] = outlineColor;
                modified = true;
              }
            }
          }

          return modified ? next : null;
        });

        if (res.changed) {
          current = res.project;
          anyChanged = true;
        }
      }

      return { project: current, changed: anyChanged };
    }

    case 'REPLACE_COLOR': {
      const targetFrom = normalizeColor(cmd.fromColor);
      const targetTo = normalizeColor(cmd.toColor);
      if (!targetFrom || targetFrom === targetTo) {
        return { project, changed: false };
      }

      const targetLayers =
        cmd.allLayers || !cmd.layerId
          ? project.layers
          : project.layers.filter((l) => l.id === cmd.layerId);
      const targetFrames =
        cmd.allFrames || cmd.frameIndex === undefined
          ? project.frames.map((_, idx) => idx)
          : [cmd.frameIndex];

      let current = project;
      let anyChanged = false;

      for (const layer of targetLayers) {
        for (const fIdx of targetFrames) {
          const res = updateLayerCel(current, layer.id, fIdx, cmd.force, (cel) => {
            let modified = false;
            const next = cel.pixels.slice();
            for (let i = 0; i < next.length; i++) {
              if (normalizeColor(next[i]) === targetFrom) {
                next[i] = targetTo;
                modified = true;
              }
            }
            return modified ? next : null;
          });
          if (res.changed) {
            current = res.project;
            anyChanged = true;
          }
        }
      }

      return { project: current, changed: anyChanged };
    }

    case 'TRANSFORM_CEL': {
      const frameIndices = cmd.allFrames
        ? project.frames.map((_, idx) => idx)
        : [cmd.frameIndex];

      let current = project;
      let anyChanged = false;

      for (const fIdx of frameIndices) {
        const res = updateLayerCel(current, cmd.layerId, fIdx, cmd.force, (cel) => {
          const sourceRect = cmd.region
            ? {
                x: Math.trunc(cmd.region.x),
                y: Math.trunc(cmd.region.y),
                width: Math.max(1, Math.trunc(cmd.region.width)),
                height: Math.max(1, Math.trunc(cmd.region.height)),
              }
            : findCelContentBounds(cel);

          if (!sourceRect) return null;

          let buf = extractPixelBuffer(cel, sourceRect);
          if (cmd.flipH) {
            buf = {
              ...buf,
              pixels: flipPixelBuffer(buf.pixels, buf.width, buf.height, 'horizontal'),
            };
          }
          if (cmd.flipV) {
            buf = {
              ...buf,
              pixels: flipPixelBuffer(buf.pixels, buf.width, buf.height, 'vertical'),
            };
          }
          if (cmd.rotate === 'cw') {
            buf = rotatePixelBuffer90(buf.pixels, buf.width, buf.height, 'cw');
          } else if (cmd.rotate === 'ccw') {
            buf = rotatePixelBuffer90(buf.pixels, buf.width, buf.height, 'ccw');
          } else if (cmd.rotate === '180') {
            const first = rotatePixelBuffer90(buf.pixels, buf.width, buf.height, 'cw');
            buf = rotatePixelBuffer90(first.pixels, first.width, first.height, 'cw');
          }

          const targetW =
            cmd.scaleWidth !== undefined
              ? Math.max(1, Math.min(MAX_CANVAS_SIZE, Math.trunc(cmd.scaleWidth)))
              : buf.width;
          const targetH =
            cmd.scaleHeight !== undefined
              ? Math.max(1, Math.min(MAX_CANVAS_SIZE, Math.trunc(cmd.scaleHeight)))
              : buf.height;

          if (targetW !== buf.width || targetH !== buf.height) {
            buf = {
              width: targetW,
              height: targetH,
              pixels: scalePixelBufferNearest(buf.pixels, buf.width, buf.height, targetW, targetH),
            };
          }

          let dstX =
            buf.width !== sourceRect.width
              ? Math.round(sourceRect.x + (sourceRect.width - buf.width) / 2)
              : sourceRect.x;
          let dstY =
            buf.height !== sourceRect.height
              ? Math.round(sourceRect.y + (sourceRect.height - buf.height) / 2)
              : sourceRect.y;

          if (cmd.align) {
            switch (cmd.align) {
              case 'left':
                dstX = 0;
                break;
              case 'centerX':
                dstX = Math.floor((cel.width - buf.width) / 2);
                break;
              case 'right':
                dstX = cel.width - buf.width;
                break;
              case 'top':
                dstY = 0;
                break;
              case 'centerY':
                dstY = Math.floor((cel.height - buf.height) / 2);
                break;
              case 'bottom':
                dstY = cel.height - buf.height;
                break;
              case 'centerBoth':
                dstX = Math.floor((cel.width - buf.width) / 2);
                dstY = Math.floor((cel.height - buf.height) / 2);
                break;
            }
          }

          dstX += Math.trunc(cmd.shiftX ?? 0);
          dstY += Math.trunc(cmd.shiftY ?? 0);

          const next = cel.pixels.slice();
          // Clear original region
          for (let py = 0; py < sourceRect.height; py++) {
            const sy = sourceRect.y + py;
            if (sy < 0 || sy >= cel.height) continue;
            for (let px = 0; px < sourceRect.width; px++) {
              const sx = sourceRect.x + px;
              if (sx < 0 || sx >= cel.width) continue;
              next[sy * cel.width + sx] = null;
            }
          }

          // Composite transformed buffer
          for (let py = 0; py < buf.height; py++) {
            const ty = dstY + py;
            if (ty < 0 || ty >= cel.height) continue;
            for (let px = 0; px < buf.width; px++) {
              const tx = dstX + px;
              if (tx < 0 || tx >= cel.width) continue;
              const col = buf.pixels[py * buf.width + px];
              if (col !== null) {
                next[ty * cel.width + tx] = col;
              }
            }
          }

          let modified = false;
          for (let i = 0; i < next.length; i++) {
            if (next[i] !== cel.pixels[i]) {
              modified = true;
              break;
            }
          }

          return modified ? next : null;
        });

        if (res.changed) {
          current = res.project;
          anyChanged = true;
        }
      }

      return { project: current, changed: anyChanged };
    }

    case 'COPY_CEL': {
      const srcLayer = project.layers.find((l) => l.id === cmd.fromLayerId);
      const srcCel = srcLayer?.frames[cmd.fromFrameIndex]?.cel;
      if (!srcCel) return { project, changed: false };

      const merge = Boolean(cmd.merge);
      const res = updateLayerCel(project, cmd.toLayerId, cmd.toFrameIndex, cmd.force, (cel) => {
        let modified = false;
        const next = cel.pixels.slice();
        const len = Math.min(next.length, srcCel.pixels.length);

        for (let i = 0; i < len; i++) {
          const srcCol = srcCel.pixels[i];
          const desired = merge ? (srcCol !== null ? srcCol : next[i]) : srcCol;
          if (next[i] !== desired) {
            next[i] = desired;
            modified = true;
          }
        }

        return modified ? next : null;
      });
      return res;
    }

    case 'UPDATE_PROJECT_META': {
      const nextName =
        typeof cmd.name === 'string' && cmd.name.trim().length > 0
          ? cmd.name.trim()
          : project.name;
      const fpsOverride =
        typeof cmd.fps === 'number' && Number.isFinite(cmd.fps)
          ? Math.max(1, Math.min(24, Math.round(cmd.fps)))
          : undefined;
      const nameChanged = nextName !== project.name;
      return {
        project: nameChanged ? { ...project, name: nextName } : project,
        changed: nameChanged,
        fpsOverride,
      };
    }

    case 'SET_ACTIVE_VIEW': {
      const validLayerId =
        cmd.layerId && project.layers.some((l) => l.id === cmd.layerId)
          ? cmd.layerId
          : undefined;
      const validFrameIndex =
        typeof cmd.frameIndex === 'number' && Number.isFinite(cmd.frameIndex)
          ? Math.max(0, Math.min(project.frames.length - 1, Math.trunc(cmd.frameIndex)))
          : undefined;
      return {
        project,
        changed: false,
        activeLayerIdOverride: validLayerId,
        activeFrameIndexOverride: validFrameIndex,
      };
    }

    case 'SET_PALETTE': {
      const mode = cmd.mode ?? 'replace';
      const existing = (project.palette ?? [])
        .map((c) => normalizeColor(c))
        .filter((c): c is string => c !== null);
      const nextPalette: string[] = mode === 'append' ? existing.slice() : [];
      const seen = new Set<string>(nextPalette);

      for (const raw of cmd.colors) {
        const norm = normalizeColor(raw);
        if (norm && !seen.has(norm)) {
          seen.add(norm);
          nextPalette.push(norm);
        }
      }

      if (nextPalette.length === 0) {
        return { project, changed: false };
      }

      if (
        existing.length === nextPalette.length &&
        existing.every((c, idx) => c === nextPalette[idx])
      ) {
        return { project, changed: false };
      }

      return {
        project: {
          ...project,
          palette: nextPalette,
        },
        changed: true,
      };
    }

    case 'FILL_AREA': {
      const res = updateLayerCel(project, cmd.layerId, cmd.frameIndex, cmd.force, (cel) => {
        const indices = computeFloodFillIndices(
          cel.pixels,
          cel.width,
          cel.height,
          Math.trunc(cmd.x),
          Math.trunc(cmd.y),
          cmd.color
        );
        if (indices.length === 0) return null;

        const next = cel.pixels.slice();
        const normColor = normalizeColor(cmd.color);
        for (let i = 0; i < indices.length; i++) {
          next[indices[i]] = normColor;
        }
        return next;
      });
      return res;
    }

    case 'CLEAR_CEL': {
      const res = updateLayerCel(project, cmd.layerId, cmd.frameIndex, cmd.force, (cel) => {
        const hasAny = cel.pixels.some((p) => p !== null);
        if (!hasAny) return null;
        return new Array<PixelColor>(cel.width * cel.height).fill(null);
      });
      return res;
    }

    case 'CREATE_LAYER': {
      const newLayerId = cmd.layerId ?? generateId('layer');
      if (project.layers.some((l) => l.id === newLayerId)) {
        return { project, changed: false };
      }

      const layerFrames: LayerFrame[] = project.frames.map((frame) => ({
        frameId: frame.id,
        cel: createEmptyCel(project.width, project.height),
      }));

      const newLayer: Layer = {
        id: newLayerId,
        name:
          cmd.name?.trim() ||
          (cmd.kind === 'normal'
            ? 'Normal Map'
            : `Layer ${project.layers.length + 1}`),
        kind: cmd.kind ?? 'color',
        visible: true,
        locked: false,
        opacity: 1,
        frames: layerFrames,
      };

      const nextLayers = project.layers.slice();
      const insertAt =
        cmd.insertIndex !== undefined
          ? Math.max(0, Math.min(nextLayers.length, cmd.insertIndex))
          : nextLayers.length;

      nextLayers.splice(insertAt, 0, newLayer);

      return {
        project: { ...project, layers: nextLayers },
        changed: true,
        createdLayerId: newLayerId,
      };
    }

    case 'DELETE_LAYER': {
      if (project.layers.length <= 1) {
        return { project, changed: false };
      }
      const nextLayers = project.layers.filter((l) => l.id !== cmd.layerId);
      if (nextLayers.length === project.layers.length) {
        return { project, changed: false };
      }
      return {
        project: { ...project, layers: nextLayers },
        changed: true,
      };
    }

    case 'REORDER_LAYER': {
      const fromIndex = project.layers.findIndex((l) => l.id === cmd.layerId);
      if (fromIndex === -1) return { project, changed: false };

      const toIndex = Math.max(0, Math.min(project.layers.length - 1, cmd.toIndex));
      if (fromIndex === toIndex) return { project, changed: false };

      const nextLayers = project.layers.slice();
      const [moved] = nextLayers.splice(fromIndex, 1);
      nextLayers.splice(toIndex, 0, moved);

      return {
        project: { ...project, layers: nextLayers },
        changed: true,
      };
    }

    case 'UPDATE_LAYER': {
      const idx = project.layers.findIndex((l) => l.id === cmd.layerId);
      if (idx === -1) return { project, changed: false };

      const current = project.layers[idx];
      const nextOpacity =
        cmd.patch.opacity !== undefined
          ? Math.max(0, Math.min(1, cmd.patch.opacity))
          : current.opacity;
      const nextName =
        cmd.patch.name !== undefined ? cmd.patch.name : current.name;
      const nextVisible =
        cmd.patch.visible !== undefined ? cmd.patch.visible : current.visible;
      const nextLocked =
        cmd.patch.locked !== undefined ? cmd.patch.locked : current.locked;
      const nextKind =
        cmd.patch.kind !== undefined ? cmd.patch.kind : (current.kind ?? 'color');

      if (
        nextOpacity === current.opacity &&
        nextName === current.name &&
        nextVisible === current.visible &&
        nextLocked === current.locked &&
        nextKind === (current.kind ?? 'color')
      ) {
        return { project, changed: false };
      }

      const nextLayers = project.layers.slice();
      nextLayers[idx] = {
        ...current,
        name: nextName,
        kind: nextKind,
        visible: nextVisible,
        locked: nextLocked,
        opacity: nextOpacity,
      };

      return {
        project: { ...project, layers: nextLayers },
        changed: true,
      };
    }

    case 'ADD_FRAME': {
      const newFrameId = cmd.frameId ?? generateId('frame');
      const insertIndex =
        cmd.afterIndex !== undefined
          ? Math.max(0, Math.min(project.frames.length, cmd.afterIndex + 1))
          : project.frames.length;

      const nextFrames = project.frames.slice();
      nextFrames.splice(insertIndex, 0, { id: newFrameId, enabled: true });

      const nextLayers = project.layers.map((layer) => {
        const nextLayerFrames = layer.frames.slice();
        nextLayerFrames.splice(insertIndex, 0, {
          frameId: newFrameId,
          cel: createEmptyCel(project.width, project.height),
        });
        return { ...layer, frames: nextLayerFrames };
      });

      const nextTags: FrameTag[] = (project.frameTags ?? []).map((tag) => {
        if (insertIndex <= tag.from) {
          return { ...tag, from: tag.from + 1, to: tag.to + 1 };
        }
        if (insertIndex <= tag.to) {
          return { ...tag, to: tag.to + 1 };
        }
        return tag;
      });

      return {
        project: {
          ...project,
          frames: nextFrames,
          layers: nextLayers,
          frameTags: nextTags,
        },
        changed: true,
        createdFrameIndex: insertIndex,
      };
    }

    case 'DUPLICATE_FRAME': {
      const { frameIndex } = cmd;
      if (frameIndex < 0 || frameIndex >= project.frames.length) {
        return { project, changed: false };
      }

      const newFrameId = cmd.newFrameId ?? generateId('frame');
      const insertIndex = frameIndex + 1;
      const sourceFrame = project.frames[frameIndex];

      const nextFrames = project.frames.slice();
      nextFrames.splice(insertIndex, 0, {
        ...sourceFrame,
        id: newFrameId,
      });

      const nextLayers = project.layers.map((layer) => {
        const sourceCel = layer.frames[frameIndex]?.cel;
        const nextLayerFrames = layer.frames.slice();
        nextLayerFrames.splice(insertIndex, 0, {
          frameId: newFrameId,
          cel: sourceCel
            ? cloneCel(sourceCel)
            : createEmptyCel(project.width, project.height),
        });
        return { ...layer, frames: nextLayerFrames };
      });

      const nextTags: FrameTag[] = (project.frameTags ?? []).map((tag) => {
        if (insertIndex <= tag.from) {
          return { ...tag, from: tag.from + 1, to: tag.to + 1 };
        }
        if (frameIndex >= tag.from && frameIndex <= tag.to) {
          return { ...tag, to: tag.to + 1 };
        }
        return tag;
      });

      return {
        project: {
          ...project,
          frames: nextFrames,
          layers: nextLayers,
          frameTags: nextTags,
        },
        changed: true,
        createdFrameIndex: insertIndex,
      };
    }

    case 'DELETE_FRAME': {
      if (project.frames.length <= 1) {
        return { project, changed: false };
      }
      const { frameIndex } = cmd;
      if (frameIndex < 0 || frameIndex >= project.frames.length) {
        return { project, changed: false };
      }

      const nextFrames = project.frames.slice();
      nextFrames.splice(frameIndex, 1);

      const nextLayers = project.layers.map((layer) => {
        const nextLayerFrames = layer.frames.slice();
        nextLayerFrames.splice(frameIndex, 1);
        return { ...layer, frames: nextLayerFrames };
      });

      const maxNextIdx = nextFrames.length - 1;
      const nextTags: FrameTag[] = [];
      for (const tag of project.frameTags ?? []) {
        if (tag.from === frameIndex && tag.to === frameIndex) {
          continue;
        }
        let nextFrom = tag.from;
        let nextTo = tag.to;
        if (frameIndex < tag.from) {
          nextFrom -= 1;
          nextTo -= 1;
        } else if (frameIndex <= tag.to) {
          nextTo -= 1;
        }
        nextFrom = Math.max(0, Math.min(maxNextIdx, nextFrom));
        nextTo = Math.max(nextFrom, Math.min(maxNextIdx, nextTo));
        nextTags.push({ ...tag, from: nextFrom, to: nextTo });
      }

      return {
        project: {
          ...project,
          frames: nextFrames,
          layers: nextLayers,
          frameTags: nextTags,
        },
        changed: true,
      };
    }

    case 'CREATE_FRAME_TAG': {
      const maxIdx = Math.max(0, project.frames.length - 1);
      const from = Math.max(0, Math.min(maxIdx, Math.trunc(Math.min(cmd.from, cmd.to))));
      const to = Math.max(0, Math.min(maxIdx, Math.trunc(Math.max(cmd.from, cmd.to))));
      const tagId = cmd.tagId ?? generateId('tag');
      const existingTags = project.frameTags ?? [];
      if (existingTags.some((t) => t.id === tagId)) {
        return { project, changed: false };
      }

      const newTag: FrameTag = {
        id: tagId,
        name: cmd.name.trim() || `Tag ${existingTags.length + 1}`,
        from,
        to,
        color: cmd.color || '#c4511a',
      };

      return {
        project: {
          ...project,
          frameTags: [...existingTags, newTag],
        },
        changed: true,
        createdTagId: tagId,
      };
    }

    case 'UPDATE_FRAME_TAG': {
      const existingTags = project.frameTags ?? [];
      const idx = existingTags.findIndex((t) => t.id === cmd.tagId);
      if (idx === -1) return { project, changed: false };

      const current = existingTags[idx];
      const maxIdx = Math.max(0, project.frames.length - 1);
      const rawFrom = cmd.patch.from !== undefined ? cmd.patch.from : current.from;
      const rawTo = cmd.patch.to !== undefined ? cmd.patch.to : current.to;
      const nextFrom = Math.max(0, Math.min(maxIdx, Math.trunc(Math.min(rawFrom, rawTo))));
      const nextTo = Math.max(0, Math.min(maxIdx, Math.trunc(Math.max(rawFrom, rawTo))));
      const nextName =
        cmd.patch.name !== undefined ? cmd.patch.name.trim() || current.name : current.name;
      const nextColor = cmd.patch.color !== undefined ? cmd.patch.color : current.color;

      if (
        nextFrom === current.from &&
        nextTo === current.to &&
        nextName === current.name &&
        nextColor === current.color
      ) {
        return { project, changed: false };
      }

      const nextTags = existingTags.slice();
      nextTags[idx] = {
        ...current,
        name: nextName,
        from: nextFrom,
        to: nextTo,
        color: nextColor,
      };

      return {
        project: {
          ...project,
          frameTags: nextTags,
        },
        changed: true,
      };
    }

    case 'DELETE_FRAME_TAG': {
      const existingTags = project.frameTags ?? [];
      const nextTags = existingTags.filter((t) => t.id !== cmd.tagId);
      if (nextTags.length === existingTags.length) {
        return { project, changed: false };
      }
      return {
        project: {
          ...project,
          frameTags: nextTags,
        },
        changed: true,
      };
    }

    case 'UPDATE_FRAME': {
      const { frameIndex, patch } = cmd;
      if (frameIndex < 0 || frameIndex >= project.frames.length) {
        return { project, changed: false };
      }
      const current = project.frames[frameIndex];
      const nextEnabled =
        patch.enabled !== undefined ? patch.enabled : current.enabled ?? true;
      const nextDuration =
        patch.durationMs !== undefined ? patch.durationMs : current.durationMs;

      if (
        nextEnabled === (current.enabled ?? true) &&
        nextDuration === current.durationMs
      ) {
        return { project, changed: false };
      }

      const nextFrames = project.frames.slice();
      nextFrames[frameIndex] = {
        ...current,
        enabled: nextEnabled,
        durationMs: nextDuration,
      };

      return {
        project: {
          ...project,
          frames: nextFrames,
        },
        changed: true,
      };
    }

    case 'RESIZE_CANVAS': {
      const nextW = Math.max(1, Math.min(MAX_CANVAS_SIZE, Math.trunc(cmd.width)));
      const nextH = Math.max(1, Math.min(MAX_CANVAS_SIZE, Math.trunc(cmd.height)));
      if (nextW === project.width && nextH === project.height) {
        return { project, changed: false };
      }

      const offsetX =
        cmd.anchor === 'center' ? Math.floor((nextW - project.width) / 2) : 0;
      const offsetY =
        cmd.anchor === 'center' ? Math.floor((nextH - project.height) / 2) : 0;

      const nextLayers = project.layers.map((layer) => ({
        ...layer,
        frames: layer.frames.map((lf) => {
          const oldCel = lf.cel;
          const nextPixels = new Array<PixelColor>(nextW * nextH).fill(null);

          for (let y = 0; y < oldCel.height; y++) {
            const ny = y + offsetY;
            if (ny < 0 || ny >= nextH) continue;
            for (let x = 0; x < oldCel.width; x++) {
              const nx = x + offsetX;
              if (nx < 0 || nx >= nextW) continue;
              nextPixels[ny * nextW + nx] = oldCel.pixels[y * oldCel.width + x];
            }
          }

          return {
            ...lf,
            cel: {
              width: nextW,
              height: nextH,
              pixels: nextPixels,
            },
          };
        }),
      }));

      return {
        project: {
          ...project,
          width: nextW,
          height: nextH,
          layers: nextLayers,
        },
        changed: true,
      };
    }

    default:
      return { project, changed: false };
  }
}

/**
 * Pure centralized command dispatcher.
 * Applies a batch of CanvasCommands atomically and returns the updated Project.
 */
export function applyCommands(
  project: Project,
  commands: CanvasCommand[]
): CommandExecutionResult {
  if (commands.length === 0) {
    return { project, changed: false };
  }

  let current = project;
  let anyChanged = false;
  let createdLayerId: string | undefined;
  let createdFrameIndex: number | undefined;
  let createdTagId: string | undefined;
  let activeLayerIdOverride: string | undefined;
  let activeFrameIndexOverride: number | undefined;
  let fpsOverride: number | undefined;

  for (let i = 0; i < commands.length; i++) {
    const res = applySingleCommand(current, commands[i]);
    if (res.changed) {
      current = res.project;
      anyChanged = true;
      if (res.createdLayerId) createdLayerId = res.createdLayerId;
      if (res.createdFrameIndex !== undefined) createdFrameIndex = res.createdFrameIndex;
      if (res.createdTagId) createdTagId = res.createdTagId;
    }
    if (res.activeLayerIdOverride !== undefined) {
      activeLayerIdOverride = res.activeLayerIdOverride;
    }
    if (res.activeFrameIndexOverride !== undefined) {
      activeFrameIndexOverride = res.activeFrameIndexOverride;
    }
    if (res.fpsOverride !== undefined) {
      fpsOverride = res.fpsOverride;
    }
  }

  return {
    project: current,
    changed: anyChanged,
    createdLayerId,
    createdFrameIndex,
    createdTagId,
    activeLayerIdOverride,
    activeFrameIndexOverride,
    fpsOverride,
  };
}
