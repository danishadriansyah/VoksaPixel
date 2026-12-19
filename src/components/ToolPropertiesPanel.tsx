import React from 'react';
import { Trash2 } from 'lucide-react';
import { hexToRgba } from '../engine/pixelMath';
import { useEditorStore } from '../store/useEditorStore';

const TOOL_DESCRIPTIONS: Record<string, { name: string; hint: string }> = {
  pencil: { name: 'Pencil (B)', hint: '1px Bresenham stroke. Right-click draws secondary color.' },
  eraser: { name: 'Eraser (E)', hint: 'Clears pixel alpha to transparent.' },
  bucket: { name: 'Paint Bucket (G)', hint: 'Contiguous flood fill on active layer.' },
  eyedropper: { name: 'Eyedropper (I / Alt)', hint: 'Samples visible color into primary swatch.' },
  line: { name: 'Line (L)', hint: 'Drag to preview Bresenham line, release to commit.' },
  rectangle: { name: 'Rectangle (R)', hint: 'Drag to preview rectangle, release to commit.' },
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
  const executeCommands = useEditorStore((s) => s.executeCommands);

  const info = TOOL_DESCRIPTIONS[activeTool] ?? TOOL_DESCRIPTIONS.pencil;
  const [r, g, b] = hexToRgba(activeColor);

  return (
    <div className="border-b border-[#292c38] p-2.5 flex flex-col gap-2 bg-[#1a1c24]">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#aeb4cd]">
          Tool Properties
        </span>
        <span className="text-[11px] font-medium text-[#a5b8ff]">{info.name}</span>
      </div>

      <p className="text-[11px] leading-snug text-[#9ca3bc]">{info.hint}</p>

      {activeTool === 'rectangle' && (
        <div className="flex items-center justify-between rounded bg-[#212430] px-2 py-1.5 text-xs">
          <span className="text-[#c5cae0]">Fill Mode</span>
          <div className="flex rounded overflow-hidden border border-[#323647]">
            <button
              type="button"
              onClick={() => setRectangleFilled(false)}
              className={`px-2 py-0.5 text-[11px] transition-colors ${
                !rectangleFilled
                  ? 'bg-[#5c7cfa] text-white'
                  : 'bg-[#1a1c24] text-[#8d93ad] hover:text-white'
              }`}
            >
              Outline
            </button>
            <button
              type="button"
              onClick={() => setRectangleFilled(true)}
              className={`px-2 py-0.5 text-[11px] transition-colors ${
                rectangleFilled
                  ? 'bg-[#5c7cfa] text-white'
                  : 'bg-[#1a1c24] text-[#8d93ad] hover:text-white'
              }`}
            >
              Filled
            </button>
          </div>
        </div>
      )}

      <div className="flex items-center justify-between text-[10px] font-mono text-[#aeb4cd] bg-[#161820] rounded px-2 py-1">
        <div className="flex items-center gap-1.5">
          <span
            className="w-3 h-3 rounded-sm border border-white/30"
            style={{ backgroundColor: activeColor }}
          />
          <span>{activeColor.toUpperCase()}</span>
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
        className="flex items-center justify-center gap-1.5 rounded border border-[#34394d] bg-[#222532] px-2 py-1 text-[11px] text-[#dfe3f5] hover:bg-[#33242b] hover:border-[#e03131]/50 hover:text-[#ffa8a8] disabled:opacity-35 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5c7cfa] transition-colors"
      >
        <Trash2 size={12} />
        <span>Clear Active Cel</span>
      </button>
    </div>
  );
};
