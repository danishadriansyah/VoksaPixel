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
    <aside className="w-[216px] shrink-0 border-r border-pf-border bg-pf-panel flex flex-col overflow-hidden">
      {/* Header + Manage Button */}
      <div className="px-3 py-2 border-b border-pf-border flex items-center justify-between gap-1.5">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-pf-muted">
          Palette
        </span>
        <button
          type="button"
          onClick={() => setShowPaletteManager(true)}
          title="Manage Custom Palettes (New, Clone, Reorder, Import/Export .hex/.gpl)"
          aria-label="Open Palette Manager"
          className="inline-flex items-center gap-1 rounded-[3px] border border-pf-border bg-pf-elevated px-2 py-0.5 text-[10px] font-medium text-pf-text hover:bg-pf-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pf-copper transition-colors duration-100"
        >
          <SlidersHorizontal size={11} />
          <span>Manage</span>
        </button>
      </div>

      {/* Swatches Grid */}
      <div className="p-2.5 flex-1 overflow-y-auto flex flex-col gap-2">
        <select
          aria-label="Palette Preset"
          value={palettePresetId}
          onChange={(e) => applyPalettePreset(e.target.value)}
          className="w-full rounded border border-pf-border bg-pf-well px-2 py-1 text-[11px] text-pf-text focus:border-pf-copper focus:outline-none"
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

        <div className="flex items-center justify-between gap-1">
          <span
            title="Left-click sets primary color · Right-click sets secondary color"
            className="text-[10px] text-pf-muted tabular-nums whitespace-nowrap"
          >
            {paletteColors.length} colors
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => addPaletteColor(activeColor)}
              disabled={isCurrentInPalette}
              title="Add active color to palette"
              className="flex items-center gap-0.5 rounded-[3px] border border-pf-border bg-pf-elevated px-1.5 py-0.5 text-[10px] font-medium text-pf-text hover:bg-pf-hover disabled:opacity-35 disabled:pointer-events-none transition-colors duration-100"
            >
              <Plus size={10} />
              <span>Add</span>
            </button>
            <button
              type="button"
              onClick={() => removePaletteColor(activeColor)}
              disabled={!isCurrentInPalette || paletteColors.length <= 1}
              title="Remove active color from palette"
              className="flex items-center gap-0.5 rounded-[3px] border border-pf-border bg-pf-elevated px-1.5 py-0.5 text-[10px] font-medium text-pf-muted hover:bg-[#3a1f22] hover:text-pf-danger disabled:opacity-35 disabled:pointer-events-none transition-colors duration-100"
            >
              <Minus size={10} />
              <span>Del</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-8 gap-1 rounded border border-pf-border bg-pf-well p-1.5">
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
                  className={`w-full aspect-square rounded-[2px] border transition-transform duration-100 hover:scale-110 ${
                    isPrimary
                      ? 'border-white ring-1 ring-white z-10'
                      : isSecondary
                      ? 'border-pf-copper-hi ring-1 ring-pf-copper/60'
                      : 'border-black/45'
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
                    className="hidden group-hover:flex absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-pf-well border border-pf-border-strong text-pf-text items-center justify-center hover:bg-pf-danger hover:text-pf-well"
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
      <div className="border-t border-pf-border p-2.5 flex flex-col gap-2.5 bg-pf-bar/70">
        <div className="flex items-center gap-2">
          <div className="relative w-11 h-9 shrink-0">
            <div
              title={`Secondary: ${secondaryColor.toUpperCase()}`}
              className="absolute right-0 bottom-0 w-6 h-6 rounded-[3px] border border-pf-border-strong shadow-inner"
              style={{ backgroundColor: secondaryColor }}
            />
            <div
              title={`Primary: ${activeColor.toUpperCase()}`}
              className="absolute left-0 top-0 w-6 h-6 rounded-[3px] border-2 border-pf-text shadow-md"
              style={{ backgroundColor: activeColor }}
            />
          </div>

          <button
            type="button"
            onClick={swapColors}
            title="Swap Primary & Secondary Colors (X)"
            className="rounded border border-pf-border p-1.5 bg-pf-elevated text-pf-muted hover:bg-pf-hover hover:text-pf-text transition-colors duration-100"
          >
            <ArrowLeftRight size={12} />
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
            className="flex-1 min-w-0 rounded border border-pf-border bg-pf-well px-2 py-1 text-xs font-mono uppercase text-pf-text focus:border-pf-copper focus:outline-none"
          />
        </div>

        {/* HSL Sliders */}
        <div className="flex flex-col gap-1.5 text-[10px]">
          <div className="flex items-center gap-2">
            <span className="w-3 font-mono text-pf-muted">H</span>
            <input
              type="range"
              aria-label="Hue"
              min={0}
              max={359}
              value={hsl.h}
              onChange={(e) =>
                updateFromHsl({ ...hsl, h: Number(e.target.value) })
              }
              className="pf-hsl-slider flex-1 h-1.5 rounded-full cursor-pointer"
              style={{
                background:
                  'linear-gradient(to right, #ff0000 0%, #ffff00 17%, #00ff00 33%, #00ffff 50%, #0000ff 67%, #ff00ff 83%, #ff0000 100%)',
              }}
            />
            <span className="w-8 text-right font-mono tabular-nums text-pf-text">{hsl.h}°</span>
          </div>

          <div className="flex items-center gap-2">
            <span className="w-3 font-mono text-pf-muted">S</span>
            <input
              type="range"
              aria-label="Saturation"
              min={0}
              max={100}
              value={hsl.s}
              onChange={(e) =>
                updateFromHsl({ ...hsl, s: Number(e.target.value) })
              }
              className="pf-hsl-slider flex-1 h-1.5 rounded-full cursor-pointer"
              style={{
                background: `linear-gradient(to right, ${hslToHex(hsl.h, 0, hsl.l)}, ${hslToHex(hsl.h, 100, hsl.l)})`,
              }}
            />
            <span className="w-8 text-right font-mono tabular-nums text-pf-text">{hsl.s}%</span>
          </div>

          <div className="flex items-center gap-2">
            <span className="w-3 font-mono text-pf-muted">L</span>
            <input
              type="range"
              aria-label="Lightness"
              min={0}
              max={100}
              value={hsl.l}
              onChange={(e) =>
                updateFromHsl({ ...hsl, l: Number(e.target.value) })
              }
              className="pf-hsl-slider flex-1 h-1.5 rounded-full cursor-pointer"
              style={{
                background: `linear-gradient(to right, #000000, ${hslToHex(hsl.h, hsl.s, 50)}, #ffffff)`,
              }}
            />
            <span className="w-8 text-right font-mono tabular-nums text-pf-text">{hsl.l}%</span>
          </div>
        </div>
      </div>
    </aside>
  );
};
