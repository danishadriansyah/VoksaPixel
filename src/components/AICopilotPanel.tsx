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
      <aside className="w-10 shrink-0 border-l border-pf-border bg-pf-bar flex flex-col items-center py-2.5 gap-3">
        <button
          type="button"
          onClick={toggleCopilotOpen}
          aria-expanded={false}
          aria-label="Expand AI Copilot Panel"
          title="Expand AI Copilot (MCP listener remains active)"
          className="rounded p-1.5 text-pf-copper-hi hover:bg-pf-elevated hover:text-pf-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pf-copper transition-colors duration-100"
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
                ? 'bg-pf-success'
                : 'bg-pf-subtle'
              : settings.apiKey.trim()
              ? 'bg-pf-copper'
              : 'bg-pf-warning'
          }`}
        />

        <button
          type="button"
          onClick={toggleCopilotOpen}
          aria-label="Open AI Copilot"
          className="text-[10px] font-semibold uppercase tracking-widest text-pf-muted [writing-mode:vertical-rl] rotate-180 select-none hover:text-pf-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pf-copper rounded py-1"
        >
          AI Copilot
        </button>
      </aside>
    );
  }

  return (
    <aside className="w-[276px] shrink-0 border-l border-pf-border bg-pf-bar flex flex-col overflow-hidden min-h-0">
      {/* Copilot Header */}
      <div className="px-3 py-2 border-b border-pf-border bg-pf-panel flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <Cpu size={14} className="text-pf-copper-hi shrink-0" />
          <span className="text-[11px] font-semibold uppercase tracking-wider text-pf-text truncate">
            AI Copilot
          </span>
          <span
            className={`rounded-[3px] px-1.5 py-0.5 text-[9px] font-mono font-bold uppercase ${
              settings.mode === 'mcp'
                ? mcpStatus === 'connected'
                  ? 'bg-pf-cyan-tint text-pf-cyan'
                  : 'bg-pf-elevated text-pf-muted'
                : 'bg-pf-copper-tint text-pf-copper-hi'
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
            className="rounded-[3px] p-1 text-pf-muted hover:bg-pf-elevated hover:text-pf-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pf-copper transition-colors duration-100"
          >
            <Settings size={13} />
          </button>
          <button
            type="button"
            onClick={toggleCopilotOpen}
            aria-expanded={true}
            title="Collapse AI Copilot (MCP listener stays connected)"
            aria-label="Collapse AI Copilot Panel"
            className="rounded-[3px] p-1 text-pf-muted hover:bg-pf-elevated hover:text-pf-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pf-copper transition-colors duration-100"
          >
            <PanelRightClose size={13} />
          </button>
        </div>
      </div>

      {/* Mode A: In-App Gemini API Controls OR Mode B: MCP Bridge Status */}
      {settings.mode === 'gemini' ? (
        <div className="p-3 border-b border-pf-border flex flex-col gap-2 bg-pf-panel/70 shrink-0">
          {!settings.apiKey.trim() && (
            <button
              type="button"
              onClick={() => setShowAISettingsModal(true)}
              className="flex items-center justify-between rounded border border-pf-warning/40 bg-pf-warning/10 px-2.5 py-1.5 text-[11px] text-pf-warning hover:bg-pf-warning/15 transition-colors text-left"
            >
              <span>API key required — click to configure</span>
              <Settings size={12} />
            </button>
          )}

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
            className="w-full resize-none rounded border border-pf-border bg-pf-well p-2 text-xs text-pf-text placeholder-pf-subtle focus:border-pf-copper focus:outline-none"
          />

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
                className="rounded-[3px] border border-pf-border bg-pf-elevated px-2 py-0.5 text-[10px] text-pf-text hover:bg-pf-hover hover:border-pf-copper/60 disabled:opacity-40 transition-colors duration-100"
              >
                {chip}
              </button>
            ))}
          </div>

          {rateLimitSeconds > 0 && (
            <div
              role="status"
              aria-live="polite"
              className="flex items-center gap-1.5 rounded border border-pf-warning/45 bg-pf-warning/10 px-2.5 py-1.5 text-[11px] text-pf-warning"
            >
              <AlertTriangle size={13} className="shrink-0" />
              <span className="tabular-nums">Rate limit (429): retry in {rateLimitSeconds}s</span>
            </div>
          )}

          <div className="flex items-center justify-between gap-1.5">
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
                className="w-full rounded border border-pf-border bg-pf-well px-2 py-1 text-[10px] text-pf-text focus:border-pf-copper focus:outline-none disabled:opacity-60"
              >
                {GEMINI_MODEL_PRESETS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.id}
                  </option>
                ))}
              </select>
              {settings.customModelId.trim() && (
                <span className="text-[9px] font-mono text-pf-copper-hi truncate">
                  Override: {settings.customModelId.trim()}
                </span>
              )}
            </div>
            <button
              type="button"
              disabled={isGenerating || rateLimitSeconds > 0 || !prompt.trim()}
              onClick={() => void runGeminiPrompt(prompt)}
              className="shrink-0 flex items-center gap-1.5 rounded bg-pf-copper px-3 py-1 text-xs font-semibold text-pf-copper-ink hover:bg-pf-copper-hi disabled:opacity-45 disabled:pointer-events-none transition-colors duration-100"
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
        <div className="p-3 border-b border-pf-border flex flex-col gap-2 bg-pf-panel/70 text-xs shrink-0">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span
                className={`w-2 h-2 rounded-full ${
                  mcpStatus === 'connected'
                    ? 'bg-pf-success'
                    : mcpStatus === 'connecting'
                    ? 'bg-pf-warning animate-pulse'
                    : mcpStatus === 'error'
                    ? 'bg-pf-danger'
                    : 'bg-pf-subtle'
                }`}
              />
              <span className="font-medium text-pf-text capitalize">
                Bridge: {mcpStatus}
              </span>
            </div>

            {mcpStatus === 'connected' || mcpStatus === 'connecting' ? (
              <button
                type="button"
                onClick={() => mcpBridge.disconnect()}
                className="rounded border border-pf-danger/50 bg-[#3a1f22] px-2 py-0.5 text-[11px] text-pf-danger hover:bg-[#4d262b] transition-colors"
              >
                Disconnect
              </button>
            ) : (
              <button
                type="button"
                onClick={() => mcpBridge.connect(settings.mcpWsUrl)}
                className="flex items-center gap-1 rounded bg-pf-copper px-2 py-0.5 text-[11px] font-semibold text-pf-copper-ink hover:bg-pf-copper-hi transition-colors"
              >
                <Plug size={11} />
                <span>Connect</span>
              </button>
            )}
          </div>

          <p className="text-[11px] leading-snug text-pf-muted">
            Listening for Gemini Web MCP calls on:
            <span
              title={maskUrlSecrets(settings.mcpWsUrl)}
              className="mt-1 block truncate rounded border border-pf-border bg-pf-well px-2 py-0.5 font-mono text-[10px] text-pf-cyan"
            >
              {maskUrlSecrets(settings.mcpWsUrl)}
            </span>
          </p>
        </div>
      )}

      {/* Command Log Header */}
      <div className="px-3 py-1.5 border-b border-pf-border flex items-center justify-between bg-pf-panel shrink-0">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-pf-muted tabular-nums">
          Command Log ({logs.length})
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={!canUndo}
            onClick={undo}
            title="Undo Last Batch (Ctrl+Z)"
            className="flex items-center gap-1 rounded-[3px] px-1.5 py-0.5 text-[10px] font-medium text-pf-copper-hi hover:bg-pf-elevated disabled:opacity-35 transition-colors duration-100"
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
            className="flex items-center gap-1 rounded-[3px] px-1.5 py-0.5 text-[10px] font-medium text-pf-muted hover:bg-[#3a1f22] hover:text-pf-danger disabled:opacity-35 transition-colors duration-100"
          >
            <Trash2 size={10} />
            <span>Clear</span>
          </button>
        </div>
      </div>

      {/* Independent Scrollable Command Log */}
      <div className="flex-1 overflow-y-auto p-2 flex flex-col gap-1.5 min-h-0 bg-pf-well">
        {logs.length === 0 ? (
          <div className="text-center py-8 px-3 text-[11px] text-pf-subtle">
            Executed <code className="font-mono text-pf-copper-hi">CanvasCommand[]</code> batches from Gemini API or MCP will appear here.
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
                className={`rounded border p-2 text-[11px] flex flex-col gap-1.5 ${
                  isOk
                    ? 'border-pf-border bg-pf-panel'
                    : isNoop
                    ? 'border-pf-warning/40 bg-pf-warning/5'
                    : isRateLimited
                    ? 'border-pf-warning/50 bg-pf-warning/10'
                    : 'border-pf-danger/45 bg-[#2a1518]'
                }`}
              >
                {/* Top Meta Row: Source + Status + Timestamp + Cmd Count */}
                <div className="flex items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1">
                    <span
                      className={`rounded-[3px] px-1.5 py-0.5 text-[9px] font-mono font-bold uppercase ${
                        entry.source === 'mcp'
                          ? 'bg-pf-cyan-tint text-pf-cyan'
                          : 'bg-pf-copper-tint text-pf-copper-hi'
                      }`}
                    >
                      {entry.source === 'mcp' ? 'MCP' : 'API'}
                    </span>

                    <span
                      className={`inline-flex items-center gap-1 rounded-[3px] px-1.5 py-0.5 text-[9px] font-semibold ${
                        isOk
                          ? 'bg-pf-success/15 text-pf-success'
                          : isNoop
                          ? 'bg-pf-warning/15 text-pf-warning'
                          : isRateLimited
                          ? 'bg-pf-warning/20 text-pf-warning'
                          : 'bg-pf-danger/20 text-pf-danger'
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
                      <span className="rounded-[3px] bg-pf-elevated px-1.5 py-0.5 text-[9px] font-mono tabular-nums text-pf-muted">
                        {entry.commands.length} cmd{entry.commands.length > 1 ? 's' : ''}
                      </span>
                    )}
                  </div>

                  <span className="text-[10px] font-mono tabular-nums text-pf-subtle shrink-0">
                    {entry.timestamp}
                  </span>
                </div>

                {/* Clean Wrapped Summary */}
                <div className="font-medium text-pf-text leading-snug break-words">
                  {entry.summary}
                </div>
                <div className="text-[10px] text-pf-muted leading-snug break-words">
                  {entry.prompt}
                </div>

                {entry.errorMessage && (
                  <div className="text-[10px] text-pf-danger leading-snug break-words">
                    {entry.errorMessage}
                  </div>
                )}

                {/* Collapsible Raw JSON + One-Click Copy JSON */}
                {entry.commands.length > 0 && (
                  <div className="pt-1 border-t border-pf-border flex flex-col gap-1.5">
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
                        className="flex items-center gap-1 text-[10px] font-mono text-pf-copper-hi hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pf-copper rounded"
                      >
                        {expanded ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
                        <span>{expanded ? 'Hide JSON' : 'Inspect JSON'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleCopyJson(entry.id, entry.commands)}
                        title="Copy raw JSON commands"
                        className="flex items-center gap-1 rounded-[3px] border border-pf-border bg-pf-elevated px-1.5 py-0.5 text-[10px] text-pf-text hover:bg-pf-hover transition-colors duration-100"
                      >
                        {isCopied ? (
                          <>
                            <Check size={10} className="text-pf-success" />
                            <span className="text-pf-success">Copied</span>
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
                      <pre className="max-h-48 overflow-auto rounded bg-pf-well p-2 text-[10px] font-mono text-pf-text border border-pf-border select-text whitespace-pre-wrap break-all">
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
