import React from 'react';
import {
  Eraser,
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
  { id: 'pencil', label: 'Pencil', shortcut: 'B', icon: <Pencil size={16} /> },
  { id: 'eraser', label: 'Eraser', shortcut: 'E', icon: <Eraser size={16} /> },
  { id: 'bucket', label: 'Paint Bucket', shortcut: 'G', icon: <PaintBucket size={16} /> },
  { id: 'eyedropper', label: 'Eyedropper', shortcut: 'I', icon: <Pipette size={16} /> },
  { id: 'line', label: 'Line', shortcut: 'L', icon: <Minus size={16} className="-rotate-45" /> },
  { id: 'rectangle', label: 'Rectangle', shortcut: 'R', icon: <Square size={16} /> },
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

  return (
    <aside className="w-11 shrink-0 border-r border-[#292c38] bg-[#1a1c24] flex flex-col items-center py-2 gap-1">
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
            className={`relative w-8 h-8 rounded flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5c7cfa] transition-colors ${
              active
                ? 'bg-[#5c7cfa] text-white shadow-sm'
                : 'text-[#aeb4cd] hover:bg-[#262a37] hover:text-white'
            }`}
          >
            {tool.icon}
            <span className="absolute bottom-0.5 right-0.5 text-[8px] font-mono opacity-65 leading-none">
              {tool.shortcut}
            </span>
          </button>
        );
      })}

      <div className="w-6 h-px bg-[#2b2f3d] my-1.5" />

      <button
        type="button"
        onClick={undo}
        disabled={!canUndo}
        title="Undo (Ctrl+Z)"
        aria-label="Undo"
        className="w-8 h-8 rounded flex items-center justify-center text-[#aeb4cd] hover:bg-[#262a37] hover:text-white disabled:opacity-30 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5c7cfa] transition-colors"
      >
        <Undo2 size={15} />
      </button>

      <button
        type="button"
        onClick={redo}
        disabled={!canRedo}
        title="Redo (Ctrl+Y / Ctrl+Shift+Z)"
        aria-label="Redo"
        className="w-8 h-8 rounded flex items-center justify-center text-[#aeb4cd] hover:bg-[#262a37] hover:text-white disabled:opacity-30 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5c7cfa] transition-colors"
      >
        <Redo2 size={15} />
      </button>

      <div className="w-6 h-px bg-[#2b2f3d] my-1.5" />

      <button
        type="button"
        onClick={toggleGrid}
        aria-pressed={showGrid}
        title="Toggle Pixel Grid (#)"
        aria-label="Toggle Pixel Grid"
        className={`w-8 h-8 rounded flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5c7cfa] transition-colors ${
          showGrid
            ? 'bg-[#5c7cfa]/20 text-[#a5b8ff] border border-[#5c7cfa]/50'
            : 'text-[#aeb4cd] hover:bg-[#262a37] hover:text-white'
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
        className={`w-8 h-8 rounded flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5c7cfa] transition-colors ${
          onionSkin
            ? 'bg-[#5c7cfa]/20 text-[#a5b8ff] border border-[#5c7cfa]/50'
            : 'text-[#aeb4cd] hover:bg-[#262a37] hover:text-white'
        }`}
      >
        <Layers size={15} />
      </button>
    </aside>
  );
};
