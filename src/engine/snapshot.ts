import { useEditorStore } from '../store/useEditorStore';
import type { CanvasSnapshot } from '../types/ai';
import type { Project } from '../types/editor';
import { renderCompositeFrame } from './renderer';

export function buildCanvasSnapshot(params: {
  project: Project;
  activeLayerId: string;
  activeFrameIndex: number;
  fps: number;
  palette: string[];
}): CanvasSnapshot {
  const { project, activeLayerId, activeFrameIndex, fps, palette } = params;
  const offscreen = renderCompositeFrame(
    project,
    activeFrameIndex,
    undefined,
    null,
    'ai_snapshot'
  );
  const imageDataUrl = offscreen.toDataURL('image/png');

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
  };
}

export function getCanvasSnapshot(): CanvasSnapshot {
  const st = useEditorStore.getState();
  return buildCanvasSnapshot({
    project: st.project,
    activeLayerId: st.activeLayerId,
    activeFrameIndex: st.activeFrameIndex,
    fps: st.fps,
    palette: st.paletteColors,
  });
}

if (typeof window !== 'undefined') {
  const api = ((window as unknown as Record<string, unknown>).__PIXEL_STUDIO_API__ ??
    {}) as Record<string, unknown>;
  api.getCanvasSnapshot = getCanvasSnapshot;
  (window as unknown as Record<string, unknown>).__PIXEL_STUDIO_API__ = api;
}
