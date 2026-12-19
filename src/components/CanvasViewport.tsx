import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Grid3X3, Layers, Maximize, ZoomIn, ZoomOut } from 'lucide-react';
import { bresenhamLine, rectanglePixels } from '../engine/pixelMath';
import {
  renderCompositeFrame,
  renderTintedFrame,
  sampleCompositePixel,
} from '../engine/renderer';
import { useAIStore } from '../store/useAIStore';
import { useEditorStore } from '../store/useEditorStore';
import type { GridPoint, PixelColor, PixelPoint } from '../types/editor';
import { FloatingPreview } from './FloatingPreview';

function buildCheckerPattern(ctx: CanvasRenderingContext2D): CanvasPattern | null {
  const tile = document.createElement('canvas');
  tile.width = 16;
  tile.height = 16;
  const tctx = tile.getContext('2d')!;
  tctx.fillStyle = '#262933';
  tctx.fillRect(0, 0, 16, 16);
  tctx.fillStyle = '#303442';
  tctx.fillRect(0, 0, 8, 8);
  tctx.fillRect(8, 8, 8, 8);
  return ctx.createPattern(tile, 'repeat');
}

export const CanvasViewport: React.FC = () => {
  const project = useEditorStore((s) => s.project);
  const activeTool = useEditorStore((s) => s.activeTool);
  const activeColor = useEditorStore((s) => s.activeColor);
  const secondaryColor = useEditorStore((s) => s.secondaryColor);
  const rectangleFilled = useEditorStore((s) => s.rectangleFilled);
  const activeLayerId = useEditorStore((s) => s.activeLayerId);
  const activeFrameIndex = useEditorStore((s) => s.activeFrameIndex);

  const zoom = useEditorStore((s) => s.zoom);
  const panX = useEditorStore((s) => s.panX);
  const panY = useEditorStore((s) => s.panY);
  const viewportFitNonce = useEditorStore((s) => s.viewportFitNonce);
  const showGrid = useEditorStore((s) => s.showGrid);
  const onionSkin = useEditorStore((s) => s.onionSkin);
  const isPlaying = useEditorStore((s) => s.isPlaying);
  const hoverPixel = useEditorStore((s) => s.hoverPixel);
  const strokePreview = useEditorStore((s) => s.strokePreview);
  const toastMessage = useEditorStore((s) => s.toastMessage);

  const setZoomAndPan = useEditorStore((s) => s.setZoomAndPan);
  const requestViewportFit = useEditorStore((s) => s.requestViewportFit);
  const toggleGrid = useEditorStore((s) => s.toggleGrid);
  const toggleOnionSkin = useEditorStore((s) => s.toggleOnionSkin);
  const setHoverPixel = useEditorStore((s) => s.setHoverPixel);
  const setStrokePreview = useEditorStore((s) => s.setStrokePreview);
  const setActiveColor = useEditorStore((s) => s.setActiveColor);
  const setSecondaryColor = useEditorStore((s) => s.setSecondaryColor);
  const setPlaying = useEditorStore((s) => s.setPlaying);
  const setShowResizeModal = useEditorStore((s) => s.setShowResizeModal);
  const executeCommands = useEditorStore((s) => s.executeCommands);
  const showToast = useEditorStore((s) => s.showToast);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const checkerPatternRef = useRef<CanvasPattern | null>(null);

  const [viewportSize, setViewportSize] = useState({ width: 800, height: 600 });
  const [spacePressed, setSpacePressed] = useState(false);
  const [altPressed, setAltPressed] = useState(false);
  const [isPanning, setIsPanning] = useState(false);

  // Active interaction refs
  const panStartRef = useRef<{
    clientX: number;
    clientY: number;
    origPanX: number;
    origPanY: number;
  } | null>(null);

  const drawSessionRef = useRef<{
    mode: 'stroke' | 'line' | 'rectangle' | 'eyedropper';
    color: PixelColor;
    secondaryButton: boolean;
    startPoint: GridPoint;
    lastPoint: GridPoint;
    strokeMap: Map<string, PixelPoint>;
  } | null>(null);

  // Measure container size via ResizeObserver
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setViewportSize({ width: rect.width, height: rect.height });
      }
    };

    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Auto-fit sprite when project changes or Fit requested
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const padding = 96;
    const maxW = Math.max(64, rect.width - padding);
    const maxH = Math.max(64, rect.height - padding);
    const rawFit = Math.min(maxW / project.width, maxH / project.height);
    const fitZoom =
      rawFit >= 1
        ? Math.max(1, Math.min(32, Math.floor(rawFit)))
        : Math.max(0.25, Math.floor(rawFit * 4) / 4);

    const nextPanX = Math.round((rect.width - project.width * fitZoom) / 2);
    const nextPanY = Math.round((rect.height - project.height * fitZoom) / 2);
    setZoomAndPan(fitZoom, nextPanX, nextPanY);
  }, [viewportFitNonce, project.width, project.height, setZoomAndPan]);

  // Track modifier keys (Space for Pan, Alt for Eyedropper)
  useEffect(() => {
    const isTypingTarget = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;
      const st = useEditorStore.getState();
      if (
        st.showSandboxModal ||
        st.showStartupModal ||
        st.showResizeModal ||
        st.showPaletteManager ||
        st.showExportModal ||
        useAIStore.getState().showAISettingsModal
      ) {
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        setSpacePressed(true);
      } else if (e.key === 'Alt') {
        e.preventDefault();
        setAltPressed(true);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setSpacePressed(false);
      } else if (e.key === 'Alt') {
        setAltPressed(false);
      }
    };

    const onBlur = () => {
      setSpacePressed(false);
      setAltPressed(false);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  // Main render pass
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const dpr = window.devicePixelRatio || 1;
    const backingW = Math.max(1, Math.floor(viewportSize.width * dpr));
    const backingH = Math.max(1, Math.floor(viewportSize.height * dpr));

    if (canvas.width !== backingW) canvas.width = backingW;
    if (canvas.height !== backingH) canvas.height = backingH;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const rafId = requestAnimationFrame(() => {
      ctx.save();
      ctx.scale(dpr, dpr);

      // Workspace backdrop
      ctx.fillStyle = '#121318';
      ctx.fillRect(0, 0, viewportSize.width, viewportSize.height);

      const spriteW = project.width * zoom;
      const spriteH = project.height * zoom;

      // Subtle shadow behind sprite canvas
      ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
      ctx.fillRect(panX + 4, panY + 6, spriteW, spriteH);

      // Checkerboard background clipped to sprite bounds
      ctx.save();
      ctx.beginPath();
      ctx.rect(panX, panY, spriteW, spriteH);
      ctx.clip();

      if (!checkerPatternRef.current) {
        checkerPatternRef.current = buildCheckerPattern(ctx);
      }
      if (checkerPatternRef.current) {
        ctx.fillStyle = checkerPatternRef.current;
        ctx.fillRect(panX, panY, spriteW, spriteH);
      } else {
        ctx.fillStyle = '#262933';
        ctx.fillRect(panX, panY, spriteW, spriteH);
      }

      // Onion Skinning (previous frame red tint, next frame blue tint)
      ctx.imageSmoothingEnabled = false;
      if (onionSkin && !isPlaying) {
        const prevCanvas = renderTintedFrame(
          project,
          activeFrameIndex - 1,
          '#ff4057',
          'onion_prev'
        );
        if (prevCanvas) {
          ctx.save();
          ctx.globalAlpha = 0.28;
          ctx.drawImage(prevCanvas, panX, panY, spriteW, spriteH);
          ctx.restore();
        }

        const nextCanvas = renderTintedFrame(
          project,
          activeFrameIndex + 1,
          '#3898ff',
          'onion_next'
        );
        if (nextCanvas) {
          ctx.save();
          ctx.globalAlpha = 0.28;
          ctx.drawImage(nextCanvas, panX, panY, spriteW, spriteH);
          ctx.restore();
        }
      }

      // Active Composite Frame + live stroke preview
      const compositeCanvas = renderCompositeFrame(
        project,
        activeFrameIndex,
        undefined,
        strokePreview,
        'viewport_main'
      );
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(compositeCanvas, panX, panY, spriteW, spriteH);

      // 1px Pixel Grid Overlay
      if (showGrid && zoom >= 4) {
        ctx.strokeStyle = zoom >= 10 ? 'rgba(255, 255, 255, 0.09)' : 'rgba(255, 255, 255, 0.05)';
        ctx.lineWidth = 1;
        ctx.beginPath();

        for (let x = 1; x < project.width; x++) {
          const sx = Math.floor(panX + x * zoom) + 0.5;
          ctx.moveTo(sx, panY);
          ctx.lineTo(sx, panY + spriteH);
        }
        for (let y = 1; y < project.height; y++) {
          const sy = Math.floor(panY + y * zoom) + 0.5;
          ctx.moveTo(panX, sy);
          ctx.lineTo(panX + spriteW, sy);
        }
        ctx.stroke();
      }

      ctx.restore();

      // Sprite boundary frame
      ctx.strokeStyle = '#474c63';
      ctx.lineWidth = 1;
      ctx.strokeRect(
        Math.floor(panX) + 0.5,
        Math.floor(panY) + 0.5,
        spriteW,
        spriteH
      );

      // Real-time hover pixel cursor preview
      if (
        hoverPixel &&
        !isPlaying &&
        !isPanning &&
        hoverPixel.x >= 0 &&
        hoverPixel.x < project.width &&
        hoverPixel.y >= 0 &&
        hoverPixel.y < project.height
      ) {
        const hx = panX + hoverPixel.x * zoom;
        const hy = panY + hoverPixel.y * zoom;

        if (!drawSessionRef.current) {
          if (altPressed || activeTool === 'eyedropper') {
            // Pipette target reticle
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 1.5;
            ctx.strokeRect(hx + 1, hy + 1, Math.max(1, zoom - 2), Math.max(1, zoom - 2));
          } else if (activeTool === 'eraser') {
            ctx.fillStyle = 'rgba(255, 80, 96, 0.25)';
            ctx.fillRect(hx, hy, zoom, zoom);
          } else if (activeTool !== 'bucket') {
            // Pencil, Line, Rectangle hover color preview
            ctx.save();
            ctx.globalAlpha = 0.6;
            ctx.fillStyle = activeColor;
            ctx.fillRect(hx, hy, zoom, zoom);
            ctx.restore();
          }
        }

        // High-contrast dual outline
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.75)';
        ctx.lineWidth = 1;
        ctx.strokeRect(Math.floor(hx) - 0.5, Math.floor(hy) - 0.5, zoom + 1, zoom + 1);

        ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
        ctx.lineWidth = 1;
        ctx.strokeRect(Math.floor(hx) + 0.5, Math.floor(hy) + 0.5, Math.max(1, zoom - 1), Math.max(1, zoom - 1));
      }

      ctx.restore();
    });

    return () => cancelAnimationFrame(rafId);
  }, [
    viewportSize,
    project,
    activeFrameIndex,
    zoom,
    panX,
    panY,
    showGrid,
    onionSkin,
    isPlaying,
    hoverPixel,
    strokePreview,
    activeTool,
    activeColor,
    altPressed,
    isPanning,
  ]);

  const clientToGrid = useCallback(
    (clientX: number, clientY: number): GridPoint => {
      const rect = canvasRef.current?.getBoundingClientRect();
      if (!rect) return { x: -1, y: -1 };
      const lx = clientX - rect.left;
      const ly = clientY - rect.top;
      return {
        x: Math.floor((lx - panX) / zoom),
        y: Math.floor((ly - panY) / zoom),
      };
    },
    [panX, panY, zoom]
  );

  const isInBounds = (pt: GridPoint) =>
    pt.x >= 0 && pt.x < project.width && pt.y >= 0 && pt.y < project.height;

  const pickColorAt = (pt: GridPoint, useSecondary: boolean) => {
    if (!isInBounds(pt)) return;
    const picked = sampleCompositePixel(project, activeFrameIndex, pt.x, pt.y);
    if (!picked) return;
    if (useSecondary) {
      setSecondaryColor(picked);
    } else {
      setActiveColor(picked);
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;

    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const worldX = (mx - panX) / zoom;
    const worldY = (my - panY) / zoom;

    const zoomIn = e.deltaY < 0;
    let nextZoom: number;
    if (zoomIn) {
      if (zoom < 1) {
        nextZoom = Math.min(1, Math.round((zoom + 0.25) * 100) / 100);
      } else {
        nextZoom = Math.min(64, Math.max(zoom + 1, Math.round(zoom * 1.18)));
      }
    } else {
      if (zoom <= 1) {
        nextZoom = Math.max(0.25, Math.round((zoom - 0.25) * 100) / 100);
      } else {
        nextZoom = Math.max(1, Math.min(zoom - 1, Math.round(zoom / 1.18)));
      }
    }

    if (nextZoom === zoom) return;

    const nextPanX = Math.round(mx - worldX * nextZoom);
    const nextPanY = Math.round(my - worldY * nextZoom);
    setZoomAndPan(nextZoom, nextPanX, nextPanY);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    // Prevent Windows middle-click autoscroll
    if (e.button === 1) {
      e.preventDefault();
    }

    // Middle-click OR Space + Left-click => Pan
    if (e.button === 1 || (e.button === 0 && spacePressed)) {
      e.currentTarget.setPointerCapture(e.pointerId);
      setIsPanning(true);
      panStartRef.current = {
        clientX: e.clientX,
        clientY: e.clientY,
        origPanX: panX,
        origPanY: panY,
      };
      return;
    }

    if (e.button !== 0 && e.button !== 2) return;

    const pt = clientToGrid(e.clientX, e.clientY);
    setHoverPixel(pt);
    const isSecondary = e.button === 2;

    // Eyedropper tool OR Alt+Click temporary eyedropper
    if (altPressed || activeTool === 'eyedropper') {
      e.currentTarget.setPointerCapture(e.pointerId);
      pickColorAt(pt, isSecondary);
      drawSessionRef.current = {
        mode: 'eyedropper',
        color: null,
        secondaryButton: isSecondary,
        startPoint: pt,
        lastPoint: pt,
        strokeMap: new Map(),
      };
      return;
    }

    // Validate active layer before mutating canvas
    if (isPlaying) {
      setPlaying(false);
    }
    const activeLayer = project.layers.find((l) => l.id === activeLayerId);
    if (!activeLayer) return;
    if (activeLayer.locked) {
      showToast(`"${activeLayer.name}" is locked — unlock in Layers panel to edit`);
      return;
    }
    if (!activeLayer.visible) {
      showToast(`"${activeLayer.name}" is hidden — toggle Eye icon to draw`);
      return;
    }

    const drawColor: PixelColor =
      activeTool === 'eraser' ? null : isSecondary ? secondaryColor : activeColor;

    // Paint Bucket executes immediately on click
    if (activeTool === 'bucket') {
      if (!isInBounds(pt)) return;
      executeCommands([
        {
          type: 'FILL_AREA',
          layerId: activeLayerId,
          frameIndex: activeFrameIndex,
          x: pt.x,
          y: pt.y,
          color: drawColor,
        },
      ]);
      return;
    }

    e.currentTarget.setPointerCapture(e.pointerId);

    if (activeTool === 'pencil' || activeTool === 'eraser') {
      const strokeMap = new Map<string, PixelPoint>();
      if (isInBounds(pt)) {
        strokeMap.set(`${pt.x},${pt.y}`, { x: pt.x, y: pt.y, color: drawColor });
      }
      drawSessionRef.current = {
        mode: 'stroke',
        color: drawColor,
        secondaryButton: isSecondary,
        startPoint: pt,
        lastPoint: pt,
        strokeMap,
      };
      setStrokePreview({
        layerId: activeLayerId,
        frameIndex: activeFrameIndex,
        pixels: Array.from(strokeMap.values()),
      });
      return;
    }

    if (activeTool === 'line' || activeTool === 'rectangle') {
      const initialPixels: PixelPoint[] = isInBounds(pt)
        ? [{ x: pt.x, y: pt.y, color: drawColor }]
        : [];
      drawSessionRef.current = {
        mode: activeTool,
        color: drawColor,
        secondaryButton: isSecondary,
        startPoint: pt,
        lastPoint: pt,
        strokeMap: new Map(),
      };
      setStrokePreview({
        layerId: activeLayerId,
        frameIndex: activeFrameIndex,
        pixels: initialPixels,
      });
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (panStartRef.current) {
      const dx = e.clientX - panStartRef.current.clientX;
      const dy = e.clientY - panStartRef.current.clientY;
      setZoomAndPan(
        zoom,
        panStartRef.current.origPanX + dx,
        panStartRef.current.origPanY + dy
      );
      return;
    }

    const pt = clientToGrid(e.clientX, e.clientY);
    setHoverPixel(pt);

    const session = drawSessionRef.current;
    if (!session) return;

    if (session.mode === 'eyedropper') {
      pickColorAt(pt, session.secondaryButton);
      return;
    }

    if (session.mode === 'stroke') {
      const points = bresenhamLine(session.lastPoint.x, session.lastPoint.y, pt.x, pt.y);
      let added = false;
      for (let i = 0; i < points.length; i++) {
        const p = points[i];
        if (!isInBounds(p)) continue;
        const key = `${p.x},${p.y}`;
        if (!session.strokeMap.has(key)) {
          session.strokeMap.set(key, { x: p.x, y: p.y, color: session.color });
          added = true;
        }
      }
      session.lastPoint = pt;
      if (added) {
        setStrokePreview({
          layerId: activeLayerId,
          frameIndex: activeFrameIndex,
          pixels: Array.from(session.strokeMap.values()),
        });
      }
      return;
    }

    if (session.mode === 'line') {
      const points = bresenhamLine(session.startPoint.x, session.startPoint.y, pt.x, pt.y);
      const pixels: PixelPoint[] = [];
      for (let i = 0; i < points.length; i++) {
        if (isInBounds(points[i])) {
          pixels.push({ x: points[i].x, y: points[i].y, color: session.color });
        }
      }
      session.lastPoint = pt;
      setStrokePreview({
        layerId: activeLayerId,
        frameIndex: activeFrameIndex,
        pixels,
      });
      return;
    }

    if (session.mode === 'rectangle') {
      const points = rectanglePixels(
        session.startPoint.x,
        session.startPoint.y,
        pt.x,
        pt.y,
        rectangleFilled
      );
      const pixels: PixelPoint[] = [];
      for (let i = 0; i < points.length; i++) {
        if (isInBounds(points[i])) {
          pixels.push({ x: points[i].x, y: points[i].y, color: session.color });
        }
      }
      session.lastPoint = pt;
      setStrokePreview({
        layerId: activeLayerId,
        frameIndex: activeFrameIndex,
        pixels,
      });
    }
  };

  const finalizeDrawSession = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    if (panStartRef.current) {
      panStartRef.current = null;
      setIsPanning(false);
      return;
    }

    const session = drawSessionRef.current;
    if (!session) return;
    drawSessionRef.current = null;

    if (session.mode === 'eyedropper') return;

    const currentPreview = useEditorStore.getState().strokePreview;
    setStrokePreview(null);

    const pixelsToCommit =
      session.mode === 'stroke'
        ? Array.from(session.strokeMap.values())
        : currentPreview?.pixels ?? [];

    if (pixelsToCommit.length > 0) {
      executeCommands([
        {
          type: 'DRAW_PIXELS',
          layerId: activeLayerId,
          frameIndex: activeFrameIndex,
          pixels: pixelsToCommit,
        },
      ]);
    }
  };

  const cursorStyle = isPanning
    ? 'grabbing'
    : spacePressed
    ? 'grab'
    : altPressed || activeTool === 'eyedropper'
    ? 'copy'
    : 'crosshair';

  const hoverInside =
    hoverPixel &&
    hoverPixel.x >= 0 &&
    hoverPixel.x < project.width &&
    hoverPixel.y >= 0 &&
    hoverPixel.y < project.height;

  const activeLayer = project.layers.find((l) => l.id === activeLayerId);
  const layerBlockedReason = activeLayer?.locked
    ? `Layer "${activeLayer.name}" is locked`
    : activeLayer && !activeLayer.visible
    ? `Layer "${activeLayer.name}" is hidden`
    : null;

  return (
    <div className="relative flex-1 flex flex-col overflow-hidden bg-[#121318]">
      {/* Canvas Container */}
      <div ref={containerRef} className="relative flex-1 overflow-hidden">
        <canvas
          ref={canvasRef}
          onWheel={handleWheel}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finalizeDrawSession}
          onPointerCancel={finalizeDrawSession}
          onPointerLeave={() => {
            if (!drawSessionRef.current) setHoverPixel(null);
          }}
          onContextMenu={(e) => e.preventDefault()}
          className="pixelated-canvas block w-full h-full touch-none"
          style={{ cursor: cursorStyle }}
        />

        {/* Floating Mini Preview Window */}
        <FloatingPreview />

        {/* Non-intrusive Active Layer Blocked Indicator */}
        {layerBlockedReason && !toastMessage && (
          <div
            role="status"
            aria-live="polite"
            className="pointer-events-none absolute top-3 left-3 flex items-center gap-1.5 rounded border border-[#f59f00]/45 bg-[#231f16]/90 px-2.5 py-1 text-[11px] text-[#ffd43b] shadow"
          >
            <AlertTriangle size={12} className="shrink-0" />
            <span>{layerBlockedReason}</span>
          </div>
        )}

        {/* Toast Notification (e.g. locked/hidden layer warning) */}
        {toastMessage && (
          <div
            role="status"
            aria-live="polite"
            className="pointer-events-none absolute bottom-4 left-1/2 -translate-x-1/2 flex items-center gap-1.5 rounded-md border border-[#f59f00]/50 bg-[#232018]/95 px-3 py-1.5 text-xs font-medium text-[#ffd43b] shadow-lg"
          >
            <AlertTriangle size={13} className="shrink-0" />
            <span>{toastMessage}</span>
          </div>
        )}
      </div>

      {/* Bottom Viewport Status Bar */}
      <div className="h-7 shrink-0 border-t border-[#292c38] bg-[#1a1c24] px-3 flex items-center justify-between text-[11px] text-[#9ca3bc]">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setShowResizeModal(true)}
            title="Click to Resize Canvas"
            className="font-mono text-[#dfe3f5] hover:text-white hover:bg-[#272a38] rounded px-1.5 py-0.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5c7cfa]"
          >
            {project.width} × {project.height} px
          </button>
          <span className="font-mono w-24 text-[#cfd4e8]">
            {hoverInside ? `X:${hoverPixel.x}  Y:${hoverPixel.y}` : 'X:--  Y:--'}
          </span>
          <span className="hidden xl:inline text-[#848aa6]">
            Right-click: 2nd · Space/Mid-drag: Pan · Alt+Click: Pick
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={toggleOnionSkin}
            aria-pressed={onionSkin}
            title="Toggle Onion Skinning (O)"
            className={`flex items-center gap-1 rounded px-2 py-0.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5c7cfa] ${
              onionSkin
                ? 'bg-[#5c7cfa]/20 text-[#a5b8ff] border border-[#5c7cfa]/50'
                : 'hover:bg-[#272a36] text-[#9ca3bc]'
            }`}
          >
            <Layers size={12} />
            <span>Onion</span>
          </button>

          <button
            type="button"
            onClick={toggleGrid}
            aria-pressed={showGrid}
            title="Toggle 1px Pixel Grid (#)"
            className={`flex items-center gap-1 rounded px-2 py-0.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5c7cfa] ${
              showGrid
                ? 'bg-[#5c7cfa]/20 text-[#a5b8ff] border border-[#5c7cfa]/50'
                : 'hover:bg-[#272a36] text-[#9ca3bc]'
            }`}
          >
            <Grid3X3 size={12} />
            <span>Grid</span>
          </button>

          <div className="h-3.5 w-px bg-[#2d3140] mx-1" />

          <button
            type="button"
            onClick={() => {
              const next =
                zoom <= 1
                  ? Math.max(0.25, Math.round((zoom - 0.25) * 100) / 100)
                  : Math.max(1, zoom - Math.max(1, Math.round(zoom * 0.2)));
              const cx = viewportSize.width / 2;
              const cy = viewportSize.height / 2;
              const wx = (cx - panX) / zoom;
              const wy = (cy - panY) / zoom;
              setZoomAndPan(next, Math.round(cx - wx * next), Math.round(cy - wy * next));
            }}
            title="Zoom Out"
            aria-label="Zoom Out"
            className="rounded p-1 hover:bg-[#272a36] hover:text-white transition-colors"
          >
            <ZoomOut size={12} />
          </button>

          <span className="font-mono text-[#dfe3f5] w-12 text-center">
            {Math.round(zoom * 100)}%
          </span>

          <button
            type="button"
            onClick={() => {
              const next =
                zoom < 1
                  ? Math.min(1, Math.round((zoom + 0.25) * 100) / 100)
                  : Math.min(64, zoom + Math.max(1, Math.round(zoom * 0.25)));
              const cx = viewportSize.width / 2;
              const cy = viewportSize.height / 2;
              const wx = (cx - panX) / zoom;
              const wy = (cy - panY) / zoom;
              setZoomAndPan(next, Math.round(cx - wx * next), Math.round(cy - wy * next));
            }}
            title="Zoom In"
            aria-label="Zoom In"
            className="rounded p-1 hover:bg-[#272a36] hover:text-white transition-colors"
          >
            <ZoomIn size={12} />
          </button>

          <button
            type="button"
            onClick={requestViewportFit}
            title="Fit Canvas to Viewport (0)"
            className="rounded p-1 hover:bg-[#272a36] hover:text-white transition-colors"
          >
            <Maximize size={12} />
          </button>
        </div>
      </div>
    </div>
  );
};
