import { create } from 'zustand';
import { ENDESGA_32, PALETTE_PRESETS } from '../data/palettes';
import { applyCommands, createProject, generateId } from '../engine/commandDispatcher';
import {
  extractPixelBuffer,
  flipPixelBuffer,
  normalizeColor,
  rotatePixelBuffer90,
  scalePixelBufferNearest,
} from '../engine/pixelMath';
import type { StrokePreview } from '../engine/renderer';
import type {
  CanvasCommand,
  EngineExportConfig,
  FloatingSelection,
  GridPoint,
  PalettePreset,
  PixelBuffer,
  PixelPoint,
  Project,
  SelectionRect,
  SymmetryConfig,
  ToolType,
} from '../types/editor';

const MAX_HISTORY = 100;
const STORAGE_KEY = 'pixelforge_autosave_v1';
const CUSTOM_PALETTES_KEY = 'pixelforge_custom_palettes_v1';

interface HistoryOptions {
  coalesceKey?: string;
}

interface EditorState {
  // Core Serializable Project & Undo/Redo History
  project: Project;
  past: Project[];
  future: Project[];
  lastCoalesceKey: string | null;

  // Active Selection & Editor UI State
  activeTool: ToolType;
  activeColor: string;
  secondaryColor: string;
  rectangleFilled: boolean;
  activeLayerId: string;
  activeFrameIndex: number;

  // Palette State
  palettePresetId: string;
  paletteColors: string[];
  customPalettes: PalettePreset[];

  // Viewport & Timeline Controls
  zoom: number;
  panX: number;
  panY: number;
  viewportFitNonce: number;
  showGrid: boolean;
  onionSkin: boolean;
  isPlaying: boolean;
  fps: number;

  // Transient / Ephemeral Interaction State
  activeTagLoopId: string | null;
  hoverPixel: GridPoint | null;
  strokePreview: StrokePreview | null;
  selection: SelectionRect | null;
  floatingSelection: FloatingSelection | null;
  clipboard: PixelBuffer | null;
  symmetry: SymmetryConfig;
  toastMessage: string | null;
  showStartupModal: boolean;
  showResizeModal: boolean;
  showPaletteManager: boolean;
  showExportModal: boolean;
  showSandboxModal: boolean;
  engineExportConfig: EngineExportConfig;

  // Core Actions (Mutation + History)
  executeCommands: (commands: CanvasCommand[], options?: HistoryOptions) => boolean;
  undo: () => void;
  redo: () => void;

  // Project Lifecycle
  createNewProject: (width: number, height: number, name?: string) => void;
  loadProject: (project: Project) => void;
  renameProject: (name: string) => void;

  // Tool & Color Actions
  setActiveTool: (tool: ToolType) => void;
  setActiveColor: (color: string) => void;
  setSecondaryColor: (color: string) => void;
  swapColors: () => void;
  setRectangleFilled: (filled: boolean) => void;
  setActiveLayerId: (layerId: string) => void;
  setActiveFrameIndex: (frameIndex: number) => void;

  // Palette Actions
  applyPalettePreset: (presetId: string) => void;
  addPaletteColor: (color: string) => void;
  removePaletteColor: (color: string) => void;
  createCustomPalette: (name: string, colors?: string[]) => string;
  duplicatePaletteToCustom: (sourcePresetId: string, newName?: string) => string | null;
  renameCustomPalette: (id: string, name: string) => void;
  deleteCustomPalette: (id: string) => void;
  updateCustomPaletteColors: (id: string, colors: string[]) => void;

  // Viewport & Playback Actions
  setZoomAndPan: (zoom: number, panX: number, panY: number) => void;
  requestViewportFit: () => void;
  toggleGrid: () => void;
  toggleOnionSkin: () => void;
  setPlaying: (playing: boolean) => void;
  togglePlaying: () => void;
  setFps: (fps: number) => void;

  // Selection, Transform & Symmetry Actions (Illustrator/CorelDRAW-style)
  setSelection: (rect: SelectionRect | null) => void;
  selectAll: () => void;
  liftSelection: () => boolean;
  updateFloatingSelection: (
    patch: Partial<Pick<FloatingSelection, 'x' | 'y' | 'width' | 'height'>>
  ) => void;
  nudgeSelection: (dx: number, dy: number) => void;
  transformSelection: (op: 'flipH' | 'flipV' | 'rotateCW' | 'rotateCCW') => void;
  alignSelection: (
    edge: 'left' | 'centerX' | 'right' | 'top' | 'centerY' | 'bottom' | 'centerBoth'
  ) => void;
  commitFloatingSelection: (keepSelection?: boolean) => boolean;
  cancelFloatingSelection: () => void;
  clearSelectionPixels: () => void;
  copySelection: () => boolean;
  cutSelection: () => boolean;
  pasteClipboard: () => boolean;
  duplicateSelection: () => boolean;
  toggleSymmetry: (axis: 'horizontal' | 'vertical') => void;

  // Transient UI Actions
  setActiveTagLoopId: (tagId: string | null) => void;
  setHoverPixel: (pixel: GridPoint | null) => void;
  setStrokePreview: (preview: StrokePreview | null) => void;
  showToast: (message: string) => void;
  setShowStartupModal: (open: boolean) => void;
  setShowResizeModal: (open: boolean) => void;
  setShowPaletteManager: (open: boolean) => void;
  setShowExportModal: (open: boolean) => void;
  setShowSandboxModal: (open: boolean) => void;
  setEngineExportConfig: (patch: Partial<EngineExportConfig>) => void;
}

function loadCustomPalettes(): PalettePreset[] {
  try {
    if (typeof window === 'undefined') return [];
    const raw = window.localStorage.getItem(CUSTOM_PALETTES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is PalettePreset =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof (item as PalettePreset).id === 'string' &&
          typeof (item as PalettePreset).name === 'string' &&
          Array.isArray((item as PalettePreset).colors) &&
          (item as PalettePreset).colors.length > 0
      )
      .map((item) => ({
        id: item.id,
        name: item.name,
        colors: item.colors
          .map((c) => normalizeColor(c))
          .filter((c): c is string => c !== null),
        isCustom: true,
      }))
      .filter((item) => item.colors.length > 0);
  } catch {
    return [];
  }
}

function saveCustomPalettes(palettes: PalettePreset[]): void {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(CUSTOM_PALETTES_KEY, JSON.stringify(palettes));
    }
  } catch {
    // Ignore storage quota errors
  }
}

function matchPalettePresetId(
  colors: string[],
  customPalettes: PalettePreset[],
  preferredId?: string
): string {
  if (preferredId) {
    const preferred =
      customPalettes.find((p) => p.id === preferredId) ??
      PALETTE_PRESETS.find((p) => p.id === preferredId);
    if (
      preferred &&
      preferred.colors.length === colors.length &&
      preferred.colors.every((c, idx) => c === colors[idx])
    ) {
      return preferred.id;
    }
  }
  const all = [...PALETTE_PRESETS, ...customPalettes];
  const matched = all.find(
    (p) =>
      p.colors.length === colors.length &&
      p.colors.every((c, idx) => c === colors[idx])
  );
  return matched ? matched.id : 'custom';
}

function loadSavedProject(): Project | null {
  try {
    if (typeof window === 'undefined') return null;
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Project;
    if (
      parsed &&
      typeof parsed.width === 'number' &&
      typeof parsed.height === 'number' &&
      Array.isArray(parsed.layers) &&
      parsed.layers.length > 0 &&
      Array.isArray(parsed.frames) &&
      parsed.frames.length > 0
    ) {
      return {
        ...parsed,
        frameTags: Array.isArray(parsed.frameTags) ? parsed.frameTags : [],
        palette:
          Array.isArray(parsed.palette) && parsed.palette.length > 0
            ? parsed.palette
            : ENDESGA_32.slice(),
      };
    }
  } catch {
    // Ignore corrupted autosave
  }
  return null;
}

function saveProjectToStorage(project: Project): void {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(project));
    }
  } catch {
    // Ignore storage quota errors
  }
}

const savedProject = loadSavedProject();
const initialCustomPalettes = loadCustomPalettes();
const initialProject = savedProject ?? createProject(32, 32, 'Untitled Sprite');
const initialPaletteColors = initialProject.palette?.length
  ? initialProject.palette
  : ENDESGA_32.slice();
let toastTimer: ReturnType<typeof setTimeout> | null = null;

export const useEditorStore = create<EditorState>((set, get) => ({
  project: initialProject,
  past: [],
  future: [],
  lastCoalesceKey: null,

  activeTool: 'pencil',
  activeColor: '#e43b44',
  secondaryColor: '#ffffff',
  rectangleFilled: false,
  activeLayerId: initialProject.layers[0].id,
  activeFrameIndex: 0,

  palettePresetId: matchPalettePresetId(initialPaletteColors, initialCustomPalettes),
  paletteColors: initialPaletteColors,
  customPalettes: initialCustomPalettes,

  zoom: 14,
  panX: 0,
  panY: 0,
  viewportFitNonce: 1,
  showGrid: true,
  onionSkin: false,
  isPlaying: false,
  fps: 8,

  activeTagLoopId: null,
  hoverPixel: null,
  strokePreview: null,
  selection: null,
  floatingSelection: null,
  clipboard: null,
  symmetry: { horizontal: false, vertical: false },
  toastMessage: null,
  showStartupModal: !savedProject,
  showResizeModal: false,
  showPaletteManager: false,
  showExportModal: false,
  showSandboxModal: false,
  engineExportConfig: {
    scale: 1,
    columns: 0,
    padding: 1,
  },

  executeCommands: (commands: CanvasCommand[], options?: HistoryOptions) => {
    const state = get();
    const result = applyCommands(state.project, commands);

    let nextActiveLayerId = state.activeLayerId;
    if (result.activeLayerIdOverride && result.project.layers.some((l) => l.id === result.activeLayerIdOverride)) {
      nextActiveLayerId = result.activeLayerIdOverride;
    } else if (result.createdLayerId) {
      nextActiveLayerId = result.createdLayerId;
    } else if (!result.project.layers.some((l) => l.id === nextActiveLayerId)) {
      const prevIdx = state.project.layers.findIndex((l) => l.id === state.activeLayerId);
      const fallbackIdx = Math.max(0, Math.min(result.project.layers.length - 1, prevIdx));
      nextActiveLayerId = result.project.layers[fallbackIdx]?.id ?? result.project.layers[0].id;
    }

    let nextActiveFrameIndex = state.activeFrameIndex;
    if (result.activeFrameIndexOverride !== undefined) {
      nextActiveFrameIndex = Math.max(
        0,
        Math.min(result.project.frames.length - 1, result.activeFrameIndexOverride)
      );
    } else if (result.createdFrameIndex !== undefined) {
      nextActiveFrameIndex = result.createdFrameIndex;
    } else if (nextActiveFrameIndex >= result.project.frames.length) {
      nextActiveFrameIndex = Math.max(0, result.project.frames.length - 1);
    }

    const nextFps = result.fpsOverride !== undefined ? result.fpsOverride : state.fps;
    const viewOrMetaChanged =
      nextActiveLayerId !== state.activeLayerId ||
      nextActiveFrameIndex !== state.activeFrameIndex ||
      nextFps !== state.fps;

    if (!result.changed) {
      if (!viewOrMetaChanged) {
        return false;
      }
      set({
        activeLayerId: nextActiveLayerId,
        activeFrameIndex: nextActiveFrameIndex,
        fps: nextFps,
      });
      return true;
    }

    const coalesceKey = options?.coalesceKey ?? null;
    const canCoalesce =
      coalesceKey !== null &&
      coalesceKey === state.lastCoalesceKey &&
      state.past.length > 0 &&
      state.future.length === 0;

    const nextPast = canCoalesce
      ? state.past
      : state.past.length >= MAX_HISTORY
      ? [...state.past.slice(state.past.length - MAX_HISTORY + 1), state.project]
      : [...state.past, state.project];

    const nextActiveTagLoopId =
      state.activeTagLoopId &&
      result.project.frameTags.some((t) => t.id === state.activeTagLoopId)
        ? state.activeTagLoopId
        : null;

    const nextPalette =
      result.project.palette && result.project.palette.length > 0
        ? result.project.palette
        : state.paletteColors;
    const nextPresetId = matchPalettePresetId(
      nextPalette,
      state.customPalettes,
      state.palettePresetId
    );

    saveProjectToStorage(result.project);

    set({
      project: result.project,
      past: nextPast,
      future: [],
      lastCoalesceKey: coalesceKey,
      activeLayerId: nextActiveLayerId,
      activeFrameIndex: nextActiveFrameIndex,
      activeTagLoopId: nextActiveTagLoopId,
      paletteColors: nextPalette,
      palettePresetId: nextPresetId,
      fps: nextFps,
    });

    return true;
  },

  undo: () => {
    if (get().floatingSelection) {
      get().commitFloatingSelection(false);
    }
    const state = get();
    if (state.past.length === 0) return;

    const previous = state.past[state.past.length - 1];
    const nextPast = state.past.slice(0, -1);
    const nextFuture = [state.project, ...state.future].slice(0, MAX_HISTORY);

    const activeLayerStillExists = previous.layers.some(
      (l) => l.id === state.activeLayerId
    );
    const nextActiveLayerId = activeLayerStillExists
      ? state.activeLayerId
      : previous.layers[previous.layers.length - 1].id;
    const nextActiveFrameIndex = Math.max(
      0,
      Math.min(previous.frames.length - 1, state.activeFrameIndex)
    );

    const restoredPalette =
      previous.palette && previous.palette.length > 0
        ? previous.palette
        : state.paletteColors;
    const restoredPresetId = matchPalettePresetId(
      restoredPalette,
      state.customPalettes,
      state.palettePresetId
    );

    saveProjectToStorage(previous);

    set({
      project: previous,
      past: nextPast,
      future: nextFuture,
      lastCoalesceKey: null,
      activeLayerId: nextActiveLayerId,
      activeFrameIndex: nextActiveFrameIndex,
      activeTagLoopId:
        state.activeTagLoopId &&
        previous.frameTags?.some((t) => t.id === state.activeTagLoopId)
          ? state.activeTagLoopId
          : null,
      paletteColors: restoredPalette,
      palettePresetId: restoredPresetId,
      strokePreview: null,
    });
  },

  redo: () => {
    if (get().floatingSelection) {
      get().commitFloatingSelection(false);
    }
    const state = get();
    if (state.future.length === 0) return;

    const next = state.future[0];
    const nextFuture = state.future.slice(1);
    const nextPast = [...state.past, state.project].slice(-MAX_HISTORY);

    const activeLayerStillExists = next.layers.some(
      (l) => l.id === state.activeLayerId
    );
    const nextActiveLayerId = activeLayerStillExists
      ? state.activeLayerId
      : next.layers[next.layers.length - 1].id;
    const nextActiveFrameIndex = Math.max(
      0,
      Math.min(next.frames.length - 1, state.activeFrameIndex)
    );

    const restoredPalette =
      next.palette && next.palette.length > 0
        ? next.palette
        : state.paletteColors;
    const restoredPresetId = matchPalettePresetId(
      restoredPalette,
      state.customPalettes,
      state.palettePresetId
    );

    saveProjectToStorage(next);

    set({
      project: next,
      past: nextPast,
      future: nextFuture,
      lastCoalesceKey: null,
      activeLayerId: nextActiveLayerId,
      activeFrameIndex: nextActiveFrameIndex,
      activeTagLoopId:
        state.activeTagLoopId &&
        next.frameTags?.some((t) => t.id === state.activeTagLoopId)
          ? state.activeTagLoopId
          : null,
      paletteColors: restoredPalette,
      palettePresetId: restoredPresetId,
      strokePreview: null,
    });
  },

  createNewProject: (width, height, name) => {
    const nextProject = createProject(width, height, name || 'Untitled Sprite');
    saveProjectToStorage(nextProject);
    set((s) => ({
      project: nextProject,
      past: [],
      future: [],
      activeLayerId: nextProject.layers[0].id,
      activeFrameIndex: 0,
      activeTagLoopId: null,
      palettePresetId: 'endesga-32',
      paletteColors: nextProject.palette.slice(),
      isPlaying: false,
      strokePreview: null,
      selection: null,
      floatingSelection: null,
      hoverPixel: null,
      showStartupModal: false,
      viewportFitNonce: s.viewportFitNonce + 1,
    }));
  },

  loadProject: (project) => {
    const normalized: Project = {
      ...project,
      frameTags: Array.isArray(project.frameTags) ? project.frameTags : [],
      palette:
        Array.isArray(project.palette) && project.palette.length > 0
          ? project.palette
          : ENDESGA_32.slice(),
    };
    saveProjectToStorage(normalized);
    set((s) => ({
      project: normalized,
      past: [],
      future: [],
      activeLayerId: normalized.layers[0]?.id ?? '',
      activeFrameIndex: 0,
      activeTagLoopId: null,
      paletteColors: normalized.palette.slice(),
      palettePresetId: matchPalettePresetId(normalized.palette, s.customPalettes),
      isPlaying: false,
      strokePreview: null,
      selection: null,
      floatingSelection: null,
      hoverPixel: null,
      showStartupModal: false,
      viewportFitNonce: s.viewportFitNonce + 1,
    }));
  },

  renameProject: (name) => {
    set((s) => {
      const updated = { ...s.project, name: name.trim() || 'Untitled Sprite' };
      saveProjectToStorage(updated);
      return { project: updated };
    });
  },

  setActiveTool: (tool) => {
    if (tool !== 'select' && get().floatingSelection) {
      get().commitFloatingSelection(false);
    }
    set({ activeTool: tool, strokePreview: null });
  },

  setActiveColor: (color) => {
    const norm = normalizeColor(color);
    if (norm) set({ activeColor: norm });
  },

  setSecondaryColor: (color) => {
    const norm = normalizeColor(color);
    if (norm) set({ secondaryColor: norm });
  },

  swapColors: () =>
    set((s) => ({
      activeColor: s.secondaryColor,
      secondaryColor: s.activeColor,
    })),

  setRectangleFilled: (filled) => set({ rectangleFilled: filled }),

  setActiveLayerId: (layerId) => {
    if (get().floatingSelection && get().activeLayerId !== layerId) {
      get().commitFloatingSelection(false);
    }
    set((s) =>
      s.project.layers.some((l) => l.id === layerId)
        ? { activeLayerId: layerId, strokePreview: null }
        : s
    );
  },

  setActiveFrameIndex: (frameIndex) => {
    if (get().floatingSelection && get().activeFrameIndex !== frameIndex) {
      get().commitFloatingSelection(false);
    }
    set((s) => ({
      activeFrameIndex: Math.max(
        0,
        Math.min(s.project.frames.length - 1, frameIndex)
      ),
      strokePreview: null,
    }));
  },

  applyPalettePreset: (presetId) => {
    const state = get();
    const preset =
      state.customPalettes.find((p) => p.id === presetId) ??
      PALETTE_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    get().executeCommands([{ type: 'SET_PALETTE', colors: preset.colors, mode: 'replace' }]);
    set({
      palettePresetId: preset.id,
      paletteColors: preset.colors.slice(),
    });
  },

  addPaletteColor: (color) => {
    const norm = normalizeColor(color);
    if (!norm) return;
    const state = get();
    if (state.paletteColors.includes(norm)) return;
    const nextColors = [...state.paletteColors, norm];
    const customMatch = state.customPalettes.find((p) => p.id === state.palettePresetId);
    if (customMatch) {
      get().updateCustomPaletteColors(customMatch.id, nextColors);
    } else {
      get().executeCommands([{ type: 'SET_PALETTE', colors: [norm], mode: 'append' }]);
    }
  },

  removePaletteColor: (color) => {
    const norm = normalizeColor(color);
    if (!norm) return;
    const state = get();
    const current = state.paletteColors;
    if (current.length <= 1) return;
    const filtered = current.filter((c) => c !== norm);
    const customMatch = state.customPalettes.find((p) => p.id === state.palettePresetId);
    if (customMatch) {
      get().updateCustomPaletteColors(customMatch.id, filtered);
    } else {
      get().executeCommands([{ type: 'SET_PALETTE', colors: filtered, mode: 'replace' }]);
    }
  },

  createCustomPalette: (name, colors) => {
    const cleanColors = (colors ?? [get().activeColor])
      .map((c) => normalizeColor(c))
      .filter((c): c is string => c !== null);
    const finalColors = cleanColors.length > 0 ? Array.from(new Set(cleanColors)) : ['#ffffff'];
    const id = generateId('pal');
    const newPreset: PalettePreset = {
      id,
      name: name.trim() || `Custom ${get().customPalettes.length + 1}`,
      colors: finalColors,
      isCustom: true,
    };
    const nextList = [...get().customPalettes, newPreset];
    saveCustomPalettes(nextList);
    set({ customPalettes: nextList, palettePresetId: id });
    get().executeCommands([{ type: 'SET_PALETTE', colors: finalColors, mode: 'replace' }]);
    return id;
  },

  duplicatePaletteToCustom: (sourcePresetId, newName) => {
    const state = get();
    const src =
      state.customPalettes.find((p) => p.id === sourcePresetId) ??
      PALETTE_PRESETS.find((p) => p.id === sourcePresetId);
    const baseColors = src ? src.colors : state.paletteColors;
    const targetName = newName?.trim() || `${src?.name ?? 'Palette'} Copy`;
    return get().createCustomPalette(targetName, baseColors);
  },

  renameCustomPalette: (id, name) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    set((s) => {
      const nextList = s.customPalettes.map((p) =>
        p.id === id ? { ...p, name: trimmed } : p
      );
      saveCustomPalettes(nextList);
      return { customPalettes: nextList };
    });
  },

  deleteCustomPalette: (id) => {
    const state = get();
    const nextList = state.customPalettes.filter((p) => p.id !== id);
    saveCustomPalettes(nextList);
    set({ customPalettes: nextList });
    if (state.palettePresetId === id) {
      get().applyPalettePreset('endesga-32');
    }
  },

  updateCustomPaletteColors: (id, colors) => {
    const clean = colors
      .map((c) => normalizeColor(c))
      .filter((c): c is string => c !== null);
    if (clean.length === 0) return;

    set((s) => {
      const nextList = s.customPalettes.map((p) =>
        p.id === id ? { ...p, colors: clean } : p
      );
      saveCustomPalettes(nextList);
      return { customPalettes: nextList };
    });

    if (get().palettePresetId === id) {
      get().executeCommands([{ type: 'SET_PALETTE', colors: clean, mode: 'replace' }]);
      set({ palettePresetId: id, paletteColors: clean });
    }
  },

  setZoomAndPan: (zoom, panX, panY) =>
    set({
      zoom: Math.max(0.25, Math.min(64, zoom)),
      panX,
      panY,
    }),

  requestViewportFit: () =>
    set((s) => ({ viewportFitNonce: s.viewportFitNonce + 1 })),

  toggleGrid: () => set((s) => ({ showGrid: !s.showGrid })),

  toggleOnionSkin: () => set((s) => ({ onionSkin: !s.onionSkin })),

  setPlaying: (playing) => {
    if (playing && get().floatingSelection) {
      get().commitFloatingSelection(false);
    }
    set({ isPlaying: playing });
  },

  togglePlaying: () => {
    if (!get().isPlaying && get().floatingSelection) {
      get().commitFloatingSelection(false);
    }
    set((s) => ({ isPlaying: !s.isPlaying }));
  },

  setFps: (fps) =>
    set({ fps: Math.max(1, Math.min(24, Math.round(fps))) }),

  setSelection: (rect) => {
    if (get().floatingSelection) {
      get().commitFloatingSelection(false);
    }
    if (!rect || rect.width <= 0 || rect.height <= 0) {
      set({ selection: null });
      return;
    }
    const { width, height } = get().project;
    const x1 = Math.max(0, Math.min(width, Math.trunc(rect.x)));
    const y1 = Math.max(0, Math.min(height, Math.trunc(rect.y)));
    const x2 = Math.max(0, Math.min(width, Math.trunc(rect.x + rect.width)));
    const y2 = Math.max(0, Math.min(height, Math.trunc(rect.y + rect.height)));
    if (x2 <= x1 || y2 <= y1) {
      set({ selection: null });
      return;
    }
    set({
      selection: { x: x1, y: y1, width: x2 - x1, height: y2 - y1 },
    });
  },

  selectAll: () => {
    if (get().floatingSelection) {
      get().commitFloatingSelection(false);
    }
    const { width, height } = get().project;
    set({
      activeTool: 'select',
      selection: { x: 0, y: 0, width, height },
    });
  },

  liftSelection: () => {
    const state = get();
    if (state.floatingSelection) return true;
    const sel = state.selection;
    if (!sel || sel.width <= 0 || sel.height <= 0) return false;

    const layer = state.project.layers.find((l) => l.id === state.activeLayerId);
    if (!layer) return false;
    if (layer.locked) {
      state.showToast(`"${layer.name}" is locked — unlock to transform selection`);
      return false;
    }
    if (!layer.visible) {
      state.showToast(`"${layer.name}" is hidden — toggle Eye icon to transform`);
      return false;
    }
    const cel = layer.frames[state.activeFrameIndex]?.cel;
    if (!cel) return false;

    const extracted = extractPixelBuffer(cel, sel);
    const hasPixels = extracted.pixels.some((p) => p !== null);
    if (!hasPixels) {
      state.showToast('Selected region is empty on active layer');
      return false;
    }

    set({
      floatingSelection: {
        layerId: layer.id,
        frameIndex: state.activeFrameIndex,
        originRect: { ...sel },
        srcWidth: extracted.width,
        srcHeight: extracted.height,
        srcPixels: extracted.pixels,
        x: sel.x,
        y: sel.y,
        width: extracted.width,
        height: extracted.height,
      },
    });
    return true;
  },

  updateFloatingSelection: (patch) => {
    const state = get();
    if (!state.floatingSelection) {
      if (!state.liftSelection()) return;
    }
    const cur = get().floatingSelection;
    if (!cur) return;
    const nextW =
      patch.width !== undefined ? Math.max(1, Math.min(512, Math.round(patch.width))) : cur.width;
    const nextH =
      patch.height !== undefined ? Math.max(1, Math.min(512, Math.round(patch.height))) : cur.height;
    const nextX = patch.x !== undefined ? Math.round(patch.x) : cur.x;
    const nextY = patch.y !== undefined ? Math.round(patch.y) : cur.y;
    set({
      floatingSelection: { ...cur, x: nextX, y: nextY, width: nextW, height: nextH },
      selection: { x: nextX, y: nextY, width: nextW, height: nextH },
    });
  },

  nudgeSelection: (dx, dy) => {
    const state = get();
    if (!state.floatingSelection && !state.selection) return;
    if (!state.floatingSelection) {
      if (!state.liftSelection()) return;
    }
    const cur = get().floatingSelection;
    if (!cur) return;
    get().updateFloatingSelection({ x: cur.x + dx, y: cur.y + dy });
  },

  transformSelection: (op) => {
    const state = get();
    if (!state.floatingSelection) {
      if (!state.liftSelection()) return;
    }
    const cur = get().floatingSelection;
    if (!cur) return;

    if (op === 'flipH' || op === 'flipV') {
      const flipped = flipPixelBuffer(
        cur.srcPixels,
        cur.srcWidth,
        cur.srcHeight,
        op === 'flipH' ? 'horizontal' : 'vertical'
      );
      set({
        floatingSelection: { ...cur, srcPixels: flipped },
      });
      return;
    }

    const rotated = rotatePixelBuffer90(
      cur.srcPixels,
      cur.srcWidth,
      cur.srcHeight,
      op === 'rotateCW' ? 'cw' : 'ccw'
    );
    const centerX = cur.x + cur.width / 2;
    const centerY = cur.y + cur.height / 2;
    const nextW = cur.height;
    const nextH = cur.width;
    const nextX = Math.round(centerX - nextW / 2);
    const nextY = Math.round(centerY - nextH / 2);

    set({
      floatingSelection: {
        ...cur,
        srcWidth: rotated.width,
        srcHeight: rotated.height,
        srcPixels: rotated.pixels,
        x: nextX,
        y: nextY,
        width: nextW,
        height: nextH,
      },
      selection: { x: nextX, y: nextY, width: nextW, height: nextH },
    });
  },

  alignSelection: (edge) => {
    const state = get();
    if (!state.floatingSelection) {
      if (!state.liftSelection()) return;
    }
    const cur = get().floatingSelection;
    if (!cur) return;
    const { width: canvasW, height: canvasH } = get().project;
    let nextX = cur.x;
    let nextY = cur.y;

    if (edge === 'left') nextX = 0;
    else if (edge === 'centerX') nextX = Math.round((canvasW - cur.width) / 2);
    else if (edge === 'right') nextX = canvasW - cur.width;
    else if (edge === 'top') nextY = 0;
    else if (edge === 'centerY') nextY = Math.round((canvasH - cur.height) / 2);
    else if (edge === 'bottom') nextY = canvasH - cur.height;
    else if (edge === 'centerBoth') {
      nextX = Math.round((canvasW - cur.width) / 2);
      nextY = Math.round((canvasH - cur.height) / 2);
    }

    get().updateFloatingSelection({ x: nextX, y: nextY });
  },

  commitFloatingSelection: (keepSelection = true) => {
    const state = get();
    const fl = state.floatingSelection;
    if (!fl) return false;

    const { width: projW, height: projH } = state.project;
    const pixelMap = new Map<string, PixelPoint>();

    if (fl.originRect) {
      const { x: ox, y: oy, width: ow, height: oh } = fl.originRect;
      for (let py = oy; py < oy + oh; py++) {
        if (py < 0 || py >= projH) continue;
        for (let px = ox; px < ox + ow; px++) {
          if (px < 0 || px >= projW) continue;
          pixelMap.set(`${px},${py}`, { x: px, y: py, color: null });
        }
      }
    }

    const scaled = scalePixelBufferNearest(
      fl.srcPixels,
      fl.srcWidth,
      fl.srcHeight,
      fl.width,
      fl.height
    );
    const fx = Math.trunc(fl.x);
    const fy = Math.trunc(fl.y);
    const fw = Math.trunc(fl.width);
    const fh = Math.trunc(fl.height);

    for (let py = 0; py < fh; py++) {
      const dy = fy + py;
      if (dy < 0 || dy >= projH) continue;
      for (let px = 0; px < fw; px++) {
        const dx = fx + px;
        if (dx < 0 || dx >= projW) continue;
        const c = scaled[py * fw + px];
        if (c !== null) {
          pixelMap.set(`${dx},${dy}`, { x: dx, y: dy, color: c });
        }
      }
    }

    const pixels = Array.from(pixelMap.values());
    set({
      floatingSelection: null,
      selection: keepSelection
        ? {
            x: Math.max(0, Math.min(projW - 1, fx)),
            y: Math.max(0, Math.min(projH - 1, fy)),
            width: Math.max(1, Math.min(projW - Math.max(0, fx), fw)),
            height: Math.max(1, Math.min(projH - Math.max(0, fy), fh)),
          }
        : null,
    });

    if (pixels.length === 0) return false;
    return get().executeCommands([
      {
        type: 'DRAW_PIXELS',
        layerId: fl.layerId,
        frameIndex: fl.frameIndex,
        pixels,
      },
    ]);
  },

  cancelFloatingSelection: () => {
    const fl = get().floatingSelection;
    if (!fl) {
      set({ selection: null });
      return;
    }
    set({
      floatingSelection: null,
      selection: fl.originRect ? { ...fl.originRect } : null,
    });
  },

  clearSelectionPixels: () => {
    const state = get();
    const fl = state.floatingSelection;
    if (fl) {
      set({ floatingSelection: null, selection: null });
      if (fl.originRect) {
        get().executeCommands([
          {
            type: 'DRAW_RECT',
            layerId: fl.layerId,
            frameIndex: fl.frameIndex,
            x: fl.originRect.x,
            y: fl.originRect.y,
            width: fl.originRect.width,
            height: fl.originRect.height,
            color: null,
            filled: true,
          },
        ]);
      }
      return;
    }

    const sel = state.selection;
    if (!sel) return;
    const layer = state.project.layers.find((l) => l.id === state.activeLayerId);
    if (!layer) return;
    if (layer.locked) {
      state.showToast(`"${layer.name}" is locked — unlock to delete`);
      return;
    }
    if (!layer.visible) {
      state.showToast(`"${layer.name}" is hidden — toggle Eye icon to edit`);
      return;
    }
    get().executeCommands([
      {
        type: 'DRAW_RECT',
        layerId: layer.id,
        frameIndex: state.activeFrameIndex,
        x: sel.x,
        y: sel.y,
        width: sel.width,
        height: sel.height,
        color: null,
        filled: true,
      },
    ]);
  },

  copySelection: () => {
    const state = get();
    if (state.floatingSelection) {
      const fl = state.floatingSelection;
      const scaled = scalePixelBufferNearest(
        fl.srcPixels,
        fl.srcWidth,
        fl.srcHeight,
        fl.width,
        fl.height
      );
      set({ clipboard: { width: fl.width, height: fl.height, pixels: scaled } });
      state.showToast(`Copied ${fl.width}×${fl.height} region`);
      return true;
    }
    const sel = state.selection;
    if (!sel) return false;
    const layer = state.project.layers.find((l) => l.id === state.activeLayerId);
    const cel = layer?.frames[state.activeFrameIndex]?.cel;
    if (!cel) return false;
    const extracted = extractPixelBuffer(cel, sel);
    set({ clipboard: extracted });
    state.showToast(`Copied ${extracted.width}×${extracted.height} region`);
    return true;
  },

  cutSelection: () => {
    const ok = get().copySelection();
    if (!ok) return false;
    get().clearSelectionPixels();
    return true;
  },

  pasteClipboard: () => {
    const state = get();
    const clip = state.clipboard;
    if (!clip) return false;
    if (state.floatingSelection) {
      state.commitFloatingSelection(false);
    }
    const nextState = get();
    const layer = nextState.project.layers.find((l) => l.id === nextState.activeLayerId);
    if (!layer || layer.locked || !layer.visible) {
      nextState.showToast('Active layer is locked or hidden — cannot paste');
      return false;
    }
    const x = Math.max(0, Math.round((nextState.project.width - clip.width) / 2));
    const y = Math.max(0, Math.round((nextState.project.height - clip.height) / 2));
    set({
      activeTool: 'select',
      selection: { x, y, width: clip.width, height: clip.height },
      floatingSelection: {
        layerId: layer.id,
        frameIndex: nextState.activeFrameIndex,
        originRect: null,
        srcWidth: clip.width,
        srcHeight: clip.height,
        srcPixels: clip.pixels.slice(),
        x,
        y,
        width: clip.width,
        height: clip.height,
      },
    });
    return true;
  },

  duplicateSelection: () => {
    const state = get();
    const sel = state.floatingSelection ?? state.selection;
    if (!sel) return false;
    if (!state.copySelection()) return false;
    if (get().floatingSelection) {
      get().commitFloatingSelection(false);
    }
    const next = get();
    const clip = next.clipboard;
    const layer = next.project.layers.find((l) => l.id === next.activeLayerId);
    if (!clip || !layer || layer.locked || !layer.visible) return false;
    const ox = Math.min(Math.max(0, next.project.width - 1), sel.x + 2);
    const oy = Math.min(Math.max(0, next.project.height - 1), sel.y + 2);
    set({
      activeTool: 'select',
      selection: { x: ox, y: oy, width: clip.width, height: clip.height },
      floatingSelection: {
        layerId: layer.id,
        frameIndex: next.activeFrameIndex,
        originRect: null,
        srcWidth: clip.width,
        srcHeight: clip.height,
        srcPixels: clip.pixels.slice(),
        x: ox,
        y: oy,
        width: clip.width,
        height: clip.height,
      },
    });
    return true;
  },

  toggleSymmetry: (axis) =>
    set((s) => ({
      symmetry: {
        ...s.symmetry,
        [axis]: !s.symmetry[axis],
      },
    })),

  setActiveTagLoopId: (tagId) => set({ activeTagLoopId: tagId }),

  setHoverPixel: (pixel) => set({ hoverPixel: pixel }),

  setStrokePreview: (preview) => set({ strokePreview: preview }),

  showToast: (message) => {
    if (toastTimer) clearTimeout(toastTimer);
    set({ toastMessage: message });
    toastTimer = setTimeout(() => {
      set({ toastMessage: null });
    }, 2200);
  },

  setShowStartupModal: (open) => set({ showStartupModal: open }),
  setShowResizeModal: (open) => set({ showResizeModal: open }),
  setShowPaletteManager: (open) => set({ showPaletteManager: open }),
  setShowExportModal: (open) => set({ showExportModal: open }),
  setShowSandboxModal: (open) => set({ showSandboxModal: open }),
  setEngineExportConfig: (patch) =>
    set((s) => ({
      engineExportConfig: { ...s.engineExportConfig, ...patch },
    })),
}));

// Expose clean programmatic API for future AI / MCP integrations
if (typeof window !== 'undefined') {
  (window as unknown as Record<string, unknown>).__PIXEL_STUDIO_API__ = {
    getProject: () => useEditorStore.getState().project,
    executeCommands: (commands: CanvasCommand[]) =>
      useEditorStore.getState().executeCommands(commands),
    undo: () => useEditorStore.getState().undo(),
    redo: () => useEditorStore.getState().redo(),
  };
}
