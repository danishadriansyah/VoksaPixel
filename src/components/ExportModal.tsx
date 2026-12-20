import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Film, Image, Layers, Package, Send, X } from 'lucide-react';
import {
  computeSpritesheetLayout,
  downloadGameEngineZip,
  getEnabledFrameIndices,
  renderAnimatedGifBlob,
  renderFrameToPngBlob,
  renderGameEngineSpritesheetCanvas,
  renderSpritesheetToPngBlob,
  sanitizeFilename,
  triggerDownload,
  type ExportScale,
} from '../engine/exporters';
import {
  getSavedVoksaEngineUrl,
  sendProjectToVoksaEngine,
  setSavedVoksaEngineUrl,
} from '../engine/voksaEngineSync';
import { renderCompositeFrame } from '../engine/renderer';
import { useEditorStore } from '../store/useEditorStore';

type ExportFormat = 'png' | 'spritesheet' | 'gif' | 'engine';

export const ExportModal: React.FC = () => {
  const showExportModal = useEditorStore((s) => s.showExportModal);
  const setShowExportModal = useEditorStore((s) => s.setShowExportModal);
  const project = useEditorStore((s) => s.project);
  const activeFrameIndex = useEditorStore((s) => s.activeFrameIndex);
  const fps = useEditorStore((s) => s.fps);
  const engineExportConfig = useEditorStore((s) => s.engineExportConfig);
  const setEngineExportConfig = useEditorStore((s) => s.setEngineExportConfig);
  const showToast = useEditorStore((s) => s.showToast);

  const [format, setFormat] = useState<ExportFormat>('png');
  const [scale, setScale] = useState<ExportScale>(4);
  const [transparentGif, setTransparentGif] = useState(true);
  const [bgColor, setBgColor] = useState('#18191e');
  const [engineUrl, setEngineUrl] = useState(() => getSavedVoksaEngineUrl());
  const [exporting, setExporting] = useState(false);
  const [sendingToEngine, setSendingToEngine] = useState(false);

  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const activeScale: ExportScale =
    format === 'engine' ? engineExportConfig.scale : scale;

  const enabledFrameIndices = useMemo(
    () => getEnabledFrameIndices(project),
    [project]
  );

  const engineLayout = useMemo(
    () => computeSpritesheetLayout(project, fps, engineExportConfig),
    [project, fps, engineExportConfig]
  );

  const enginePreviewLayout = useMemo(
    () => computeSpritesheetLayout(project, fps, { ...engineExportConfig, scale: 1 }),
    [project, fps, engineExportConfig]
  );

  useEffect(() => {
    if (!showExportModal) return;
    const canvas = previewCanvasRef.current;
    if (!canvas) return;

    if (format === 'engine') {
      renderGameEngineSpritesheetCanvas(
        project,
        fps,
        { ...engineExportConfig, scale: 1 },
        canvas
      );
    } else if (format === 'spritesheet') {
      const frameCount = enabledFrameIndices.length;
      canvas.width = project.width * frameCount;
      canvas.height = project.height;
      const ctx = canvas.getContext('2d')!;
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const tmp = document.createElement('canvas');
      for (let i = 0; i < frameCount; i++) {
        renderCompositeFrame(project, enabledFrameIndices[i], tmp, null, 'export_modal_sheet');
        ctx.drawImage(tmp, i * project.width, 0);
      }
    } else {
      renderCompositeFrame(project, activeFrameIndex, canvas, null, 'export_modal_frame');
    }
  }, [showExportModal, format, project, activeFrameIndex, fps, engineExportConfig, enabledFrameIndices]);

  if (!showExportModal) return null;

  const outputWidth =
    format === 'engine'
      ? engineLayout.sheetWidth
      : format === 'spritesheet'
      ? project.width * enabledFrameIndices.length * scale
      : project.width * scale;
  const outputHeight =
    format === 'engine' ? engineLayout.sheetHeight : project.height * scale;

  const previewBaseW =
    format === 'engine'
      ? enginePreviewLayout.sheetWidth
      : format === 'spritesheet'
      ? project.width * enabledFrameIndices.length
      : project.width;
  const previewBaseH =
    format === 'engine' ? enginePreviewLayout.sheetHeight : project.height;
  const previewScale = Math.min(340 / previewBaseW, 118 / previewBaseH);
  const previewDrawW = Math.max(1, Math.round(previewBaseW * previewScale));
  const previewDrawH = Math.max(1, Math.round(previewBaseH * previewScale));

  const handleSendLiveToEngine = async () => {
    setSendingToEngine(true);
    try {
      const savedUrl = setSavedVoksaEngineUrl(engineUrl);
      setEngineUrl(savedUrl);
      const res = await sendProjectToVoksaEngine(
        project,
        fps,
        engineExportConfig,
        savedUrl
      );
      showToast(
        res.confirmed
          ? `Synced "${res.name}" to Voksa Engine!`
          : `Sent "${res.name}" to ${res.targetUrl}`
      );
      setShowExportModal(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Live Sync failed');
    } finally {
      setSendingToEngine(false);
    }
  };

  const handleDownload = async () => {
    setExporting(true);
    try {
      const baseName = sanitizeFilename(project.name);
      if (format === 'png') {
        const blob = await renderFrameToPngBlob(project, activeFrameIndex, scale);
        triggerDownload(blob, `${baseName}_f${activeFrameIndex + 1}_${scale}x.png`);
              } else if (format === 'spritesheet') {
        const blob = await renderSpritesheetToPngBlob(project, scale);
        triggerDownload(blob, `${baseName}_sheet_${enabledFrameIndices.length}f_${scale}x.png`);
      } else if (format === 'gif') {
        const blob = renderAnimatedGifBlob(project, fps, scale, {
          transparent: transparentGif,
          backgroundColor: bgColor,
        });
        triggerDownload(blob, `${baseName}_${fps}fps_${scale}x.gif`);
      } else {
        const filename = await downloadGameEngineZip(project, fps, engineExportConfig);
        showToast(`Exported ${filename}`);
      }
      setShowExportModal(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Export failed');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-modal-title"
    >
      <div className="w-full max-w-xl rounded-lg border border-[#3f4149] bg-[#1a1b20] overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#2f3035] px-4 py-3 bg-[#1e1f24]">
          <div className="flex items-center gap-2">
            <Download size={16} className="text-[#ffb692]" />
            <h2 id="export-modal-title" className="text-sm font-semibold text-white">
              Export Sprite / Animation
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setShowExportModal(false)}
            aria-label="Close"
            className="rounded p-1 text-[#b4b3bc] hover:bg-[#34343a] hover:text-white transition-colors"
          >
            <X size={15} />
          </button>
        </div>

        <div className="p-4 flex flex-col gap-4">
          {/* Format Tabs */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {[
              {
                id: 'png' as const,
                label: 'Frame PNG',
                sub: 'Active Frame',
                icon: <Image size={14} />,
              },
              {
                id: 'spritesheet' as const,
                label: 'Spritesheet',
                sub: `${enabledFrameIndices.length}F Strip PNG`,
                icon: <Layers size={14} />,
              },
              {
                id: 'gif' as const,
                label: 'Animated GIF',
                sub: `${fps} FPS Loop`,
                icon: <Film size={14} />,
              },
              {
                id: 'engine' as const,
                label: 'Game Engine',
                sub: 'PNG + JSON (.zip)',
                icon: <Package size={14} />,
              },
            ].map((item) => {
              const active = format === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setFormat(item.id)}
                  className={`rounded border p-2.5 text-left transition-colors flex flex-col gap-1 ${
                    active
                      ? 'border-[#e07a42] bg-[#e07a42]/20 text-white'
                      : 'border-[#2f3035] bg-[#0d0e13] text-[#b5bbd3] hover:border-[#49506b]'
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-xs font-semibold">
                    {item.icon}
                    <span>{item.label}</span>
                  </div>
                  <span className="text-[10px] text-[#888ea8]">{item.sub}</span>
                </button>
              );
            })}
          </div>

          {/* Preview Box (Square Pixel Aspect Ratio Safe) */}
          <div className="checker-bg border border-[#2f3035] rounded p-3 h-36 flex items-center justify-center overflow-auto">
            <canvas
              ref={previewCanvasRef}
              className="pixelated-canvas block"
              style={{
                width: previewDrawW,
                height: previewDrawH,
              }}
            />
          </div>

          {/* Scale Multiplier */}
          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-xs font-medium text-[#e3e2e8]">Scale Multiplier</div>
              <div className="text-[11px] font-mono text-[#7f86a1]">
                Output: {outputWidth} × {outputHeight} px
              </div>
            </div>

            <div className="flex rounded overflow-hidden border border-[#2f3035]">
              {([1, 4, 8] as ExportScale[]).map((mult) => (
                <button
                  key={mult}
                  type="button"
                  onClick={() => {
                    if (format === 'engine') {
                      setEngineExportConfig({ scale: mult });
                    } else {
                      setScale(mult);
                    }
                  }}
                  className={`px-3 py-1.5 text-xs font-mono transition-colors ${
                    activeScale === mult
                      ? 'bg-[#e07a42] text-[#1a0a00] font-semibold font-semibold'
                      : 'bg-[#1e1f24] text-[#989eb8] hover:text-white'
                  }`}
                >
                  {mult}x
                </button>
              ))}
            </div>
          </div>

          {/* GIF Options */}
          {format === 'gif' && (
            <div className="flex items-center justify-between rounded border border-[#2f3035] bg-[#1e1f24] px-3 py-2 text-xs">
              <label className="flex items-center gap-2 text-[#e3e2e8] cursor-pointer">
                <input
                  type="checkbox"
                  checked={transparentGif}
                  onChange={(e) => setTransparentGif(e.target.checked)}
                  className="accent-[#e07a42]"
                />
                <span>Transparent background</span>
              </label>

              {!transparentGif && (
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-[#b4b3bc]">Matte:</span>
                  <input
                    type="color"
                    value={bgColor}
                    onChange={(e) => setBgColor(e.target.value)}
                    className="w-6 h-6 rounded border border-[#3a3e52] bg-transparent cursor-pointer"
                  />
                </div>
              )}
            </div>
          )}

          {/* Game Engine Export Options */}
          {format === 'engine' && (
            <div className="flex flex-col gap-2.5 rounded border border-[#2f3035] bg-[#1e1f24] p-3 text-xs">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <div className="font-medium text-[#e3e2e8]">Grid Columns</div>
                  <div className="text-[10px] text-[#76767d]">
                    0 = horizontal strip ({enabledFrameIndices.length} active cols)
                  </div>
                </div>
                <input
                  type="number"
                  min={0}
                  max={enabledFrameIndices.length}
                  value={Math.min(engineExportConfig.columns, enabledFrameIndices.length)}
                  onChange={(e) =>
                    setEngineExportConfig({
                      columns: Math.max(
                        0,
                        Math.min(enabledFrameIndices.length, Number(e.target.value) || 0)
                      ),
                    })
                  }
                  className="w-20 rounded border border-[#2f3035] bg-[#0d0e13] px-2.5 py-1 font-mono text-white focus:border-[#e07a42] focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-between border-t border-[#2f3035] pt-2">
                <label className="flex items-center gap-2 text-[#e3e2e8] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={engineExportConfig.padding === 1}
                    onChange={(e) =>
                      setEngineExportConfig({ padding: e.target.checked ? 1 : 0 })
                    }
                    className="accent-[#e07a42]"
                  />
                  <span>1px transparent padding (prevents texture bleeding)</span>
                </label>
                <span className="font-mono text-[10px] text-[#ffb692]">
                  {project.frameTags.length} tags
                </span>
              </div>

              <div className="flex items-center justify-between gap-3 border-t border-[#2f3035] pt-2">
                <div className="shrink-0">
                  <div className="font-medium text-[#e3e2e8]">Voksa Engine URL</div>
                  <div className="text-[10px] text-[#76767d]">
                    Live Sync target (`localhost:5174` or deployed URL)
                  </div>
                </div>
                <input
                  type="text"
                  value={engineUrl}
                  onChange={(e) => setEngineUrl(e.target.value)}
                  onBlur={() => setEngineUrl(setSavedVoksaEngineUrl(engineUrl))}
                  placeholder="http://localhost:5174"
                  className="w-52 rounded border border-[#2f3035] bg-[#0d0e13] px-2.5 py-1 font-mono text-[11px] text-[#5cd6ed] focus:border-[#5cd6ed] focus:outline-none"
                />
              </div>

              <pre className="max-h-24 overflow-auto rounded bg-[#0d0e13] p-2 text-[10px] font-mono text-[#b4b3bc] border border-[#2f3035]">
                {JSON.stringify(
                  {
                    meta: engineLayout.metadata.meta,
                    frames: engineLayout.metadata.frames.slice(0, 1),
                    tags: engineLayout.metadata.tags,
                  },
                  null,
                  2
                )}
              </pre>
            </div>
          )}

          <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#2f3035]">
            <span className="text-[11px] text-[#7c839e]">
              Quick Re-Export Engine ZIP: <kbd className="rounded bg-[#292a2f] px-1.5 py-0.5 font-mono text-[10px] text-[#e3e2e8]">Ctrl+Shift+E</kbd>
            </span>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowExportModal(false)}
                className="rounded border border-[#2f3035] bg-[#292a2f] px-3 py-1.5 text-xs font-medium text-[#e3e2e8] hover:bg-[#34343a] transition-colors"
              >
                Cancel
              </button>
              {format === 'engine' && (
                <button
                  type="button"
                  disabled={sendingToEngine || exporting}
                  onClick={() => void handleSendLiveToEngine()}
                  className="flex items-center gap-1.5 rounded border border-[#5cd6ed]/60 bg-[#004e5a] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#006878] disabled:opacity-50 transition-colors"
                >
                  <Send size={13} />
                  <span>{sendingToEngine ? 'Syncing...' : 'Send to Engine'}</span>
                </button>
              )}
              <button
                type="button"
                disabled={exporting || sendingToEngine}
                onClick={handleDownload}
                className="flex items-center gap-1.5 rounded bg-[#e07a42] px-4 py-1.5 text-xs font-semibold text-[#1a0a00] hover:bg-[#ffb692] disabled:opacity-50 transition-colors"
              >
                <Download size={13} />
                <span>
                  {exporting
                    ? 'Exporting...'
                    : format === 'engine'
                    ? 'Download Engine .ZIP'
                    : `Download ${format.toUpperCase()}`}
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
