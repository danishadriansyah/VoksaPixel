export type PixelColor = string | null;

export interface PixelPoint {
  x: number;
  y: number;
  color: PixelColor;
}

export interface GridPoint {
  x: number;
  y: number;
}

export interface Cel {
  width: number;
  height: number;
  pixels: PixelColor[];
}

export interface LayerFrame {
  frameId: string;
  cel: Cel;
}

export type LayerKind = 'color' | 'normal';

export interface Layer {
  id: string;
  name: string;
  /** 'color' (default diffuse sprite) or 'normal' (manual tangent-space normal paint layer for Voksa Engine) */
  kind?: LayerKind;
  visible: boolean;
  locked: boolean;
  opacity: number; // 0..1
  frames: LayerFrame[];
}

export interface FrameMeta {
  id: string;
  durationMs?: number;
  enabled?: boolean; // undefined or true = active in playback/export; false = muted/skipped
}

export interface FrameTag {
  id: string;
  name: string;
  from: number;
  to: number;
  color: string;
}

export interface EngineExportConfig {
  scale: 1 | 4 | 8;
  columns: number; // 0 = auto horizontal strip
  padding: 0 | 1;
}

export interface Project {
  id: string;
  name: string;
  width: number;
  height: number;
  frames: FrameMeta[];
  layers: Layer[];
  frameTags: FrameTag[];
  palette: string[];
}

export type ToolType =
  | 'select'
  | 'pencil'
  | 'eraser'
  | 'bucket'
  | 'eyedropper'
  | 'line'
  | 'rectangle'
  | 'ellipse';

export interface SelectionRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PixelBuffer {
  width: number;
  height: number;
  pixels: PixelColor[];
}

export interface FloatingSelection {
  layerId: string;
  frameIndex: number;
  /** Original cleared area on the layer (null when pasted or duplicated) */
  originRect: SelectionRect | null;
  srcWidth: number;
  srcHeight: number;
  srcPixels: PixelColor[];
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SymmetryConfig {
  horizontal: boolean;
  vertical: boolean;
}

export type CanvasCommand =
  | {
      type: 'DRAW_PIXELS';
      layerId: string;
      frameIndex: number;
      pixels: PixelPoint[];
      force?: boolean;
    }
  | {
      type: 'DRAW_MATRIX';
      layerId: string;
      frameIndex: number;
      offsetX: number;
      offsetY: number;
      colorMap: Record<string, string>;
      rows: string[];
      force?: boolean;
    }
  | {
      type: 'DRAW_RECT';
      layerId: string;
      frameIndex: number;
      x: number;
      y: number;
      width: number;
      height: number;
      color: PixelColor;
      filled?: boolean;
      force?: boolean;
    }
  | {
      type: 'DRAW_LINE';
      layerId: string;
      frameIndex: number;
      x0: number;
      y0: number;
      x1: number;
      y1: number;
      color: PixelColor;
      force?: boolean;
    }
  | {
      type: 'DRAW_ELLIPSE';
      layerId: string;
      frameIndex: number;
      x: number;
      y: number;
      width: number;
      height: number;
      color: PixelColor;
      filled?: boolean;
      force?: boolean;
    }
  | {
      type: 'APPLY_OUTLINE';
      layerId: string;
      frameIndex: number;
      color: string;
      includeDiagonals?: boolean;
      allFrames?: boolean;
      force?: boolean;
    }
  | {
      type: 'REPLACE_COLOR';
      fromColor: string;
      toColor: PixelColor;
      layerId?: string;
      frameIndex?: number;
      allLayers?: boolean;
      allFrames?: boolean;
      force?: boolean;
    }
  | {
      type: 'TRANSFORM_CEL';
      layerId: string;
      frameIndex: number;
      region?: SelectionRect;
      shiftX?: number;
      shiftY?: number;
      flipH?: boolean;
      flipV?: boolean;
      rotate?: 'cw' | 'ccw' | '180';
      scaleWidth?: number;
      scaleHeight?: number;
      align?: 'left' | 'centerX' | 'right' | 'top' | 'centerY' | 'bottom' | 'centerBoth';
      allFrames?: boolean;
      force?: boolean;
    }
  | {
      type: 'COPY_CEL';
      fromLayerId: string;
      fromFrameIndex: number;
      toLayerId: string;
      toFrameIndex: number;
      merge?: boolean;
      force?: boolean;
    }
  | {
      type: 'UPDATE_PROJECT_META';
      name?: string;
      fps?: number;
    }
  | {
      type: 'SET_ACTIVE_VIEW';
      layerId?: string;
      frameIndex?: number;
    }
  | {
      type: 'SET_PALETTE';
      colors: string[];
      mode?: 'replace' | 'append';
    }
  | {
      type: 'FILL_AREA';
      layerId: string;
      frameIndex: number;
      x: number;
      y: number;
      color: PixelColor;
      force?: boolean;
    }
  | {
      type: 'CLEAR_CEL';
      layerId: string;
      frameIndex: number;
      force?: boolean;
    }
  | {
      type: 'CREATE_LAYER';
      layerId?: string;
      name?: string;
      kind?: LayerKind;
      insertIndex?: number;
    }
  | {
      type: 'DELETE_LAYER';
      layerId: string;
    }
  | {
      type: 'REORDER_LAYER';
      layerId: string;
      toIndex: number;
    }
  | {
      type: 'UPDATE_LAYER';
      layerId: string;
      patch: Partial<Pick<Layer, 'name' | 'kind' | 'visible' | 'locked' | 'opacity'>>;
    }
  | {
      type: 'ADD_FRAME';
      afterIndex?: number;
      frameId?: string;
    }
  | {
      type: 'DUPLICATE_FRAME';
      frameIndex: number;
      newFrameId?: string;
    }
  | {
      type: 'DELETE_FRAME';
      frameIndex: number;
    }
  | {
      type: 'UPDATE_FRAME';
      frameIndex: number;
      patch: Partial<Pick<FrameMeta, 'enabled' | 'durationMs'>>;
    }
  | {
      type: 'RESIZE_CANVAS';
      width: number;
      height: number;
      anchor?: 'top-left' | 'center';
    }
  | {
      type: 'CREATE_FRAME_TAG';
      tagId?: string;
      name: string;
      from: number;
      to: number;
      color: string;
    }
  | {
      type: 'UPDATE_FRAME_TAG';
      tagId: string;
      patch: Partial<Pick<FrameTag, 'name' | 'from' | 'to' | 'color'>>;
    }
  | {
      type: 'DELETE_FRAME_TAG';
      tagId: string;
    };

export interface PalettePreset {
  id: string;
  name: string;
  colors: string[];
  isCustom?: boolean;
}
