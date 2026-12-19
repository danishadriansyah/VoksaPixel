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

export interface Layer {
  id: string;
  name: string;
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
      patch: Partial<Pick<Layer, 'name' | 'visible' | 'locked' | 'opacity'>>;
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
