import { create } from 'zustand';
import {
  DEFAULT_AI_SETTINGS,
  GEMINI_MODEL_PRESETS,
  type AIMode,
  type AISettings,
  type CopilotLogEntry,
  type McpConnectionStatus,
  type ThinkingLevel,
} from '../types/ai';

const AI_SETTINGS_KEY = 'pixelforge_ai_settings_v1';

function loadAISettings(): AISettings {
  try {
    if (typeof window === 'undefined') return DEFAULT_AI_SETTINGS;
    const raw = window.localStorage.getItem(AI_SETTINGS_KEY);
    if (!raw) return DEFAULT_AI_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AISettings>;
    const validPreset =
      typeof parsed.modelPreset === 'string' &&
      GEMINI_MODEL_PRESETS.some((p) => p.id === parsed.modelPreset)
        ? parsed.modelPreset
        : DEFAULT_AI_SETTINGS.modelPreset;
    const validThinking: ThinkingLevel =
      parsed.thinkingLevel === 'low' ||
      parsed.thinkingLevel === 'medium' ||
      parsed.thinkingLevel === 'high'
        ? parsed.thinkingLevel
        : DEFAULT_AI_SETTINGS.thinkingLevel;

    return {
      mode: parsed.mode === 'mcp' ? 'mcp' : 'gemini',
      apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey : '',
      modelPreset: validPreset,
      customModelId: typeof parsed.customModelId === 'string' ? parsed.customModelId : '',
      thinkingLevel: validThinking,
      autoAttachCanvas:
        typeof parsed.autoAttachCanvas === 'boolean' ? parsed.autoAttachCanvas : true,
      mcpWsUrl:
        typeof parsed.mcpWsUrl === 'string' && parsed.mcpWsUrl
          ? parsed.mcpWsUrl
          : DEFAULT_AI_SETTINGS.mcpWsUrl,
      mcpAuthToken: typeof parsed.mcpAuthToken === 'string' ? parsed.mcpAuthToken : '',
      mcpSessionId:
        typeof parsed.mcpSessionId === 'string' && parsed.mcpSessionId.trim()
          ? parsed.mcpSessionId.trim()
          : DEFAULT_AI_SETTINGS.mcpSessionId,
      mcpAutoReconnect:
        typeof parsed.mcpAutoReconnect === 'boolean' ? parsed.mcpAutoReconnect : true,
    };
  } catch {
    return DEFAULT_AI_SETTINGS;
  }
}

function saveAISettings(settings: AISettings): void {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(AI_SETTINGS_KEY, JSON.stringify(settings));
    }
  } catch {
    // Ignore storage quota errors
  }
}

interface AIStoreState {
  settings: AISettings;
  showAISettingsModal: boolean;
  copilotOpen: boolean;
  isGenerating: boolean;
  rateLimitSeconds: number;
  mcpStatus: McpConnectionStatus;
  mcpStatusDetail: string | null;
  logs: CopilotLogEntry[];

  updateSettings: (patch: Partial<AISettings>) => void;
  setMode: (mode: AIMode) => void;
  setShowAISettingsModal: (open: boolean) => void;
  setCopilotOpen: (open: boolean) => void;
  toggleCopilotOpen: () => void;
  setIsGenerating: (loading: boolean) => void;
  setRateLimitSeconds: (seconds: number) => void;
  setMcpStatus: (status: McpConnectionStatus, detail?: string | null) => void;
  addLog: (entry: CopilotLogEntry) => void;
  clearLogs: () => void;
}

export const useAIStore = create<AIStoreState>((set) => ({
  settings: loadAISettings(),
  showAISettingsModal: false,
  copilotOpen: true,
  isGenerating: false,
  rateLimitSeconds: 0,
  mcpStatus: 'disconnected',
  mcpStatusDetail: null,
  logs: [],

  updateSettings: (patch) =>
    set((s) => {
      const next = { ...s.settings, ...patch };
      saveAISettings(next);
      return { settings: next };
    }),

  setMode: (mode) =>
    set((s) => {
      const next = { ...s.settings, mode };
      saveAISettings(next);
      return { settings: next };
    }),

  setShowAISettingsModal: (open) => set({ showAISettingsModal: open }),
  setCopilotOpen: (open) => set({ copilotOpen: open }),
  toggleCopilotOpen: () => set((s) => ({ copilotOpen: !s.copilotOpen })),
  setIsGenerating: (loading) => set({ isGenerating: loading }),
  setRateLimitSeconds: (seconds) =>
    set({ rateLimitSeconds: Math.max(0, Math.ceil(seconds)) }),
  setMcpStatus: (status, detail = null) =>
    set({ mcpStatus: status, mcpStatusDetail: detail }),
  addLog: (entry) =>
    set((s) => ({
      logs: [entry, ...s.logs].slice(0, 30),
    })),
  clearLogs: () => set({ logs: [] }),
}));
