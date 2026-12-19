import { useAIStore } from '../store/useAIStore';
import { useEditorStore } from '../store/useEditorStore';
import { buildMcpWebSocketUrl, maskUrlSecrets } from '../types/ai';
import type { CanvasCommand } from '../types/editor';
import { getCanvasSnapshot } from './snapshot';

interface BridgeRequestMessage {
  id: string;
  type: 'GET_SNAPSHOT' | 'EXECUTE_COMMANDS' | 'PING';
  commands?: CanvasCommand[];
  summary?: string;
  frameIndex?: number;
  frameIndices?: number[];
}

class McpWebSocketBridge {
  private ws: WebSocket | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private manualDisconnect = false;

  connect(urlOverride?: string): void {
    this.manualDisconnect = false;
    this.clearReconnectTimer();
    this.clearHeartbeatTimer();

    const aiState = useAIStore.getState();
    const rawUrl = (urlOverride ?? aiState.settings.mcpWsUrl).trim();
    if (!rawUrl) {
      aiState.setMcpStatus('error', 'WebSocket URL is empty');
      return;
    }

    const targetUrl = buildMcpWebSocketUrl(
      rawUrl,
      aiState.settings.mcpAuthToken,
      aiState.settings.mcpSessionId
    );
    const safeDisplayUrl = maskUrlSecrets(targetUrl);

    if (this.ws) {
      try {
        this.ws.onclose = null;
        this.ws.close();
      } catch {
        // ignore close errors
      }
      this.ws = null;
    }

    aiState.setMcpStatus('connecting', `Connecting to ${safeDisplayUrl}...`);

    try {
      const socket = new WebSocket(targetUrl);
      this.ws = socket;

      socket.onopen = () => {
        useAIStore.getState().setMcpStatus('connected', safeDisplayUrl);
        useEditorStore.getState().showToast('MCP Bridge connected');
        // Announce editor identity
        socket.send(
          JSON.stringify({
            type: 'HELLO',
            client: 'voksa-pixel',
            sessionId: useAIStore.getState().settings.mcpSessionId,
          })
        );
        this.startHeartbeat(socket);
      };

      socket.onmessage = (event) => {
        this.handleMessage(socket, event.data);
      };

      socket.onerror = () => {
        useAIStore.getState().setMcpStatus('error', `WebSocket error (${safeDisplayUrl})`);
      };

      socket.onclose = () => {
        this.clearHeartbeatTimer();
        this.ws = null;
        const st = useAIStore.getState();
        if (this.manualDisconnect) {
          st.setMcpStatus('disconnected', null);
          return;
        }
        st.setMcpStatus('disconnected', 'Bridge disconnected');
        if (st.settings.mode === 'mcp' && st.settings.mcpAutoReconnect) {
          this.scheduleReconnect();
        }
      };
    } catch (err) {
      useAIStore
        .getState()
        .setMcpStatus('error', err instanceof Error ? err.message : 'Failed to connect');
    }
  }

  disconnect(): void {
    this.manualDisconnect = true;
    this.clearReconnectTimer();
    this.clearHeartbeatTimer();
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    useAIStore.getState().setMcpStatus('disconnected', null);
  }

  private startHeartbeat(socket: WebSocket): void {
    this.clearHeartbeatTimer();
    this.heartbeatTimer = setInterval(() => {
      if (socket.readyState === WebSocket.OPEN) {
        try {
          socket.send('ping');
        } catch {
          // ignore transient send errors
        }
      }
    }, 30000);
  }

  private clearHeartbeatTimer(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private scheduleReconnect(): void {
    this.clearReconnectTimer();
    this.reconnectTimer = setTimeout(() => {
      const st = useAIStore.getState();
      if (!this.manualDisconnect && st.settings.mode === 'mcp' && st.settings.mcpAutoReconnect) {
        this.connect();
      }
    }, 2500);
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private handleMessage(socket: WebSocket, raw: unknown): void {
    if (typeof raw !== 'string') return;
    if (raw === 'pong') return;
    let msg: BridgeRequestMessage;
    try {
      msg = JSON.parse(raw) as BridgeRequestMessage;
    } catch {
      return;
    }

    if (msg.type === 'PING') {
      socket.send(JSON.stringify({ id: msg.id, type: 'PONG', ok: true }));
      return;
    }

    if (msg.type === 'GET_SNAPSHOT') {
      try {
        const snapshot = getCanvasSnapshot({
          frameIndex: msg.frameIndex,
          frameIndices: msg.frameIndices,
        });
        socket.send(
          JSON.stringify({
            id: msg.id,
            ok: true,
            snapshot,
          })
        );
      } catch (err) {
        socket.send(
          JSON.stringify({
            id: msg.id,
            ok: false,
            error: err instanceof Error ? err.message : 'Snapshot failed',
          })
        );
      }
      return;
    }

    if (msg.type === 'EXECUTE_COMMANDS') {
      const commands = Array.isArray(msg.commands) ? msg.commands : [];
      try {
        const changed = useEditorStore.getState().executeCommands(commands);
        const snapshot = getCanvasSnapshot();

        useAIStore.getState().addLog({
          id: `mcp_${Date.now()}`,
          timestamp: new Date().toLocaleTimeString(),
          source: 'mcp',
          prompt: msg.summary || 'External MCP tool call',
          summary: changed
            ? `Executed ${commands.length} command(s) via MCP`
            : `No-op (${commands.length} command(s) changed nothing — check layer lock/bounds)`,
          commands,
          status: changed ? 'success' : 'noop',
        });

        socket.send(
          JSON.stringify({
            id: msg.id,
            ok: true,
            changed,
            snapshot,
          })
        );
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : 'Execution failed';
        useAIStore.getState().addLog({
          id: `mcp_err_${Date.now()}`,
          timestamp: new Date().toLocaleTimeString(),
          source: 'mcp',
          prompt: 'External MCP tool call',
          summary: 'MCP command execution failed',
          commands,
          status: 'error',
          errorMessage: errMsg,
        });
        socket.send(
          JSON.stringify({
            id: msg.id,
            ok: false,
            error: errMsg,
          })
        );
      }
    }
  }
}

export const mcpBridge = new McpWebSocketBridge();
