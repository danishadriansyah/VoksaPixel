export interface JsonRpcRequest {
  jsonrpc: '2.0';
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

export interface JsonRpcResponse {
  jsonrpc: '2.0';
  id: string | number | null;
  result?: unknown;
  error?: {
    code: number;
    message: string;
    data?: unknown;
  };
}

export const MCP_SERVER_INFO = {
  name: 'voksa-pixel-mcp',
  version: '0.3.0',
};

export const DEFAULT_PROTOCOL_VERSION = '2025-03-26';

export const ALLOWED_COMMAND_TYPES = new Set([
  'DRAW_MATRIX',
  'DRAW_RECT',
  'DRAW_LINE',
  'DRAW_ELLIPSE',
  'DRAW_PIXELS',
  'FILL_AREA',
  'CLEAR_CEL',
  'APPLY_OUTLINE',
  'REPLACE_COLOR',
  'TRANSFORM_CEL',
  'COPY_CEL',
  'CREATE_LAYER',
  'DELETE_LAYER',
  'REORDER_LAYER',
  'UPDATE_LAYER',
  'ADD_FRAME',
  'DUPLICATE_FRAME',
  'DELETE_FRAME',
  'UPDATE_FRAME',
  'RESIZE_CANVAS',
  'CREATE_FRAME_TAG',
  'UPDATE_FRAME_TAG',
  'DELETE_FRAME_TAG',
  'SET_PALETTE',
  'UPDATE_PROJECT_META',
  'SET_ACTIVE_VIEW',
]);

export const MCP_TOOLS = [
  {
    name: 'get_canvas_state',
    title: 'Get Canvas State',
    description:
      'Reads the live Voksa Pixel canvas dimensions, project name, FPS, active layer/frame, layers, animation frame tags, color palette, and base64 PNG image(s). Optionally pass frameIndex to inspect a specific frame, or frameIndices (up to 8) to inspect multiple animation frames in one call.',
    inputSchema: {
      type: 'object',
      properties: {
        frameIndex: {
          type: 'integer',
          minimum: 0,
          description: 'Optional 0-based frame index to render as the primary PNG snapshot.',
        },
        frameIndices: {
          type: 'array',
          maxItems: 8,
          items: { type: 'integer', minimum: 0 },
          description: 'Optional list of up to 8 0-based frame indices to inspect together.',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'execute_canvas_commands',
    title: 'Execute Canvas Commands',
    description:
      'Executes an ordered batch of up to 26 CanvasCommand types on the live browser pixel canvas as a single undoable step: DRAW_MATRIX, DRAW_RECT, DRAW_LINE, DRAW_ELLIPSE, DRAW_PIXELS, FILL_AREA, CLEAR_CEL, APPLY_OUTLINE, REPLACE_COLOR, TRANSFORM_CEL (shift/flip/rotate/scale/align whole sprite or sub-region), COPY_CEL (copy or merge across layers/frames), CREATE_LAYER, DELETE_LAYER, REORDER_LAYER, UPDATE_LAYER, ADD_FRAME, DUPLICATE_FRAME, DELETE_FRAME, UPDATE_FRAME, RESIZE_CANVAS, CREATE_FRAME_TAG, UPDATE_FRAME_TAG, DELETE_FRAME_TAG, SET_PALETTE, UPDATE_PROJECT_META (name/fps), SET_ACTIVE_VIEW (layerId/frameIndex). Prefer DRAW_RECT/DRAW_ELLIPSE/DRAW_LINE/TRANSFORM_CEL/REPLACE_COLOR/APPLY_OUTLINE/COPY_CEL to automate workflows cleanly with minimal tokens.',
    inputSchema: {
      type: 'object',
      required: ['commands'],
      additionalProperties: false,
      properties: {
        summary: {
          type: 'string',
          description: 'Optional short human-readable summary of what this command batch does.',
        },
        commands: {
          type: 'array',
          minItems: 1,
          description: 'Ordered array of CanvasCommand objects to apply sequentially.',
          items: {
            type: 'object',
            required: ['type'],
            properties: {
              type: {
                type: 'string',
                enum: Array.from(ALLOWED_COMMAND_TYPES),
              },
              layerId: { type: 'string' },
              frameIndex: { type: 'integer', minimum: 0 },
              offsetX: { type: 'integer' },
              offsetY: { type: 'integer' },
              colorMap: {
                type: 'object',
                additionalProperties: { type: ['string', 'null'] },
              },
              rows: {
                type: 'array',
                items: { type: 'string' },
              },
              x: { type: 'integer' },
              y: { type: 'integer' },
              x0: { type: 'integer' },
              y0: { type: 'integer' },
              x1: { type: 'integer' },
              y1: { type: 'integer' },
              width: { type: 'integer', minimum: 1 },
              height: { type: 'integer', minimum: 1 },
              color: { type: ['string', 'null'] },
              filled: { type: 'boolean' },
              force: { type: 'boolean' },
              includeDiagonals: { type: 'boolean' },
              allFrames: { type: 'boolean' },
              allLayers: { type: 'boolean' },
              fromColor: { type: 'string' },
              toColor: { type: ['string', 'null'] },
              region: {
                type: 'object',
                required: ['x', 'y', 'width', 'height'],
                properties: {
                  x: { type: 'integer' },
                  y: { type: 'integer' },
                  width: { type: 'integer', minimum: 1 },
                  height: { type: 'integer', minimum: 1 },
                },
              },
              shiftX: { type: 'integer' },
              shiftY: { type: 'integer' },
              flipH: { type: 'boolean' },
              flipV: { type: 'boolean' },
              rotate: { type: 'string', enum: ['cw', 'ccw', '180'] },
              scaleWidth: { type: 'integer', minimum: 1, maximum: 512 },
              scaleHeight: { type: 'integer', minimum: 1, maximum: 512 },
              align: {
                type: 'string',
                enum: ['left', 'centerX', 'right', 'top', 'centerY', 'bottom', 'centerBoth'],
              },
              fromLayerId: { type: 'string' },
              fromFrameIndex: { type: 'integer', minimum: 0 },
              toLayerId: { type: 'string' },
              toFrameIndex: { type: 'integer', minimum: 0 },
              merge: { type: 'boolean' },
              fps: { type: 'integer', minimum: 1, maximum: 24 },
              pixels: {
                type: 'array',
                items: {
                  type: 'object',
                  required: ['x', 'y', 'color'],
                  properties: {
                    x: { type: 'integer' },
                    y: { type: 'integer' },
                    color: { type: ['string', 'null'] },
                  },
                },
              },
              name: { type: 'string' },
              insertIndex: { type: 'integer', minimum: 0 },
              toIndex: { type: 'integer', minimum: 0 },
              afterIndex: { type: 'integer', minimum: 0 },
              frameId: { type: 'string' },
              newFrameId: { type: 'string' },
              tagId: { type: 'string' },
              from: { type: 'integer', minimum: 0 },
              to: { type: 'integer', minimum: 0 },
              anchor: { type: 'string', enum: ['top-left', 'center'] },
              colors: { type: 'array', items: { type: 'string' } },
              mode: { type: 'string', enum: ['replace', 'append'] },
              patch: { type: 'object' },
            },
          },
        },
      },
    },
  },
];

export function validateCommandsArray(raw: unknown): { ok: true; commands: Record<string, unknown>[] } | { ok: false; error: string } {
  if (!Array.isArray(raw) || raw.length === 0) {
    return { ok: false, error: '`commands` must be a non-empty array of CanvasCommand objects.' };
  }
  const commands: Record<string, unknown>[] = [];
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return { ok: false, error: `Command at index ${i} must be an object.` };
    }
    const cmdType = (item as { type?: unknown }).type;
    if (typeof cmdType !== 'string' || !ALLOWED_COMMAND_TYPES.has(cmdType)) {
      return {
        ok: false,
        error: `Unsupported command type "${String(cmdType)}" at index ${i}.`,
      };
    }
    commands.push(item as Record<string, unknown>);
  }
  return { ok: true, commands };
}

export function jsonRpcResult(id: string | number | null, result: unknown): JsonRpcResponse {
  return { jsonrpc: '2.0', id, result };
}

export function jsonRpcError(
  id: string | number | null,
  code: number,
  message: string,
  data?: unknown
): JsonRpcResponse {
  return {
    jsonrpc: '2.0',
    id,
    error: data !== undefined ? { code, message, data } : { code, message },
  };
}
