import React, { useEffect, useRef, useState } from 'react';
import {
  Download,
  FilePlus2,
  FolderOpen,
  Gamepad2,
  Maximize2,
  Save,
  Send,
  Settings,
} from 'lucide-react';
import { AICopilotPanel } from './components/AICopilotPanel';
import { AISettingsModal } from './components/AISettingsModal';
import { CanvasViewport } from './components/CanvasViewport';
import { CharacterSandboxModal } from './components/CharacterSandboxModal';
import { ExportModal } from './components/ExportModal';
import { LayerPanel } from './components/LayerPanel';
import { NewProjectModal } from './components/NewProjectModal';
import { PaletteManagerModal } from './components/PaletteManagerModal';
import { PalettePanel } from './components/PalettePanel';
import { ResizeCanvasModal } from './components/ResizeCanvasModal';
import { TimelinePanel } from './components/TimelinePanel';
import { ToolPropertiesPanel } from './components/ToolPropertiesPanel';
import { Toolbar } from './components/Toolbar';
import { downloadGameEngineZip, sanitizeFilename, triggerDownload } from './engine/exporters';
import { sendProjectToVoksaEngine } from './engine/voksaEngineSync';
import { mcpBridge } from './engine/mcpBridge';
import './engine/snapshot';
import { useAIStore } from './store/useAIStore';
import { useEditorStore } from './store/useEditorStore';
import type { Project } from './types/editor';

export function App() {
  const project = useEditorStore((s) => s.project);
  const renameProject = useEditorStore((s) => s.renameProject);
  const loadProject = useEditorStore((s) => s.loadProject);
  const setShowStartupModal = useEditorStore((s) => s.setShowStartupModal);
  const setShowResizeModal = useEditorStore((s) => s.setShowResizeModal);
  const setShowExportModal = useEditorStore((s) => s.setShowExportModal);
  const setShowSandboxModal = useEditorStore((s) => s.setShowSandboxModal);
  const showToast = useEditorStore((s) => s.showToast);

  const aiMode = useAIStore((s) => s.settings.mode);
  const mcpAutoReconnect = useAIStore((s) => s.settings.mcpAutoReconnect);
  const mcpWsUrl = useAIStore((s) => s.settings.mcpWsUrl);
  const mcpAuthToken = useAIStore((s) => s.settings.mcpAuthToken);
  const mcpSessionId = useAIStore((s) => s.settings.mcpSessionId);
  const mcpStatus = useAIStore((s) => s.mcpStatus);
  const setShowAISettingsModal = useAIStore((s) => s.setShowAISettingsModal);

  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(project.name);
  const [sendingToEngine, setSendingToEngine] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleSendToVoksaEngine = async () => {
    if (sendingToEngine) return;
    setSendingToEngine(true);
    try {
      const state = useEditorStore.getState();
      const res = await sendProjectToVoksaEngine(
        state.project,
        state.fps,
        state.engineExportConfig
      );
      showToast(
        res.confirmed
          ? `Synced "${res.name}" to Voksa Engine!`
          : `Sent "${res.name}" to ${res.targetUrl} (keep Voksa Engine running)`
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Send to Engine failed');
    } finally {
      setSendingToEngine(false);
    }
  };

  useEffect(() => {
    setTitleDraft(project.name);
  }, [project.name]);

  // Keep MCP WebSocket bridge synced at app root so collapsing AI panel never drops it,
  // and cleanly disconnect whenever switching back to In-App Gemini API mode.
  useEffect(() => {
    if (aiMode !== 'mcp') {
      mcpBridge.disconnect();
      return;
    }
    if (!mcpWsUrl.trim()) {
      mcpBridge.disconnect();
      return;
    }
    if (mcpAutoReconnect) {
      mcpBridge.connect(mcpWsUrl);
    }
  }, [aiMode, mcpAutoReconnect, mcpWsUrl, mcpAuthToken, mcpSessionId]);

  // Global Studio Keyboard Shortcuts
  useEffect(() => {
    const isTypingTarget = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;

      const state = useEditorStore.getState();
      const aiState = useAIStore.getState();
      if (state.showSandboxModal) {
        return;
      }

      if (
        state.showStartupModal ||
        state.showResizeModal ||
        state.showPaletteManager ||
        state.showExportModal ||
        aiState.showAISettingsModal
      ) {
        if (e.key === 'Escape') {
          state.setShowStartupModal(false);
          state.setShowResizeModal(false);
          state.setShowPaletteManager(false);
          state.setShowExportModal(false);
          aiState.setShowAISettingsModal(false);
        }
        return;
      }

      const ctrlOrMeta = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      if (ctrlOrMeta && e.shiftKey && key === 'e') {
        e.preventDefault();
        void downloadGameEngineZip(
          state.project,
          state.fps,
          state.engineExportConfig
        )
          .then((filename) => state.showToast(`Quick Exported ${filename}`))
          .catch((err) =>
            state.showToast(err instanceof Error ? err.message : 'Quick Export failed')
          );
        return;
      }

      if (ctrlOrMeta && e.shiftKey && key === 's') {
        e.preventDefault();
        void sendProjectToVoksaEngine(
          state.project,
          state.fps,
          state.engineExportConfig
        )
          .then((res) =>
            state.showToast(
              res.confirmed
                ? `Synced "${res.name}" to Voksa Engine!`
                : `Sent "${res.name}" to ${res.targetUrl}`
            )
          )
          .catch((err) =>
            state.showToast(err instanceof Error ? err.message : 'Send to Engine failed')
          );
        return;
      }

      if (ctrlOrMeta && key === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          state.redo();
        } else {
          state.undo();
        }
        return;
      }

      if (ctrlOrMeta && key === 'y') {
        e.preventDefault();
        state.redo();
        return;
      }

      if (ctrlOrMeta && key === 'a') {
        e.preventDefault();
        state.selectAll();
        return;
      }

      if (ctrlOrMeta && key === 'c' && (state.selection || state.floatingSelection)) {
        e.preventDefault();
        state.copySelection();
        return;
      }

      if (ctrlOrMeta && key === 'x' && (state.selection || state.floatingSelection)) {
        e.preventDefault();
        state.cutSelection();
        return;
      }

      if (ctrlOrMeta && key === 'v' && state.clipboard) {
        e.preventDefault();
        state.pasteClipboard();
        return;
      }

      if (ctrlOrMeta && key === 'j' && (state.selection || state.floatingSelection)) {
        e.preventDefault();
        state.duplicateSelection();
        return;
      }

      if (ctrlOrMeta && key === 'd') {
        e.preventDefault();
        if (state.floatingSelection) {
          state.commitFloatingSelection(false);
        } else {
          state.setSelection(null);
        }
        return;
      }

      if (ctrlOrMeta || e.altKey) return;

      const hasSelection = Boolean(state.selection || state.floatingSelection);
      const nudgeStep = e.shiftKey ? 4 : 1;

      switch (key) {
        case 'm':
          state.setActiveTool('select');
          break;
        case 'b':
          state.setActiveTool('pencil');
          break;
        case 'e':
          state.setActiveTool('eraser');
          break;
        case 'g':
          state.setActiveTool('bucket');
          break;
        case 'i':
          state.setActiveTool('eyedropper');
          break;
        case 'l':
          state.setActiveTool('line');
          break;
        case 'r':
          state.setActiveTool('rectangle');
          break;
        case 'c':
          state.setActiveTool('ellipse');
          break;
        case 'x':
          state.swapColors();
          break;
        case 'p':
          if (hasSelection) {
            e.preventDefault();
            state.alignSelection('centerBoth');
          }
          break;
        case 'delete':
        case 'backspace':
          if (hasSelection) {
            e.preventDefault();
            state.clearSelectionPixels();
          }
          break;
        case 'escape':
          if (state.floatingSelection) {
            e.preventDefault();
            state.cancelFloatingSelection();
          } else if (state.selection) {
            e.preventDefault();
            state.setSelection(null);
          }
          break;
        case '#':
        case "'":
          state.toggleGrid();
          break;
        case 'o':
          state.toggleOnionSkin();
          break;
        case '0':
          state.requestViewportFit();
          break;
        case 'enter':
          e.preventDefault();
          if (state.floatingSelection) {
            state.commitFloatingSelection(true);
          } else {
            state.togglePlaying();
          }
          break;
        case 'arrowup':
          if (hasSelection) {
            e.preventDefault();
            state.nudgeSelection(0, -nudgeStep);
          }
          break;
        case 'arrowdown':
          if (hasSelection) {
            e.preventDefault();
            state.nudgeSelection(0, nudgeStep);
          }
          break;
        case 'arrowleft':
          if (hasSelection) {
            e.preventDefault();
            state.nudgeSelection(-nudgeStep, 0);
          } else {
            state.setActiveFrameIndex(
              (state.activeFrameIndex - 1 + state.project.frames.length) %
                state.project.frames.length
            );
          }
          break;
        case 'arrowright':
          if (hasSelection) {
            e.preventDefault();
            state.nudgeSelection(nudgeStep, 0);
          } else {
            state.setActiveFrameIndex(
              (state.activeFrameIndex + 1) % state.project.frames.length
            );
          }
          break;
        case ',':
          state.setActiveFrameIndex(
            (state.activeFrameIndex - 1 + state.project.frames.length) %
              state.project.frames.length
          );
          break;
        case '.':
          state.setActiveFrameIndex(
            (state.activeFrameIndex + 1) % state.project.frames.length
          );
          break;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleSaveProjectJson = () => {
    const json = JSON.stringify(project, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    triggerDownload(blob, `${sanitizeFilename(project.name)}.pixelproj.json`);
  };

  const handleImportProjectJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Project;
      if (
        !parsed ||
        typeof parsed.width !== 'number' ||
        typeof parsed.height !== 'number' ||
        !Array.isArray(parsed.layers) ||
        parsed.layers.length === 0 ||
        !Array.isArray(parsed.frames) ||
        parsed.frames.length === 0
      ) {
        throw new Error('Invalid project JSON format');
      }
      loadProject(parsed);
      showToast(`Loaded "${parsed.name}"`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load JSON project');
    }
  };

  return (
    <div className="h-screen w-screen flex flex-col bg-pf-base text-pf-text overflow-hidden">
      {/* Top Studio Header Bar — Stitch Pro Studio Compact */}
      <header className="h-11 shrink-0 border-b border-pf-border bg-pf-bar px-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex items-center gap-2 shrink-0">
            <img
              src="/favicon.gif"
              alt="Voksa Pixel"
              width={24}
              height={24}
              className="w-6 h-6 pixelated-canvas rounded-[4px] ring-1 ring-pf-border-strong shrink-0"
            />
            <span className="font-headline text-[14px] font-bold tracking-tight text-pf-text">
              VOKSA PIXEL
            </span>
          </div>

          <div className="h-4 w-px bg-pf-border" />

          {editingTitle ? (
            <input
              type="text"
              autoFocus
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
              onBlur={() => {
                renameProject(titleDraft);
                setEditingTitle(false);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  renameProject(titleDraft);
                  setEditingTitle(false);
                }
                if (e.key === 'Escape') {
                  setTitleDraft(project.name);
                  setEditingTitle(false);
                }
              }}
              className="rounded border border-pf-copper bg-pf-well px-2.5 py-1 text-xs font-medium text-pf-text focus:outline-none w-48"
            />
          ) : (
            <button
              type="button"
              onClick={() => setEditingTitle(true)}
              title="Click to rename sprite"
              className="flex items-center gap-1.5 rounded border border-pf-border bg-pf-well px-2.5 py-1 text-xs font-medium text-pf-text hover:border-pf-border-strong hover:bg-pf-panel transition-colors duration-100 max-w-56"
            >
              <span className="truncate">{project.name}</span>
              <span className="font-mono text-[10px] text-pf-muted shrink-0">.vkp</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {/* Segmented File Actions */}
          <div className="inline-flex items-center rounded border border-pf-border bg-pf-well p-0.5 gap-0.5">
            <button
              type="button"
              onClick={() => setShowStartupModal(true)}
              className="flex items-center gap-1.5 rounded-[3px] px-2 py-1 text-xs font-medium text-pf-text hover:bg-pf-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pf-copper transition-colors duration-100"
            >
              <FilePlus2 size={13} className="text-pf-muted" />
              <span>New</span>
            </button>

            <button
              type="button"
              onClick={() => setShowResizeModal(true)}
              title="Resize Canvas Dimensions"
              className="flex items-center gap-1.5 rounded-[3px] px-2 py-1 text-xs font-medium text-pf-text hover:bg-pf-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pf-copper transition-colors duration-100"
            >
              <Maximize2 size={13} className="text-pf-muted" />
              <span className="hidden md:inline">Resize</span>
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title="Import Project JSON"
              className="flex items-center gap-1.5 rounded-[3px] px-2 py-1 text-xs font-medium text-pf-text hover:bg-pf-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pf-copper transition-colors duration-100"
            >
              <FolderOpen size={13} className="text-pf-muted" />
              <span className="hidden sm:inline">Load JSON</span>
            </button>

            <button
              type="button"
              onClick={handleSaveProjectJson}
              title="Save Project JSON"
              className="flex items-center gap-1.5 rounded-[3px] px-2 py-1 text-xs font-medium text-pf-text hover:bg-pf-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pf-copper transition-colors duration-100"
            >
              <Save size={13} className="text-pf-muted" />
              <span className="hidden sm:inline">Save JSON</span>
            </button>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleImportProjectJson}
            className="hidden"
          />

          <div className="h-4 w-px bg-pf-border mx-0.5" />

          <button
            type="button"
            onClick={() => setShowAISettingsModal(true)}
            title="AI Copilot & MCP Bridge Settings"
            className="flex items-center gap-1.5 rounded border border-pf-border bg-pf-elevated px-2.5 py-1 text-xs font-medium text-pf-text hover:bg-pf-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pf-copper transition-colors duration-100"
          >
            {aiMode === 'mcp' && (
              <span
                className={`w-2 h-2 rounded-full ${
                  mcpStatus === 'connected' ? 'bg-pf-success' : 'bg-pf-subtle'
                }`}
              />
            )}
            <Settings size={13} className="text-pf-copper-hi" />
            <span>AI Settings</span>
          </button>

          <button
            type="button"
            onClick={() => setShowSandboxModal(true)}
            title="Open Live Character Test Sandbox"
            className="flex items-center gap-1.5 rounded border border-pf-copper/50 bg-pf-copper-tint/80 px-2.5 py-1 text-xs font-medium text-pf-copper-hi hover:bg-pf-copper-tint hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pf-copper transition-colors duration-100"
          >
            <Gamepad2 size={13} />
            <span>Test Sandbox</span>
          </button>

          <button
            type="button"
            disabled={sendingToEngine}
            onClick={() => void handleSendToVoksaEngine()}
            title="Push spritesheet + tags live to Voksa Engine (Ctrl+Shift+S)"
            className="flex items-center gap-1.5 rounded border border-[#5cd6ed]/50 bg-[#004e5a]/60 px-2.5 py-1 text-xs font-medium text-[#5cd6ed] hover:bg-[#004e5a] hover:text-white disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5cd6ed] transition-colors duration-100"
          >
            <Send size={13} />
            <span>{sendingToEngine ? 'Syncing...' : 'Send to Engine'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowExportModal(true)}
            title="Export PNG / Spritesheet / GIF / Game Engine ZIP (Ctrl+Shift+E quick export)"
            className="flex items-center gap-1.5 rounded bg-pf-copper px-3 py-1 text-xs font-semibold text-pf-copper-ink hover:bg-pf-copper-hi focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pf-copper-hi transition-colors duration-100 ml-0.5"
          >
            <Download size={13} />
            <span>Export</span>
          </button>
        </div>
      </header>

      {/* Main Studio Area: Left Toolbar+Palette | Center Canvas | Right Properties+Layers */}
      <div className="flex-1 flex overflow-hidden min-h-0">
        {/* Left Dock */}
        <Toolbar />
        <PalettePanel />

        {/* Center Zoomable Canvas + Floating Mini Preview */}
        <main className="flex-1 flex flex-col min-w-0 min-h-0">
          <CanvasViewport />
        </main>

        {/* Right Dock */}
        <aside className="w-[248px] shrink-0 border-l border-pf-border bg-pf-panel flex flex-col overflow-hidden">
          <ToolPropertiesPanel />
          <LayerPanel />
        </aside>

        {/* Collapsible AI Copilot Panel */}
        <AICopilotPanel />
      </div>

      {/* Bottom Animation Timeline */}
      <TimelinePanel />

      {/* Modals */}
      <NewProjectModal />
      <ResizeCanvasModal />
      <PaletteManagerModal />
      <ExportModal />
      <CharacterSandboxModal />
      <AISettingsModal />
    </div>
  );
}

export default App;
