import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  CopyPlus,
  Eye,
  EyeOff,
  Layers,
  Pause,
  Pencil,
  Play,
  Plus,
  Repeat,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { celHasContent } from '../engine/renderer';
import { getEnabledFramesInRange } from '../engine/sandboxController';
import { useEditorStore } from '../store/useEditorStore';
import type { FrameTag } from '../types/editor';

const TAG_COLORS = [
  '#c4511a',
  '#20c997',
  '#fcc419',
  '#ff6b6b',
  '#cc5de8',
  '#3bc9db',
  '#ff922b',
  '#94d82d',
];

const TAG_SUGGESTIONS = [
  'idle',
  'walk',
  'jump',
  'attack',
  'walk_up',
  'walk_down',
  'walk_side',
  'idle_up',
  'idle_down',
  'idle_side',
  'dash',
  'hurt',
];

const FRAME_COL_PX = 44; // matches w-11 min-w-11

interface TagWithLane {
  tag: FrameTag;
  lane: number;
}

function assignTagLanes(tags: FrameTag[]): { items: TagWithLane[]; laneCount: number } {
  const sorted = [...tags].sort((a, b) => a.from - b.from || b.to - a.to);
  const laneEnds: number[] = [];
  const items: TagWithLane[] = [];

  for (const tag of sorted) {
    let placedLane = -1;
    for (let i = 0; i < laneEnds.length; i++) {
      if (laneEnds[i] < tag.from) {
        placedLane = i;
        laneEnds[i] = tag.to;
        break;
      }
    }
    if (placedLane === -1) {
      placedLane = laneEnds.length;
      laneEnds.push(tag.to);
    }
    items.push({ tag, lane: placedLane });
  }

  return { items, laneCount: Math.max(1, laneEnds.length) };
}

export const TimelinePanel: React.FC = () => {
  const project = useEditorStore((s) => s.project);
  const activeLayerId = useEditorStore((s) => s.activeLayerId);
  const activeFrameIndex = useEditorStore((s) => s.activeFrameIndex);
  const activeTagLoopId = useEditorStore((s) => s.activeTagLoopId);
  const isPlaying = useEditorStore((s) => s.isPlaying);
  const fps = useEditorStore((s) => s.fps);
  const onionSkin = useEditorStore((s) => s.onionSkin);

  const setActiveLayerId = useEditorStore((s) => s.setActiveLayerId);
  const setActiveFrameIndex = useEditorStore((s) => s.setActiveFrameIndex);
  const setActiveTagLoopId = useEditorStore((s) => s.setActiveTagLoopId);
  const togglePlaying = useEditorStore((s) => s.togglePlaying);
  const setFps = useEditorStore((s) => s.setFps);
  const toggleOnionSkin = useEditorStore((s) => s.toggleOnionSkin);
  const executeCommands = useEditorStore((s) => s.executeCommands);

  // Frame range selection (0-based inclusive)
  const [rangeAnchor, setRangeAnchor] = useState<number>(0);
  const [rangeEnd, setRangeEnd] = useState<number>(0);
  const isSelectingRangeRef = useRef(false);

  // Tag editor modal state
  const [tagDialog, setTagDialog] = useState<{
    mode: 'create' | 'edit';
    tagId?: string;
    name: string;
    from: number;
    to: number;
    color: string;
  } | null>(null);

  const frameCount = project.frames.length;
  const clampedAnchor = Math.max(0, Math.min(frameCount - 1, rangeAnchor));
  const clampedEnd = Math.max(0, Math.min(frameCount - 1, rangeEnd));
  const selFrom = Math.min(clampedAnchor, clampedEnd);
  const selTo = Math.max(clampedAnchor, clampedEnd);

  const activeLoopTag = useMemo(
    () =>
      activeTagLoopId
        ? project.frameTags.find((t) => t.id === activeTagLoopId) ?? null
        : null,
    [activeTagLoopId, project.frameTags]
  );

  // Playback loop via requestAnimationFrame delta accumulator (skips muted frames & respects tag loop)
  useEffect(() => {
    if (!isPlaying) return;

    const frameDuration = 1000 / Math.max(1, fps);
    let lastTime = performance.now();
    let acc = 0;
    let rafId = 0;

    const tick = (now: number) => {
      acc += now - lastTime;
      lastTime = now;

      if (acc >= frameDuration) {
        const steps = Math.floor(acc / frameDuration);
        acc -= steps * frameDuration;
        const st = useEditorStore.getState();
        const total = st.project.frames.length;
        if (total > 0) {
          const loopTag = st.activeTagLoopId
            ? st.project.frameTags.find((t) => t.id === st.activeTagLoopId)
            : null;
          const minF = loopTag ? Math.max(0, loopTag.from) : 0;
          const maxF = loopTag ? Math.min(total - 1, loopTag.to) : total - 1;
          const activeList = getEnabledFramesInRange(st.project.frames, minF, maxF);

          if (activeList.length <= 1) {
            const target = activeList[0] ?? 0;
            if (st.activeFrameIndex !== target) {
              st.setActiveFrameIndex(target);
            }
          } else {
            const pos = activeList.indexOf(st.activeFrameIndex);
            const nextPos = pos === -1 ? 0 : (pos + steps) % activeList.length;
            st.setActiveFrameIndex(activeList[nextPos]);
          }
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, fps, project.frames.length]);

  useEffect(() => {
    const onPointerUp = () => {
      isSelectingRangeRef.current = false;
    };
    window.addEventListener('pointerup', onPointerUp);
    return () => window.removeEventListener('pointerup', onPointerUp);
  }, []);

  // Capture Escape and isolate global editor shortcuts while Animation Tag modal is open
  useEffect(() => {
    if (!tagDialog) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setTagDialog(null);
        return;
      }
      e.stopPropagation();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [tagDialog]);

  const stepFrame = (delta: number) => {
    const minF = activeLoopTag ? activeLoopTag.from : 0;
    const maxF = activeLoopTag ? activeLoopTag.to : frameCount - 1;
    const span = Math.max(1, maxF - minF + 1);
    const offset = activeFrameIndex - minF;
    const next =
      activeFrameIndex < minF || activeFrameIndex > maxF
        ? minF
        : minF + (((offset + delta) % span) + span) % span;
    setActiveFrameIndex(next);
    setRangeAnchor(next);
    setRangeEnd(next);
  };

  const openCreateTagDialog = () => {
    const nextColor = TAG_COLORS[project.frameTags.length % TAG_COLORS.length];
    setTagDialog({
      mode: 'create',
      name: project.frameTags.length === 0 ? 'idle' : `anim_${project.frameTags.length + 1}`,
      from: selFrom,
      to: selTo,
      color: nextColor,
    });
  };

  const openEditTagDialog = (tag: FrameTag) => {
    setTagDialog({
      mode: 'edit',
      tagId: tag.id,
      name: tag.name,
      from: tag.from,
      to: tag.to,
      color: tag.color,
    });
  };

  const submitTagDialog = (e: React.FormEvent) => {
    e.preventDefault();
    if (!tagDialog) return;
    const from = Math.max(0, Math.min(frameCount - 1, Math.min(tagDialog.from, tagDialog.to)));
    const to = Math.max(0, Math.min(frameCount - 1, Math.max(tagDialog.from, tagDialog.to)));
    const name = tagDialog.name.trim() || 'tag';

    if (tagDialog.mode === 'create') {
      executeCommands([
        {
          type: 'CREATE_FRAME_TAG',
          name,
          from,
          to,
          color: tagDialog.color,
        },
      ]);
    } else if (tagDialog.tagId) {
      executeCommands([
        {
          type: 'UPDATE_FRAME_TAG',
          tagId: tagDialog.tagId,
          patch: { name, from, to, color: tagDialog.color },
        },
      ]);
    }
    setTagDialog(null);
  };

  const { items: laneTags, laneCount } = useMemo(
    () => assignTagLanes(project.frameTags),
    [project.frameTags]
  );

  const reversedLayers = [...project.layers].reverse();
  const tagTrackHeight = project.frameTags.length > 0 ? laneCount * 20 + 6 : 24;
  const enabledCount = project.frames.filter((f) => f.enabled !== false).length;

  return (
    <section className="relative h-56 shrink-0 border-t border-[#292c38] bg-[#181a22] flex flex-col overflow-hidden">
      {/* Timeline Header Bar — Clean Spacing & Zero Cramped Overlaps */}
      <div className="min-h-10 shrink-0 border-b border-[#292c38] bg-[#1d1f28] px-3 py-1.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#aeb4cd] mr-1">
            Timeline
          </span>

          {/* Playback Controls */}
          <div className="flex items-center rounded border border-[#323647] bg-[#15171f] overflow-hidden">
            <button
              type="button"
              onClick={() => stepFrame(-1)}
              title="Previous Frame (<)"
              aria-label="Previous Frame"
              className="p-1.5 text-[#cfd4e8] hover:bg-[#272a38] hover:text-white transition-colors"
            >
              <ChevronLeft size={13} />
            </button>
            <button
              type="button"
              onClick={togglePlaying}
              title={isPlaying ? 'Pause Animation (Enter)' : 'Play Animation (Enter)'}
              className={`px-2.5 py-1 flex items-center gap-1 text-xs font-medium transition-colors ${
                isPlaying
                  ? 'bg-[#e03131]/90 text-white hover:bg-[#e03131]'
                  : 'bg-[#c4511a] text-white hover:bg-[#a94314]'
              }`}
            >
              {isPlaying ? <Pause size={12} /> : <Play size={12} />}
              <span>{isPlaying ? 'Pause' : 'Play'}</span>
            </button>
            <button
              type="button"
              onClick={() => stepFrame(1)}
              title="Next Frame (>)"
              aria-label="Next Frame"
              className="p-1.5 text-[#cfd4e8] hover:bg-[#272a38] hover:text-white transition-colors"
            >
              <ChevronRight size={13} />
            </button>
          </div>

          {/* FPS Control */}
          <div className="flex items-center gap-2 bg-[#15171f] border border-[#2f3344] rounded px-2.5 py-1">
            <span className="text-[10px] font-semibold text-[#9ca3bc] uppercase">FPS</span>
            <input
              type="range"
              aria-label="Playback FPS"
              min={1}
              max={24}
              value={fps}
              onChange={(e) => setFps(Number(e.target.value))}
              className="w-16 h-1.5 accent-[#c4511a] cursor-pointer"
            />
            <span className="w-5 text-right text-[11px] font-mono text-[#eef1fa]">
              {fps}
            </span>
          </div>

          {/* Onion Skinning Toggle */}
          <button
            type="button"
            onClick={toggleOnionSkin}
            aria-pressed={onionSkin}
            title="Onion Skinning (Prev Frame: Red, Next Frame: Blue)"
            className={`flex items-center gap-1.5 rounded border px-2.5 py-1 text-[11px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c4511a] ${
              onionSkin
                ? 'bg-[#c4511a]/20 border-[#c4511a]/60 text-[#f7bc86]'
                : 'bg-[#15171f] border-[#2f3344] text-[#aeb4cd] hover:text-white hover:border-[#454b64]'
            }`}
          >
            <Layers size={12} />
            <span>Onion</span>
            <span className="flex items-center gap-0.5">
              <span className="w-1.5 h-1.5 rounded-full bg-[#ff4057]" />
              <span className="w-1.5 h-1.5 rounded-full bg-[#3898ff]" />
            </span>
          </button>

          {/* Active Tag Loop Pill */}
          {activeLoopTag && (
            <div
              className="flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] text-white"
              style={{
                backgroundColor: `${activeLoopTag.color}28`,
                borderColor: `${activeLoopTag.color}aa`,
              }}
            >
              <Repeat size={11} />
              <span className="font-medium">{activeLoopTag.name}</span>
              <span className="font-mono text-[10px] opacity-85">
                [{activeLoopTag.from + 1}–{activeLoopTag.to + 1}]
              </span>
              <button
                type="button"
                onClick={() => setActiveTagLoopId(null)}
                title="Clear tag playback loop"
                aria-label="Clear tag playback loop"
                className="ml-0.5 rounded hover:bg-black/30 p-0.5"
              >
                <X size={10} />
              </button>
            </div>
          )}
        </div>

        {/* Frame & Tag Actions */}
        <div className="flex items-center gap-1.5">
          <span className="text-[11px] font-mono text-[#9ca3bc] mr-1">
            Frame {activeFrameIndex + 1}/{frameCount}
            {enabledCount < frameCount && (
              <span className="text-[#fcc419] ml-1">({enabledCount} active)</span>
            )}
          </span>

          <button
            type="button"
            onClick={openCreateTagDialog}
            title="Create Animation Tag for selected frame range (drag or Shift+Click frame numbers)"
            className="flex items-center gap-1 rounded border border-[#734227] bg-[#2a1f1a] px-2.5 py-1 text-[11px] text-[#f7bc86] hover:bg-[#382720] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c4511a] transition-colors"
          >
            <Tag size={11} />
            <span>
              + Tag {selFrom === selTo ? `[${selFrom + 1}]` : `[${selFrom + 1}–${selTo + 1}]`}
            </span>
          </button>

          <button
            type="button"
            onClick={() =>
              executeCommands([{ type: 'ADD_FRAME', afterIndex: activeFrameIndex }])
            }
            title="Add Empty Frame"
            className="flex items-center gap-1 rounded border border-[#34394d] bg-[#242734] px-2 py-1 text-[11px] text-[#dfe3f5] hover:bg-[#2f3344] transition-colors"
          >
            <Plus size={12} />
            <span>Add</span>
          </button>
          <button
            type="button"
            onClick={() =>
              executeCommands([
                { type: 'DUPLICATE_FRAME', frameIndex: activeFrameIndex },
              ])
            }
            title="Duplicate Active Frame"
            className="flex items-center gap-1 rounded border border-[#34394d] bg-[#242734] px-2 py-1 text-[11px] text-[#dfe3f5] hover:bg-[#2f3344] transition-colors"
          >
            <CopyPlus size={12} />
            <span>Dup</span>
          </button>
          <button
            type="button"
            disabled={frameCount <= 1}
            onClick={() =>
              executeCommands([{ type: 'DELETE_FRAME', frameIndex: activeFrameIndex }])
            }
            title="Delete Active Frame"
            className="flex items-center gap-1 rounded border border-[#34394d] bg-[#242734] px-2 py-1 text-[11px] text-[#dfe3f5] hover:bg-[#3b252c] hover:border-[#e03131]/50 hover:text-[#ffa8a8] disabled:opacity-35 disabled:pointer-events-none transition-colors"
          >
            <Trash2 size={12} />
            <span>Del</span>
          </button>
        </div>
      </div>

      {/* Layer × Frame Matrix with Tag Bar & Per-Frame Mute Toggle */}
      <div className="flex-1 overflow-auto min-h-0">
        <table className="border-collapse min-w-full text-xs">
          <thead className="sticky top-0 z-10 bg-[#1c1e27]">
            {/* Animation Tags Row */}
            <tr>
              <th className="sticky left-0 z-20 w-36 min-w-36 bg-[#191b23] border-b border-r border-[#292c38] px-2.5 py-1 text-left text-[10px] font-semibold uppercase tracking-wider text-[#9ca3bc]">
                Tags
              </th>
              {project.frameTags.length === 0 ? (
                <th
                  colSpan={frameCount + 1}
                  className="border-b border-[#272a36] bg-[#15171e] px-2.5 py-0 text-left align-middle whitespace-nowrap"
                  style={{ height: tagTrackHeight }}
                >
                  <span className="text-[10px] font-normal text-[#848aa6]">
                    Drag or Shift+Click frame numbers, then click + Tag
                  </span>
                </th>
              ) : (
                <>
                  <th
                    colSpan={frameCount}
                    className="relative border-b border-r border-[#272a36] bg-[#15171e] p-0 text-left align-top"
                    style={{ height: tagTrackHeight }}
                  >
                    <div
                      className="relative"
                      style={{
                        width: frameCount * FRAME_COL_PX,
                        height: tagTrackHeight,
                      }}
                    >
                      {laneTags.map(({ tag, lane }) => {
                        const isLooping = activeTagLoopId === tag.id;
                        const left = tag.from * FRAME_COL_PX + 2;
                        const width = Math.max(28, (tag.to - tag.from + 1) * FRAME_COL_PX - 4);
                        const top = lane * 20 + 3;

                        return (
                          <div
                            key={tag.id}
                            style={{
                              left,
                              top,
                              width,
                              height: 17,
                              backgroundColor: isLooping ? `${tag.color}55` : `${tag.color}30`,
                              borderColor: isLooping ? '#ffffff' : tag.color,
                            }}
                            className={`group absolute rounded-sm border flex items-center justify-between gap-0.5 select-none transition-colors ${
                              isLooping ? 'ring-1 ring-white/40 z-10' : 'hover:brightness-125'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                if (isLooping) {
                                  setActiveTagLoopId(null);
                                } else {
                                  setActiveTagLoopId(tag.id);
                                  if (activeFrameIndex < tag.from || activeFrameIndex > tag.to) {
                                    setActiveFrameIndex(tag.from);
                                  }
                                }
                              }}
                              onDoubleClick={() => openEditTagDialog(tag)}
                              title={`${tag.name} (${tag.from + 1}–${tag.to + 1}) · Click to loop, double-click to edit`}
                              className="flex-1 min-w-0 px-1.5 h-full flex items-center gap-1 text-left"
                            >
                              {isLooping && (
                                <Repeat size={9} className="shrink-0 text-white" />
                              )}
                              <span className="truncate text-[10px] font-semibold text-white leading-none">
                                {tag.name}
                              </span>
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditTagDialog(tag)}
                              title={`Edit ${tag.name}`}
                              aria-label={`Edit tag ${tag.name}`}
                              className="hidden group-hover:flex shrink-0 rounded p-0.5 mr-0.5 text-white/90 hover:bg-black/35"
                            >
                              <Pencil size={9} />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </th>
                  <th className="border-b border-[#272a36] bg-[#15171e] w-full" />
                </>
              )}
            </tr>

            {/* Frame Numbers + Active/Mute Toggle Row */}
            <tr>
              <th className="sticky left-0 z-20 w-36 min-w-36 bg-[#1c1e27] border-b border-r border-[#292c38] px-2.5 py-1 text-left text-[10px] font-semibold uppercase text-[#9ca3bc]">
                Layer \ Frame
              </th>
              {project.frames.map((frame, fIdx) => {
                const isActiveCol = fIdx === activeFrameIndex;
                const isEnabled = frame.enabled !== false;
                const inRange = fIdx >= selFrom && fIdx <= selTo && selFrom !== selTo;
                return (
                  <th
                    key={frame.id}
                    className={`w-11 min-w-11 border-b border-r border-[#272a36] p-0 select-none transition-colors ${
                      isActiveCol
                        ? 'bg-[#c4511a]/35 text-white'
                        : inRange
                        ? 'bg-[#c4511a]/15 text-[#f7bc86]'
                        : !isEnabled
                        ? 'bg-[#14161d] text-[#7c829b] opacity-60'
                        : 'text-[#aeb4cd] hover:bg-[#252836] hover:text-white'
                    }`}
                  >
                    <div className="flex items-center justify-between px-1 py-1 gap-0.5">
                      <button
                        type="button"
                        onPointerDown={(e) => {
                          if (e.shiftKey) {
                            setRangeEnd(fIdx);
                          } else {
                            isSelectingRangeRef.current = true;
                            setRangeAnchor(fIdx);
                            setRangeEnd(fIdx);
                          }
                          setActiveFrameIndex(fIdx);
                        }}
                        onPointerEnter={() => {
                          if (isSelectingRangeRef.current) {
                            setRangeEnd(fIdx);
                          }
                        }}
                        title={`Select Frame ${fIdx + 1} (Drag or Shift+Click for range)`}
                        className={`flex-1 font-mono text-[11px] text-center ${
                          isActiveCol ? 'font-bold' : ''
                        } ${!isEnabled ? 'line-through opacity-75' : ''}`}
                      >
                        {fIdx + 1}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          executeCommands([
                            {
                              type: 'UPDATE_FRAME',
                              frameIndex: fIdx,
                              patch: { enabled: !isEnabled },
                            },
                          ])
                        }
                        aria-pressed={isEnabled}
                        aria-label={
                          isEnabled
                            ? `Disable frame ${fIdx + 1} in playback and export`
                            : `Enable frame ${fIdx + 1} in playback and export`
                        }
                        title={
                          isEnabled
                            ? 'Frame Active (click to mute from playback/export)'
                            : 'Frame Muted (click to re-enable)'
                        }
                        className={`rounded p-0.5 hover:bg-black/30 ${
                          isEnabled ? 'text-[#f09a56]' : 'text-[#848aa6]'
                        }`}
                      >
                        {isEnabled ? <Eye size={10} /> : <EyeOff size={10} />}
                      </button>
                    </div>
                  </th>
                );
              })}
              <th className="border-b border-[#272a36] w-full" />
            </tr>
          </thead>

          <tbody>
            {reversedLayers.map((layer) => {
              const isLayerActive = layer.id === activeLayerId;
              return (
                <tr key={layer.id} className="h-7">
                  <td
                    className={`sticky left-0 z-10 border-b border-r border-[#272a36] p-0 max-w-36 transition-colors ${
                      isLayerActive
                        ? 'bg-[#2c221d] text-white font-medium'
                        : 'bg-[#1a1c24] text-[#aeb4cd] hover:bg-[#222531]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setActiveLayerId(layer.id)}
                      className="w-full h-7 px-2.5 text-left truncate flex items-center"
                    >
                      <span className={`truncate ${!layer.visible ? 'opacity-50 line-through' : ''}`}>
                        {layer.name}
                      </span>
                    </button>
                  </td>

                  {project.frames.map((frame, fIdx) => {
                    const layerFrame = layer.frames[fIdx];
                    const hasPixels = layerFrame ? celHasContent(layerFrame.cel) : false;
                    const isActiveCell = isLayerActive && fIdx === activeFrameIndex;
                    const isActiveFrame = fIdx === activeFrameIndex;
                    const isEnabled = frame.enabled !== false;

                    return (
                      <td
                        key={`${layer.id}:${frame.id}`}
                        className={`border-b border-r border-[#252834] p-0 text-center transition-colors ${
                          isActiveCell
                            ? 'bg-[#c4511a]/35 ring-1 ring-inset ring-[#f09a56]'
                            : isActiveFrame
                            ? 'bg-[#252837]/75 hover:bg-[#2e3244]'
                            : !isEnabled
                            ? 'bg-[#14161c]/70 hover:bg-[#1c1f28]'
                            : 'hover:bg-[#232632]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setActiveLayerId(layer.id);
                            setActiveFrameIndex(fIdx);
                            setRangeAnchor(fIdx);
                            setRangeEnd(fIdx);
                          }}
                          aria-label={`Select ${layer.name} frame ${fIdx + 1}`}
                          className={`w-full h-7 flex items-center justify-center ${
                            !isEnabled ? 'opacity-45' : ''
                          }`}
                        >
                          <span
                            className={`inline-block w-2.5 h-2.5 rounded-full transition-transform ${
                              hasPixels
                                ? isActiveCell
                                  ? 'bg-white scale-110'
                                  : 'bg-[#f09a56]'
                                : 'border border-[#5a617a]'
                            }`}
                          />
                        </button>
                      </td>
                    );
                  })}

                  <td className="border-b border-[#252834]" />
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Create / Edit Animation Tag Dialog */}
      {tagDialog && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="tag-dialog-title"
        >
          <form
            onSubmit={submitTagDialog}
            className="w-full max-w-sm rounded-lg border border-[#383c4a] bg-[#1c1e27] overflow-hidden"
          >
            <div className="flex items-center justify-between border-b border-[#2a2d3a] bg-[#21242f] px-3.5 py-2.5">
              <div className="flex items-center gap-2">
                <Tag size={14} className="text-[#f09a56]" />
                <span id="tag-dialog-title" className="text-xs font-semibold text-white">
                  {tagDialog.mode === 'create' ? 'Create Animation Tag' : 'Edit Animation Tag'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setTagDialog(null)}
                aria-label="Close Tag Dialog"
                className="rounded p-1 text-[#9ca3bc] hover:bg-[#2d3140] hover:text-white"
              >
                <X size={14} />
              </button>
            </div>

            <div className="p-3.5 flex flex-col gap-3 text-xs">
              <div className="flex flex-col gap-1">
                <label className="text-[#cfd4e8] font-medium">Tag Name</label>
                <input
                  type="text"
                  autoFocus
                  value={tagDialog.name}
                  onChange={(e) =>
                    setTagDialog((d) => (d ? { ...d, name: e.target.value } : d))
                  }
                  placeholder="e.g. idle, walk, jump, attack"
                  className="rounded border border-[#323648] bg-[#14161d] px-2.5 py-1.5 text-white focus:border-[#c4511a] focus:outline-none"
                />
                <div className="flex flex-wrap gap-1 mt-1">
                  {TAG_SUGGESTIONS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() =>
                        setTagDialog((d) => (d ? { ...d, name: preset } : d))
                      }
                      className={`rounded px-1.5 py-0.5 text-[10px] font-mono border transition-colors ${
                        tagDialog.name === preset
                          ? 'bg-[#c4511a]/25 border-[#c4511a] text-white'
                          : 'bg-[#161820] border-[#2c3040] text-[#9ca3bc] hover:text-white'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="flex flex-col gap-1">
                  <label className="text-[#cfd4e8] font-medium">From Frame</label>
                  <input
                    type="number"
                    min={1}
                    max={frameCount}
                    value={tagDialog.from + 1}
                    onChange={(e) =>
                      setTagDialog((d) =>
                        d
                          ? {
                              ...d,
                              from: Math.max(0, Math.min(frameCount - 1, Number(e.target.value) - 1)),
                            }
                          : d
                      )
                    }
                    className="rounded border border-[#323648] bg-[#14161d] px-2.5 py-1 font-mono text-white focus:border-[#c4511a] focus:outline-none"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-[#cfd4e8] font-medium">To Frame</label>
                  <input
                    type="number"
                    min={1}
                    max={frameCount}
                    value={tagDialog.to + 1}
                    onChange={(e) =>
                      setTagDialog((d) =>
                        d
                          ? {
                              ...d,
                              to: Math.max(0, Math.min(frameCount - 1, Number(e.target.value) - 1)),
                            }
                          : d
                      )
                    }
                    className="rounded border border-[#323648] bg-[#14161d] px-2.5 py-1 font-mono text-white focus:border-[#c4511a] focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-[#cfd4e8] font-medium">Tag Color</label>
                <div className="flex items-center gap-1.5">
                  {TAG_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() =>
                        setTagDialog((d) => (d ? { ...d, color: c } : d))
                      }
                      className={`w-5 h-5 rounded-sm border transition-transform hover:scale-110 ${
                        tagDialog.color === c ? 'border-white ring-1 ring-white' : 'border-black/40'
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                  <input
                    type="color"
                    value={tagDialog.color}
                    onChange={(e) =>
                      setTagDialog((d) => (d ? { ...d, color: e.target.value } : d))
                    }
                    className="ml-auto w-7 h-6 rounded border border-[#3a3e52] bg-transparent cursor-pointer"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-[#2a2d3a]">
                {tagDialog.mode === 'edit' && tagDialog.tagId ? (
                  <button
                    type="button"
                    onClick={() => {
                      if (tagDialog.tagId) {
                        executeCommands([
                          { type: 'DELETE_FRAME_TAG', tagId: tagDialog.tagId },
                        ]);
                      }
                      setTagDialog(null);
                    }}
                    className="flex items-center gap-1 rounded border border-[#e03131]/50 bg-[#3a242b] px-2.5 py-1.5 text-xs text-[#ffa8a8] hover:bg-[#4d2c35]"
                  >
                    <Trash2 size={12} />
                    <span>Delete</span>
                  </button>
                ) : (
                  <span />
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setTagDialog(null)}
                    className="rounded border border-[#323648] bg-[#222531] px-3 py-1.5 text-xs text-[#dfe3f5] hover:bg-[#2c3040]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="rounded bg-[#c4511a] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#a94314]"
                  >
                    {tagDialog.mode === 'create' ? 'Create Tag' : 'Save'}
                  </button>
                </div>
              </div>
            </div>
          </form>
        </div>
      )}
    </section>
  );
};
