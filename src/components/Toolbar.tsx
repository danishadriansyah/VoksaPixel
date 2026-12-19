import React from 'react';
import {
  BoxSelect,
  Circle,
  Eraser,
  FlipHorizontal2,
  FlipVertical2,
  Grid3X3,
  Layers,
  Minus,
  PaintBucket,
  Pencil,
  Pipette,
  Redo2,
  Square,
  Undo2,
} from 'lucide-react';
import { useEditorStore } from '../store/useEditorStore';
import type { ToolType } from '../types/editor';

interface ToolItem {
  id: ToolType;
  label: string;
  shortcut: string;
  icon: React.ReactNode;
}

const TOOLS: ToolItem[] = [
  { id: 'select', label: 'Select & Transform', shortcut: 'M', icon: <BoxSelect size={16} /> },
  { id: 'pencil', label: 'Pencil', shortcut: 'B', icon: <Pencil size={16} /> },
  { id: 'eraser', label: 'Eraser', shortcut: 'E', icon: <Eraser size={16} /> },
  { id: 'bucket', label: 'Paint Bucket', shortcut: 'G', icon: <PaintBucket size={16} /> },
  { id: 'eyedropper', label: 'Eyedropper', shortcut: 'I', icon: <Pipette size={16} /> },
  { id: 'line', label: 'Line (Shift: 45°)', shortcut: 'L', icon: <Minus size={16} className="-rotate-45" /> },
  { id: 'rectangle', label: 'Rectangle (Shift: Square)', shortcut: 'R', icon: <Square size={16} /> },
  { id: 'ellipse', label: 'Ellipse (Shift: Circle)', shortcut: 'C', icon: <Circle size={16} /> },
];

export const Toolbar: React.FC = () => {
  const activeTool = useEditorStore((s) => s.activeTool);
  const setActiveTool = useEditorStore((s) => s.setActiveTool);
  const undo = useEditorStore((s) => s.undo);
  const redo = useEditorStore((s) => s.redo);
  const canUndo = useEditorStore((s) => s.past.length > 0);
  const canRedo = useEditorStore((s) => s.future.length > 0);
  const showGrid = useEditorStore((s) => s.showGrid);
  const toggleGrid = useEditorStore((s) => s.toggleGrid);
  const onionSkin = useEditorStore((s) => s.onionSkin);
  const toggleOnionSkin = useEditorStore((s) => s.toggleOnionSkin);
  const symmetry = useEditorStore((s) => s.symmetry);
  const toggleSymmetry = useEditorStore((s) => s.toggleSymmetry);

  return (
    <aside className="w-11 shrink-0 border-r border-pf-border bg-pf-panel flex flex-col items-center justify-between py-2">
      <div className="flex flex-col items-center gap-1">
        {TOOLS.map((tool) => {
          const active = activeTool === tool.id;
          return (
            <button
              key={tool.id}
              type="button"
              onClick={() => setActiveTool(tool.id)}
              title={`${tool.label} (${tool.shortcut})`}
              aria-label={`${tool.label} (${tool.shortcut})`}
              aria-pressed={active}
              className={`relative w-8 h-8 rounded flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pf-copper transition-colors duration-100 ${
                active
                  ? 'bg-pf-copper text-pf-copper-ink shadow-sm'
                  : 'text-pf-muted hover:bg-pf-elevated hover:text-pf-text'
              }`}
            >
              {tool.icon}
              <span
                className={`absolute bottom-0.5 right-0.5 text-[8px] font-mono leading-none ${
                  active ? 'font-bold opacity-85' : 'opacity-60'
                }`}
              >
                {tool.shortcut}
              </span>
            </button>
          );
        })}

        <div className="w-5 h-px bg-pf-border my-1" />

        <button
          type="button"
          onClick={undo}
          disabled={!canUndo}
          title="Undo (Ctrl+Z)"
          aria-label="Undo"
          className="w-8 h-8 rounded flex items-center justify-center text-pf-muted hover:bg-pf-elevated hover:text-pf-text disabled:opacity-30 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pf-copper transition-colors duration-100"
        >
          <Undo2 size={15} />
        </button>

        <button
          type="button"
          onClick={redo}
          disabled={!canRedo}
          title="Redo (Ctrl+Y / Ctrl+Shift+Z)"
          aria-label="Redo"
          className="w-8 h-8 rounded flex items-center justify-center text-pf-muted hover:bg-pf-elevated hover:text-pf-text disabled:opacity-30 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pf-copper transition-colors duration-100"
        >
          <Redo2 size={15} />
        </button>
      </div>

      <div className="flex flex-col items-center gap-1">
        <div className="w-5 h-px bg-pf-border my-1" />

        <button
          type="button"
          onClick={() => toggleSymmetry('horizontal')}
          aria-pressed={symmetry.horizontal}
          title="Horizontal Mirror Symmetry (Left ↔ Right)"
          aria-label="Toggle Horizontal Symmetry"
          className={`w-8 h-8 rounded flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pf-copper transition-colors duration-100 ${
            symmetry.horizontal
              ? 'bg-pf-copper-tint text-pf-copper-hi border border-pf-copper'
              : 'text-pf-muted hover:bg-pf-elevated hover:text-pf-text'
          }`}
        >
          <FlipHorizontal2 size={15} />
        </button>

        <button
          type="button"
          onClick={() => toggleSymmetry('vertical')}
          aria-pressed={symmetry.vertical}
          title="Vertical Mirror Symmetry (Top ↕ Bottom)"
          aria-label="Toggle Vertical Symmetry"
          className={`w-8 h-8 rounded flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pf-copper transition-colors duration-100 ${
            symmetry.vertical
              ? 'bg-pf-copper-tint text-pf-copper-hi border border-pf-copper'
              : 'text-pf-muted hover:bg-pf-elevated hover:text-pf-text'
          }`}
        >
          <FlipVertical2 size={15} />
        </button>

        <button
          type="button"
          onClick={toggleGrid}
          aria-pressed={showGrid}
          title="Toggle Pixel Grid (#)"
          aria-label="Toggle Pixel Grid"
          className={`w-8 h-8 rounded flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pf-copper transition-colors duration-100 ${
            showGrid
              ? 'bg-pf-elevated text-pf-text border border-pf-border-strong'
              : 'text-pf-muted hover:bg-pf-elevated hover:text-pf-text'
          }`}
        >
          <Grid3X3 size={15} />
        </button>

        <button
          type="button"
          onClick={toggleOnionSkin}
          aria-pressed={onionSkin}
          title="Toggle Onion Skinning (O)"
          aria-label="Toggle Onion Skinning"
          className={`w-8 h-8 rounded flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pf-copper transition-colors duration-100 ${
            onionSkin
              ? 'bg-pf-copper-tint text-pf-copper-hi border border-pf-copper'
              : 'text-pf-muted hover:bg-pf-elevated hover:text-pf-text'
          }`}
        >
          <Layers size={15} />
        </button>
      </div>
    </aside>
  );
};
