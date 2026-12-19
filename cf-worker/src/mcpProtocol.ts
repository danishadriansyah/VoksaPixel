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
  name: 'pixelforge-studio-mcp',
  version: '0.2.0',
};

export const DEFAULT_PROTOCOL_VERSION = '2025-03-26';

export const ALLOWED_COMMAND_TYPES = new Set([
  'DRAW_MATRIX',
  'DRAW_RECT',
  'DRAW_PIXELS',
  'FILL_AREA',
  'CLEAR_CEL',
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
]);

export const MCP_TOOLS = [
  {
    name: 'get_canvas_state',
    title: 'Get Canvas State',
    description:
      'Reads the live Pixelforge Studio canvas dimensions, active layer/frame, layers, animation frame tags, color palette, and a base64 PNG image of the composited active frame.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: 'execute_canvas_commands',
    title: 'Execute Canvas Commands',
    description:
      'Executes an ordered batch of CanvasCommand mutations (DRAW_MATRIX, DRAW_RECT, DRAW_PIXELS, FILL_AREA, CLEAR_CEL, CREATE_LAYER, DELETE_LAYER, REORDER_LAYER, UPDATE_LAYER, ADD_FRAME, DUPLICATE_FRAME, DELETE_FRAME, UPDATE_FRAME, RESIZE_CANVAS, CREATE_FRAME_TAG, UPDATE_FRAME_TAG, DELETE_FRAME_TAG, SET_PALETTE) on the live browser pixel canvas as a single undoable step. Prefer DRAW_RECT / FILL_AREA for wide backgrounds and localized DRAW_MATRIX with offsetX/offsetY for sprites.',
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
              width: { type: 'integer', minimum: 1 },
              height: { type: 'integer', minimum: 1 },
              color: { type: ['string', 'null'] },
              filled: { type: 'boolean' },
              force: { type: 'boolean' },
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
