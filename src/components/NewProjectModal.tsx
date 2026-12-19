import React, { useState } from 'react';
import { Grid2X2, Lock, Unlock, X } from 'lucide-react';
import { CANVAS_PRESET_CATEGORIES } from '../data/canvasPresets';
import { MAX_CANVAS_SIZE } from '../engine/commandDispatcher';
import { useEditorStore } from '../store/useEditorStore';

export const NewProjectModal: React.FC = () => {
  const showStartupModal = useEditorStore((s) => s.showStartupModal);
  const setShowStartupModal = useEditorStore((s) => s.setShowStartupModal);
  const createNewProject = useEditorStore((s) => s.createNewProject);

  const [name, setName] = useState('Untitled Sprite');
  const [width, setWidth] = useState(32);
  const [height, setHeight] = useState(32);
  const [widthText, setWidthText] = useState('32');
  const [heightText, setHeightText] = useState('32');
  const [lockAspect, setLockAspect] = useState(false);
  const [aspectRatio, setAspectRatio] = useState(1);

  if (!showStartupModal) return null;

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

  const toggleAspectLock = () => {
    setLockAspect((prev) => {
      if (!prev && height > 0) {
        setAspectRatio(width / height);
      }
      return !prev;
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    createNewProject(clampDim(width), clampDim(height), name.trim() || 'Untitled Sprite');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-sprite-title"
    >
      <div className="w-full max-w-2xl rounded-lg border border-[#3f4149] bg-[#1a1b20] overflow-hidden flex flex-col max-h-[90vh]">
        <div className="flex items-center justify-between border-b border-[#2f3035] px-4 py-3 bg-[#1e1f24]">
          <div className="flex items-center gap-2">
            <Grid2X2 size={16} className="text-[#ffb692]" />
            <h2 id="new-sprite-title" className="text-sm font-semibold text-white">
              New Pixel Art Canvas
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setShowStartupModal(false)}
            aria-label="Close New Canvas Dialog"
            className="rounded p-1 text-[#b4b3bc] hover:bg-[#34343a] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e07a42] transition-colors"
          >
            <X size={15} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 flex flex-col gap-4 overflow-y-auto">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="sprite-name-input" className="text-xs font-medium text-[#e3e2e8]">
              Sprite Name
            </label>
            <input
              id="sprite-name-input"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="rounded border border-[#2f3035] bg-[#0d0e13] px-3 py-1.5 text-sm text-white focus:border-[#e07a42] focus:outline-none focus:ring-2 focus:ring-[#e07a42]/40"
              placeholder="My Character"
            />
          </div>

          {/* Categorized Standard Presets */}
          <div className="flex flex-col gap-3">
            {CANVAS_PRESET_CATEGORIES.map((category) => (
              <div key={category.id} className="flex flex-col gap-1.5">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#b4b3bc]">
                  {category.title}
                </span>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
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
                          if (preset.height > 0) {
                            setAspectRatio(preset.width / preset.height);
                          }
                        }}
                        className={`rounded border px-2 py-1.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e07a42] ${
                          selected
                            ? 'border-[#e07a42] bg-[#e07a42]/25 text-white'
                            : 'border-[#2f3035] bg-[#0d0e13] text-[#e3e2e8] hover:border-[#49506b]'
                        }`}
                      >
                        <div className="text-xs font-mono font-semibold">{preset.label}</div>
                        <div className="text-[10px] text-[#b4b3bc] truncate">{preset.desc}</div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          {/* Independent Width & Height + Aspect Ratio Lock */}
          <div className="rounded border border-[#2d3142] bg-[#0d0e13] p-3 flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#e3e2e8]">
                Custom Dimensions (1–{MAX_CANVAS_SIZE} px)
              </span>
              <span className="text-[11px] font-mono text-[#ffb692]">
                {width} × {height} px ({width === height ? '1:1 Square' : `${width}:${height}`})
              </span>
            </div>

            <div className="flex items-end gap-2">
              <div className="flex-1 flex flex-col gap-1">
                <label htmlFor="canvas-width" className="text-[11px] text-[#b4b3bc]">
                  Width (px)
                </label>
                <input
                  id="canvas-width"
                  type="number"
                  min={1}
                  max={MAX_CANVAS_SIZE}
                  value={widthText}
                  onChange={(e) => handleWidthInput(e.target.value)}
                  onBlur={() => applyWidth(clampDim(Number(widthText)))}
                  className="rounded border border-[#2f3035] bg-[#0d0e13] px-3 py-1.5 text-sm font-mono text-white focus:border-[#e07a42] focus:outline-none"
                />
              </div>

              <button
                type="button"
                onClick={toggleAspectLock}
                aria-pressed={lockAspect}
                title={lockAspect ? 'Unlock Aspect Ratio' : 'Lock Current Aspect Ratio'}
                className={`mb-0.5 flex items-center gap-1 rounded border px-2.5 py-2 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e07a42] ${
                  lockAspect
                    ? 'border-[#e07a42] bg-[#e07a42]/20 text-[#ffb692]'
                    : 'border-[#2f3035] bg-[#1c1f2b] text-[#b4b3bc] hover:text-white'
                }`}
              >
                {lockAspect ? <Lock size={13} /> : <Unlock size={13} />}
                <span className="hidden sm:inline">{lockAspect ? 'Locked' : 'Free'}</span>
              </button>

              <div className="flex-1 flex flex-col gap-1">
                <label htmlFor="canvas-height" className="text-[11px] text-[#b4b3bc]">
                  Height (px)
                </label>
                <input
                  id="canvas-height"
                  type="number"
                  min={1}
                  max={MAX_CANVAS_SIZE}
                  value={heightText}
                  onChange={(e) => handleHeightInput(e.target.value)}
                  onBlur={() => applyHeight(clampDim(Number(heightText)))}
                  className="rounded border border-[#2f3035] bg-[#0d0e13] px-3 py-1.5 text-sm font-mono text-white focus:border-[#e07a42] focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#2f3035]">
            <button
              type="button"
              onClick={() => setShowStartupModal(false)}
              className="rounded border border-[#2f3035] bg-[#292a2f] px-3 py-1.5 text-xs font-medium text-[#e3e2e8] hover:bg-[#34343a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e07a42] transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded bg-[#e07a42] px-4 py-1.5 text-xs font-semibold text-[#1a0a00] hover:bg-[#ffb692] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white transition-colors"
            >
              Create Canvas
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
