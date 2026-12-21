import { DurableObject } from 'cloudflare:workers';
import {
  DEFAULT_PROTOCOL_VERSION,
  MCP_SERVER_INFO,
  MCP_TOOLS,
  jsonRpcError,
  jsonRpcResult,
  validateCommandsArray,
  type JsonRpcRequest,
} from './mcpProtocol';

export interface Env {
  VOKSA_PIXEL_BRIDGE: DurableObjectNamespace<VoksaPixelBridgeDO>;
  MCP_AUTH_TOKEN?: string;
}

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

interface PendingBridgeCall {
  socket: WebSocket;
  resolve: (value: Record<string, unknown>) => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Accept, mcp-session-id, Last-Event-ID, Authorization',
  'Access-Control-Expose-Headers': 'mcp-session-id',
};

function withCors(response: Response): Response {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(CORS_HEADERS)) {
    headers.set(key, value);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...CORS_HEADERS,
    },
  });
}

function constantTimeEquals(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  const maxLen = Math.max(ab.length, bb.length);
  let diff = ab.length ^ bb.length;
  for (let i = 0; i < maxLen; i++) {
    diff |= (ab[i] ?? 0) ^ (bb[i] ?? 0);
  }
  return diff === 0;
}

function extractRequestToken(request: Request, url: URL): string | null {
  const authHeader = request.headers.get('Authorization');
  if (authHeader) {
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (match?.[1]?.trim()) return match[1].trim();
  }
  const queryToken = url.searchParams.get('token')?.trim();
  return queryToken || null;
}

function sanitizeSessionId(raw: string | null): string {
  const cleaned = (raw ?? 'default').trim().replace(/[^a-zA-Z0-9_-]/g, '');
  return cleaned.slice(0, 64) || 'default';
}

function verifyAuth(request: Request, url: URL, env: Env): Response | null {
  const expected = env.MCP_AUTH_TOKEN?.trim();
  if (!expected) {
    return jsonResponse(
      {
        error:
          'MCP_AUTH_TOKEN secret is not configured on this Worker. Set it via `npx wrangler secret put MCP_AUTH_TOKEN` or in Cloudflare Dashboard -> Settings -> Variables and Secrets.',
      },
      503
    );
  }
  const provided = extractRequestToken(request, url);
  if (!provided || !constantTimeEquals(provided, expected)) {
    return jsonResponse({ error: 'Unauthorized: invalid or missing MCP auth token.' }, 401);
  }
  return null;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    if (url.pathname === '/health') {
      const expected = env.MCP_AUTH_TOKEN?.trim();
      const provided = extractRequestToken(request, url);
      if (expected && provided && constantTimeEquals(provided, expected)) {
        const sessionId = sanitizeSessionId(url.searchParams.get('session'));
        const stub = env.VOKSA_PIXEL_BRIDGE.get(env.VOKSA_PIXEL_BRIDGE.idFromName(sessionId));
        const res = await stub.fetch(new Request('https://do.internal/status', { method: 'GET' }));
        const data = (await res.json()) as Record<string, unknown>;
        return jsonResponse({
          ok: true,
          service: 'voksa-pixel-mcp-worker',
          authConfigured: true,
          sessionId,
          ...data,
        });
      }
      return jsonResponse({
        ok: true,
        service: 'voksa-pixel-mcp-worker',
        authConfigured: Boolean(expected),
      });
    }

    if (url.pathname === '/ws') {
      const authError = verifyAuth(request, url, env);
      if (authError) return authError;

      const upgradeHeader = request.headers.get('Upgrade');
      if (!upgradeHeader || upgradeHeader.toLowerCase() !== 'websocket') {
        return jsonResponse({ error: 'Expected Upgrade: websocket' }, 426);
      }

      const sessionId = sanitizeSessionId(url.searchParams.get('session'));
      const stub = env.VOKSA_PIXEL_BRIDGE.get(env.VOKSA_PIXEL_BRIDGE.idFromName(sessionId));
      return stub.fetch(request);
    }

    if (url.pathname === '/mcp') {
      const authError = verifyAuth(request, url, env);
      if (authError) return authError;

      if (request.method === 'DELETE') {
        return new Response(null, { status: 204, headers: CORS_HEADERS });
      }
      if (request.method !== 'POST') {
        return withCors(
          new Response(JSON.stringify({ error: 'Method Not Allowed. Use POST /mcp.' }), {
            status: 405,
            headers: {
              'Content-Type': 'application/json; charset=utf-8',
              Allow: 'POST, DELETE, OPTIONS',
            },
          })
        );
      }

      const sessionId = sanitizeSessionId(url.searchParams.get('session'));
      const stub = env.VOKSA_PIXEL_BRIDGE.get(env.VOKSA_PIXEL_BRIDGE.idFromName(sessionId));
      const doResponse = await stub.fetch(request);
      return withCors(doResponse);
    }

    return jsonResponse(
      {
        service: 'voksa-pixel-mcp-worker',
        endpoints: ['/health', '/ws?token=...&session=default', '/mcp?token=...&session=default'],
      },
      404
    );
  },
};

export class VoksaPixelBridgeDO extends DurableObject<Env> {
  private pending = new Map<string, PendingBridgeCall>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // Respond to client heartbeat pings without waking the DO from hibernation
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/status') {
      const sockets = this.ctx.getWebSockets();
      return new Response(
        JSON.stringify({
          bridgeConnected: sockets.length > 0,
          clients: sockets.length,
        }),
        { headers: { 'Content-Type': 'application/json; charset=utf-8' } }
      );
    }

    if (url.pathname === '/ws') {
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      this.ctx.acceptWebSocket(server);
      return new Response(null, { status: 101, webSocket: client });
    }

    if (url.pathname === '/mcp' && request.method === 'POST') {
      let body: unknown;
      try {
        body = await request.json();
      } catch {
        return jsonResponse(jsonRpcError(null, -32700, 'Parse error: invalid JSON body.'), 400);
      }

      if (Array.isArray(body)) {
        const responses = [];
        for (const item of body) {
          const res = await this.handleJsonRpc(item as JsonRpcRequest);
          if (res !== null) responses.push(res);
        }
        if (responses.length === 0) {
          return new Response(null, { status: 202, headers: CORS_HEADERS });
        }
        return jsonResponse(responses, 200);
      }

      const single = await this.handleJsonRpc(body as JsonRpcRequest);
      if (single === null) {
        return new Response(null, { status: 202, headers: CORS_HEADERS });
      }
      return jsonResponse(single, 200);
    }

    return jsonResponse({ error: 'Not found' }, 404);
  }

  private async handleJsonRpc(req: JsonRpcRequest): Promise<unknown | null> {
    if (!req || req.jsonrpc !== '2.0' || typeof req.method !== 'string') {
      return jsonRpcError(req?.id ?? null, -32600, 'Invalid Request');
    }

    const isNotification = req.id === undefined;
    const id = req.id ?? null;

    if (req.method === 'notifications/initialized' || req.method.startsWith('notifications/')) {
      return isNotification ? null : jsonRpcResult(id, {});
    }

    if (req.method === 'initialize') {
      const clientVersion =
        typeof req.params?.protocolVersion === 'string'
          ? req.params.protocolVersion
          : DEFAULT_PROTOCOL_VERSION;
      return jsonRpcResult(id, {
        protocolVersion: clientVersion,
        capabilities: {
          tools: { listChanged: false },
        },
        serverInfo: MCP_SERVER_INFO,
      });
    }

    if (req.method === 'ping') {
      return jsonRpcResult(id, {});
    }

    if (req.method === 'tools/list') {
      return jsonRpcResult(id, { tools: MCP_TOOLS });
    }

    if (req.method === 'tools/call') {
      const toolName = typeof req.params?.name === 'string' ? req.params.name : '';
      const args =
        req.params?.arguments && typeof req.params.arguments === 'object'
          ? (req.params.arguments as Record<string, unknown>)
          : {};

      try {
        if (toolName === 'get_canvas_state') {
          const frameIndex =
            typeof args.frameIndex === 'number' && Number.isFinite(args.frameIndex)
              ? Math.trunc(args.frameIndex)
              : undefined;
          const frameIndices = Array.isArray(args.frameIndices)
            ? args.frameIndices
                .filter((n): n is number => typeof n === 'number' && Number.isFinite(n))
                .slice(0, 8)
            : undefined;

          const reply = await this.sendBridgeRequest({
            type: 'GET_SNAPSHOT',
            ...(frameIndex !== undefined ? { frameIndex } : {}),
            ...(frameIndices && frameIndices.length > 0 ? { frameIndices } : {}),
          });
          const snapshot = reply.snapshot as CanvasSnapshot;
          const { imageDataUrl, frames, ...meta } = snapshot;
          const content: Array<
            | { type: 'text'; text: string }
            | { type: 'image'; data: string; mimeType: string }
          > = [{ type: 'text', text: JSON.stringify(meta, null, 2) }];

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
            content.push({ type: 'image', data: base64Png, mimeType: 'image/png' });
          }

          return jsonRpcResult(id, { content });
        }

        if (toolName === 'execute_canvas_commands') {
          const validated = validateCommandsArray(args.commands);
          if (!validated.ok) {
            return jsonRpcResult(id, {
              isError: true,
              content: [{ type: 'text', text: validated.error }],
            });
          }

          const summary = typeof args.summary === 'string' ? args.summary : undefined;
          const reply = await this.sendBridgeRequest({
            type: 'EXECUTE_COMMANDS',
            commands: validated.commands,
            summary,
          });

          const changed = Boolean(reply.changed);
          const snapshot = reply.snapshot as CanvasSnapshot | undefined;
          const content: Array<
            | { type: 'text'; text: string }
            | { type: 'image'; data: string; mimeType: string }
          > = [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  ok: true,
                  changed,
                  executedCount: validated.commands.length,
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
            content.push({ type: 'image', data: base64Png, mimeType: 'image/png' });
          }

          return jsonRpcResult(id, { content });
        }

        return jsonRpcError(id, -32602, `Unknown tool: ${toolName}`);
      } catch (err) {
        return jsonRpcResult(id, {
          isError: true,
          content: [
            {
              type: 'text',
              text: err instanceof Error ? err.message : 'Bridge tool execution failed',
            },
          ],
        });
      }
    }

    return jsonRpcError(id, -32601, `Method not found: ${req.method}`);
  }

  private sendBridgeRequest(
    payload: Record<string, unknown>,
    timeoutMs = 15000
  ): Promise<Record<string, unknown>> {
    const sockets = this.ctx.getWebSockets();
    let socket: WebSocket | undefined;
    for (let i = sockets.length - 1; i >= 0; i--) {
      const candidate = sockets[i];
      if (candidate.readyState === undefined || candidate.readyState === WebSocket.OPEN) {
        socket = candidate;
        break;
      }
    }
    if (!socket) {
      return Promise.reject(
        new Error(
          'No Voksa Pixel browser tab is connected to this session. Open your Voksa Pixel web app -> AI Settings -> MCP Bridge -> Connect.'
        )
      );
    }

    const activeSocket = socket;
    const id = crypto.randomUUID();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error('Timed out waiting for Voksa Pixel browser response.'));
      }, timeoutMs);

      this.pending.set(id, { socket: activeSocket, resolve, reject, timer });

      try {
        activeSocket.send(JSON.stringify({ id, ...payload }));
      } catch (err) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(err instanceof Error ? err : new Error('Failed to send WebSocket message'));
      }
    });
  }

  async webSocketMessage(_ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    if (typeof raw !== 'string') return;
    if (raw === 'ping') {
      return;
    }

    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return;
    }

    if (msg.type === 'HELLO' || msg.type === 'PONG') {
      return;
    }

    const reqId = typeof msg.id === 'string' ? msg.id : null;
    if (!reqId) return;

    const entry = this.pending.get(reqId);
    if (!entry) return;
    this.pending.delete(reqId);
    clearTimeout(entry.timer);

    if (msg.ok === false) {
      entry.reject(new Error(typeof msg.error === 'string' ? msg.error : 'Browser bridge error'));
    } else {
      entry.resolve(msg);
    }
  }

  async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
    try {
      ws.close(code, reason);
    } catch {
      // already closed
    }

    for (const [reqId, entry] of this.pending.entries()) {
      if (entry.socket === ws) {
        clearTimeout(entry.timer);
        entry.reject(new Error('Voksa Pixel browser tab disconnected.'));
        this.pending.delete(reqId);
      }
    }
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    await this.webSocketClose(ws, 1011, 'WebSocket error');
  }
}
