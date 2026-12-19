import React, { useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Eye,
  EyeOff,
  Lock,
  Plus,
  Trash2,
  Unlock,
} from 'lucide-react';
import { useEditorStore } from '../store/useEditorStore';

export const LayerPanel: React.FC = () => {
  const layers = useEditorStore((s) => s.project.layers);
  const activeLayerId = useEditorStore((s) => s.activeLayerId);
  const setActiveLayerId = useEditorStore((s) => s.setActiveLayerId);
  const executeCommands = useEditorStore((s) => s.executeCommands);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [nameDraft, setNameDraft] = useState('');
  const opacityDragNonce = useRef(0);

  const activeLayerIndex = layers.findIndex((l) => l.id === activeLayerId);
  const activeLayer = layers[activeLayerIndex];

  // Display top-most layer first (Aseprite/Photoshop order)
  const reversedLayers = [...layers].map((layer, index) => ({ layer, index })).reverse();

  const commitRename = (layerId: string) => {
    const trimmed = nameDraft.trim();
    if (trimmed) {
      executeCommands([{ type: 'UPDATE_LAYER', layerId, patch: { name: trimmed } }]);
    }
    setEditingId(null);
  };

  return (
    <div className="flex-1 flex flex-col overflow-hidden min-h-0">
      {/* Layers Header & Controls */}
      <div className="px-2.5 py-2 border-b border-[#292c38] flex items-center justify-between shrink-0">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#aeb4cd]">
          Layers ({layers.length})
        </span>
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => executeCommands([{ type: 'CREATE_LAYER' }])}
            title="New Layer"
            aria-label="New Layer"
            className="rounded p-1 text-[#aeb4cd] hover:bg-[#272a38] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5c7cfa] transition-colors"
          >
            <Plus size={13} />
          </button>
          <button
            type="button"
            disabled={!activeLayer || activeLayerIndex >= layers.length - 1}
            onClick={() => {
              if (!activeLayer) return;
              executeCommands([
                {
                  type: 'REORDER_LAYER',
                  layerId: activeLayer.id,
                  toIndex: activeLayerIndex + 1,
                },
              ]);
            }}
            title="Move Layer Up"
            aria-label="Move Layer Up"
            className="rounded p-1 text-[#aeb4cd] hover:bg-[#272a38] hover:text-white disabled:opacity-30 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5c7cfa] transition-colors"
          >
            <ArrowUp size={13} />
          </button>
          <button
            type="button"
            disabled={!activeLayer || activeLayerIndex <= 0}
            onClick={() => {
              if (!activeLayer) return;
              executeCommands([
                {
                  type: 'REORDER_LAYER',
                  layerId: activeLayer.id,
                  toIndex: activeLayerIndex - 1,
                },
              ]);
            }}
            title="Move Layer Down"
            aria-label="Move Layer Down"
            className="rounded p-1 text-[#aeb4cd] hover:bg-[#272a38] hover:text-white disabled:opacity-30 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5c7cfa] transition-colors"
          >
            <ArrowDown size={13} />
          </button>
          <button
            type="button"
            disabled={!activeLayer || layers.length <= 1}
            onClick={() => {
              if (!activeLayer) return;
              executeCommands([{ type: 'DELETE_LAYER', layerId: activeLayer.id }]);
            }}
            title="Delete Layer"
            aria-label="Delete Layer"
            className="rounded p-1 text-[#aeb4cd] hover:bg-[#3a242c] hover:text-[#ff8787] disabled:opacity-30 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5c7cfa] transition-colors"
          >
            <Trash2 size={13} />
          </button>
        </div>
      </div>

      {/* Opacity Slider for Active Layer */}
      {activeLayer && (
        <div className="px-2.5 py-2 border-b border-[#242733] bg-[#181a22] flex items-center gap-2 text-[11px] shrink-0">
          <span className="text-[#9ca3bc] shrink-0">Opacity</span>
          <input
            type="range"
            aria-label="Layer Opacity"
            min={0}
            max={100}
            value={Math.round(activeLayer.opacity * 100)}
            onPointerDown={() => {
              opacityDragNonce.current += 1;
            }}
            onChange={(e) => {
              const nextOpacity = Number(e.target.value) / 100;
              executeCommands(
                [
                  {
                    type: 'UPDATE_LAYER',
                    layerId: activeLayer.id,
                    patch: { opacity: nextOpacity },
                  },
                ],
                { coalesceKey: `opacity:${activeLayer.id}:${opacityDragNonce.current}` }
              );
            }}
            className="flex-1 h-1.5 accent-[#5c7cfa] cursor-pointer"
          />
          <span className="w-8 text-right font-mono text-[#dfe3f5]">
            {Math.round(activeLayer.opacity * 100)}%
          </span>
        </div>
      )}

      {/* Layer Stack (Clean Sibling Controls — No Event Bubbling Conflicts) */}
      <div className="flex-1 overflow-y-auto p-1.5 flex flex-col gap-1 min-h-0">
        {reversedLayers.map(({ layer }) => {
          const isActive = layer.id === activeLayerId;
          return (
            <div
              key={layer.id}
              className={`flex items-center gap-1 rounded px-1.5 py-1 text-xs border transition-colors ${
                isActive
                  ? 'bg-[#2a3149] border-[#5c7cfa] text-white'
                  : 'bg-[#1e212b] border-[#272a36]/80 text-[#c5cae0] hover:bg-[#252836]'
              } ${!layer.visible ? 'opacity-60' : ''}`}
            >
              <button
                type="button"
                onClick={() =>
                  executeCommands([
                    {
                      type: 'UPDATE_LAYER',
                      layerId: layer.id,
                      patch: { visible: !layer.visible },
                    },
                  ])
                }
                aria-pressed={layer.visible}
                aria-label={layer.visible ? `Hide ${layer.name}` : `Show ${layer.name}`}
                title={layer.visible ? 'Hide Layer' : 'Show Layer'}
                className={`shrink-0 p-1 rounded hover:bg-black/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5c7cfa] ${
                  layer.visible ? 'text-[#dfe3f5]' : 'text-[#848aa6]'
                }`}
              >
                {layer.visible ? <Eye size={13} /> : <EyeOff size={13} />}
              </button>

              <button
                type="button"
                onClick={() =>
                  executeCommands([
                    {
                      type: 'UPDATE_LAYER',
                      layerId: layer.id,
                      patch: { locked: !layer.locked },
                    },
                  ])
                }
                aria-pressed={layer.locked}
                aria-label={layer.locked ? `Unlock ${layer.name}` : `Lock ${layer.name}`}
                title={layer.locked ? 'Unlock Layer' : 'Lock Layer'}
                className={`shrink-0 p-1 rounded hover:bg-black/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5c7cfa] ${
                  layer.locked ? 'text-[#fcc419]' : 'text-[#848aa6] hover:text-[#dfe3f5]'
                }`}
              >
                {layer.locked ? <Lock size={12} /> : <Unlock size={12} />}
              </button>

              {editingId === layer.id ? (
                <input
                  type="text"
                  autoFocus
                  value={nameDraft}
                  onChange={(e) => setNameDraft(e.target.value)}
                  onBlur={() => commitRename(layer.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') commitRename(layer.id);
                    if (e.key === 'Escape') setEditingId(null);
                  }}
                  className="flex-1 min-w-0 rounded bg-[#14161d] px-1.5 py-0.5 text-xs text-white border border-[#5c7cfa] focus:outline-none"
                />
              ) : (
                <button
                  type="button"
                  onClick={() => setActiveLayerId(layer.id)}
                  onDoubleClick={() => {
                    setEditingId(layer.id);
                    setNameDraft(layer.name);
                  }}
                  aria-current={isActive ? 'true' : undefined}
                  title="Click to select layer · Double-click to rename"
                  className="flex-1 min-w-0 flex items-center justify-between gap-1 text-left px-1 py-0.5 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5c7cfa]"
                >
                  <span className={`truncate ${!layer.visible ? 'line-through' : ''}`}>
                    {layer.name}
                  </span>
                  <span className="shrink-0 flex items-center gap-1">
                    {!layer.visible && (
                      <span className="rounded bg-[#2d3140] px-1 text-[9px] text-[#aeb4cd]">
                        Off
                      </span>
                    )}
                    {layer.locked && (
                      <span className="rounded bg-[#3a3019] px-1 text-[9px] text-[#ffd43b]">
                        Lock
                      </span>
                    )}
                    <span className="text-[10px] font-mono text-[#9ca3bc]">
                      {Math.round(layer.opacity * 100)}%
                    </span>
                  </span>
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
