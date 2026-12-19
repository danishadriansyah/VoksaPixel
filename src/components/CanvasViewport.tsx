import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Grid3X3, Layers, Maximize, ZoomIn, ZoomOut } from 'lucide-react';
import {
  bresenhamLine,
  constrainLine45End,
  constrainSquareEnd,
  ellipsePixels,
  expandSymmetricPixels,
  rectanglePixels,
} from '../engine/pixelMath';
import {
  renderCompositeFrame,
  renderTintedFrame,
  sampleCompositePixel,
} from '../engine/renderer';
import { useAIStore } from '../store/useAIStore';
import { useEditorStore } from '../store/useEditorStore';
import type { GridPoint, PixelColor, PixelPoint, SelectionRect } from '../types/editor';
import { FloatingPreview } from './FloatingPreview';

type ResizeHandleId = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

interface HandlePosition {
  id: ResizeHandleId;
  sx: number;
  sy: number;
  cursor: string;
}

function getSelectionHandlePositions(
  box: SelectionRect,
  panX: number,
  panY: number,
  zoom: number
): HandlePosition[] {
  const x0 = panX + box.x * zoom;
  const y0 = panY + box.y * zoom;
  const x1 = panX + (box.x + box.width) * zoom;
  const y1 = panY + (box.y + box.height) * zoom;
  const mx = (x0 + x1) / 2;
  const my = (y0 + y1) / 2;

  return [
    { id: 'nw', sx: x0, sy: y0, cursor: 'nwse-resize' },
    { id: 'n', sx: mx, sy: y0, cursor: 'ns-resize' },
    { id: 'ne', sx: x1, sy: y0, cursor: 'nesw-resize' },
    { id: 'e', sx: x1, sy: my, cursor: 'ew-resize' },
    { id: 'se', sx: x1, sy: y1, cursor: 'nwse-resize' },
    { id: 's', sx: mx, sy: y1, cursor: 'ns-resize' },
    { id: 'sw', sx: x0, sy: y1, cursor: 'nesw-resize' },
    { id: 'w', sx: x0, sy: my, cursor: 'ew-resize' },
  ];
}

function hitTestHandle(
  lx: number,
  ly: number,
  box: SelectionRect,
  panX: number,
  panY: number,
  zoom: number
): HandlePosition | null {
  const handles = getSelectionHandlePositions(box, panX, panY, zoom);
  const hitRadius = 7;
  for (let i = 0; i < handles.length; i++) {
    const h = handles[i];
    if (Math.abs(lx - h.sx) <= hitRadius && Math.abs(ly - h.sy) <= hitRadius) {
      return h;
    }
  }
  return null;
}

function isPointInsideBox(lx: number, ly: number, box: SelectionRect, panX: number, panY: number, zoom: number): boolean {
  const x0 = panX + box.x * zoom;
  const y0 = panY + box.y * zoom;
  const x1 = panX + (box.x + box.width) * zoom;
  const y1 = panY + (box.y + box.height) * zoom;
  return lx >= x0 && lx <= x1 && ly >= y0 && ly <= y1;
}

function buildCheckerPattern(ctx: CanvasRenderingContext2D): CanvasPattern | null {
  const tile = document.createElement('canvas');
  tile.width = 16;
  tile.height = 16;
  const tctx = tile.getContext('2d')!;
  tctx.fillStyle = '#16181f';
  tctx.fillRect(0, 0, 16, 16);
  tctx.fillStyle = '#1f222b';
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
  const selection = useEditorStore((s) => s.selection);
  const floatingSelection = useEditorStore((s) => s.floatingSelection);
  const symmetry = useEditorStore((s) => s.symmetry);
  const toastMessage = useEditorStore((s) => s.toastMessage);

  const setZoomAndPan = useEditorStore((s) => s.setZoomAndPan);
  const requestViewportFit = useEditorStore((s) => s.requestViewportFit);
  const toggleGrid = useEditorStore((s) => s.toggleGrid);
  const toggleOnionSkin = useEditorStore((s) => s.toggleOnionSkin);
  const setHoverPixel = useEditorStore((s) => s.setHoverPixel);
  const setStrokePreview = useEditorStore((s) => s.setStrokePreview);
  const setSelection = useEditorStore((s) => s.setSelection);
  const liftSelection = useEditorStore((s) => s.liftSelection);
  const updateFloatingSelection = useEditorStore((s) => s.updateFloatingSelection);
  const commitFloatingSelection = useEditorStore((s) => s.commitFloatingSelection);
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
  const [hoverSelectCursor, setHoverSelectCursor] = useState<string | null>(null);
  const [marqueeDraft, setMarqueeDraft] = useState<SelectionRect | null>(null);

  // Active interaction refs
  const panStartRef = useRef<{
    clientX: number;
    clientY: number;
    origPanX: number;
    origPanY: number;
  } | null>(null);

  const selectSessionRef = useRef<
    | {
        kind: 'marquee';
        startPt: GridPoint;
        moved: boolean;
      }
    | {
        kind: 'move';
        startClientX: number;
        startClientY: number;
        origX: number;
        origY: number;
      }
    | {
        kind: 'resize';
        handle: ResizeHandleId;
        startClientX: number;
        startClientY: number;
        origBox: SelectionRect;
      }
    | null
  >(null);

  const drawSessionRef = useRef<{
    mode: 'stroke' | 'line' | 'rectangle' | 'ellipse' | 'eyedropper';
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

      // Workspace backdrop (Stitch obsidian lowest well)
      ctx.fillStyle = '#0d0e13';
      ctx.fillRect(0, 0, viewportSize.width, viewportSize.height);

      const spriteW = project.width * zoom;
      const spriteH = project.height * zoom;

      // Subtle shadow behind sprite canvas
      ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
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

      // Active Composite Frame + live stroke preview + floating selection
      const compositeCanvas = renderCompositeFrame(
        project,
        activeFrameIndex,
        undefined,
        strokePreview,
        'viewport_main',
        floatingSelection
      );
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(compositeCanvas, panX, panY, spriteW, spriteH);

      // Symmetry axis guides (Illustrator/CorelDRAW Mirror Guides)
      if (symmetry.horizontal || symmetry.vertical) {
        ctx.save();
        ctx.strokeStyle = 'rgba(240, 154, 86, 0.72)';
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        if (symmetry.horizontal) {
          const midX = Math.floor(panX + spriteW / 2) + 0.5;
          ctx.moveTo(midX, panY);
          ctx.lineTo(midX, panY + spriteH);
        }
        if (symmetry.vertical) {
          const midY = Math.floor(panY + spriteH / 2) + 0.5;
          ctx.moveTo(panX, midY);
          ctx.lineTo(panX + spriteW, midY);
        }
        ctx.stroke();
        ctx.restore();
      }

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
      ctx.strokeStyle = '#38393e';
      ctx.lineWidth = 1;
      ctx.strokeRect(
        Math.floor(panX) + 0.5,
        Math.floor(panY) + 0.5,
        spriteW,
        spriteH
      );

      // Selection Marquee & 8-Handle Free Transform Bounding Box (Stitch Cyan / Copper)
      const displayedSelection = marqueeDraft ?? floatingSelection ?? selection;
      if (displayedSelection && !isPlaying) {
        const sx = Math.floor(panX + displayedSelection.x * zoom) + 0.5;
        const sy = Math.floor(panY + displayedSelection.y * zoom) + 0.5;
        const sw = Math.max(1, displayedSelection.width * zoom);
        const sh = Math.max(1, displayedSelection.height * zoom);

        ctx.save();
        ctx.lineWidth = 1;
        ctx.strokeStyle = 'rgba(13, 14, 19, 0.9)';
        ctx.strokeRect(sx, sy, sw, sh);

        ctx.strokeStyle = floatingSelection ? '#e07a42' : '#5cd6ed';
        ctx.setLineDash([4, 4]);
        ctx.strokeRect(sx, sy, sw, sh);
        ctx.setLineDash([]);

        // Draw 8 Illustrator/CorelDRAW resize handles when not actively drawing a brand-new marquee
        if (!marqueeDraft) {
          const handles = getSelectionHandlePositions(displayedSelection, panX, panY, zoom);
          const hs = 6;
          for (let i = 0; i < handles.length; i++) {
            const h = handles[i];
            ctx.fillStyle = floatingSelection ? '#ffb692' : '#e3e2e8';
            ctx.strokeStyle = floatingSelection ? '#e07a42' : '#5cd6ed';
            ctx.lineWidth = 1;
            ctx.fillRect(Math.round(h.sx - hs / 2), Math.round(h.sy - hs / 2), hs, hs);
            ctx.strokeRect(
              Math.round(h.sx - hs / 2) + 0.5,
              Math.round(h.sy - hs / 2) + 0.5,
              hs,
              hs
            );
          }
        }
        ctx.restore();
      }

      // Real-time hover pixel cursor preview
      if (
        hoverPixel &&
        !isPlaying &&
        !isPanning &&
        activeTool !== 'select' &&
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
    selection,
    floatingSelection,
    marqueeDraft,
    symmetry,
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

    // Select & Free-Transform Tool (M)
    if (activeTool === 'select' && e.button === 0) {
      if (isPlaying) setPlaying(false);
      const rect = canvasRef.current?.getBoundingClientRect();
      const lx = rect ? e.clientX - rect.left : 0;
      const ly = rect ? e.clientY - rect.top : 0;
      const activeBox = floatingSelection ?? selection;

      // 1. Check 8 transform resize handles first
      if (activeBox) {
        const hitHandle = hitTestHandle(lx, ly, activeBox, panX, panY, zoom);
        if (hitHandle) {
          if (!floatingSelection && !liftSelection()) return;
          const lifted = useEditorStore.getState().floatingSelection ?? activeBox;
          e.currentTarget.setPointerCapture(e.pointerId);
          selectSessionRef.current = {
            kind: 'resize',
            handle: hitHandle.id,
            startClientX: e.clientX,
            startClientY: e.clientY,
            origBox: {
              x: lifted.x,
              y: lifted.y,
              width: lifted.width,
              height: lifted.height,
            },
          };
          return;
        }

        // 2. Drag inside selection box -> lift & move
        if (isPointInsideBox(lx, ly, activeBox, panX, panY, zoom)) {
          if (!floatingSelection && !liftSelection()) return;
          const lifted = useEditorStore.getState().floatingSelection ?? activeBox;
          e.currentTarget.setPointerCapture(e.pointerId);
          selectSessionRef.current = {
            kind: 'move',
            startClientX: e.clientX,
            startClientY: e.clientY,
            origX: lifted.x,
            origY: lifted.y,
          };
          return;
        }
      }

      // 3. Click outside -> commit existing floating transform and start new marquee
      if (floatingSelection) {
        commitFloatingSelection(false);
      }
      e.currentTarget.setPointerCapture(e.pointerId);
      const clampedStart: GridPoint = {
        x: Math.max(0, Math.min(project.width - 1, pt.x)),
        y: Math.max(0, Math.min(project.height - 1, pt.y)),
      };
      selectSessionRef.current = {
        kind: 'marquee',
        startPt: clampedStart,
        moved: false,
      };
      setMarqueeDraft({ x: clampedStart.x, y: clampedStart.y, width: 1, height: 1 });
      return;
    }

    // Validate active layer before mutating canvas
    if (isPlaying) {
      setPlaying(false);
    }
    if (floatingSelection) {
      commitFloatingSelection(false);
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
        const expanded = expandSymmetricPixels(
          [{ x: pt.x, y: pt.y, color: drawColor }],
          project.width,
          project.height,
          symmetry
        );
        for (const p of expanded) {
          strokeMap.set(`${p.x},${p.y}`, p);
        }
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

    if (activeTool === 'line' || activeTool === 'rectangle' || activeTool === 'ellipse') {
      const initialPixels: PixelPoint[] = isInBounds(pt)
        ? expandSymmetricPixels(
            [{ x: pt.x, y: pt.y, color: drawColor }],
            project.width,
            project.height,
            symmetry
          )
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

    // Handle active Select / Move / Resize drag session
    const selSession = selectSessionRef.current;
    if (selSession) {
      if (selSession.kind === 'marquee') {
        const cx = Math.max(0, Math.min(project.width - 1, pt.x));
        const cy = Math.max(0, Math.min(project.height - 1, pt.y));
        if (cx !== selSession.startPt.x || cy !== selSession.startPt.y) {
          selSession.moved = true;
        }
        const minX = Math.min(selSession.startPt.x, cx);
        const maxX = Math.max(selSession.startPt.x, cx);
        const minY = Math.min(selSession.startPt.y, cy);
        const maxY = Math.max(selSession.startPt.y, cy);
        setMarqueeDraft({
          x: minX,
          y: minY,
          width: maxX - minX + 1,
          height: maxY - minY + 1,
        });
        return;
      }

      if (selSession.kind === 'move') {
        const dx = Math.round((e.clientX - selSession.startClientX) / zoom);
        const dy = Math.round((e.clientY - selSession.startClientY) / zoom);
        updateFloatingSelection({
          x: selSession.origX + dx,
          y: selSession.origY + dy,
        });
        return;
      }

      if (selSession.kind === 'resize') {
        const dx = Math.round((e.clientX - selSession.startClientX) / zoom);
        const dy = Math.round((e.clientY - selSession.startClientY) / zoom);
        const { x: ox, y: oy, width: ow, height: oh } = selSession.origBox;
        const h = selSession.handle;

        let x0 = ox;
        let y0 = oy;
        let x1 = ox + ow;
        let y1 = oy + oh;

        if (h.includes('w')) x0 = Math.min(x1 - 1, ox + dx);
        if (h.includes('e')) x1 = Math.max(x0 + 1, ox + ow + dx);
        if (h.includes('n')) y0 = Math.min(y1 - 1, oy + dy);
        if (h.includes('s')) y1 = Math.max(y0 + 1, oy + oh + dy);

        let nextW = Math.max(1, x1 - x0);
        let nextH = Math.max(1, y1 - y0);

        // Hold Shift on corner handles to lock exact aspect ratio (Illustrator/CorelDRAW)
        const isCorner = h.length === 2;
        if (e.shiftKey && isCorner && oh > 0) {
          const ratio = ow / oh;
          if (Math.abs(nextW - ow) >= Math.abs(nextH - oh)) {
            nextH = Math.max(1, Math.round(nextW / ratio));
          } else {
            nextW = Math.max(1, Math.round(nextH * ratio));
          }
          if (h.includes('w')) x0 = x1 - nextW;
          if (h.includes('n')) y0 = y1 - nextH;
        }

        updateFloatingSelection({ x: x0, y: y0, width: nextW, height: nextH });
        return;
      }
    }

    // Update hover cursor for Select tool handles / move area
    if (activeTool === 'select' && !drawSessionRef.current) {
      const rect = canvasRef.current?.getBoundingClientRect();
      const activeBox = floatingSelection ?? selection;
      if (rect && activeBox) {
        const lx = e.clientX - rect.left;
        const ly = e.clientY - rect.top;
        const hh = hitTestHandle(lx, ly, activeBox, panX, panY, zoom);
        if (hh) {
          setHoverSelectCursor(hh.cursor);
        } else if (isPointInsideBox(lx, ly, activeBox, panX, panY, zoom)) {
          setHoverSelectCursor('move');
        } else {
          setHoverSelectCursor(null);
        }
      } else {
        setHoverSelectCursor(null);
      }
    }

    const session = drawSessionRef.current;
    if (!session) return;

    if (session.mode === 'eyedropper') {
      pickColorAt(pt, session.secondaryButton);
      return;
    }

    if (session.mode === 'stroke') {
      const points = bresenhamLine(session.lastPoint.x, session.lastPoint.y, pt.x, pt.y);
      const rawBatch: PixelPoint[] = [];
      for (let i = 0; i < points.length; i++) {
        if (isInBounds(points[i])) {
          rawBatch.push({ x: points[i].x, y: points[i].y, color: session.color });
        }
      }
      const expanded = expandSymmetricPixels(rawBatch, project.width, project.height, symmetry);
      let added = false;
      for (let i = 0; i < expanded.length; i++) {
        const p = expanded[i];
        const key = `${p.x},${p.y}`;
        if (!session.strokeMap.has(key)) {
          session.strokeMap.set(key, p);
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
      const endPt = e.shiftKey
        ? constrainLine45End(session.startPoint.x, session.startPoint.y, pt.x, pt.y)
        : pt;
      const points = bresenhamLine(session.startPoint.x, session.startPoint.y, endPt.x, endPt.y);
      const raw: PixelPoint[] = [];
      for (let i = 0; i < points.length; i++) {
        if (isInBounds(points[i])) {
          raw.push({ x: points[i].x, y: points[i].y, color: session.color });
        }
      }
      session.lastPoint = endPt;
      setStrokePreview({
        layerId: activeLayerId,
        frameIndex: activeFrameIndex,
        pixels: expandSymmetricPixels(raw, project.width, project.height, symmetry),
      });
      return;
    }

    if (session.mode === 'rectangle' || session.mode === 'ellipse') {
      const endPt = e.shiftKey
        ? constrainSquareEnd(session.startPoint.x, session.startPoint.y, pt.x, pt.y)
        : pt;
      const points =
        session.mode === 'rectangle'
          ? rectanglePixels(
              session.startPoint.x,
              session.startPoint.y,
              endPt.x,
              endPt.y,
              rectangleFilled
            )
          : ellipsePixels(
              session.startPoint.x,
              session.startPoint.y,
              endPt.x,
              endPt.y,
              rectangleFilled
            );
      const raw: PixelPoint[] = [];
      for (let i = 0; i < points.length; i++) {
        if (isInBounds(points[i])) {
          raw.push({ x: points[i].x, y: points[i].y, color: session.color });
        }
      }
      session.lastPoint = endPt;
      setStrokePreview({
        layerId: activeLayerId,
        frameIndex: activeFrameIndex,
        pixels: expandSymmetricPixels(raw, project.width, project.height, symmetry),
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

    const selSession = selectSessionRef.current;
    if (selSession) {
      selectSessionRef.current = null;
      if (selSession.kind === 'marquee') {
        const draft = marqueeDraft;
        setMarqueeDraft(null);
        if (selSession.moved && draft) {
          setSelection(draft);
        } else {
          setSelection(null);
        }
      }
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
    : activeTool === 'select' && hoverSelectCursor
    ? hoverSelectCursor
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
    <div className="relative flex-1 flex flex-col overflow-hidden bg-pf-well">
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
            className="pointer-events-none absolute top-3 left-3 flex items-center gap-1.5 rounded border border-pf-warning/45 bg-pf-bar/95 px-2.5 py-1 text-[11px] text-pf-warning shadow-lg"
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
            className="pointer-events-none absolute bottom-4 left-1/2 -translate-x-1/2 flex items-center gap-1.5 rounded-md border border-pf-copper/60 bg-pf-bar/95 px-3 py-1.5 text-xs font-medium text-pf-copper-hi shadow-xl"
          >
            <AlertTriangle size={13} className="shrink-0" />
            <span>{toastMessage}</span>
          </div>
        )}
      </div>

      {/* Bottom Viewport Status Bar */}
      <div className="h-8 shrink-0 border-t border-pf-border bg-pf-bar px-3 flex items-center justify-between text-[11px] text-pf-muted">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setShowResizeModal(true)}
            title="Click to Resize Canvas"
            className="whitespace-nowrap shrink-0 font-mono tabular-nums text-pf-text hover:bg-pf-elevated rounded-[3px] px-1.5 py-0.5 transition-colors duration-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pf-copper"
          >
            {project.width} × {project.height} px
          </button>
          <span className="whitespace-nowrap shrink-0 font-mono tabular-nums w-[88px] text-pf-copper-hi">
            {hoverInside ? `X:${hoverPixel.x} Y:${hoverPixel.y}` : 'X:-- Y:--'}
          </span>
          <span className="hidden 2xl:inline whitespace-nowrap truncate text-pf-subtle">
            Right-click: 2nd · Space/Mid-drag: Pan · Alt+Click: Pick
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={toggleOnionSkin}
            aria-pressed={onionSkin}
            title="Toggle Onion Skinning (O)"
            className={`flex items-center gap-1 rounded-[3px] border px-2 py-0.5 text-[10px] font-medium transition-colors duration-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pf-copper ${
              onionSkin
                ? 'bg-pf-copper-tint text-pf-copper-hi border-pf-copper'
                : 'border-pf-border bg-pf-elevated/60 text-pf-muted hover:bg-pf-elevated hover:text-pf-text'
            }`}
          >
            <Layers size={11} />
            <span>Onion</span>
          </button>

          <button
            type="button"
            onClick={toggleGrid}
            aria-pressed={showGrid}
            title="Toggle 1px Pixel Grid (#)"
            className={`flex items-center gap-1 rounded-[3px] border px-2 py-0.5 text-[10px] font-medium transition-colors duration-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pf-copper ${
              showGrid
                ? 'bg-pf-copper-tint text-pf-copper-hi border-pf-copper'
                : 'border-pf-border bg-pf-elevated/60 text-pf-muted hover:bg-pf-elevated hover:text-pf-text'
            }`}
          >
            <Grid3X3 size={11} />
            <span>Grid</span>
          </button>

          <div className="h-3.5 w-px bg-pf-border mx-1" />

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
            className="rounded-[3px] p-1 hover:bg-pf-elevated hover:text-pf-text transition-colors duration-100"
          >
            <ZoomOut size={12} />
          </button>

          <span className="font-mono tabular-nums text-pf-text w-12 text-center">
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
            className="rounded-[3px] p-1 hover:bg-pf-elevated hover:text-pf-text transition-colors duration-100"
          >
            <ZoomIn size={12} />
          </button>

          <button
            type="button"
            onClick={requestViewportFit}
            title="Fit Canvas to Viewport (0)"
            className="rounded-[3px] border border-pf-border bg-pf-elevated px-1.5 py-0.5 text-[10px] font-medium text-pf-text hover:bg-pf-hover transition-colors duration-100 flex items-center gap-1"
          >
            <Maximize size={10} />
            <span>Fit</span>
          </button>
        </div>
      </div>
    </div>
  );
};
