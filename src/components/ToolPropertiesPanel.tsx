import React, { useEffect, useState } from 'react';
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignStartHorizontal,
  AlignStartVertical,
  Check,
  Copy,
  CopyPlus,
  Crosshair,
  FlipHorizontal2,
  FlipVertical2,
  Lock,
  RotateCcw,
  RotateCw,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import { hexToRgba } from '../engine/pixelMath';
import { useEditorStore } from '../store/useEditorStore';

const TOOL_DESCRIPTIONS: Record<string, { name: string; hint: string }> = {
  select: {
    name: 'Select (M)',
    hint: 'Drag to select, drag inside to move, or drag 8 handles to scale (Shift: lock ratio).',
  },
  pencil: { name: 'Pencil (B)', hint: '1px Bresenham stroke. Right-click draws secondary color.' },
  eraser: { name: 'Eraser (E)', hint: 'Clears pixel alpha to transparent.' },
  bucket: { name: 'Paint Bucket (G)', hint: 'Contiguous flood fill on active layer.' },
  eyedropper: { name: 'Eyedropper (I / Alt)', hint: 'Samples visible color into primary swatch.' },
  line: { name: 'Line (L)', hint: 'Drag to preview line (hold Shift for 45° snap).' },
  rectangle: { name: 'Rectangle (R)', hint: 'Drag rectangle (hold Shift for perfect square).' },
  ellipse: { name: 'Ellipse (C)', hint: 'Drag ellipse (hold Shift for perfect circle).' },
};

export const ToolPropertiesPanel: React.FC = () => {
  const activeTool = useEditorStore((s) => s.activeTool);
  const rectangleFilled = useEditorStore((s) => s.rectangleFilled);
  const setRectangleFilled = useEditorStore((s) => s.setRectangleFilled);
  const activeColor = useEditorStore((s) => s.activeColor);
  const activeLayerId = useEditorStore((s) => s.activeLayerId);
  const activeFrameIndex = useEditorStore((s) => s.activeFrameIndex);
  const activeLayer = useEditorStore((s) =>
    s.project.layers.find((l) => l.id === s.activeLayerId)
  );
  const selection = useEditorStore((s) => s.selection);
  const floatingSelection = useEditorStore((s) => s.floatingSelection);
  const symmetry = useEditorStore((s) => s.symmetry);
  const toggleSymmetry = useEditorStore((s) => s.toggleSymmetry);
  const updateFloatingSelection = useEditorStore((s) => s.updateFloatingSelection);
  const transformSelection = useEditorStore((s) => s.transformSelection);
  const alignSelection = useEditorStore((s) => s.alignSelection);
  const commitFloatingSelection = useEditorStore((s) => s.commitFloatingSelection);
  const cancelFloatingSelection = useEditorStore((s) => s.cancelFloatingSelection);
  const clearSelectionPixels = useEditorStore((s) => s.clearSelectionPixels);
  const copySelection = useEditorStore((s) => s.copySelection);
  const duplicateSelection = useEditorStore((s) => s.duplicateSelection);
  const selectAll = useEditorStore((s) => s.selectAll);
  const executeCommands = useEditorStore((s) => s.executeCommands);

  const activeBox = floatingSelection ?? selection;
  const [lockRatio, setLockRatio] = useState(true);
  const [xText, setXText] = useState('');
  const [yText, setYText] = useState('');
  const [wText, setWText] = useState('');
  const [hText, setHText] = useState('');

  useEffect(() => {
    if (!activeBox) return;
    setXText(String(activeBox.x));
    setYText(String(activeBox.y));
    setWText(String(activeBox.width));
    setHText(String(activeBox.height));
  }, [activeBox?.x, activeBox?.y, activeBox?.width, activeBox?.height]);

  const info = TOOL_DESCRIPTIONS[activeTool] ?? TOOL_DESCRIPTIONS.pencil;
  const [r, g, b] = hexToRgba(activeColor);

  const commitDim = (field: 'x' | 'y' | 'width' | 'height', raw: string) => {
    if (!activeBox) return;
    const num = Math.round(Number(raw));
    if (!Number.isFinite(num)) {
      setXText(String(activeBox.x));
      setYText(String(activeBox.y));
      setWText(String(activeBox.width));
      setHText(String(activeBox.height));
      return;
    }
    if (field === 'x' || field === 'y') {
      updateFloatingSelection({ [field]: num });
      return;
    }
    const clamped = Math.max(1, Math.min(512, num));
    const ratio = activeBox.height > 0 ? activeBox.width / activeBox.height : 1;
    if (field === 'width') {
      const nextH = lockRatio ? Math.max(1, Math.min(512, Math.round(clamped / ratio))) : activeBox.height;
      updateFloatingSelection({ width: clamped, height: nextH });
    } else {
      const nextW = lockRatio ? Math.max(1, Math.min(512, Math.round(clamped * ratio))) : activeBox.width;
      updateFloatingSelection({ width: nextW, height: clamped });
    }
  };

  return (
    <div className="border-b border-pf-border p-3 flex flex-col gap-2 bg-pf-panel max-h-[58%] overflow-y-auto shrink-0">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-pf-muted">
          Tool Properties
        </span>
        <span className="text-[11px] font-semibold text-pf-copper-hi">{info.name}</span>
      </div>

      <p className="text-[11px] leading-snug text-pf-muted">{info.hint}</p>

      {/* Shape Fill Mode (Rectangle & Ellipse) */}
      {(activeTool === 'rectangle' || activeTool === 'ellipse') && (
        <div className="flex items-center justify-between rounded border border-pf-border bg-pf-well px-2.5 py-1.5 text-xs">
          <span className="text-pf-muted text-[11px]">Fill Mode</span>
          <div className="flex rounded-[3px] overflow-hidden border border-pf-border bg-pf-panel p-0.5 gap-0.5">
            <button
              type="button"
              onClick={() => setRectangleFilled(false)}
              className={`px-2 py-0.5 rounded-[2px] text-[10px] font-medium transition-colors duration-100 ${
                !rectangleFilled
                  ? 'bg-pf-copper text-pf-copper-ink font-semibold'
                  : 'text-pf-muted hover:text-pf-text'
              }`}
            >
              Outline
            </button>
            <button
              type="button"
              onClick={() => setRectangleFilled(true)}
              className={`px-2 py-0.5 rounded-[2px] text-[10px] font-medium transition-colors duration-100 ${
                rectangleFilled
                  ? 'bg-pf-copper text-pf-copper-ink font-semibold'
                  : 'text-pf-muted hover:text-pf-text'
              }`}
            >
              Filled
            </button>
          </div>
        </div>
      )}

      {/* Illustrator / CorelDRAW Transform & Align Inspector */}
      {(activeTool === 'select' || activeBox) && (
        <div className="rounded border border-pf-border bg-pf-bar/70 p-2 flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-pf-muted">
              Transform &amp; Align
            </span>
            {activeBox ? (
              <span className="text-[10px] font-mono tabular-nums text-pf-cyan">
                {activeBox.width}×{activeBox.height}
              </span>
            ) : (
              <button
                type="button"
                onClick={selectAll}
                className="text-[10px] font-medium text-pf-copper-hi hover:underline"
              >
                Select All (Ctrl+A)
              </button>
            )}
          </div>

          {activeBox ? (
            <>
              {/* X / Y / W / H Numeric Inspector */}
              <div className="grid grid-cols-2 gap-1.5 text-[10px] font-mono">
                <label className="flex items-center justify-between gap-1 rounded border border-pf-border bg-pf-well px-2 py-1 focus-within:border-pf-copper">
                  <span className="text-pf-muted font-sans font-semibold">X</span>
                  <input
                    type="number"
                    aria-label="Selection X"
                    value={xText}
                    onChange={(e) => setXText(e.target.value)}
                    onBlur={() => commitDim('x', xText)}
                    onKeyDown={(e) => e.key === 'Enter' && commitDim('x', xText)}
                    className="w-12 text-right bg-transparent text-pf-text tabular-nums focus:outline-none"
                  />
                </label>
                <label className="flex items-center justify-between gap-1 rounded border border-pf-border bg-pf-well px-2 py-1 focus-within:border-pf-copper">
                  <span className="text-pf-muted font-sans font-semibold">Y</span>
                  <input
                    type="number"
                    aria-label="Selection Y"
                    value={yText}
                    onChange={(e) => setYText(e.target.value)}
                    onBlur={() => commitDim('y', yText)}
                    onKeyDown={(e) => e.key === 'Enter' && commitDim('y', yText)}
                    className="w-12 text-right bg-transparent text-pf-text tabular-nums focus:outline-none"
                  />
                </label>
                <label className="flex items-center justify-between gap-1 rounded border border-pf-border bg-pf-well px-2 py-1 focus-within:border-pf-copper">
                  <span className="text-pf-muted font-sans font-semibold">W</span>
                  <input
                    type="number"
                    min={1}
                    max={512}
                    aria-label="Selection Width"
                    value={wText}
                    onChange={(e) => setWText(e.target.value)}
                    onBlur={() => commitDim('width', wText)}
                    onKeyDown={(e) => e.key === 'Enter' && commitDim('width', wText)}
                    className="w-12 text-right bg-transparent text-pf-text tabular-nums focus:outline-none"
                  />
                </label>
                <label className="flex items-center justify-between gap-1 rounded border border-pf-border bg-pf-well px-2 py-1 focus-within:border-pf-copper">
                  <span className="text-pf-muted font-sans font-semibold">H</span>
                  <input
                    type="number"
                    min={1}
                    max={512}
                    aria-label="Selection Height"
                    value={hText}
                    onChange={(e) => setHText(e.target.value)}
                    onBlur={() => commitDim('height', hText)}
                    onKeyDown={(e) => e.key === 'Enter' && commitDim('height', hText)}
                    className="w-12 text-right bg-transparent text-pf-text tabular-nums focus:outline-none"
                  />
                </label>
              </div>

              {/* Aspect Lock + Flip & 90° Rotate */}
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setLockRatio((v) => !v)}
                  aria-pressed={lockRatio}
                  title={lockRatio ? 'Unlock W/H Aspect Ratio' : 'Lock W/H Aspect Ratio'}
                  className={`rounded border p-1 transition-colors duration-100 ${
                    lockRatio
                      ? 'border-pf-copper bg-pf-copper-tint text-pf-copper-hi'
                      : 'border-pf-border bg-pf-elevated text-pf-muted hover:text-pf-text'
                  }`}
                >
                  {lockRatio ? <Lock size={11} /> : <Unlock size={11} />}
                </button>
                <button
                  type="button"
                  onClick={() => transformSelection('flipH')}
                  title="Flip Selection Horizontal"
                  className="flex-1 flex items-center justify-center rounded border border-pf-border bg-pf-elevated py-1 text-pf-text hover:bg-pf-hover transition-colors duration-100"
                >
                  <FlipHorizontal2 size={12} />
                </button>
                <button
                  type="button"
                  onClick={() => transformSelection('flipV')}
                  title="Flip Selection Vertical"
                  className="flex-1 flex items-center justify-center rounded border border-pf-border bg-pf-elevated py-1 text-pf-text hover:bg-pf-hover transition-colors duration-100"
                >
                  <FlipVertical2 size={12} />
                </button>
                <button
                  type="button"
                  onClick={() => transformSelection('rotateCCW')}
                  title="Rotate 90° Counter-Clockwise"
                  className="flex-1 flex items-center justify-center rounded border border-pf-border bg-pf-elevated py-1 text-pf-text hover:bg-pf-hover transition-colors duration-100"
                >
                  <RotateCcw size={12} />
                </button>
                <button
                  type="button"
                  onClick={() => transformSelection('rotateCW')}
                  title="Rotate 90° Clockwise"
                  className="flex-1 flex items-center justify-center rounded border border-pf-border bg-pf-elevated py-1 text-pf-text hover:bg-pf-hover transition-colors duration-100"
                >
                  <RotateCw size={12} />
                </button>
              </div>

              {/* Align to Canvas (Illustrator / CorelDRAW style) */}
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => alignSelection('left')}
                  title="Align Left Edge to Canvas"
                  className="flex-1 flex items-center justify-center rounded-[3px] border border-pf-border bg-pf-elevated py-1 text-pf-muted hover:bg-pf-hover hover:text-pf-text transition-colors duration-100"
                >
                  <AlignStartVertical size={11} />
                </button>
                <button
                  type="button"
                  onClick={() => alignSelection('centerX')}
                  title="Align Horizontal Center"
                  className="flex-1 flex items-center justify-center rounded-[3px] border border-pf-border bg-pf-elevated py-1 text-pf-muted hover:bg-pf-hover hover:text-pf-text transition-colors duration-100"
                >
                  <AlignCenterVertical size={11} />
                </button>
                <button
                  type="button"
                  onClick={() => alignSelection('right')}
                  title="Align Right Edge to Canvas"
                  className="flex-1 flex items-center justify-center rounded-[3px] border border-pf-border bg-pf-elevated py-1 text-pf-muted hover:bg-pf-hover hover:text-pf-text transition-colors duration-100"
                >
                  <AlignEndVertical size={11} />
                </button>
                <button
                  type="button"
                  onClick={() => alignSelection('top')}
                  title="Align Top Edge to Canvas"
                  className="flex-1 flex items-center justify-center rounded-[3px] border border-pf-border bg-pf-elevated py-1 text-pf-muted hover:bg-pf-hover hover:text-pf-text transition-colors duration-100"
                >
                  <AlignStartHorizontal size={11} />
                </button>
                <button
                  type="button"
                  onClick={() => alignSelection('centerY')}
                  title="Align Vertical Center"
                  className="flex-1 flex items-center justify-center rounded-[3px] border border-pf-border bg-pf-elevated py-1 text-pf-muted hover:bg-pf-hover hover:text-pf-text transition-colors duration-100"
                >
                  <AlignCenterHorizontal size={11} />
                </button>
                <button
                  type="button"
                  onClick={() => alignSelection('bottom')}
                  title="Align Bottom Edge to Canvas"
                  className="flex-1 flex items-center justify-center rounded-[3px] border border-pf-border bg-pf-elevated py-1 text-pf-muted hover:bg-pf-hover hover:text-pf-text transition-colors duration-100"
                >
                  <AlignEndHorizontal size={11} />
                </button>
                <button
                  type="button"
                  onClick={() => alignSelection('centerBoth')}
                  title="Center on Canvas (P)"
                  className="flex-1 flex items-center justify-center rounded-[3px] border border-pf-copper/60 bg-pf-copper-tint py-1 text-pf-copper-hi hover:bg-pf-copper hover:text-pf-copper-ink transition-colors duration-100"
                >
                  <Crosshair size={11} />
                </button>
              </div>

              {/* Clipboard / Duplicate / Commit Actions */}
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => copySelection()}
                  title="Copy Selection (Ctrl+C)"
                  className="flex-1 flex items-center justify-center gap-1 rounded-[3px] border border-pf-border bg-pf-elevated py-1 text-[10px] font-medium text-pf-text hover:bg-pf-hover transition-colors duration-100"
                >
                  <Copy size={10} />
                  <span>Copy</span>
                </button>
                <button
                  type="button"
                  onClick={() => duplicateSelection()}
                  title="Duplicate Selection (Ctrl+J)"
                  className="flex-1 flex items-center justify-center gap-1 rounded-[3px] border border-pf-border bg-pf-elevated py-1 text-[10px] font-medium text-pf-text hover:bg-pf-hover transition-colors duration-100"
                >
                  <CopyPlus size={10} />
                  <span>Dup</span>
                </button>
                <button
                  type="button"
                  onClick={clearSelectionPixels}
                  title="Delete Selected Pixels (Del)"
                  className="flex-1 flex items-center justify-center gap-1 rounded-[3px] border border-pf-border bg-pf-elevated py-1 text-[10px] font-medium text-pf-muted hover:bg-[#3a1f22] hover:text-pf-danger transition-colors duration-100"
                >
                  <Trash2 size={10} />
                  <span>Del</span>
                </button>
              </div>

              {floatingSelection && (
                <div className="flex items-center gap-1.5 pt-1.5 border-t border-pf-border">
                  <button
                    type="button"
                    onClick={() => commitFloatingSelection(true)}
                    className="flex-1 flex items-center justify-center gap-1 rounded bg-pf-copper py-1 text-[11px] font-semibold text-pf-copper-ink hover:bg-pf-copper-hi transition-colors duration-100"
                  >
                    <Check size={12} />
                    <span>Apply</span>
                  </button>
                  <button
                    type="button"
                    onClick={cancelFloatingSelection}
                    className="flex-1 flex items-center justify-center gap-1 rounded border border-pf-border bg-pf-elevated py-1 text-[11px] font-medium text-pf-text hover:bg-pf-hover transition-colors duration-100"
                  >
                    <X size={12} />
                    <span>Cancel</span>
                  </button>
                </div>
              )}
            </>
          ) : (
            <p className="text-[10px] text-pf-subtle leading-snug">
              Drag on canvas to select an area, then drag handles to resize or use Align / Flip / Rotate.
            </p>
          )}
        </div>
      )}

      {/* Mirror Symmetry Toggles for Drawing Tools */}
      {activeTool !== 'select' && activeTool !== 'eyedropper' && activeTool !== 'bucket' && (
        <div className="flex items-center justify-between rounded border border-pf-border bg-pf-well px-2.5 py-1.5 text-[10px]">
          <span className="text-pf-muted font-medium">Symmetry</span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => toggleSymmetry('horizontal')}
              aria-pressed={symmetry.horizontal}
              className={`rounded-[3px] px-1.5 py-0.5 font-mono transition-colors duration-100 ${
                symmetry.horizontal
                  ? 'bg-pf-copper-tint text-pf-copper-hi border border-pf-copper'
                  : 'bg-pf-elevated text-pf-muted hover:text-pf-text'
              }`}
            >
              Mirror X
            </button>
            <button
              type="button"
              onClick={() => toggleSymmetry('vertical')}
              aria-pressed={symmetry.vertical}
              className={`rounded-[3px] px-1.5 py-0.5 font-mono transition-colors duration-100 ${
                symmetry.vertical
                  ? 'bg-pf-copper-tint text-pf-copper-hi border border-pf-copper'
                  : 'bg-pf-elevated text-pf-muted hover:text-pf-text'
              }`}
            >
              Mirror Y
            </button>
          </div>
        </div>
      )}

      <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-pf-muted bg-pf-well border border-pf-border rounded px-2.5 py-1">
        <div className="flex items-center gap-1.5">
          <span
            className="w-3 h-3 rounded-[2px] border border-white/25"
            style={{ backgroundColor: activeColor }}
          />
          <span className="text-pf-text">{activeColor.toUpperCase()}</span>
        </div>
        <span>
          RGB({r},{g},{b})
        </span>
      </div>

      <button
        type="button"
        disabled={!activeLayer || activeLayer.locked}
        onClick={() =>
          executeCommands([
            {
              type: 'CLEAR_CEL',
              layerId: activeLayerId,
              frameIndex: activeFrameIndex,
            },
          ])
        }
        title="Clear active layer cel on current frame"
        className="flex items-center justify-center gap-1.5 rounded border border-pf-border bg-pf-elevated px-2 py-1 text-[11px] font-medium text-pf-text hover:bg-[#3a1f22] hover:border-pf-danger/50 hover:text-pf-danger disabled:opacity-35 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pf-copper transition-colors duration-100"
      >
        <Trash2 size={12} />
        <span>Clear Active Cel</span>
      </button>
    </div>
  );
};
