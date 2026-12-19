import { useEditorStore } from '../store/useEditorStore';
import type { CanvasSnapshot } from '../types/ai';
import type { Project } from '../types/editor';
import { renderCompositeFrame } from './renderer';

export interface SnapshotOptions {
  frameIndex?: number;
  frameIndices?: number[];
}

export function buildCanvasSnapshot(params: {
  project: Project;
  activeLayerId: string;
  activeFrameIndex: number;
  fps: number;
  palette: string[];
  frameIndex?: number;
  frameIndices?: number[];
}): CanvasSnapshot {
  const { project, activeLayerId, activeFrameIndex, fps, palette, frameIndex, frameIndices } =
    params;
  const maxFrame = Math.max(0, project.frames.length - 1);
  const targetFrameIndex =
    typeof frameIndex === 'number' && Number.isFinite(frameIndex)
      ? Math.max(0, Math.min(maxFrame, Math.trunc(frameIndex)))
      : activeFrameIndex;

  const offscreen = renderCompositeFrame(
    project,
    targetFrameIndex,
    undefined,
    null,
    'ai_snapshot'
  );
  const imageDataUrl = offscreen.toDataURL('image/png');

  let frames: Array<{ frameIndex: number; imageDataUrl: string }> | undefined;
  if (Array.isArray(frameIndices) && frameIndices.length > 0) {
    const seen = new Set<number>();
    const list: Array<{ frameIndex: number; imageDataUrl: string }> = [];
    for (const rawIdx of frameIndices) {
      if (list.length >= 8) break;
      if (typeof rawIdx !== 'number' || !Number.isFinite(rawIdx)) continue;
      const clamped = Math.max(0, Math.min(maxFrame, Math.trunc(rawIdx)));
      if (seen.has(clamped)) continue;
      seen.add(clamped);
      const frameCanvas = renderCompositeFrame(
        project,
        clamped,
        undefined,
        null,
        `ai_snapshot_f${clamped}`
      );
      list.push({
        frameIndex: clamped,
        imageDataUrl: frameCanvas.toDataURL('image/png'),
      });
    }
    if (list.length > 0) {
      frames = list;
    }
  }

  return {
    projectName: project.name,
    width: project.width,
    height: project.height,
    activeLayerId,
    activeFrameIndex,
    totalFrames: project.frames.length,
    fps,
    layers: project.layers.map((l) => ({
      id: l.id,
      name: l.name,
      visible: l.visible,
      locked: l.locked,
      opacity: l.opacity,
    })),
    frameTags: (project.frameTags ?? []).map((t) => ({
      id: t.id,
      name: t.name,
      from: t.from,
      to: t.to,
      color: t.color,
    })),
    palette: (project.palette && project.palette.length > 0 ? project.palette : palette).slice(),
    imageDataUrl,
    ...(targetFrameIndex !== activeFrameIndex ? { inspectedFrameIndex: targetFrameIndex } : {}),
    ...(frames ? { frames } : {}),
  };
}

export function getCanvasSnapshot(options?: SnapshotOptions): CanvasSnapshot {
  const st = useEditorStore.getState();
  return buildCanvasSnapshot({
    project: st.project,
    activeLayerId: st.activeLayerId,
    activeFrameIndex: st.activeFrameIndex,
    fps: st.fps,
    palette: st.paletteColors,
    frameIndex: options?.frameIndex,
    frameIndices: options?.frameIndices,
  });
}

if (typeof window !== 'undefined') {
  const api = ((window as unknown as Record<string, unknown>).__PIXEL_STUDIO_API__ ??
    {}) as Record<string, unknown>;
  api.getCanvasSnapshot = getCanvasSnapshot;
  (window as unknown as Record<string, unknown>).__PIXEL_STUDIO_API__ = api;
}
