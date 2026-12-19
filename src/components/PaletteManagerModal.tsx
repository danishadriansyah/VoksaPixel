import React, { useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Copy,
  Download,
  Palette,
  Pencil,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  PALETTE_PRESETS,
  parsePaletteFile,
  serializeGplPalette,
  serializeHexPalette,
} from '../data/palettes';
import { triggerDownload } from '../engine/exporters';
import { normalizeColor } from '../engine/pixelMath';
import { useEditorStore } from '../store/useEditorStore';

export const PaletteManagerModal: React.FC = () => {
  const show = useEditorStore((s) => s.showPaletteManager);
  if (!show) return null;
  return <PaletteManagerDialog />;
};

const PaletteManagerDialog: React.FC = () => {
  const setShow = useEditorStore((s) => s.setShowPaletteManager);
  const customPalettes = useEditorStore((s) => s.customPalettes);
  const palettePresetId = useEditorStore((s) => s.palettePresetId);
  const paletteColors = useEditorStore((s) => s.paletteColors);
  const activeColor = useEditorStore((s) => s.activeColor);

  const applyPalettePreset = useEditorStore((s) => s.applyPalettePreset);
  const createCustomPalette = useEditorStore((s) => s.createCustomPalette);
  const duplicatePaletteToCustom = useEditorStore((s) => s.duplicatePaletteToCustom);
  const renameCustomPalette = useEditorStore((s) => s.renameCustomPalette);
  const deleteCustomPalette = useEditorStore((s) => s.deleteCustomPalette);
  const updateCustomPaletteColors = useEditorStore((s) => s.updateCustomPaletteColors);
  const showToast = useEditorStore((s) => s.showToast);

  const [selectedId, setSelectedId] = useState<string>(palettePresetId);
  const [newPaletteName, setNewPaletteName] = useState('');
  const [renameDraft, setRenameDraft] = useState('');
  const [editingNameId, setEditingNameId] = useState<string | null>(null);
  const [selectedSwatchIdx, setSelectedSwatchIdx] = useState<number>(0);
  const [hexInput, setHexInput] = useState('#ff004d');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const allPresets = [...PALETTE_PRESETS, ...customPalettes];
  const inspected =
    allPresets.find((p) => p.id === selectedId) ??
    allPresets.find((p) => p.id === palettePresetId) ??
    {
      id: 'custom',
      name: 'Active Custom',
      colors: paletteColors,
      isCustom: false,
    };

  const isCustom = customPalettes.some((p) => p.id === inspected.id);
  const safeSwatchIdx = Math.max(
    0,
    Math.min(inspected.colors.length - 1, selectedSwatchIdx)
  );
  const selectedHex = inspected.colors[safeSwatchIdx] ?? activeColor;

  const handleCreateEmpty = (e: React.FormEvent) => {
    e.preventDefault();
    const name = newPaletteName.trim() || `Custom ${customPalettes.length + 1}`;
    const id = createCustomPalette(name, [activeColor]);
    setSelectedId(id);
    setNewPaletteName('');
    setSelectedSwatchIdx(0);
  };

  const handleClone = () => {
    const id = duplicatePaletteToCustom(inspected.id, `${inspected.name} Copy`);
    if (id) {
      setSelectedId(id);
      setSelectedSwatchIdx(0);
    }
  };

  const handleAddSwatch = () => {
    if (!isCustom) return;
    const norm = normalizeColor(hexInput);
    if (!norm) return;
    if (inspected.colors.includes(norm)) {
      showToast('Color already exists in this palette');
      return;
    }
    const next = [...inspected.colors, norm];
    updateCustomPaletteColors(inspected.id, next);
    setSelectedSwatchIdx(next.length - 1);
  };

  const handleUpdateSelectedSwatch = (nextColor: string) => {
    if (!isCustom) return;
    const norm = normalizeColor(nextColor);
    if (!norm) return;
    const next = inspected.colors.slice();
    next[safeSwatchIdx] = norm;
    updateCustomPaletteColors(inspected.id, next);
  };

  const handleRemoveSwatch = (idx: number) => {
    if (!isCustom || inspected.colors.length <= 1) return;
    const next = inspected.colors.filter((_, i) => i !== idx);
    updateCustomPaletteColors(inspected.id, next);
    setSelectedSwatchIdx(Math.max(0, Math.min(next.length - 1, idx)));
  };

  const handleReorderSwatch = (idx: number, delta: -1 | 1) => {
    if (!isCustom) return;
    const target = idx + delta;
    if (target < 0 || target >= inspected.colors.length) return;
    const next = inspected.colors.slice();
    const [item] = next.splice(idx, 1);
    next.splice(target, 0, item);
    updateCustomPaletteColors(inspected.id, next);
    setSelectedSwatchIdx(target);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parsePaletteFile(file.name, text);
      if (parsed.colors.length === 0) {
        showToast('No valid colors found in palette file');
        return;
      }
      const id = createCustomPalette(parsed.name, parsed.colors);
      setSelectedId(id);
      setSelectedSwatchIdx(0);
      showToast(`Imported "${parsed.name}" (${parsed.colors.length} colors)`);
    } catch {
      showToast('Failed to read palette file');
    }
  };

  const handleExport = (ext: 'hex' | 'gpl') => {
    const slug =
      inspected.name
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, '_')
        .replace(/^_+|_+$/g, '') || 'palette';
    if (ext === 'hex') {
      const content = serializeHexPalette(inspected.colors);
      triggerDownload(new Blob([content], { type: 'text/plain' }), `${slug}.hex`);
    } else {
      const content = serializeGplPalette(inspected.name, inspected.colors);
      triggerDownload(new Blob([content], { type: 'text/plain' }), `${slug}.gpl`);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="palette-manager-title"
    >
      <div className="w-full max-w-3xl rounded-lg border border-[#34384a] bg-[#1c1e27] shadow-2xl overflow-hidden flex flex-col max-h-[88vh]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#2a2d3a] bg-[#21242f] px-4 py-3">
          <div className="flex items-center gap-2">
            <Palette size={16} className="text-[#748ffc]" />
            <h2 id="palette-manager-title" className="text-sm font-semibold text-white">
              Palette Manager
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setShow(false)}
            aria-label="Close Palette Manager"
            className="rounded p-1 text-[#9ca3bc] hover:bg-[#2d3140] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5c7cfa]"
          >
            <X size={15} />
          </button>
        </div>

        <div className="flex-1 flex flex-col sm:flex-row overflow-hidden min-h-0">
          {/* Left Palette List */}
          <div className="w-full sm:w-64 shrink-0 border-b sm:border-b-0 sm:border-r border-[#292c38] bg-[#161820] flex flex-col overflow-hidden">
            <form
              onSubmit={handleCreateEmpty}
              className="p-2.5 border-b border-[#262936] flex items-center gap-1.5"
            >
              <input
                type="text"
                value={newPaletteName}
                onChange={(e) => setNewPaletteName(e.target.value)}
                placeholder="New custom palette..."
                className="flex-1 min-w-0 rounded border border-[#323648] bg-[#11131a] px-2 py-1 text-xs text-white focus:border-[#5c7cfa] focus:outline-none"
              />
              <button
                type="submit"
                title="Create New Custom Palette"
                className="rounded bg-[#5c7cfa] p-1.5 text-white hover:bg-[#4c6ef5]"
              >
                <Plus size={13} />
              </button>
            </form>

            <div className="p-2 border-b border-[#262936] flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex-1 flex items-center justify-center gap-1.5 rounded border border-[#323648] bg-[#212430] py-1 text-[11px] text-[#dfe3f5] hover:bg-[#2c3040]"
              >
                <Upload size={12} />
                <span>Import .hex / .gpl</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".hex,.gpl,text/plain"
                onChange={handleImportFile}
                className="hidden"
              />
            </div>

            <div className="flex-1 overflow-y-auto p-2 flex flex-col gap-3">
              <div>
                <div className="px-1.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[#8d93ad]">
                  Custom ({customPalettes.length})
                </div>
                {customPalettes.length === 0 ? (
                  <p className="px-1.5 text-[11px] text-[#7c829b]">
                    No custom palettes yet. Create or clone a preset.
                  </p>
                ) : (
                  <div className="flex flex-col gap-1">
                    {customPalettes.map((pal) => {
                      const selected = inspected.id === pal.id;
                      const active = palettePresetId === pal.id;
                      return (
                        <button
                          key={pal.id}
                          type="button"
                          onClick={() => {
                            setSelectedId(pal.id);
                            setSelectedSwatchIdx(0);
                            applyPalettePreset(pal.id);
                          }}
                          className={`flex items-center justify-between gap-2 rounded border px-2 py-1.5 text-left text-xs transition-colors ${
                            selected
                              ? 'border-[#5c7cfa] bg-[#5c7cfa]/20 text-white'
                              : 'border-transparent bg-[#1c1f29] text-[#cfd4e8] hover:bg-[#252936]'
                          }`}
                        >
                          <span className="truncate font-medium">{pal.name}</span>
                          <span className="shrink-0 text-[10px] font-mono text-[#9ca3bc]">
                            {pal.colors.length}
                            {active ? ' ★' : ''}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div>
                <div className="px-1.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[#8d93ad]">
                  Built-In ({PALETTE_PRESETS.length})
                </div>
                <div className="flex flex-col gap-1">
                  {PALETTE_PRESETS.map((pal) => {
                    const selected = inspected.id === pal.id;
                    const active = palettePresetId === pal.id;
                    return (
                      <button
                        key={pal.id}
                        type="button"
                        onClick={() => {
                          setSelectedId(pal.id);
                          setSelectedSwatchIdx(0);
                          applyPalettePreset(pal.id);
                        }}
                        className={`flex items-center justify-between gap-2 rounded border px-2 py-1.5 text-left text-xs transition-colors ${
                          selected
                            ? 'border-[#5c7cfa] bg-[#5c7cfa]/20 text-white'
                            : 'border-transparent bg-[#1a1d26] text-[#cfd4e8] hover:bg-[#252936]'
                        }`}
                      >
                        <span className="truncate">{pal.name}</span>
                        <span className="shrink-0 text-[10px] font-mono text-[#9ca3bc]">
                          {pal.colors.length}
                          {active ? ' ★' : ''}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* Right Swatch Inspector & Editor */}
          <div className="flex-1 flex flex-col overflow-hidden p-4 gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#292c38] pb-3">
              <div className="flex items-center gap-2 min-w-0">
                {editingNameId === inspected.id && isCustom ? (
                  <input
                    type="text"
                    autoFocus
                    value={renameDraft}
                    onChange={(e) => setRenameDraft(e.target.value)}
                    onBlur={() => {
                      renameCustomPalette(inspected.id, renameDraft);
                      setEditingNameId(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        renameCustomPalette(inspected.id, renameDraft);
                        setEditingNameId(null);
                      }
                      if (e.key === 'Escape') setEditingNameId(null);
                    }}
                    className="rounded border border-[#5c7cfa] bg-[#12141b] px-2 py-1 text-sm text-white focus:outline-none"
                  />
                ) : (
                  <>
                    <h3 className="text-sm font-semibold text-white truncate">
                      {inspected.name}
                    </h3>
                    <span className="rounded bg-[#252938] px-1.5 py-0.5 text-[10px] font-mono text-[#aeb4cd]">
                      {inspected.colors.length} colors · {isCustom ? 'Custom' : 'Built-In'}
                    </span>
                  </>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleClone}
                  className="flex items-center gap-1 rounded border border-[#34394d] bg-[#222532] px-2 py-1 text-[11px] text-[#dfe3f5] hover:bg-[#2c3040]"
                >
                  <Copy size={12} />
                  <span>Duplicate to Custom</span>
                </button>

                {isCustom && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingNameId(inspected.id);
                        setRenameDraft(inspected.name);
                      }}
                      title="Rename Palette"
                      className="rounded border border-[#34394d] bg-[#222532] p-1.5 text-[#dfe3f5] hover:bg-[#2c3040]"
                    >
                      <Pencil size={12} />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        deleteCustomPalette(inspected.id);
                        setSelectedId('endesga-32');
                      }}
                      title="Delete Custom Palette"
                      className="rounded border border-[#e03131]/50 bg-[#3a242b] p-1.5 text-[#ffa8a8] hover:bg-[#4d2c35]"
                    >
                      <Trash2 size={12} />
                    </button>
                  </>
                )}
              </div>
            </div>

            {!isCustom && (
              <div className="rounded border border-[#3b4464] bg-[#1d2233] px-3 py-2 text-[11px] text-[#c5d1ff]">
                Built-in presets are read-only templates. Click <strong>Duplicate to Custom</strong> to add, edit, remove, or reorder swatches.
              </div>
            )}

            {/* Swatch Grid */}
            <div className="flex-1 overflow-y-auto rounded border border-[#2a2d3a] bg-[#14161e] p-3">
              <div className="grid grid-cols-8 sm:grid-cols-10 gap-1.5">
                {inspected.colors.map((hex, idx) => {
                  const selected = idx === safeSwatchIdx;
                  return (
                    <button
                      key={`${hex}-${idx}`}
                      type="button"
                      onClick={() => {
                        setSelectedSwatchIdx(idx);
                        setHexInput(hex);
                      }}
                      title={`${hex.toUpperCase()} (#${idx + 1})`}
                      className={`aspect-square rounded-sm border transition-transform hover:scale-105 ${
                        selected
                          ? 'border-white ring-2 ring-[#5c7cfa] scale-105 z-10'
                          : 'border-black/40'
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  );
                })}
              </div>
            </div>

            {/* Swatch Editor Bar (for Custom Palettes) */}
            {isCustom && (
              <div className="rounded border border-[#2c3040] bg-[#161820] p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    aria-label="Edit Selected Swatch Color"
                    value={selectedHex}
                    onChange={(e) => handleUpdateSelectedSwatch(e.target.value)}
                    className="w-7 h-7 rounded border border-[#3a3e52] bg-transparent cursor-pointer"
                  />
                  <span className="font-mono text-[#dfe3f5]">{selectedHex.toUpperCase()}</span>
                  <button
                    type="button"
                    disabled={safeSwatchIdx <= 0}
                    onClick={() => handleReorderSwatch(safeSwatchIdx, -1)}
                    title="Move Swatch Left"
                    className="rounded border border-[#323648] bg-[#212430] p-1 text-[#cfd4e8] hover:text-white disabled:opacity-35"
                  >
                    <ArrowLeft size={12} />
                  </button>
                  <button
                    type="button"
                    disabled={safeSwatchIdx >= inspected.colors.length - 1}
                    onClick={() => handleReorderSwatch(safeSwatchIdx, 1)}
                    title="Move Swatch Right"
                    className="rounded border border-[#323648] bg-[#212430] p-1 text-[#cfd4e8] hover:text-white disabled:opacity-35"
                  >
                    <ArrowRight size={12} />
                  </button>
                  <button
                    type="button"
                    disabled={inspected.colors.length <= 1}
                    onClick={() => handleRemoveSwatch(safeSwatchIdx)}
                    title="Remove Swatch"
                    className="rounded border border-[#e03131]/50 bg-[#3a242b] p-1 text-[#ffa8a8] hover:bg-[#4d2c35] disabled:opacity-35"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={hexInput}
                    onChange={(e) => setHexInput(e.target.value)}
                    placeholder="#ff004d"
                    maxLength={7}
                    className="w-20 rounded border border-[#323648] bg-[#11131a] px-2 py-1 font-mono text-xs text-white focus:border-[#5c7cfa] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleAddSwatch}
                    className="flex items-center gap-1 rounded bg-[#5c7cfa] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#4c6ef5]"
                  >
                    <Plus size={12} />
                    <span>Add Hex</span>
                  </button>
                </div>
              </div>
            )}

            {/* Footer Export */}
            <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#2a2d3a]">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleExport('hex')}
                  className="flex items-center gap-1 rounded border border-[#34394d] bg-[#212430] px-2.5 py-1.5 text-[11px] text-[#dfe3f5] hover:bg-[#2c3040]"
                >
                  <Download size={12} />
                  <span>Export .hex</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleExport('gpl')}
                  className="flex items-center gap-1 rounded border border-[#34394d] bg-[#212430] px-2.5 py-1.5 text-[11px] text-[#dfe3f5] hover:bg-[#2c3040]"
                >
                  <Download size={12} />
                  <span>Export .gpl</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => setShow(false)}
                className="rounded bg-[#5c7cfa] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#4c6ef5]"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
