import type { CanvasCommand } from '../types/editor';

export type AIMode = 'gemini' | 'mcp';

export type ThinkingLevel = 'low' | 'medium' | 'high';

export type McpConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'error';

export interface AISettings {
  mode: AIMode;
  apiKey: string;
  modelPreset: string;
  customModelId: string;
  thinkingLevel: ThinkingLevel;
  autoAttachCanvas: boolean;
  mcpWsUrl: string;
  mcpAuthToken: string;
  mcpSessionId: string;
  mcpAutoReconnect: boolean;
}

export interface CanvasSnapshot {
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

export interface CopilotLogEntry {
  id: string;
  timestamp: string;
  source: AIMode;
  prompt: string;
  summary: string;
  commands: CanvasCommand[];
  status: 'success' | 'noop' | 'error' | 'rate_limited';
  errorMessage?: string;
}

export const GEMINI_MODEL_PRESETS = [
  { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen (Recommended - Free/Paid)' },
  { id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash (Fast & Stable - Free/Paid)' },
  { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite (Ultra-Fast / High Quota)' },
  { id: 'gemini-4-neon', label: 'Gemini 4 Neon (Advanced Reasoning - Paid Tier)' },
  { id: 'gemini-4-carbon', label: 'Gemini 4 Carbon (Deepest Reasoning - Paid Tier)' },
];

export function getDefaultMcpWsUrl(): string {
  if (typeof window !== 'undefined' && window.location.protocol === 'https:') {
    return '';
  }
  return 'ws://localhost:8765';
}

export const DEFAULT_AI_SETTINGS: AISettings = {
  mode: 'gemini',
  apiKey: '',
  modelPreset: 'gemini-4-hydrogen',
  customModelId: '',
  thinkingLevel: 'low',
  autoAttachCanvas: true,
  mcpWsUrl: getDefaultMcpWsUrl(),
  mcpAuthToken: '',
  mcpSessionId: 'default',
  mcpAutoReconnect: true,
};

export function resolveEffectiveModel(settings: AISettings): string {
  const custom = settings.customModelId.trim();
  return custom.length > 0 ? custom : settings.modelPreset;
}

export function sanitizeSessionId(raw: string): string {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '');
  return cleaned.slice(0, 64) || 'default';
}

export function buildMcpWebSocketUrl(
  rawUrl: string,
  authToken = '',
  sessionId = 'default'
): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return trimmed;
  }

  if (parsed.protocol === 'https:') {
    parsed.protocol = 'wss:';
  } else if (parsed.protocol === 'http:') {
    parsed.protocol = 'ws:';
  }

  const isLocalDualPort =
    (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') &&
    parsed.port === '8765';

  if (!isLocalDualPort && (parsed.pathname === '/' || parsed.pathname === '' || parsed.pathname === '/mcp')) {
    parsed.pathname = '/ws';
  }

  const token = authToken.trim();
  if (token && !parsed.searchParams.has('token')) {
    parsed.searchParams.set('token', token);
  }

  const safeSession = sanitizeSessionId(sessionId);
  if ((!isLocalDualPort || token) && !parsed.searchParams.has('session')) {
    parsed.searchParams.set('session', safeSession);
  }

  return parsed.toString();
}

export function buildMcpHttpEndpointUrl(
  rawUrl: string,
  authToken = '',
  sessionId = 'default'
): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (
    (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') &&
    parsed.port === '8765'
  ) {
    return null;
  }

  if (parsed.protocol === 'wss:') {
    parsed.protocol = 'https:';
  } else if (parsed.protocol === 'ws:') {
    parsed.protocol = 'http:';
  } else if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return null;
  }

  parsed.pathname = '/mcp';
  parsed.search = '';

  const token = authToken.trim();
  if (token) {
    parsed.searchParams.set('token', token);
  }
  parsed.searchParams.set('session', sanitizeSessionId(sessionId));

  return parsed.toString();
}

export function maskUrlSecrets(rawUrl: string): string {
  return rawUrl.trim().replace(/([?&]token=)[^&]*/gi, '$1****');
}
