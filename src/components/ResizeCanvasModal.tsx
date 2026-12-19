import React, { useState } from 'react';
import { Lock, Maximize2, Unlock, X } from 'lucide-react';
import { CANVAS_PRESET_CATEGORIES } from '../data/canvasPresets';
import { MAX_CANVAS_SIZE } from '../engine/commandDispatcher';
import { useEditorStore } from '../store/useEditorStore';

export const ResizeCanvasModal: React.FC = () => {
  const showResizeModal = useEditorStore((s) => s.showResizeModal);
  if (!showResizeModal) return null;
  return <ResizeCanvasDialog />;
};

const ResizeCanvasDialog: React.FC = () => {
  const setShowResizeModal = useEditorStore((s) => s.setShowResizeModal);
  const projectWidth = useEditorStore((s) => s.project.width);
  const projectHeight = useEditorStore((s) => s.project.height);
  const executeCommands = useEditorStore((s) => s.executeCommands);
  const requestViewportFit = useEditorStore((s) => s.requestViewportFit);

  const [width, setWidth] = useState(projectWidth);
  const [height, setHeight] = useState(projectHeight);
  const [widthText, setWidthText] = useState(String(projectWidth));
  const [heightText, setHeightText] = useState(String(projectHeight));
  const [lockAspect, setLockAspect] = useState(false);
  const [aspectRatio, setAspectRatio] = useState(() =>
    projectHeight > 0 ? projectWidth / projectHeight : 1
  );
  const [anchor, setAnchor] = useState<'top-left' | 'center'>('top-left');

  const clampDim = (val: number) =>
    Math.max(1, Math.min(MAX_CANVAS_SIZE, Math.round(val) || 1));

  const applyWidth = (nextW: number) => {
    setWidth(nextW);
    setWidthText(String(nextW));
    if (lockAspect && aspectRatio > 0) {
      const nextH = clampDim(nextW / aspectRatio);
      setHeight(nextH);
      setHeightText(String(nextH));
    }
  };

  const applyHeight = (nextH: number) => {
    setHeight(nextH);
    setHeightText(String(nextH));
    if (lockAspect && aspectRatio > 0) {
      const nextW = clampDim(nextH * aspectRatio);
      setWidth(nextW);
      setWidthText(String(nextW));
    }
  };

  const handleWidthInput = (raw: string) => {
    setWidthText(raw);
    const parsed = Number(raw);
    if (raw.trim() !== '' && Number.isFinite(parsed) && parsed >= 1) {
      const clamped = clampDim(parsed);
      setWidth(clamped);
      if (lockAspect && aspectRatio > 0) {
        const nextH = clampDim(clamped / aspectRatio);
        setHeight(nextH);
        setHeightText(String(nextH));
      }
    }
  };

  const handleHeightInput = (raw: string) => {
    setHeightText(raw);
    const parsed = Number(raw);
    if (raw.trim() !== '' && Number.isFinite(parsed) && parsed >= 1) {
      const clamped = clampDim(parsed);
      setHeight(clamped);
      if (lockAspect && aspectRatio > 0) {
        const nextW = clampDim(clamped * aspectRatio);
        setWidth(nextW);
        setWidthText(String(nextW));
      }
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const w = clampDim(width);
    const h = clampDim(height);
    const changed = executeCommands([
      { type: 'RESIZE_CANVAS', width: w, height: h, anchor },
    ]);
    if (changed) requestViewportFit();
    setShowResizeModal(false);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="resize-canvas-title"
    >
      <div className="w-full max-w-xl rounded-lg border border-[#383c4a] bg-[#1c1e27] overflow-hidden flex flex-col max-h-[90vh]">
        <div className="flex items-center justify-between border-b border-[#2a2d3a] px-4 py-3 bg-[#21242f]">
          <div className="flex items-center gap-2">
            <Maximize2 size={15} className="text-[#f09a56]" />
            <h2 id="resize-canvas-title" className="text-sm font-semibold text-white">
              Resize Canvas
            </h2>
            <span className="text-[11px] font-mono text-[#8d93ad]">
              Current: {projectWidth}×{projectHeight}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setShowResizeModal(false)}
            aria-label="Close Resize Dialog"
            className="rounded p-1 text-[#9ca3bc] hover:bg-[#2d3140] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c4511a]"
          >
            <X size={15} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 flex flex-col gap-3.5 overflow-y-auto">
          <div className="flex flex-col gap-2.5">
            {CANVAS_PRESET_CATEGORIES.map((category) => (
              <div key={category.id} className="flex flex-col gap-1">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[#9ca3bc]">
                  {category.title}
                </span>
                <div className="flex flex-wrap gap-1">
                  {category.items.map((preset) => {
                    const selected = width === preset.width && height === preset.height;
                    return (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => {
                          setWidth(preset.width);
                          setHeight(preset.height);
                          setWidthText(String(preset.width));
                          setHeightText(String(preset.height));
                          setAspectRatio(preset.width / preset.height);
                        }}
                        className={`rounded border px-2 py-1 text-[11px] font-mono transition-colors ${
                          selected
                            ? 'border-[#c4511a] bg-[#c4511a]/25 text-white'
                            : 'border-[#2f3344] bg-[#161820] text-[#cfd4e8] hover:border-[#49506b]'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          <div className="flex items-end gap-2">
            <div className="flex-1 flex flex-col gap-1">
              <label htmlFor="resize-width" className="text-[11px] text-[#aeb4cd]">
                Width (1–{MAX_CANVAS_SIZE})
              </label>
              <input
                id="resize-width"
                type="number"
                min={1}
                max={MAX_CANVAS_SIZE}
                value={widthText}
                onChange={(e) => handleWidthInput(e.target.value)}
                onBlur={() => applyWidth(clampDim(Number(widthText)))}
                className="rounded border border-[#34394d] bg-[#11131a] px-3 py-1.5 text-sm font-mono text-white focus:border-[#c4511a] focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={() =>
                setLockAspect((prev) => {
                  if (!prev && height > 0) setAspectRatio(width / height);
                  return !prev;
                })
              }
              aria-pressed={lockAspect}
              title={lockAspect ? 'Unlock Aspect Ratio' : 'Lock Aspect Ratio'}
              className={`mb-0.5 flex items-center gap-1 rounded border px-2.5 py-2 text-[11px] font-medium transition-colors ${
                lockAspect
                  ? 'border-[#c4511a] bg-[#c4511a]/20 text-[#f09a56]'
                  : 'border-[#34394d] bg-[#1c1f2b] text-[#9ca3bc] hover:text-white'
              }`}
            >
              {lockAspect ? <Lock size={13} /> : <Unlock size={13} />}
            </button>

            <div className="flex-1 flex flex-col gap-1">
              <label htmlFor="resize-height" className="text-[11px] text-[#aeb4cd]">
                Height (1–{MAX_CANVAS_SIZE})
              </label>
              <input
                id="resize-height"
                type="number"
                min={1}
                max={MAX_CANVAS_SIZE}
                value={heightText}
                onChange={(e) => handleHeightInput(e.target.value)}
                onBlur={() => applyHeight(clampDim(Number(heightText)))}
                className="rounded border border-[#34394d] bg-[#11131a] px-3 py-1.5 text-sm font-mono text-white focus:border-[#c4511a] focus:outline-none"
              />
            </div>
          </div>

          <div className="flex items-center justify-between rounded border border-[#2d3142] bg-[#161820] px-3 py-2 text-xs">
            <span className="text-[#cfd4e8]">Placement Anchor</span>
            <div className="flex rounded overflow-hidden border border-[#34394d]">
              {(['top-left', 'center'] as const).map((a) => (
                <button
                  key={a}
                  type="button"
                  onClick={() => setAnchor(a)}
                  className={`px-2.5 py-1 text-[11px] capitalize transition-colors ${
                    anchor === a
                      ? 'bg-[#c4511a] text-white font-semibold'
                      : 'bg-[#12141b] text-[#9aa1ba] hover:text-white'
                  }`}
                >
                  {a}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#2a2d3a]">
            <button
              type="button"
              onClick={() => setShowResizeModal(false)}
              className="rounded border border-[#34394d] bg-[#222531] px-3 py-1.5 text-xs text-[#dfe3f5] hover:bg-[#2c3040]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded bg-[#c4511a] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#a94314]"
            >
              Apply Resize
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
