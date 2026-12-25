import React, { useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Compass,
  Eye,
  EyeOff,
  Lock,
  Plus,
  Trash2,
  Unlock,
} from 'lucide-react';
import { NORMAL_PAINT_SWATCHES } from '../engine/normalMap';
import { useEditorStore } from '../store/useEditorStore';

export const LayerPanel: React.FC = () => {
  const layers = useEditorStore((s) => s.project.layers);
  const activeLayerId = useEditorStore((s) => s.activeLayerId);
  const activeColor = useEditorStore((s) => s.activeColor);
  const setActiveLayerId = useEditorStore((s) => s.setActiveLayerId);
  const setActiveColor = useEditorStore((s) => s.setActiveColor);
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
      <div className="px-3 py-2 border-b border-pf-border flex items-center justify-between shrink-0">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-pf-muted">
          Layers ({layers.length})
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => executeCommands([{ type: 'CREATE_LAYER' }])}
            title="New Color Layer"
            aria-label="New Layer"
            className="w-6 h-6 rounded-[3px] border border-pf-border bg-pf-elevated flex items-center justify-center text-pf-text hover:bg-pf-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pf-copper transition-colors duration-100"
          >
            <Plus size={12} />
          </button>
          <button
            type="button"
            onClick={() => {
              executeCommands([{ type: 'CREATE_LAYER', kind: 'normal', name: 'Normal Map' }]);
              setActiveColor('#8080ff');
            }}
            title="New Normal Map Paint Layer (for Voksa Engine HD-2D Lighting)"
            aria-label="New Normal Layer"
            className="w-6 h-6 rounded-[3px] border border-[#5cd6ed]/50 bg-[#004e5a]/50 flex items-center justify-center text-[#5cd6ed] hover:bg-[#5cd6ed] hover:text-[#1a0a00] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pf-copper transition-colors duration-100"
          >
            <Compass size={12} />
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
            className="w-6 h-6 rounded-[3px] border border-pf-border bg-pf-elevated flex items-center justify-center text-pf-text hover:bg-pf-hover disabled:opacity-30 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pf-copper transition-colors duration-100"
          >
            <ArrowUp size={12} />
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
            className="w-6 h-6 rounded-[3px] border border-pf-border bg-pf-elevated flex items-center justify-center text-pf-text hover:bg-pf-hover disabled:opacity-30 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pf-copper transition-colors duration-100"
          >
            <ArrowDown size={12} />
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
            className="w-6 h-6 rounded-[3px] border border-pf-border bg-pf-elevated flex items-center justify-center text-pf-muted hover:bg-[#3a1f22] hover:text-pf-danger disabled:opacity-30 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pf-copper transition-colors duration-100"
          >
            <Trash2 size={12} />
          </button>
        </div>
      </div>

      {/* Opacity Slider for Active Layer */}
      {activeLayer && (
        <div className="px-3 py-2 border-b border-pf-border bg-pf-bar/60 flex items-center gap-2 text-[11px] shrink-0">
          <span className="text-pf-muted shrink-0">Opacity</span>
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
            className="pf-slider flex-1 cursor-pointer"
          />
          <span className="w-8 text-right font-mono tabular-nums text-pf-text">
            {Math.round(activeLayer.opacity * 100)}%
          </span>
        </div>
      )}

      {/* Normal Direction Brush Swatches when a Manual Normal Layer is active */}
      {activeLayer?.kind === 'normal' && (
        <div className="px-3 py-2 border-b border-pf-border bg-[#004e5a]/20 space-y-1.5 shrink-0">
          <div className="flex items-center justify-between text-[10px]">
            <span className="font-semibold uppercase tracking-wider text-[#5cd6ed]">
              Normal Brush Direction
            </span>
            <span className="font-mono text-pf-muted">{activeColor.toUpperCase()}</span>
          </div>
          <div className="grid grid-cols-3 gap-1">
            {NORMAL_PAINT_SWATCHES.map((sw) => (
              <button
                key={sw.id}
                type="button"
                title={`${sw.label} (${sw.hex})`}
                onClick={() => setActiveColor(sw.hex)}
                className={`h-6 rounded-[3px] border text-[11px] font-mono font-bold flex items-center justify-center gap-1 transition-colors ${
                  activeColor.toLowerCase() === sw.hex
                    ? 'border-white ring-1 ring-[#5cd6ed]'
                    : 'border-pf-border hover:border-[#5cd6ed]'
                }`}
                style={{ backgroundColor: sw.hex, color: '#0d0e13' }}
              >
                <span>{sw.arrow}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Layer Stack (Clean Sibling Controls — No Event Bubbling Conflicts) */}
      <div className="flex-1 overflow-y-auto p-2 flex flex-col gap-1 min-h-0">
        {reversedLayers.map(({ layer }) => {
          const isActive = layer.id === activeLayerId;
          return (
            <div
              key={layer.id}
              className={`flex items-center gap-1 rounded px-1.5 py-1 text-xs border transition-colors duration-100 ${
                isActive
                  ? 'bg-pf-copper-tint border-pf-copper text-pf-text'
                  : 'bg-pf-elevated/60 border-pf-border text-pf-muted hover:bg-pf-elevated hover:text-pf-text'
              } ${!layer.visible ? 'opacity-55' : ''}`}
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
                className={`shrink-0 p-1 rounded-[3px] hover:bg-black/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pf-copper ${
                  layer.visible
                    ? isActive
                      ? 'text-pf-copper-hi'
                      : 'text-pf-text'
                    : 'text-pf-subtle'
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
                className={`shrink-0 p-1 rounded-[3px] hover:bg-black/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pf-copper ${
                  layer.locked ? 'text-pf-warning' : 'text-pf-subtle hover:text-pf-text'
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
                  className="flex-1 min-w-0 rounded bg-pf-well px-1.5 py-0.5 text-xs text-pf-text border border-pf-copper focus:outline-none"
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
                  className="flex-1 min-w-0 flex items-center justify-between gap-1 text-left px-1 py-0.5 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pf-copper"
                >
                  <span className={`truncate font-medium ${!layer.visible ? 'line-through' : ''}`}>
                    {layer.name}
                  </span>
                  <span className="shrink-0 flex items-center gap-1">
                    {layer.kind === 'normal' && (
                      <span className="rounded bg-[#004e5a]/70 border border-[#5cd6ed]/50 px-1 font-mono text-[9px] text-[#5cd6ed]">
                        NRM
                      </span>
                    )}
                    {!layer.visible && (
                      <span className="rounded bg-pf-bar px-1 text-[9px] text-pf-muted">
                        Off
                      </span>
                    )}
                    {layer.locked && (
                      <span className="rounded bg-pf-warning/15 px-1 text-[9px] text-pf-warning">
                        Lock
                      </span>
                    )}
                    <span className="text-[10px] font-mono tabular-nums text-pf-muted">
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
