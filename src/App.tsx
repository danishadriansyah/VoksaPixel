import React, { useEffect, useRef, useState } from 'react';
import {
  Download,
  FilePlus2,
  FolderOpen,
  Gamepad2,
  Maximize2,
  Save,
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
  const fileInputRef = useRef<HTMLInputElement | null>(null);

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

      if (ctrlOrMeta || e.altKey) return;

      switch (key) {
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
        case 'x':
          state.swapColors();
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
          state.togglePlaying();
          break;
        case ',':
        case 'arrowleft':
          state.setActiveFrameIndex(
            (state.activeFrameIndex - 1 + state.project.frames.length) %
              state.project.frames.length
          );
          break;
        case '.':
        case 'arrowright':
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
    <div className="h-screen w-screen flex flex-col bg-[#16171d] text-[#e4e6ef] overflow-hidden">
      {/* Top Studio Header Bar */}
      <header className="h-10 shrink-0 border-b border-[#292c38] bg-[#1c1e26] px-3 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex items-center gap-2 shrink-0">
            <div
              aria-hidden="true"
              className="w-5 h-5 rounded-[2px] bg-[#c4511a] border border-[#f09a56]/50 grid grid-cols-2 grid-rows-2 p-[3px] gap-[2px]"
            >
              <span className="bg-[#fff4ea]" />
              <span className="bg-[#fff4ea]/45" />
              <span className="bg-[#fff4ea]/75" />
              <span className="bg-transparent" />
            </div>
            <span className="text-xs font-bold tracking-wide text-white">
              PIXELFORGE
            </span>
          </div>

          <div className="h-4 w-px bg-[#2f3343]" />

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
              className="rounded border border-[#c4511a] bg-[#14161d] px-2 py-0.5 text-xs text-white focus:outline-none w-48"
            />
          ) : (
            <button
              type="button"
              onClick={() => setEditingTitle(true)}
              title="Click to rename sprite"
              className="text-xs text-[#cfd4e8] hover:text-white truncate max-w-52 px-1.5 py-0.5 rounded hover:bg-[#262a37] transition-colors"
            >
              {project.name}
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowStartupModal(true)}
            className="flex items-center gap-1.5 rounded border border-[#303445] bg-[#232632] px-2.5 py-1 text-xs text-[#dfe3f5] hover:bg-[#2d3142] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c4511a] transition-colors"
          >
            <FilePlus2 size={13} />
            <span>New</span>
          </button>

          <button
            type="button"
            onClick={() => setShowResizeModal(true)}
            title="Resize Canvas Dimensions"
            className="flex items-center gap-1.5 rounded border border-[#303445] bg-[#232632] px-2.5 py-1 text-xs text-[#dfe3f5] hover:bg-[#2d3142] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c4511a] transition-colors"
          >
            <Maximize2 size={13} />
            <span className="hidden md:inline">Resize</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            title="Import Project JSON"
            className="flex items-center gap-1.5 rounded border border-[#303445] bg-[#232632] px-2.5 py-1 text-xs text-[#dfe3f5] hover:bg-[#2d3142] transition-colors"
          >
            <FolderOpen size={13} />
            <span className="hidden sm:inline">Load JSON</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleImportProjectJson}
            className="hidden"
          />

          <button
            type="button"
            onClick={handleSaveProjectJson}
            title="Save Project JSON"
            className="flex items-center gap-1.5 rounded border border-[#303445] bg-[#232632] px-2.5 py-1 text-xs text-[#dfe3f5] hover:bg-[#2d3142] transition-colors"
          >
            <Save size={13} />
            <span className="hidden sm:inline">Save JSON</span>
          </button>

          <button
            type="button"
            onClick={() => setShowAISettingsModal(true)}
            title="AI Copilot & MCP Bridge Settings"
            className="flex items-center gap-1.5 rounded border border-[#303445] bg-[#232632] px-2.5 py-1 text-xs text-[#dfe3f5] hover:bg-[#2d3142] transition-colors"
          >
            <Settings size={13} className="text-[#f09a56]" />
            <span>AI Settings</span>
            {aiMode === 'mcp' && (
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  mcpStatus === 'connected' ? 'bg-[#20c997]' : 'bg-[#676e88]'
                }`}
              />
            )}
          </button>

          <button
            type="button"
            onClick={() => setShowSandboxModal(true)}
            title="Open Live Character Test Sandbox"
            className="flex items-center gap-1.5 rounded border border-[#734227] bg-[#2a1f1a] px-2.5 py-1 text-xs font-medium text-[#f7bc86] hover:bg-[#382720] hover:text-white transition-colors"
          >
            <Gamepad2 size={13} />
            <span>Test Sandbox</span>
          </button>

          <button
            type="button"
            onClick={() => setShowExportModal(true)}
            title="Export PNG / Spritesheet / GIF / Game Engine ZIP (Ctrl+Shift+E quick export)"
            className="flex items-center gap-1.5 rounded bg-[#c4511a] px-3 py-1 text-xs font-semibold text-white hover:bg-[#a94314] transition-colors ml-1"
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
        <aside className="w-60 shrink-0 border-l border-[#292c38] bg-[#1a1c24] flex flex-col overflow-hidden">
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
