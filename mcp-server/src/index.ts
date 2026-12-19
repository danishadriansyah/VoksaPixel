import { randomUUID } from 'node:crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { WebSocketServer, WebSocket } from 'ws';
import { z } from 'zod';

const HTTP_PORT = Number(process.env.MCP_HTTP_PORT || 8000);
const WS_PORT = Number(process.env.WS_BRIDGE_PORT || 8765);

interface CanvasSnapshot {
  projectName: string;
  width: number;
  height: number;
  activeLayerId: string;
  activeFrameIndex: number;
  totalFrames: number;
  fps: number;
  layers: Array<{
    id: string;
    name: string;
    visible: boolean;
    locked: boolean;
    opacity: number;
  }>;
  frameTags: Array<{
    id: string;
    name: string;
    from: number;
    to: number;
    color: string;
  }>;
  palette: string[];
  imageDataUrl: string;
  inspectedFrameIndex?: number;
  frames?: Array<{
    frameIndex: number;
    imageDataUrl: string;
  }>;
}

interface BridgePending {
  resolve: (value: Record<string, unknown>) => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

const clients = new Set<WebSocket>();
let latestClient: WebSocket | null = null;
const pending = new Map<string, BridgePending>();

const wss = new WebSocketServer({ port: WS_PORT });

wss.on('connection', (socket) => {
  clients.add(socket);
  latestClient = socket;
  console.log(`[WS Bridge] Browser editor connected (clients: ${clients.size})`);

  socket.on('message', (raw) => {
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(raw.toString()) as Record<string, unknown>;
    } catch {
      return;
    }

    if (msg.type === 'HELLO') {
      return;
    }

    const reqId = typeof msg.id === 'string' ? msg.id : null;
    if (!reqId) return;

    const entry = pending.get(reqId);
    if (!entry) return;
    pending.delete(reqId);
    clearTimeout(entry.timer);

    if (msg.ok === false) {
      entry.reject(new Error(typeof msg.error === 'string' ? msg.error : 'Browser bridge error'));
    } else {
      entry.resolve(msg);
    }
  });

  socket.on('close', () => {
    clients.delete(socket);
    if (latestClient === socket) {
      latestClient = Array.from(clients).at(-1) ?? null;
    }
    console.log(`[WS Bridge] Browser editor disconnected (clients: ${clients.size})`);
  });
});

function getActiveSocket(): WebSocket | null {
  if (latestClient && latestClient.readyState === WebSocket.OPEN) {
    return latestClient;
  }
  for (const c of clients) {
    if (c.readyState === WebSocket.OPEN) {
      latestClient = c;
      return c;
    }
  }
  return null;
}

function sendBridgeRequest(
  payload: Record<string, unknown>,
  timeoutMs = 10000
): Promise<Record<string, unknown>> {
  const socket = getActiveSocket();
  if (!socket) {
    return Promise.reject(
      new Error(
        `No Pixel Editor browser connected to ws://localhost:${WS_PORT}. Open AI Settings -> MCP Bridge -> Connect in the web app.`
      )
    );
  }

  const id = randomUUID();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error('Timed out waiting for browser Pixel Editor response'));
    }, timeoutMs);

    pending.set(id, { resolve, reject, timer });
    socket.send(JSON.stringify({ id, ...payload }));
  });
}

// Strict Zod schemas for CanvasCommand[]
const DrawPixelsSchema = z.object({
  type: z.literal('DRAW_PIXELS'),
  layerId: z.string(),
  frameIndex: z.number().int().min(0),
  pixels: z.array(
    z.object({
      x: z.number().int(),
      y: z.number().int(),
      color: z.string().nullable(),
    })
  ),
  force: z.boolean().optional(),
});

const DrawMatrixSchema = z.object({
  type: z.literal('DRAW_MATRIX'),
  layerId: z.string(),
  frameIndex: z.number().int().min(0),
  offsetX: z.number().int().default(0),
  offsetY: z.number().int().default(0),
  colorMap: z.record(z.string(), z.string()),
  rows: z.array(z.string()),
  force: z.boolean().optional(),
});

const DrawRectSchema = z.object({
  type: z.literal('DRAW_RECT'),
  layerId: z.string(),
  frameIndex: z.number().int().min(0),
  x: z.number().int(),
  y: z.number().int(),
  width: z.number().int().min(1),
  height: z.number().int().min(1),
  color: z.string().nullable(),
  filled: z.boolean().optional(),
  force: z.boolean().optional(),
});

const FillAreaSchema = z.object({
  type: z.literal('FILL_AREA'),
  layerId: z.string(),
  frameIndex: z.number().int().min(0),
  x: z.number().int(),
  y: z.number().int(),
  color: z.string().nullable(),
  force: z.boolean().optional(),
});

const ClearCelSchema = z.object({
  type: z.literal('CLEAR_CEL'),
  layerId: z.string(),
  frameIndex: z.number().int().min(0),
  force: z.boolean().optional(),
});

const CreateLayerSchema = z.object({
  type: z.literal('CREATE_LAYER'),
  layerId: z.string().optional(),
  name: z.string().optional(),
  insertIndex: z.number().int().min(0).optional(),
});

const DeleteLayerSchema = z.object({
  type: z.literal('DELETE_LAYER'),
  layerId: z.string(),
});

const ReorderLayerSchema = z.object({
  type: z.literal('REORDER_LAYER'),
  layerId: z.string(),
  toIndex: z.number().int().min(0),
});

const UpdateLayerSchema = z.object({
  type: z.literal('UPDATE_LAYER'),
  layerId: z.string(),
  patch: z.object({
    name: z.string().optional(),
    visible: z.boolean().optional(),
    locked: z.boolean().optional(),
    opacity: z.number().min(0).max(1).optional(),
  }),
});

const AddFrameSchema = z.object({
  type: z.literal('ADD_FRAME'),
  afterIndex: z.number().int().min(0).optional(),
  frameId: z.string().optional(),
});

const DuplicateFrameSchema = z.object({
  type: z.literal('DUPLICATE_FRAME'),
  frameIndex: z.number().int().min(0),
  newFrameId: z.string().optional(),
});

const DeleteFrameSchema = z.object({
  type: z.literal('DELETE_FRAME'),
  frameIndex: z.number().int().min(0),
});

const UpdateFrameSchema = z.object({
  type: z.literal('UPDATE_FRAME'),
  frameIndex: z.number().int().min(0),
  patch: z.object({
    enabled: z.boolean().optional(),
    durationMs: z.number().int().min(10).optional(),
  }),
});

const ResizeCanvasSchema = z.object({
  type: z.literal('RESIZE_CANVAS'),
  width: z.number().int().min(1).max(512),
  height: z.number().int().min(1).max(512),
  anchor: z.enum(['top-left', 'center']).optional(),
});

const CreateFrameTagSchema = z.object({
  type: z.literal('CREATE_FRAME_TAG'),
  tagId: z.string().optional(),
  name: z.string(),
  from: z.number().int().min(0),
  to: z.number().int().min(0),
  color: z.string(),
});

const UpdateFrameTagSchema = z.object({
  type: z.literal('UPDATE_FRAME_TAG'),
  tagId: z.string(),
  patch: z.object({
    name: z.string().optional(),
    from: z.number().int().min(0).optional(),
    to: z.number().int().min(0).optional(),
    color: z.string().optional(),
  }),
});

const DeleteFrameTagSchema = z.object({
  type: z.literal('DELETE_FRAME_TAG'),
  tagId: z.string(),
});

const DrawLineSchema = z.object({
  type: z.literal('DRAW_LINE'),
  layerId: z.string(),
  frameIndex: z.number().int().min(0),
  x0: z.number().int(),
  y0: z.number().int(),
  x1: z.number().int(),
  y1: z.number().int(),
  color: z.string().nullable(),
  force: z.boolean().optional(),
});

const DrawEllipseSchema = z.object({
  type: z.literal('DRAW_ELLIPSE'),
  layerId: z.string(),
  frameIndex: z.number().int().min(0),
  x: z.number().int(),
  y: z.number().int(),
  width: z.number().int().min(1),
  height: z.number().int().min(1),
  color: z.string().nullable(),
  filled: z.boolean().optional(),
  force: z.boolean().optional(),
});

const ApplyOutlineSchema = z.object({
  type: z.literal('APPLY_OUTLINE'),
  layerId: z.string(),
  frameIndex: z.number().int().min(0),
  color: z.string(),
  includeDiagonals: z.boolean().optional(),
  allFrames: z.boolean().optional(),
  force: z.boolean().optional(),
});

const ReplaceColorSchema = z.object({
  type: z.literal('REPLACE_COLOR'),
  fromColor: z.string(),
  toColor: z.string().nullable(),
  layerId: z.string().optional(),
  frameIndex: z.number().int().min(0).optional(),
  allLayers: z.boolean().optional(),
  allFrames: z.boolean().optional(),
  force: z.boolean().optional(),
});

const TransformCelSchema = z.object({
  type: z.literal('TRANSFORM_CEL'),
  layerId: z.string(),
  frameIndex: z.number().int().min(0),
  region: z
    .object({
      x: z.number().int(),
      y: z.number().int(),
      width: z.number().int().min(1),
      height: z.number().int().min(1),
    })
    .optional(),
  shiftX: z.number().int().optional(),
  shiftY: z.number().int().optional(),
  flipH: z.boolean().optional(),
  flipV: z.boolean().optional(),
  rotate: z.enum(['cw', 'ccw', '180']).optional(),
  scaleWidth: z.number().int().min(1).max(512).optional(),
  scaleHeight: z.number().int().min(1).max(512).optional(),
  align: z
    .enum(['left', 'centerX', 'right', 'top', 'centerY', 'bottom', 'centerBoth'])
    .optional(),
  allFrames: z.boolean().optional(),
  force: z.boolean().optional(),
});

const CopyCelSchema = z.object({
  type: z.literal('COPY_CEL'),
  fromLayerId: z.string(),
  fromFrameIndex: z.number().int().min(0),
  toLayerId: z.string(),
  toFrameIndex: z.number().int().min(0),
  merge: z.boolean().optional(),
  force: z.boolean().optional(),
});

const UpdateProjectMetaSchema = z.object({
  type: z.literal('UPDATE_PROJECT_META'),
  name: z.string().optional(),
  fps: z.number().int().min(1).max(24).optional(),
});

const SetActiveViewSchema = z.object({
  type: z.literal('SET_ACTIVE_VIEW'),
  layerId: z.string().optional(),
  frameIndex: z.number().int().min(0).optional(),
});

const SetPaletteSchema = z.object({
  type: z.literal('SET_PALETTE'),
  colors: z.array(z.string()),
  mode: z.enum(['replace', 'append']).optional(),
});

const CanvasCommandSchema = z.discriminatedUnion('type', [
  DrawMatrixSchema,
  DrawRectSchema,
  DrawLineSchema,
  DrawEllipseSchema,
  DrawPixelsSchema,
  FillAreaSchema,
  ClearCelSchema,
  ApplyOutlineSchema,
  ReplaceColorSchema,
  TransformCelSchema,
  CopyCelSchema,
  CreateLayerSchema,
  DeleteLayerSchema,
  ReorderLayerSchema,
  UpdateLayerSchema,
  AddFrameSchema,
  DuplicateFrameSchema,
  DeleteFrameSchema,
  UpdateFrameSchema,
  ResizeCanvasSchema,
  CreateFrameTagSchema,
  UpdateFrameTagSchema,
  DeleteFrameTagSchema,
  SetPaletteSchema,
  UpdateProjectMetaSchema,
  SetActiveViewSchema,
]);

function createMcpServer(): McpServer {
  const server = new McpServer({
    name: 'voksa-pixel-mcp',
    version: '0.3.0',
  });

  server.registerTool(
    'get_canvas_state',
    {
      title: 'Get Canvas State',
      description:
        'Reads the live pixel editor canvas dimensions, project name, FPS, active layer/frame, layers, animation frame tags, color palette, and base64 PNG image(s). Optionally pass frameIndex or frameIndices (up to 8) to inspect other frames.',
      inputSchema: {
        frameIndex: z.number().int().min(0).optional(),
        frameIndices: z.array(z.number().int().min(0)).max(8).optional(),
      },
    },
    async ({ frameIndex, frameIndices }) => {
      const reply = await sendBridgeRequest({
        type: 'GET_SNAPSHOT',
        ...(frameIndex !== undefined ? { frameIndex } : {}),
        ...(frameIndices && frameIndices.length > 0 ? { frameIndices } : {}),
      });
      const snapshot = reply.snapshot as CanvasSnapshot;
      const { imageDataUrl, frames, ...meta } = snapshot;
      const content: Array<
        | { type: 'text'; text: string }
        | { type: 'image'; data: string; mimeType: string }
      > = [
        {
          type: 'text',
          text: JSON.stringify(meta, null, 2),
        },
      ];

      if (frames && frames.length > 0) {
        for (const f of frames) {
          const png = f.imageDataUrl.includes(',')
            ? f.imageDataUrl.split(',')[1]
            : f.imageDataUrl;
          content.push({ type: 'text', text: `Frame ${f.frameIndex}:` });
          content.push({ type: 'image', data: png, mimeType: 'image/png' });
        }
      } else {
        const base64Png = imageDataUrl.includes(',')
          ? imageDataUrl.split(',')[1]
          : imageDataUrl;
        content.push({
          type: 'image',
          data: base64Png,
          mimeType: 'image/png',
        });
      }

      return { content };
    }
  );

  server.registerTool(
    'execute_canvas_commands',
    {
      title: 'Execute Canvas Commands',
      description:
        'Executes an ordered batch of up to 26 CanvasCommand types (DRAW_MATRIX, DRAW_RECT, DRAW_LINE, DRAW_ELLIPSE, DRAW_PIXELS, FILL_AREA, CLEAR_CEL, APPLY_OUTLINE, REPLACE_COLOR, TRANSFORM_CEL, COPY_CEL, CREATE_LAYER, DELETE_LAYER, REORDER_LAYER, UPDATE_LAYER, ADD_FRAME, DUPLICATE_FRAME, DELETE_FRAME, UPDATE_FRAME, RESIZE_CANVAS, CREATE_FRAME_TAG, UPDATE_FRAME_TAG, DELETE_FRAME_TAG, SET_PALETTE, UPDATE_PROJECT_META, SET_ACTIVE_VIEW) on the live browser pixel canvas as a single undoable step.',
      inputSchema: {
        summary: z
          .string()
          .optional()
          .describe('Optional short human-readable summary of what this command batch does.'),
        commands: z
          .array(CanvasCommandSchema)
          .min(1)
          .describe('Array of CanvasCommand objects to apply sequentially.'),
      },
    },
    async ({ commands, summary }) => {
      const reply = await sendBridgeRequest({
        type: 'EXECUTE_COMMANDS',
        commands,
        summary,
      });

      const changed = Boolean(reply.changed);
      const snapshot = reply.snapshot as CanvasSnapshot | undefined;
      const responseContent: Array<
        | { type: 'text'; text: string }
        | { type: 'image'; data: string; mimeType: string }
      > = [
        {
          type: 'text',
          text: JSON.stringify(
            {
              ok: true,
              changed,
              executedCount: commands.length,
              activeLayerId: snapshot?.activeLayerId,
              activeFrameIndex: snapshot?.activeFrameIndex,
              totalFrames: snapshot?.totalFrames,
            },
            null,
            2
          ),
        },
      ];

      if (snapshot?.imageDataUrl) {
        const base64Png = snapshot.imageDataUrl.includes(',')
          ? snapshot.imageDataUrl.split(',')[1]
          : snapshot.imageDataUrl;
        responseContent.push({
          type: 'image',
          data: base64Png,
          mimeType: 'image/png',
        });
      }

      return { content: responseContent };
    }
  );

  return server;
}

const app = express();

// Permissive CORS for Gemini Web Developer Mode & browser MCP clients
app.use((req: Request, res: Response, next: NextFunction) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Accept, mcp-session-id, Last-Event-ID, Authorization'
  );
  res.setHeader('Access-Control-Expose-Headers', 'mcp-session-id');

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
});

app.use(express.json({ limit: '8mb' }));

app.get('/health', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    bridgeConnected: getActiveSocket() !== null,
    clients: clients.size,
    wsPort: WS_PORT,
    httpPort: HTTP_PORT,
  });
});

app.all('/mcp', async (req: Request, res: Response) => {
  // Ensure SDK StreamableHTTPServerTransport accepts standard JSON clients seamlessly
  if (req.method === 'POST') {
    const accept = req.headers.accept ?? '';
    if (!accept.includes('application/json') || !accept.includes('text/event-stream')) {
      req.headers.accept = 'application/json, text/event-stream';
    }
  }

  const server = createMcpServer();
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });

  res.on('close', () => {
    void transport.close();
    void server.close();
  });

  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (err) {
    console.error('[MCP HTTP Error]', err);
    if (!res.headersSent) {
      res.status(500).json({
        jsonrpc: '2.0',
        error: {
          code: -32603,
          message: err instanceof Error ? err.message : 'Internal MCP server error',
        },
        id: null,
      });
    }
  }
});

app.listen(HTTP_PORT, () => {
  console.log(`[MCP HTTP] Listening on http://localhost:${HTTP_PORT}/mcp`);
  console.log(`[WS Bridge] Listening on ws://localhost:${WS_PORT}`);
});
