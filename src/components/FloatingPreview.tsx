import React, { useEffect, useRef, useState } from 'react';
import { Maximize2, Minimize2, Pause, Play } from 'lucide-react';
import { renderCompositeFrame } from '../engine/renderer';
import { useEditorStore } from '../store/useEditorStore';

export const FloatingPreview: React.FC = () => {
  const project = useEditorStore((s) => s.project);
  const activeFrameIndex = useEditorStore((s) => s.activeFrameIndex);
  const strokePreview = useEditorStore((s) => s.strokePreview);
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

    renderCompositeFrame(project, activeFrameIndex, canvas, strokePreview, 'mini_preview');
  }, [project, activeFrameIndex, strokePreview, collapsed]);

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
      className="absolute z-20 rounded-md border border-[#323646] bg-[#1b1d25]/95 shadow-2xl backdrop-blur-sm select-none"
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
        className="flex items-center justify-between gap-3 border-b border-[#2a2d3a] px-2.5 py-1.5 cursor-move"
      >
        <div className="flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 rounded-full bg-[#5c7cfa]" />
          <span className="text-[11px] font-semibold tracking-wide text-[#dfe3f5] uppercase">
            Preview
          </span>
          <span className="text-[10px] text-[#9ca3bc] font-mono">
            {activeFrameIndex + 1}/{project.frames.length}
          </span>
        </div>

        <div
          className="flex items-center gap-1"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={togglePlaying}
            title={isPlaying ? 'Pause Preview' : `Play (${fps} FPS)`}
            aria-label={isPlaying ? 'Pause Preview' : 'Play Preview'}
            className="rounded p-1 text-[#aeb4cd] hover:bg-[#2a2e3c] hover:text-white transition-colors"
          >
            {isPlaying ? <Pause size={12} /> : <Play size={12} />}
          </button>
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            title={collapsed ? 'Expand Preview' : 'Minimize Preview'}
            aria-label={collapsed ? 'Expand Preview' : 'Minimize Preview'}
            className="rounded p-1 text-[#aeb4cd] hover:bg-[#2a2e3c] hover:text-white transition-colors"
          >
            {collapsed ? <Maximize2 size={12} /> : <Minimize2 size={12} />}
          </button>
        </div>
      </div>

      {!collapsed && (
        <div className="p-2.5 flex flex-col items-center gap-2">
          <div
            className="checker-bg border border-[#2f3344] flex items-center justify-center overflow-hidden rounded-sm"
            style={{
              width: Math.max(104, renderedW + 8),
              height: Math.max(92, renderedH + 8),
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

          <div className="flex items-center justify-between w-full gap-1">
            {(['fit', 1, 2, 4] as const).map((mode) => (
              <button
                key={String(mode)}
                type="button"
                onClick={() => setScaleMode(mode)}
                className={`flex-1 rounded px-1.5 py-0.5 text-[10px] font-mono transition-colors ${
                  scaleMode === mode
                    ? 'bg-[#5c7cfa] text-white font-semibold'
                    : 'bg-[#252834] text-[#9ca3bc] hover:bg-[#2e3242] hover:text-white'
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
