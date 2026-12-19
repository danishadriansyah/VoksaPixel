import React, { useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  Cpu,
  ExternalLink,
  Eye,
  EyeOff,
  Plug,
  Settings,
  Unplug,
  X,
  XCircle,
} from 'lucide-react';
import { testGeminiConnection } from '../engine/geminiClient';
import { mcpBridge } from '../engine/mcpBridge';
import { useAIStore } from '../store/useAIStore';
import {
  buildMcpHttpEndpointUrl,
  GEMINI_MODEL_PRESETS,
  maskUrlSecrets,
  resolveEffectiveModel,
  type ThinkingLevel,
} from '../types/ai';

type SettingsTab = 'gemini' | 'mcp' | 'guide';

const CF_DEPLOY_CMD = 'cd cf-worker && npm install && npx wrangler login && npm run deploy';
const CF_SECRET_CMD = 'cd cf-worker && npx wrangler secret put MCP_AUTH_TOKEN';
const MCP_START_CMD = 'cd mcp-server && npm install && npm run start';

const TAG_REFERENCE_ROWS = [
  { tag: 'idle', mode: 'Platformer / Top-Down', behavior: 'Default stationary loop (fallback if directional idle missing)' },
  { tag: 'walk', mode: 'Platformer / Top-Down', behavior: 'Ground movement loop (auto-flips left/right; fallback for Top-Down)' },
  { tag: 'jump', mode: 'Platformer', behavior: 'Plays while airborne; falls back to idle if omitted' },
  { tag: 'attack', mode: 'Both (Action Trigger)', behavior: 'Default one-shot tag triggered by J or clicking the stage' },
  { tag: 'walk_up', mode: 'Top-Down (8-Dir)', behavior: 'Moving upward (W / ArrowUp); falls back to walk' },
  { tag: 'walk_down', mode: 'Top-Down (8-Dir)', behavior: 'Moving downward (S / ArrowDown); falls back to walk' },
  { tag: 'walk_side', mode: 'Top-Down (8-Dir)', behavior: 'Moving left/right (auto-flips for left); falls back to walk' },
];

export const AISettingsModal: React.FC = () => {
  const showModal = useAIStore((s) => s.showAISettingsModal);
  if (!showModal) return null;
  return <AISettingsDialog />;
};

const AISettingsDialog: React.FC = () => {
  const setShowModal = useAIStore((s) => s.setShowAISettingsModal);
  const settings = useAIStore((s) => s.settings);
  const updateSettings = useAIStore((s) => s.updateSettings);
  const setMode = useAIStore((s) => s.setMode);
  const mcpStatus = useAIStore((s) => s.mcpStatus);
  const mcpStatusDetail = useAIStore((s) => s.mcpStatusDetail);

  const [activeTab, setActiveTab] = useState<SettingsTab>(settings.mode);
  const [showKey, setShowKey] = useState(false);
  const [showMcpToken, setShowMcpToken] = useState(false);
  const [testingKey, setTestingKey] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const effectiveModel = resolveEffectiveModel(settings);
  const geminiMcpUrl = buildMcpHttpEndpointUrl(
    settings.mcpWsUrl,
    settings.mcpAuthToken,
    settings.mcpSessionId
  );

  const handleTestConnection = async () => {
    setTestingKey(true);
    setTestResult(null);
    const res = await testGeminiConnection(settings.apiKey, effectiveModel);
    setTestResult(res);
    setTestingKey(false);
  };

  const copyCommand = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1500);
    } catch {
      // Clipboard blocked
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ai-settings-title"
    >
      <div className="w-full max-w-2xl rounded-lg border border-[#3f4149] bg-[#1a1b20] overflow-hidden flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#2f3035] bg-[#1e1f24] px-4 py-3">
          <div className="flex items-center gap-2">
            <Settings size={16} className="text-[#ffb692]" />
            <h2 id="ai-settings-title" className="text-sm font-semibold text-white">
              AI Copilot Settings
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setShowModal(false)}
            aria-label="Close AI Settings"
            className="rounded p-1 text-[#b4b3bc] hover:bg-[#34343a] hover:text-white transition-colors"
          >
            <X size={15} />
          </button>
        </div>

        {/* Mode & Guide Tabs */}
        <div className="border-b border-[#2f3035] bg-[#1e1f24] px-4 py-2.5">
          <div className="grid grid-cols-3 gap-1.5 rounded border border-[#2f3035] bg-[#0d0e13] p-1">
            <button
              type="button"
              onClick={() => {
                setMode('gemini');
                setActiveTab('gemini');
              }}
              className={`flex items-center justify-center gap-1.5 rounded-sm py-1.5 px-2 text-xs font-medium transition-colors ${
                activeTab === 'gemini'
                  ? 'bg-[#e07a42] text-[#1a0a00] font-semibold shadow-xs'
                  : 'text-[#b4b3bc] hover:text-white'
              }`}
            >
              <Cpu size={13} />
              <span>In-App Gemini API</span>
              {settings.mode === 'gemini' && activeTab !== 'gemini' && (
                <span className="w-1.5 h-1.5 rounded-full bg-[#4ade80]" title="Active mode" />
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setMode('mcp');
                setActiveTab('mcp');
              }}
              className={`flex items-center justify-center gap-1.5 rounded-sm py-1.5 px-2 text-xs font-medium transition-colors ${
                activeTab === 'mcp'
                  ? 'bg-[#e07a42] text-[#1a0a00] font-semibold shadow-xs'
                  : 'text-[#b4b3bc] hover:text-white'
              }`}
            >
              <Plug size={13} />
              <span>MCP Bridge (Gemini Web)</span>
              {settings.mode === 'mcp' && activeTab !== 'mcp' && (
                <span className="w-1.5 h-1.5 rounded-full bg-[#4ade80]" title="Active mode" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('guide')}
              className={`flex items-center justify-center gap-1.5 rounded-sm py-1.5 px-2 text-xs font-medium transition-colors ${
                activeTab === 'guide'
                  ? 'bg-[#e07a42] text-[#1a0a00] font-semibold shadow-xs'
                  : 'text-[#b4b3bc] hover:text-white'
              }`}
            >
              <BookOpen size={13} />
              <span>Setup Guide & Tips</span>
            </button>
          </div>
        </div>

        {/* Tab Body */}
        <div className="p-4 flex flex-col gap-4 text-xs overflow-y-auto max-h-[72vh]">
          {activeTab === 'gemini' && (
            <>
              {/* API Key */}
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="gemini-api-key" className="font-medium text-[#e3e2e8]">
                    Gemini API Key
                  </label>
                  <a
                    href="https://aistudio.google.com/apikey"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1 text-[11px] text-[#ffb692] hover:underline"
                  >
                    <span>Get free key from Google AI Studio</span>
                    <ExternalLink size={11} />
                  </a>
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    id="gemini-api-key"
                    type={showKey ? 'text' : 'password'}
                    value={settings.apiKey}
                    onChange={(e) => {
                      updateSettings({ apiKey: e.target.value });
                      setTestResult(null);
                    }}
                    placeholder="AIzaSy..."
                    autoComplete="off"
                    className="flex-1 rounded border border-[#2f3035] bg-[#0d0e13] px-3 py-1.5 font-mono text-xs text-white focus:border-[#e07a42] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey((v) => !v)}
                    title={showKey ? 'Hide API Key' : 'Show API Key'}
                    className="rounded border border-[#2f3035] bg-[#292a2f] p-1.5 text-[#b4b3bc] hover:text-white"
                  >
                    {showKey ? <EyeOff size={14} /> : <Eye size={14} />}
                  </button>
                </div>
              </div>

              {/* Model Preset + Custom Override */}
              <div className="flex flex-col gap-2 rounded border border-[#2f3035] bg-[#0d0e13] p-3">
                <div className="flex flex-col gap-1">
                  <label htmlFor="gemini-model-preset" className="font-medium text-[#e3e2e8]">
                    Model Preset
                  </label>
                  <select
                    id="gemini-model-preset"
                    value={settings.modelPreset}
                    onChange={(e) => {
                      updateSettings({ modelPreset: e.target.value });
                      setTestResult(null);
                    }}
                    className="rounded border border-[#2f3035] bg-[#0d0e13] px-2.5 py-1.5 text-xs text-white focus:border-[#e07a42] focus:outline-none"
                  >
                    {GEMINI_MODEL_PRESETS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-col gap-1">
                  <label htmlFor="gemini-custom-model" className="font-medium text-[#e3e2e8]">
                    Custom Model ID (Optional Override)
                  </label>
                  <input
                    id="gemini-custom-model"
                    type="text"
                    value={settings.customModelId}
                    onChange={(e) => {
                      updateSettings({ customModelId: e.target.value });
                      setTestResult(null);
                    }}
                    placeholder="e.g., gemini-3.6-flash"
                    className="rounded border border-[#2f3035] bg-[#0d0e13] px-2.5 py-1.5 font-mono text-xs text-white focus:border-[#e07a42] focus:outline-none"
                  />
                  <span className="text-[10px] font-mono text-[#76767d]">
                    Effective model: <span className="text-[#ffb692]">{effectiveModel}</span>
                  </span>
                </div>

                <div className="flex items-center justify-between gap-3 pt-1 border-t border-[#2f3035]">
                  <div>
                    <label htmlFor="gemini-thinking-level" className="font-medium text-[#e3e2e8]">
                      Thinking Level
                    </label>
                    <div className="text-[10px] text-[#76767d]">
                      Sent via <span className="font-mono">thinkingConfig.thinkingLevel</span>
                    </div>
                  </div>
                  <select
                    id="gemini-thinking-level"
                    value={settings.thinkingLevel}
                    onChange={(e) =>
                      updateSettings({ thinkingLevel: e.target.value as ThinkingLevel })
                    }
                    className="rounded border border-[#2f3035] bg-[#0d0e13] px-2.5 py-1 text-xs font-mono text-white focus:border-[#e07a42] focus:outline-none"
                  >
                    <option value="low">low (Fastest)</option>
                    <option value="medium">medium (Balanced)</option>
                    <option value="high">high (Deepest)</option>
                  </select>
                </div>
              </div>

              {/* Auto-Attach Canvas Preview */}
              <label className="flex items-center justify-between rounded border border-[#2f3035] bg-[#0d0e13] px-3 py-2.5 cursor-pointer">
                <div>
                  <div className="font-medium text-[#e3e2e8]">Auto-Attach Canvas Preview</div>
                  <div className="text-[10px] text-[#76767d]">
                    Sends active frame PNG snapshot alongside text prompts
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.autoAttachCanvas}
                  onChange={(e) =>
                    updateSettings({ autoAttachCanvas: e.target.checked })
                  }
                  className="h-4 w-4 accent-[#e07a42]"
                />
              </label>

              {/* Test Connection */}
              <div className="flex items-center justify-between gap-3 pt-1">
                <button
                  type="button"
                  disabled={testingKey}
                  onClick={handleTestConnection}
                  className="rounded border border-[#e07a42]/60 bg-[#3d2d25] px-3 py-1.5 text-xs font-medium text-[#ffb692] hover:bg-[#4c372d] disabled:opacity-50 transition-colors"
                >
                  {testingKey ? 'Testing...' : 'Test Connection'}
                </button>

                {testResult && (
                  <div
                    className={`flex items-center gap-1.5 rounded border px-2.5 py-1 text-[11px] truncate ${
                      testResult.ok
                        ? 'border-[#20c997]/40 bg-[#142620] text-[#4ade80]'
                        : 'border-[#ff6b6b]/40 bg-[#2a171b] text-[#ffa8a8]'
                    }`}
                  >
                    {testResult.ok ? <CheckCircle2 size={13} /> : <XCircle size={13} />}
                    <span className="truncate">{testResult.message}</span>
                  </div>
                )}
              </div>
            </>
          )}

          {activeTab === 'mcp' && (
            <>
              {/* WebSocket Bridge URL */}
              <div className="flex flex-col gap-1.5">
                <label htmlFor="mcp-ws-url" className="font-medium text-[#e3e2e8]">
                  Cloud Worker / WebSocket Bridge URL
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="mcp-ws-url"
                    type="text"
                    value={settings.mcpWsUrl}
                    onChange={(e) => updateSettings({ mcpWsUrl: e.target.value })}
                    placeholder="wss://pixelforge-mcp-bridge.<you>.workers.dev/ws"
                    className="flex-1 rounded border border-[#2f3035] bg-[#0d0e13] px-3 py-1.5 font-mono text-xs text-white focus:border-[#e07a42] focus:outline-none"
                  />

                  {mcpStatus === 'connected' || mcpStatus === 'connecting' ? (
                    <button
                      type="button"
                      onClick={() => mcpBridge.disconnect()}
                      className="flex items-center gap-1.5 rounded border border-[#e03131]/50 bg-[#3a2329] px-3 py-1.5 text-xs font-medium text-[#ffa8a8] hover:bg-[#4c2b33]"
                    >
                      <Unplug size={13} />
                      <span>Disconnect</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => mcpBridge.connect(settings.mcpWsUrl)}
                      className="flex items-center gap-1.5 rounded bg-[#e07a42] px-3 py-1.5 text-xs font-semibold text-[#1a0a00] hover:bg-[#ffb692]"
                    >
                      <Plug size={13} />
                      <span>Connect</span>
                    </button>
                  )}
                </div>
                <span className="text-[10px] text-[#76767d]">
                  Paste your Cloudflare Worker URL (<span className="font-mono">https://...workers.dev</span> auto-converts to <span className="font-mono">wss://.../ws</span>) or local <span className="font-mono">ws://localhost:8765</span>.
                </span>
              </div>

              {/* Auth Token + Session ID (Stored only in localStorage) */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 rounded border border-[#2f3035] bg-[#0d0e13] p-3">
                <div className="sm:col-span-2 flex flex-col gap-1">
                  <label htmlFor="mcp-auth-token" className="font-medium text-[#e3e2e8]">
                    Bridge Secret Token (<span className="font-mono text-[#ffb692]">MCP_AUTH_TOKEN</span>)
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      id="mcp-auth-token"
                      type={showMcpToken ? 'text' : 'password'}
                      value={settings.mcpAuthToken}
                      onChange={(e) => updateSettings({ mcpAuthToken: e.target.value })}
                      placeholder="Required for Cloudflare Worker cloud bridge"
                      autoComplete="off"
                      className="flex-1 rounded border border-[#2f3035] bg-[#0d0e13] px-2.5 py-1.5 font-mono text-xs text-white focus:border-[#e07a42] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowMcpToken((v) => !v)}
                      title={showMcpToken ? 'Hide Token' : 'Show Token'}
                      aria-label={showMcpToken ? 'Hide Bridge Secret Token' : 'Show Bridge Secret Token'}
                      className="rounded border border-[#2f3035] bg-[#292a2f] p-1.5 text-[#b4b3bc] hover:text-white"
                    >
                      {showMcpToken ? <EyeOff size={14} /> : <Eye size={14} />}
                    </button>
                  </div>
                </div>

                <div className="flex flex-col gap-1">
                  <label htmlFor="mcp-session-id" className="font-medium text-[#e3e2e8]">
                    Session ID
                  </label>
                  <input
                    id="mcp-session-id"
                    type="text"
                    value={settings.mcpSessionId}
                    onChange={(e) => updateSettings({ mcpSessionId: e.target.value })}
                    placeholder="default"
                    className="rounded border border-[#2f3035] bg-[#0d0e13] px-2.5 py-1.5 font-mono text-xs text-white focus:border-[#e07a42] focus:outline-none"
                  />
                </div>

                {geminiMcpUrl && (
                  <div className="sm:col-span-3 flex flex-col gap-1 pt-2 border-t border-[#2f3035]">
                    <span className="text-[10px] text-[#b4b3bc]">
                      Ready-to-paste <strong>Gemini Web MCP Endpoint URL</strong> (paste into Gemini Web → Choose an app → + Create new):
                    </span>
                    <div className="flex items-center justify-between gap-2 rounded border border-[#272b3a] bg-[#0d0e13] px-2.5 py-1.5 font-mono text-[11px] text-[#4ade80]">
                      <span className="truncate">{maskUrlSecrets(geminiMcpUrl)}</span>
                      <button
                        type="button"
                        onClick={() => copyCommand('gemini-mcp-url', geminiMcpUrl)}
                        title="Copy full Gemini Web MCP URL (includes token)"
                        className="shrink-0 flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] text-[#e3e2e8] bg-[#212534] hover:bg-[#2c3144]"
                      >
                        {copiedId === 'gemini-mcp-url' ? (
                          <>
                            <Check size={11} className="text-[#4ade80]" />
                            <span className="text-[#4ade80]">Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy size={11} />
                            <span>Copy URL</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Status & Auto-Reconnect */}
              <div className="flex items-center justify-between rounded border border-[#2f3035] bg-[#0d0e13] px-3 py-2.5">
                <div className="flex items-center gap-2">
                  <span
                    className={`w-2.5 h-2.5 rounded-full ${
                      mcpStatus === 'connected'
                        ? 'bg-[#4ade80]'
                        : mcpStatus === 'connecting'
                        ? 'bg-[#fcc419] animate-pulse'
                        : mcpStatus === 'error'
                        ? 'bg-[#ff6b6b]'
                        : 'bg-[#5c637a]'
                    }`}
                  />
                  <div>
                    <div className="font-medium text-white capitalize">{mcpStatus}</div>
                    {mcpStatusDetail && (
                      <div className="text-[10px] text-[#76767d] truncate max-w-80">
                        {mcpStatusDetail}
                      </div>
                    )}
                  </div>
                </div>

                <label className="flex items-center gap-2 text-[#e3e2e8] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.mcpAutoReconnect}
                    onChange={(e) =>
                      updateSettings({ mcpAutoReconnect: e.target.checked })
                    }
                    className="accent-[#e07a42]"
                  />
                  <span>Auto-Reconnect</span>
                </label>
              </div>

              {/* Quick Copy Command Box */}
              <div className="flex flex-col gap-2 rounded border border-[#2f3035] bg-[#0d0e13] p-3">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#b4b3bc]">
                  Cloudflare Workers One-Time Deploy ($0 Free Plan)
                </span>

                <div className="flex flex-col gap-1">
                  <span className="text-[10px] text-[#76767d]">
                    1. Deploy your private MCP Bridge Worker (Durable Objects SQLite):
                  </span>
                  <div className="flex items-center justify-between gap-2 rounded border border-[#272b3a] bg-[#0d0e13] px-2.5 py-1.5 font-mono text-[11px] text-[#ffb692]">
                    <span className="truncate">{CF_DEPLOY_CMD}</span>
                    <button
                      type="button"
                      onClick={() => copyCommand('cf-deploy', CF_DEPLOY_CMD)}
                      className="shrink-0 rounded p-1 text-[#b4b3bc] hover:bg-[#232736] hover:text-white"
                    >
                      {copiedId === 'cf-deploy' ? <Check size={12} className="text-[#4ade80]" /> : <Copy size={12} />}
                    </button>
                  </div>
                </div>

                <div className="flex flex-col gap-1">
                  <span className="text-[10px] text-[#76767d]">
                    2. Set your private secret token on Cloudflare (never pushed to Git):
                  </span>
                  <div className="flex items-center justify-between gap-2 rounded border border-[#272b3a] bg-[#0d0e13] px-2.5 py-1.5 font-mono text-[11px] text-[#4ade80]">
                    <span className="truncate">{CF_SECRET_CMD}</span>
                    <button
                      type="button"
                      onClick={() => copyCommand('cf-secret', CF_SECRET_CMD)}
                      className="shrink-0 rounded p-1 text-[#b4b3bc] hover:bg-[#232736] hover:text-white"
                    >
                      {copiedId === 'cf-secret' ? <Check size={12} className="text-[#4ade80]" /> : <Copy size={12} />}
                    </button>
                  </div>
                </div>
              </div>
            </>
          )}

          {activeTab === 'guide' && (
            <div className="flex flex-col gap-4">
              {/* 1. In-App Gemini API Setup */}
              <section className="rounded border border-[#2f3035] bg-[#0d0e13] p-3 flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-white">
                    1. In-App Gemini API Setup (Free Tier)
                  </h3>
                  <a
                    href="https://aistudio.google.com/apikey"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1 text-[11px] text-[#ffb692] hover:underline"
                  >
                    <span>aistudio.google.com</span>
                    <ExternalLink size={11} />
                  </a>
                </div>
                <ol className="list-decimal list-inside space-y-1 text-[11px] text-[#b8bfd6] leading-relaxed">
                  <li>
                    Visit <span className="font-mono text-[#e3e2e8]">aistudio.google.com</span>, sign in with Google, and click <strong>Create API key</strong> (no billing account required for the free tier).
                  </li>
                  <li>
                    Copy the key (<span className="font-mono text-[#ffb692]">AIzaSy...</span>), paste it in the <strong>In-App Gemini API</strong> tab, and click <strong>Test Connection</strong>.
                  </li>
                  <li>
                    <strong>Rate-limit tips:</strong> Start with <span className="font-mono text-white">16×16</span> or <span className="font-mono text-white">32×32</span> canvases for crisp sprites and compact JSON. Turn <strong>Auto-Attach Canvas Preview</strong> OFF when prompting on a blank canvas to avoid sending empty PNG payloads.
                  </li>
                </ol>
              </section>

              {/* 2. Cloud MCP Bridge Setup */}
              <section className="rounded border border-[#2f3035] bg-[#0d0e13] p-3 flex flex-col gap-2">
                <h3 className="text-xs font-semibold text-white">
                  2. Cloud MCP Bridge Setup (Cloudflare Workers — Zero Local Terminal)
                </h3>
                <ol className="list-decimal list-inside space-y-1.5 text-[11px] text-[#b8bfd6] leading-relaxed">
                  <li>
                    Deploy your own private Worker from <span className="font-mono text-white">cf-worker/</span> (free plan, no credit card, 0s cold start):
                    <div className="mt-1 flex items-center justify-between gap-2 rounded border border-[#272b3a] bg-[#0d0e13] px-2.5 py-1 font-mono text-[10px] text-[#ffb692]">
                      <span className="truncate">{CF_DEPLOY_CMD}</span>
                      <button
                        type="button"
                        onClick={() => copyCommand('guide-cf', CF_DEPLOY_CMD)}
                        className="shrink-0 rounded p-0.5 text-[#b4b3bc] hover:text-white"
                      >
                        {copiedId === 'guide-cf' ? <Check size={11} className="text-[#4ade80]" /> : <Copy size={11} />}
                      </button>
                    </div>
                  </li>
                  <li>
                    Store your private secret token on Cloudflare (never committed to Git):
                    <div className="mt-1 flex items-center justify-between gap-2 rounded border border-[#272b3a] bg-[#0d0e13] px-2.5 py-1 font-mono text-[10px] text-[#4ade80]">
                      <span className="truncate">{CF_SECRET_CMD}</span>
                      <button
                        type="button"
                        onClick={() => copyCommand('guide-secret', CF_SECRET_CMD)}
                        className="shrink-0 rounded p-0.5 text-[#b4b3bc] hover:text-white"
                      >
                        {copiedId === 'guide-secret' ? <Check size={11} className="text-[#4ade80]" /> : <Copy size={11} />}
                      </button>
                    </div>
                  </li>
                  <li>
                    In the <strong>MCP Bridge</strong> tab above, paste your Worker URL (<span className="font-mono text-white">https://...workers.dev</span>), enter your <span className="font-mono text-white">MCP_AUTH_TOKEN</span>, and click <strong>Connect</strong>.
                  </li>
                  <li>
                    Click <strong>Copy URL</strong> on the generated <strong>Gemini Web MCP Endpoint URL</strong>, then paste it into Gemini Web Developer Mode under <strong>Choose an app &gt; + Create new</strong>.
                  </li>
                </ol>

                <div className="flex items-start gap-2 rounded border border-[#f59f00]/40 bg-[#251f14] px-2.5 py-2 text-[11px] text-[#ffd43b]">
                  <AlertCircle size={14} className="shrink-0 mt-0.5" />
                  <span>
                    <strong>Local fallback:</strong> You can still run <span className="font-mono">{MCP_START_CMD}</span> locally and connect to <span className="font-mono">ws://localhost:8765</span> with an empty token.
                  </span>
                </div>
              </section>

              {/* 3. Animation Tags & Prompting Tips */}
              <section className="rounded border border-[#2f3035] bg-[#0d0e13] p-3 flex flex-col gap-2">
                <h3 className="text-xs font-semibold text-white">
                  3. Animation Tags & Prompting Tips
                </h3>
                <p className="text-[11px] text-[#b8bfd6] leading-relaxed">
                  Name Timeline tags using these conventions so the <strong>Test Sandbox</strong> binds them automatically. Combine layer, frame, and tag creation into a single prompt so edits commit as one Undo step (<span className="font-mono text-white">Ctrl+Z</span>) and use fewer API calls.
                </p>

                <div className="overflow-x-auto rounded border border-[#272b3a]">
                  <table className="w-full border-collapse text-left text-[11px]">
                    <thead className="bg-[#12141c] text-[#b4b3bc]">
                      <tr>
                        <th className="border-b border-[#272b3a] px-2.5 py-1.5 font-semibold">Tag Name</th>
                        <th className="border-b border-[#272b3a] px-2.5 py-1.5 font-semibold">Sandbox Mode</th>
                        <th className="border-b border-[#272b3a] px-2.5 py-1.5 font-semibold">Behavior</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#222534] text-[#e3e2e8]">
                      {TAG_REFERENCE_ROWS.map((row) => (
                        <tr key={row.tag} className="bg-[#0d0e13]">
                          <td className="px-2.5 py-1 font-mono text-[#ffb692]">{row.tag}</td>
                          <td className="px-2.5 py-1 text-[#b4b3bc] whitespace-nowrap">{row.mode}</td>
                          <td className="px-2.5 py-1">{row.behavior}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end border-t border-[#2f3035] bg-[#191b23] px-4 py-2.5">
          <button
            type="button"
            onClick={() => setShowModal(false)}
            className="rounded bg-[#e07a42] px-4 py-1.5 text-xs font-semibold text-[#1a0a00] hover:bg-[#ffb692] transition-colors"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
