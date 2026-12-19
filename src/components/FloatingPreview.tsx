import React, { useEffect, useRef, useState } from 'react';
import { Maximize2, Minimize2, Pause, Play } from 'lucide-react';
import { renderCompositeFrame } from '../engine/renderer';
import { useEditorStore } from '../store/useEditorStore';

export const FloatingPreview: React.FC = () => {
  const project = useEditorStore((s) => s.project);
  const activeFrameIndex = useEditorStore((s) => s.activeFrameIndex);
  const strokePreview = useEditorStore((s) => s.strokePreview);
  const floatingSelection = useEditorStore((s) => s.floatingSelection);
  const isPlaying = useEditorStore((s) => s.isPlaying);
  const togglePlaying = useEditorStore((s) => s.togglePlaying);
  const fps = useEditorStore((s) => s.fps);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [scaleMode, setScaleMode] = useState<'fit' | 1 | 2 | 4>('fit');
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);

  useEffect(() => {
    if (collapsed) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    renderCompositeFrame(
      project,
      activeFrameIndex,
      canvas,
      strokePreview,
      'mini_preview',
      floatingSelection
    );
  }, [project, activeFrameIndex, strokePreview, floatingSelection, collapsed]);

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      if (!dragRef.current) return;
      const dx = e.clientX - dragRef.current.startX;
      const dy = e.clientY - dragRef.current.startY;
      setPos({
        x: Math.max(8, dragRef.current.origX + dx),
        y: Math.max(8, dragRef.current.origY + dy),
      });
    };
    const onPointerUp = () => {
      dragRef.current = null;
    };
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, []);

  const maxBoxW = 148;
  const maxBoxH = 136;

  // Preserve strict 1:1 square pixel aspect ratio even for rectangular canvases
  const fitScale = Math.min(maxBoxW / project.width, maxBoxH / project.height);
  const effectiveScale =
    scaleMode === 'fit'
      ? fitScale >= 1
        ? Math.floor(fitScale)
        : fitScale
      : Math.min(scaleMode, maxBoxW / project.width, maxBoxH / project.height);

  const renderedW = Math.max(1, Math.round(project.width * effectiveScale));
  const renderedH = Math.max(1, Math.round(project.height * effectiveScale));

  return (
    <div
      className="absolute z-20 rounded-md border border-pf-border bg-pf-bar shadow-2xl overflow-hidden select-none"
      style={
        pos
          ? { left: pos.x, top: pos.y }
          : { right: 14, top: 14 }
      }
    >
      {/* Draggable Header */}
      <div
        onPointerDown={(e) => {
          const rect = (e.currentTarget.parentElement as HTMLElement).getBoundingClientRect();
          const parentRect = (e.currentTarget.parentElement?.parentElement as HTMLElement).getBoundingClientRect();
          dragRef.current = {
            startX: e.clientX,
            startY: e.clientY,
            origX: rect.left - parentRect.left,
            origY: rect.top - parentRect.top,
          };
        }}
        className="flex items-center justify-between gap-3 border-b border-pf-border bg-pf-elevated/80 px-2.5 py-1.5 cursor-move"
      >
        <div className="flex items-center gap-1.5">
          <span className="text-[10px] font-semibold tracking-wider text-pf-muted uppercase">
            Preview
          </span>
        </div>

        <div
          className="flex items-center gap-1"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <span className="text-[10px] text-pf-text font-mono tabular-nums mr-0.5">
            {activeFrameIndex + 1}/{project.frames.length}
          </span>
          <button
            type="button"
            onClick={togglePlaying}
            title={isPlaying ? 'Pause Preview' : `Play (${fps} FPS)`}
            aria-label={isPlaying ? 'Pause Preview' : 'Play Preview'}
            className={`rounded-[3px] p-1 transition-colors duration-100 ${
              isPlaying
                ? 'bg-pf-danger text-pf-well'
                : 'bg-pf-copper text-pf-copper-ink hover:bg-pf-copper-hi'
            }`}
          >
            {isPlaying ? <Pause size={11} /> : <Play size={11} />}
          </button>
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            title={collapsed ? 'Expand Preview' : 'Minimize Preview'}
            aria-label={collapsed ? 'Expand Preview' : 'Minimize Preview'}
            className="rounded-[3px] p-1 text-pf-muted hover:bg-pf-hover hover:text-pf-text transition-colors duration-100"
          >
            {collapsed ? <Maximize2 size={11} /> : <Minimize2 size={11} />}
          </button>
        </div>
      </div>

      {!collapsed && (
        <div className="flex flex-col">
          <div className="p-2 flex items-center justify-center bg-pf-well/70">
            <div
              className="checker-bg border border-pf-border flex items-center justify-center overflow-hidden rounded-[3px]"
              style={{
                width: Math.max(112, renderedW + 8),
                height: Math.max(96, renderedH + 8),
              }}
            >
              <canvas
                ref={canvasRef}
                width={project.width}
                height={project.height}
                className="pixelated-canvas block"
                style={{
                  width: renderedW,
                  height: renderedH,
                }}
              />
            </div>
          </div>

          <div className="flex items-center justify-between gap-1 border-t border-pf-border bg-pf-panel px-1.5 py-1">
            {(['fit', 1, 2, 4] as const).map((mode) => (
              <button
                key={String(mode)}
                type="button"
                onClick={() => setScaleMode(mode)}
                className={`flex-1 rounded-[3px] px-1.5 py-0.5 text-[10px] font-mono tabular-nums transition-colors duration-100 ${
                  scaleMode === mode
                    ? 'bg-pf-copper text-pf-copper-ink font-bold'
                    : 'text-pf-muted hover:bg-pf-elevated hover:text-pf-text'
                }`}
              >
                {mode === 'fit' ? 'Fit' : `${mode}x`}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
