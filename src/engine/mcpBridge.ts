import { useAIStore } from '../store/useAIStore';
import { useEditorStore } from '../store/useEditorStore';
import type { CanvasCommand } from '../types/editor';
import { getCanvasSnapshot } from './snapshot';

interface BridgeRequestMessage {
  id: string;
  type: 'GET_SNAPSHOT' | 'EXECUTE_COMMANDS' | 'PING';
  commands?: CanvasCommand[];
  summary?: string;
}

class McpWebSocketBridge {
  private ws: WebSocket | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private manualDisconnect = false;

  connect(urlOverride?: string): void {
    this.manualDisconnect = false;
    this.clearReconnectTimer();

    const aiState = useAIStore.getState();
    const targetUrl = (urlOverride ?? aiState.settings.mcpWsUrl).trim();
    if (!targetUrl) {
      aiState.setMcpStatus('error', 'WebSocket URL is empty');
      return;
    }

    if (this.ws) {
      try {
        this.ws.onclose = null;
        this.ws.close();
      } catch {
        // ignore close errors
      }
      this.ws = null;
    }

    aiState.setMcpStatus('connecting', `Connecting to ${targetUrl}...`);

    try {
      const socket = new WebSocket(targetUrl);
      this.ws = socket;

      socket.onopen = () => {
        useAIStore.getState().setMcpStatus('connected', targetUrl);
        useEditorStore.getState().showToast('MCP Bridge connected');
        // Announce editor identity
        socket.send(
          JSON.stringify({
            type: 'HELLO',
            client: 'pixelforge-studio',
          })
        );
      };

      socket.onmessage = (event) => {
        this.handleMessage(socket, event.data);
      };

      socket.onerror = () => {
        useAIStore.getState().setMcpStatus('error', `WebSocket error (${targetUrl})`);
      };

      socket.onclose = () => {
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
        const snapshot = getCanvasSnapshot();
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
            : `No-op (${commands.length} command(s) changed nothing)`,
          commands,
          status: 'success',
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
