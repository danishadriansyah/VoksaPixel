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
}

export interface CopilotLogEntry {
  id: string;
  timestamp: string;
  source: AIMode;
  prompt: string;
  summary: string;
  commands: CanvasCommand[];
  status: 'success' | 'error' | 'rate_limited';
  errorMessage?: string;
}

export const GEMINI_MODEL_PRESETS = [
  { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen (Recommended - Free/Paid)' },
  { id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash (Fast & Stable - Free/Paid)' },
  { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite (Ultra-Fast / High Quota)' },
  { id: 'gemini-4-neon', label: 'Gemini 4 Neon (Advanced Reasoning - Paid Tier)' },
  { id: 'gemini-4-carbon', label: 'Gemini 4 Carbon (Deepest Reasoning - Paid Tier)' },
];

export const DEFAULT_AI_SETTINGS: AISettings = {
  mode: 'gemini',
  apiKey: '',
  modelPreset: 'gemini-4-hydrogen',
  customModelId: '',
  thinkingLevel: 'low',
  autoAttachCanvas: true,
  mcpWsUrl: 'ws://localhost:8765',
  mcpAutoReconnect: true,
};

export function resolveEffectiveModel(settings: AISettings): string {
  const custom = settings.customModelId.trim();
  return custom.length > 0 ? custom : settings.modelPreset;
}
