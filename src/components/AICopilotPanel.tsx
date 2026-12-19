import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Cpu,
  Loader2,
  MinusCircle,
  PanelRightClose,
  PanelRightOpen,
  Plug,
  Send,
  Settings,
  Trash2,
  Undo2,
  XCircle,
} from 'lucide-react';
import {
  GeminiRateLimitError,
  generateCanvasCommandsWithGemini,
} from '../engine/geminiClient';
import { mcpBridge } from '../engine/mcpBridge';
import { getCanvasSnapshot } from '../engine/snapshot';
import { useAIStore } from '../store/useAIStore';
import { useEditorStore } from '../store/useEditorStore';
import { GEMINI_MODEL_PRESETS, maskUrlSecrets, resolveEffectiveModel } from '../types/ai';

const QUICK_PROMPTS = [
  'Generate 16x16 character',
  'Add shading to active layer',
  'Create next walk frame',
];

export const AICopilotPanel: React.FC = () => {
  const settings = useAIStore((s) => s.settings);
  const copilotOpen = useAIStore((s) => s.copilotOpen);
  const isGenerating = useAIStore((s) => s.isGenerating);
  const rateLimitSeconds = useAIStore((s) => s.rateLimitSeconds);
  const mcpStatus = useAIStore((s) => s.mcpStatus);
  const logs = useAIStore((s) => s.logs);

  const toggleCopilotOpen = useAIStore((s) => s.toggleCopilotOpen);
  const updateSettings = useAIStore((s) => s.updateSettings);
  const setShowAISettingsModal = useAIStore((s) => s.setShowAISettingsModal);
  const setIsGenerating = useAIStore((s) => s.setIsGenerating);
  const setRateLimitSeconds = useAIStore((s) => s.setRateLimitSeconds);
  const addLog = useAIStore((s) => s.addLog);
  const clearLogs = useAIStore((s) => s.clearLogs);

  const executeCommands = useEditorStore((s) => s.executeCommands);
  const undo = useEditorStore((s) => s.undo);
  const canUndo = useEditorStore((s) => s.past.length > 0);
  const showToast = useEditorStore((s) => s.showToast);

  const [prompt, setPrompt] = useState('');
  const [expandedLogIds, setExpandedLogIds] = useState<Record<string, boolean>>({});
  const [copiedLogId, setCopiedLogId] = useState<string | null>(null);

  const isRateLimitedActive = rateLimitSeconds > 0;

  // Countdown timer for HTTP 429 rate-limit cooldown
  useEffect(() => {
    if (!isRateLimitedActive) return;
    const timer = setInterval(() => {
      const cur = useAIStore.getState().rateLimitSeconds;
      if (cur > 0) {
        useAIStore.getState().setRateLimitSeconds(cur - 1);
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [isRateLimitedActive]);

  const runGeminiPrompt = async (promptText: string) => {
    const trimmed = promptText.trim();
    if (!trimmed || isGenerating || rateLimitSeconds > 0) return;

    if (!settings.apiKey.trim()) {
      setShowAISettingsModal(true);
      showToast('Enter your Gemini API key in AI Settings');
      return;
    }

    setIsGenerating(true);
    try {
      const snapshot = getCanvasSnapshot();
      const modelId = resolveEffectiveModel(settings);
      const result = await generateCanvasCommandsWithGemini({
        apiKey: settings.apiKey,
        modelId,
        userPrompt: trimmed,
        snapshot,
        attachImage: settings.autoAttachCanvas,
        thinkingLevel: settings.thinkingLevel,
      });

      const changed = executeCommands(result.commands);
      addLog({
        id: `ai_${Date.now()}`,
        timestamp: new Date().toLocaleTimeString(),
        source: 'gemini',
        prompt: trimmed,
        summary: changed
          ? result.summary
          : `${result.summary} (no pixels/state modified)`,
        commands: result.commands,
        status: changed ? 'success' : 'noop',
      });
      setPrompt('');
    } catch (err) {
      if (err instanceof GeminiRateLimitError) {
        setRateLimitSeconds(err.retryAfterSeconds);
        addLog({
          id: `ai_rl_${Date.now()}`,
          timestamp: new Date().toLocaleTimeString(),
          source: 'gemini',
          prompt: trimmed,
          summary: `Rate limited (429). Retry in ${err.retryAfterSeconds}s`,
          commands: [],
          status: 'rate_limited',
          errorMessage: err.message,
        });
      } else {
        addLog({
          id: `ai_err_${Date.now()}`,
          timestamp: new Date().toLocaleTimeString(),
          source: 'gemini',
          prompt: trimmed,
          summary: 'Generation failed',
          commands: [],
          status: 'error',
          errorMessage: err instanceof Error ? err.message : 'Unknown error',
        });
      }
    } finally {
      setIsGenerating(false);
    }
  };

  const handleCopyJson = async (id: string, commands: unknown) => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(commands, null, 2));
      setCopiedLogId(id);
      setTimeout(() => setCopiedLogId((cur) => (cur === id ? null : cur)), 1500);
    } catch {
      showToast('Clipboard unavailable');
    }
  };

  if (!copilotOpen) {
    return (
      <aside className="w-10 shrink-0 border-l border-[#292c38] bg-[#181a22] flex flex-col items-center py-2.5 gap-3">
        <button
          type="button"
          onClick={toggleCopilotOpen}
          aria-expanded={false}
          aria-label="Expand AI Copilot Panel"
          title="Expand AI Copilot (MCP listener remains active)"
          className="rounded p-1.5 text-[#f09a56] hover:bg-[#262a37] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c4511a] transition-colors"
        >
          <PanelRightOpen size={15} />
        </button>

        <span
          title={
            settings.mode === 'mcp'
              ? `MCP Bridge: ${mcpStatus}`
              : settings.apiKey.trim()
              ? 'Gemini API configured'
              : 'API key missing'
          }
          className={`w-2 h-2 rounded-full ${
            settings.mode === 'mcp'
              ? mcpStatus === 'connected'
                ? 'bg-[#20c997]'
                : 'bg-[#676e88]'
              : settings.apiKey.trim()
              ? 'bg-[#c4511a]'
              : 'bg-[#fcc419]'
          }`}
        />

        <button
          type="button"
          onClick={toggleCopilotOpen}
          aria-label="Open AI Copilot"
          className="text-[10px] font-semibold uppercase tracking-widest text-[#9ca3bc] [writing-mode:vertical-rl] rotate-180 select-none hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c4511a] rounded py-1"
        >
          AI Copilot
        </button>
      </aside>
    );
  }

  return (
    <aside className="w-80 shrink-0 border-l border-[#292c38] bg-[#1a1c24] flex flex-col overflow-hidden min-h-0">
      {/* Copilot Header */}
      <div className="px-3 py-2 border-b border-[#292c38] bg-[#1e2029] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <Cpu size={14} className="text-[#f09a56] shrink-0" />
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#dfe3f5] truncate">
            AI Copilot
          </span>
          <span
            className={`rounded px-1.5 py-0.5 text-[9px] font-mono font-semibold uppercase ${
              settings.mode === 'mcp'
                ? mcpStatus === 'connected'
                  ? 'bg-[#20c997]/20 text-[#63e6be]'
                  : 'bg-[#2c3040] text-[#aeb4cd]'
                : 'bg-[#c4511a]/20 text-[#f09a56]'
            }`}
          >
            {settings.mode === 'mcp' ? 'MCP' : 'API'}
          </span>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowAISettingsModal(true)}
            title="AI Settings"
            aria-label="Open AI Settings"
            className="rounded p-1 text-[#aeb4cd] hover:bg-[#2a2e3d] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c4511a] transition-colors"
          >
            <Settings size={13} />
          </button>
          <button
            type="button"
            onClick={toggleCopilotOpen}
            aria-expanded={true}
            title="Collapse AI Copilot (MCP listener stays connected)"
            aria-label="Collapse AI Copilot Panel"
            className="rounded p-1 text-[#aeb4cd] hover:bg-[#2a2e3d] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c4511a] transition-colors"
          >
            <PanelRightClose size={13} />
          </button>
        </div>
      </div>

      {/* Mode A: In-App Gemini API Controls OR Mode B: MCP Bridge Status */}
      {settings.mode === 'gemini' ? (
        <div className="p-2.5 border-b border-[#292c38] flex flex-col gap-2 bg-[#171921] shrink-0">
          {!settings.apiKey.trim() && (
            <button
              type="button"
              onClick={() => setShowAISettingsModal(true)}
              className="flex items-center justify-between rounded border border-[#f59f00]/40 bg-[#262015] px-2.5 py-1.5 text-[11px] text-[#ffd43b] hover:bg-[#302819] transition-colors text-left"
            >
              <span>API key required — click to configure</span>
              <Settings size={12} />
            </button>
          )}

          {/* Quick-Action Chips */}
          <div className="flex flex-wrap gap-1">
            {QUICK_PROMPTS.map((chip) => (
              <button
                key={chip}
                type="button"
                disabled={isGenerating || rateLimitSeconds > 0}
                onClick={() => {
                  setPrompt(chip);
                  void runGeminiPrompt(chip);
                }}
                className="rounded border border-[#32374a] bg-[#212431] px-2 py-0.5 text-[10px] text-[#cfd4e8] hover:border-[#c4511a] hover:text-white disabled:opacity-40 transition-colors"
              >
                {chip}
              </button>
            ))}
          </div>

          <textarea
            rows={3}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                e.preventDefault();
                void runGeminiPrompt(prompt);
              }
            }}
            placeholder="Describe sprite, shading, or next frame... (Ctrl+Enter)"
            className="w-full resize-none rounded border border-[#34394d] bg-[#12141b] p-2 text-xs text-white placeholder-[#7c839e] focus:border-[#c4511a] focus:outline-none"
          />

          {rateLimitSeconds > 0 && (
            <div
              role="status"
              aria-live="polite"
              className="flex items-center gap-1.5 rounded border border-[#f59f00]/45 bg-[#282014] px-2.5 py-1.5 text-[11px] text-[#ffd43b]"
            >
              <AlertTriangle size={13} className="shrink-0" />
              <span>Rate limit (429): retry in {rateLimitSeconds}s</span>
            </div>
          )}

          <div className="flex items-center justify-between gap-2">
            <div className="flex-1 min-w-0 flex flex-col gap-0.5">
              <select
                aria-label="Copilot Model Preset"
                value={settings.modelPreset}
                onChange={(e) => updateSettings({ modelPreset: e.target.value })}
                disabled={settings.customModelId.trim().length > 0}
                title={
                  settings.customModelId.trim()
                    ? `Custom override active: ${settings.customModelId.trim()}`
                    : 'Select Gemini model preset'
                }
                className="w-full rounded border border-[#34394d] bg-[#12141b] px-1.5 py-1 text-[10px] text-[#dfe3f5] focus:border-[#c4511a] focus:outline-none disabled:opacity-60"
              >
                {GEMINI_MODEL_PRESETS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.id}
                  </option>
                ))}
              </select>
              {settings.customModelId.trim() && (
                <span className="text-[9px] font-mono text-[#f09a56] truncate">
                  Override: {settings.customModelId.trim()}
                </span>
              )}
            </div>
            <button
              type="button"
              disabled={isGenerating || rateLimitSeconds > 0 || !prompt.trim()}
              onClick={() => void runGeminiPrompt(prompt)}
              className="shrink-0 flex items-center gap-1.5 rounded bg-[#c4511a] px-3 py-1 text-xs font-semibold text-white hover:bg-[#a94314] disabled:opacity-45 disabled:pointer-events-none transition-colors"
            >
              {isGenerating ? (
                <>
                  <Loader2 size={12} className="animate-spin" />
                  <span>Running...</span>
                </>
              ) : (
                <>
                  <Send size={12} />
                  <span>Generate</span>
                </>
              )}
            </button>
          </div>
        </div>
      ) : (
        <div className="p-2.5 border-b border-[#292c38] flex flex-col gap-2 bg-[#171921] text-xs shrink-0">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span
                className={`w-2 h-2 rounded-full ${
                  mcpStatus === 'connected'
                    ? 'bg-[#20c997]'
                    : mcpStatus === 'connecting'
                    ? 'bg-[#fcc419] animate-pulse'
                    : mcpStatus === 'error'
                    ? 'bg-[#ff6b6b]'
                    : 'bg-[#676e88]'
                }`}
              />
              <span className="font-medium text-white capitalize">
                Bridge: {mcpStatus}
              </span>
            </div>

            {mcpStatus === 'connected' || mcpStatus === 'connecting' ? (
              <button
                type="button"
                onClick={() => mcpBridge.disconnect()}
                className="rounded border border-[#e03131]/50 bg-[#3a2329] px-2 py-0.5 text-[11px] text-[#ffa8a8] hover:bg-[#4c2b33]"
              >
                Disconnect
              </button>
            ) : (
              <button
                type="button"
                onClick={() => mcpBridge.connect(settings.mcpWsUrl)}
                className="flex items-center gap-1 rounded bg-[#c4511a] px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-[#a94314]"
              >
                <Plug size={11} />
                <span>Connect</span>
              </button>
            )}
          </div>

          <p className="text-[11px] leading-snug text-[#9ca3bc] break-all">
            Listening for Gemini Web MCP calls on{' '}
            <span className="font-mono text-[#f09a56]">{maskUrlSecrets(settings.mcpWsUrl)}</span>.
          </p>
        </div>
      )}

      {/* Command Log Header */}
      <div className="px-3 py-1.5 border-b border-[#252834] flex items-center justify-between bg-[#181a22] shrink-0">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-[#aeb4cd]">
          Command Log ({logs.length})
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={!canUndo}
            onClick={undo}
            title="Undo Last Batch (Ctrl+Z)"
            className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] text-[#cfd4e8] hover:bg-[#272a38] hover:text-white disabled:opacity-35 transition-colors"
          >
            <Undo2 size={10} />
            <span>Undo</span>
          </button>
          <button
            type="button"
            disabled={logs.length === 0}
            onClick={() => {
              clearLogs();
              setExpandedLogIds({});
            }}
            title="Clear Command Log"
            className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] text-[#cfd4e8] hover:bg-[#362329] hover:text-[#ffa8a8] disabled:opacity-35 transition-colors"
          >
            <Trash2 size={10} />
            <span>Clear</span>
          </button>
        </div>
      </div>

      {/* Independent Scrollable Command Log */}
      <div className="flex-1 overflow-y-auto p-2 flex flex-col gap-2 min-h-0">
        {logs.length === 0 ? (
          <div className="text-center py-8 px-3 text-[11px] text-[#8d93ad]">
            Executed <code className="font-mono text-[#f09a56]">CanvasCommand[]</code> batches from Gemini API or MCP will appear here.
          </div>
        ) : (
          logs.map((entry) => {
            const expanded = !!expandedLogIds[entry.id];
            const isCopied = copiedLogId === entry.id;
            const isOk = entry.status === 'success';
            const isNoop = entry.status === 'noop';
            const isRateLimited = entry.status === 'rate_limited';

            return (
              <div
                key={entry.id}
                className={`rounded border p-2.5 text-[11px] flex flex-col gap-1.5 ${
                  isOk
                    ? 'border-[#2c3144] bg-[#151720]'
                    : isNoop
                    ? 'border-[#5a4e36] bg-[#1e1b15]'
                    : isRateLimited
                    ? 'border-[#f59f00]/45 bg-[#251f14]'
                    : 'border-[#ff6b6b]/45 bg-[#26161a]'
                }`}
              >
                {/* Top Meta Row: Source + Status + Timestamp + Cmd Count */}
                <div className="flex items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`rounded px-1.5 py-0.5 text-[9px] font-mono font-bold uppercase ${
                        entry.source === 'mcp'
                          ? 'bg-[#20c997]/20 text-[#63e6be]'
                          : 'bg-[#c4511a]/25 text-[#f7bc86]'
                      }`}
                    >
                      {entry.source === 'mcp' ? 'MCP' : 'API'}
                    </span>

                    <span
                      className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[9px] font-semibold ${
                        isOk
                          ? 'bg-[#20c997]/15 text-[#63e6be]'
                          : isNoop
                          ? 'bg-[#fcc419]/15 text-[#ffd43b]'
                          : isRateLimited
                          ? 'bg-[#f59f00]/20 text-[#ffd43b]'
                          : 'bg-[#ff6b6b]/20 text-[#ffa8a8]'
                      }`}
                    >
                      {isOk ? (
                        <CheckCircle2 size={10} />
                      ) : isNoop ? (
                        <MinusCircle size={10} />
                      ) : isRateLimited ? (
                        <AlertTriangle size={10} />
                      ) : (
                        <XCircle size={10} />
                      )}
                      <span>{isOk ? 'OK' : isNoop ? 'No-op' : isRateLimited ? '429' : 'Error'}</span>
                    </span>

                    {entry.commands.length > 0 && (
                      <span className="rounded bg-[#222634] px-1.5 py-0.5 text-[9px] font-mono text-[#cfd4e8]">
                        {entry.commands.length} cmd{entry.commands.length > 1 ? 's' : ''}
                      </span>
                    )}
                  </div>

                  <span className="text-[10px] font-mono text-[#8d93ad] shrink-0">
                    {entry.timestamp}
                  </span>
                </div>

                {/* Clean Wrapped Summary (no awkward truncation) */}
                <div className="font-medium text-white leading-snug break-words">
                  {entry.summary}
                </div>
                <div className="text-[10px] text-[#9ca3bc] leading-snug break-words">
                  {entry.prompt}
                </div>

                {entry.errorMessage && (
                  <div className="text-[10px] text-[#ffa8a8] leading-snug break-words">
                    {entry.errorMessage}
                  </div>
                )}

                {/* Collapsible Raw JSON + One-Click Copy JSON */}
                {entry.commands.length > 0 && (
                  <div className="pt-1 border-t border-[#242836] flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedLogIds((prev) => ({
                            ...prev,
                            [entry.id]: !prev[entry.id],
                          }))
                        }
                        aria-expanded={expanded}
                        className="flex items-center gap-1 text-[10px] font-mono text-[#f09a56] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c4511a] rounded"
                      >
                        {expanded ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
                        <span>{expanded ? 'Hide JSON' : 'Inspect JSON'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleCopyJson(entry.id, entry.commands)}
                        title="Copy raw JSON commands"
                        className="flex items-center gap-1 rounded border border-[#323648] bg-[#1e2230] px-1.5 py-0.5 text-[10px] text-[#dfe3f5] hover:bg-[#2a2f42] transition-colors"
                      >
                        {isCopied ? (
                          <>
                            <Check size={10} className="text-[#20c997]" />
                            <span className="text-[#63e6be]">Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy size={10} />
                            <span>Copy JSON</span>
                          </>
                        )}
                      </button>
                    </div>

                    {expanded && (
                      <pre className="max-h-48 overflow-auto rounded bg-[#0e1016] p-2 text-[10px] font-mono text-[#d0d6ea] border border-[#242836] select-text whitespace-pre-wrap break-all">
                        {JSON.stringify(entry.commands, null, 2)}
                      </pre>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
};
