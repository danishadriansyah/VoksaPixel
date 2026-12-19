import React, { useEffect, useState } from 'react';
import { ArrowLeftRight, Minus, Plus, SlidersHorizontal, X } from 'lucide-react';
import { PALETTE_PRESETS } from '../data/palettes';
import { hexToHsl, hslToHex, normalizeColor } from '../engine/pixelMath';
import { useEditorStore } from '../store/useEditorStore';

export const PalettePanel: React.FC = () => {
  const activeColor = useEditorStore((s) => s.activeColor);
  const secondaryColor = useEditorStore((s) => s.secondaryColor);
  const palettePresetId = useEditorStore((s) => s.palettePresetId);
  const paletteColors = useEditorStore((s) => s.paletteColors);
  const customPalettes = useEditorStore((s) => s.customPalettes);
  const setShowPaletteManager = useEditorStore((s) => s.setShowPaletteManager);

  const setActiveColor = useEditorStore((s) => s.setActiveColor);
  const setSecondaryColor = useEditorStore((s) => s.setSecondaryColor);
  const swapColors = useEditorStore((s) => s.swapColors);
  const applyPalettePreset = useEditorStore((s) => s.applyPalettePreset);
  const addPaletteColor = useEditorStore((s) => s.addPaletteColor);
  const removePaletteColor = useEditorStore((s) => s.removePaletteColor);

  const [hsl, setHsl] = useState(() => hexToHsl(activeColor));
  const [hexDraft, setHexDraft] = useState(activeColor);

  // Sync local HSL/Hex controls only when activeColor differs from current HSL output
  useEffect(() => {
    setHexDraft(activeColor);
    const derived = hslToHex(hsl.h, hsl.s, hsl.l);
    if (derived !== activeColor) {
      setHsl(hexToHsl(activeColor));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeColor]);

  const updateFromHsl = (next: { h: number; s: number; l: number }) => {
    setHsl(next);
    const hex = hslToHex(next.h, next.s, next.l);
    setHexDraft(hex);
    setActiveColor(hex);
  };

  const handleHexChange = (val: string) => {
    setHexDraft(val);
    const cleaned = val.startsWith('#') ? val : `#${val}`;
    if (/^#[0-9a-fA-F]{6}$/.test(cleaned)) {
      const norm = normalizeColor(cleaned);
      if (norm) {
        setActiveColor(norm);
        setHsl(hexToHsl(norm));
      }
    }
  };

  const handleHexBlur = () => {
    const cleaned = hexDraft.trim().startsWith('#') ? hexDraft.trim() : `#${hexDraft.trim()}`;
    const norm = normalizeColor(cleaned);
    if (norm && /^#[0-9a-f]{6}$/.test(norm)) {
      setActiveColor(norm);
      setHsl(hexToHsl(norm));
      setHexDraft(norm);
    } else {
      setHexDraft(activeColor);
    }
  };

  const isCurrentInPalette = paletteColors.includes(activeColor);

  return (
    <aside className="w-52 shrink-0 border-r border-[#292c38] bg-[#1a1c24] flex flex-col overflow-hidden">
      {/* Header + Preset Selector */}
      <div className="px-2.5 py-2 border-b border-[#292c38] flex items-center justify-between gap-1.5">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#aeb4cd]">
          Palette
        </span>
        <div className="flex items-center gap-1 min-w-0">
          <select
            aria-label="Palette Preset"
            value={palettePresetId}
            onChange={(e) => applyPalettePreset(e.target.value)}
            className="max-w-28 rounded border border-[#34394d] bg-[#222531] px-1.5 py-0.5 text-[11px] text-[#dfe3f2] focus:border-[#c4511a] focus:outline-none"
          >
            <optgroup label="Built-In">
              {PALETTE_PRESETS.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.name}
                </option>
              ))}
            </optgroup>
            {customPalettes.length > 0 && (
              <optgroup label="Custom">
                {customPalettes.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {preset.name}
                  </option>
                ))}
              </optgroup>
            )}
            {palettePresetId === 'custom' && <option value="custom">Unsaved Custom</option>}
          </select>
          <button
            type="button"
            onClick={() => setShowPaletteManager(true)}
            title="Manage Custom Palettes (New, Clone, Reorder, Import/Export .hex/.gpl)"
            aria-label="Open Palette Manager"
            className="rounded border border-[#34394d] bg-[#222531] p-1 text-[#aeb4cd] hover:bg-[#2d3142] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c4511a] transition-colors"
          >
            <SlidersHorizontal size={12} />
          </button>
        </div>
      </div>

      {/* Swatches Grid */}
      <div className="p-2.5 flex-1 overflow-y-auto flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-1">
          <span className="text-[10px] text-[#9ca3bc]">
            {paletteColors.length} colors · R-click: 2nd
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => addPaletteColor(activeColor)}
              disabled={isCurrentInPalette}
              title="Add active color to palette"
              className="flex items-center gap-0.5 rounded bg-[#252836] px-1.5 py-0.5 text-[10px] text-[#cfd4e8] hover:bg-[#313649] disabled:opacity-35 disabled:pointer-events-none transition-colors"
            >
              <Plus size={11} />
              <span>Add</span>
            </button>
            <button
              type="button"
              onClick={() => removePaletteColor(activeColor)}
              disabled={!isCurrentInPalette || paletteColors.length <= 1}
              title="Remove active color from palette"
              className="flex items-center gap-0.5 rounded bg-[#252836] px-1.5 py-0.5 text-[10px] text-[#cfd4e8] hover:bg-[#3c2730] hover:text-[#ff8787] disabled:opacity-35 disabled:pointer-events-none transition-colors"
            >
              <Minus size={11} />
              <span>Del</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-8 gap-1">
          {paletteColors.map((color, idx) => {
            const isPrimary = color === activeColor;
            const isSecondary = color === secondaryColor;
            return (
              <div key={`${color}-${idx}`} className="relative group">
                <button
                  type="button"
                  onClick={() => setActiveColor(color)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    setSecondaryColor(color);
                  }}
                  title={`${color.toUpperCase()} (Left: Primary, Right: Secondary)`}
                  className={`w-full aspect-square rounded-[2px] border transition-transform hover:scale-110 ${
                    isPrimary
                      ? 'border-white ring-1 ring-white/70 z-10'
                      : isSecondary
                      ? 'border-[#f09a56] ring-1 ring-[#f09a56]/50'
                      : 'border-black/40'
                  }`}
                  style={{ backgroundColor: color }}
                />
                {paletteColors.length > 1 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      removePaletteColor(color);
                    }}
                    title="Remove swatch"
                    className="hidden group-hover:flex absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-[#181920] border border-[#454a60] text-[#d5d9ec] items-center justify-center hover:bg-[#e03131] hover:text-white"
                  >
                    <X size={8} />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Active Primary / Secondary + HSL & Hex Picker */}
      <div className="border-t border-[#292c38] p-2.5 flex flex-col gap-2.5 bg-[#171920]">
        <div className="flex items-center gap-2">
          <div className="relative w-12 h-9 shrink-0">
            <div
              title={`Secondary: ${secondaryColor.toUpperCase()}`}
              className="absolute right-0 bottom-0 w-7 h-7 rounded border border-[#454a60] shadow-inner"
              style={{ backgroundColor: secondaryColor }}
            />
            <div
              title={`Primary: ${activeColor.toUpperCase()}`}
              className="absolute left-0 top-0 w-7 h-7 rounded border-2 border-white shadow-md"
              style={{ backgroundColor: activeColor }}
            />
          </div>

          <button
            type="button"
            onClick={swapColors}
            title="Swap Primary & Secondary Colors (X)"
            className="rounded p-1.5 bg-[#242733] text-[#a6adc7] hover:bg-[#2f3344] hover:text-white transition-colors"
          >
            <ArrowLeftRight size={13} />
          </button>

          <input
            type="text"
            aria-label="Hex Color"
            value={hexDraft}
            onChange={(e) => handleHexChange(e.target.value)}
            onBlur={handleHexBlur}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleHexBlur();
            }}
            maxLength={7}
            className="flex-1 min-w-0 rounded border border-[#323647] bg-[#21242f] px-2 py-1 text-xs font-mono uppercase text-[#edf0fa] focus:border-[#c4511a] focus:outline-none"
          />
        </div>

        {/* HSL Sliders */}
        <div className="flex flex-col gap-1.5 text-[10px]">
          <div className="flex items-center gap-2">
            <span className="w-4 font-mono text-[#9ca3bc]">H</span>
            <input
              type="range"
              aria-label="Hue"
              min={0}
              max={359}
              value={hsl.h}
              onChange={(e) =>
                updateFromHsl({ ...hsl, h: Number(e.target.value) })
              }
              className="flex-1 h-2 rounded-lg appearance-none cursor-pointer"
              style={{
                background:
                  'linear-gradient(to right, #ff0000 0%, #ffff00 17%, #00ff00 33%, #00ffff 50%, #0000ff 67%, #ff00ff 83%, #ff0000 100%)',
              }}
            />
            <span className="w-7 text-right font-mono text-[#b7bdd4]">{hsl.h}°</span>
          </div>

          <div className="flex items-center gap-2">
            <span className="w-4 font-mono text-[#9ca3bc]">S</span>
            <input
              type="range"
              aria-label="Saturation"
              min={0}
              max={100}
              value={hsl.s}
              onChange={(e) =>
                updateFromHsl({ ...hsl, s: Number(e.target.value) })
              }
              className="flex-1 h-2 rounded-lg appearance-none cursor-pointer"
              style={{
                background: `linear-gradient(to right, ${hslToHex(hsl.h, 0, hsl.l)}, ${hslToHex(hsl.h, 100, hsl.l)})`,
              }}
            />
            <span className="w-7 text-right font-mono text-[#b7bdd4]">{hsl.s}%</span>
          </div>

          <div className="flex items-center gap-2">
            <span className="w-4 font-mono text-[#9ca3bc]">L</span>
            <input
              type="range"
              aria-label="Lightness"
              min={0}
              max={100}
              value={hsl.l}
              onChange={(e) =>
                updateFromHsl({ ...hsl, l: Number(e.target.value) })
              }
              className="flex-1 h-2 rounded-lg appearance-none cursor-pointer"
              style={{
                background: `linear-gradient(to right, #000000, ${hslToHex(hsl.h, hsl.s, 50)}, #ffffff)`,
              }}
            />
            <span className="w-7 text-right font-mono text-[#b7bdd4]">{hsl.l}%</span>
          </div>
        </div>
      </div>
    </aside>
  );
};
