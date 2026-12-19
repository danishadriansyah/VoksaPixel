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
    <section className="relative h-52 shrink-0 border-t border-pf-border bg-pf-bar flex flex-col overflow-hidden">
      {/* Timeline Header Bar — Stitch Pro Studio Compact */}
      <div className="min-h-9 shrink-0 border-b border-pf-border bg-pf-panel px-3 py-1 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-pf-muted mr-0.5">
            Timeline
          </span>

          {/* Segmented Playback Controls */}
          <div className="flex items-center rounded border border-pf-border bg-pf-well p-0.5 gap-0.5">
            <button
              type="button"
              onClick={() => stepFrame(-1)}
              title="Previous Frame (<)"
              aria-label="Previous Frame"
              className="rounded-[3px] p-1 text-pf-text hover:bg-pf-elevated transition-colors duration-100"
            >
              <ChevronLeft size={13} />
            </button>
            <button
              type="button"
              onClick={togglePlaying}
              title={isPlaying ? 'Pause Animation (Enter)' : 'Play Animation (Enter)'}
              className={`rounded-[3px] px-2.5 py-0.5 flex items-center gap-1 text-xs font-semibold transition-colors duration-100 ${
                isPlaying
                  ? 'bg-pf-danger text-pf-well hover:opacity-90'
                  : 'bg-pf-copper text-pf-copper-ink hover:bg-pf-copper-hi'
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
              className="rounded-[3px] p-1 text-pf-text hover:bg-pf-elevated transition-colors duration-100"
            >
              <ChevronRight size={13} />
            </button>
          </div>

          <div className="h-4 w-px bg-pf-border" />

          {/* FPS Control */}
          <div className="flex items-center gap-2 bg-pf-well border border-pf-border rounded px-2.5 py-1">
            <span className="text-[10px] font-semibold text-pf-muted uppercase">FPS</span>
            <input
              type="range"
              aria-label="Playback FPS"
              min={1}
              max={24}
              value={fps}
              onChange={(e) => setFps(Number(e.target.value))}
              className="pf-slider w-16 cursor-pointer"
            />
            <span className="w-5 text-right text-[11px] font-mono tabular-nums text-pf-text">
              {fps}
            </span>
          </div>

          {/* Onion Skinning Toggle */}
          <button
            type="button"
            onClick={toggleOnionSkin}
            aria-pressed={onionSkin}
            title="Onion Skinning (Prev Frame: Red, Next Frame: Blue)"
            className={`flex items-center gap-1.5 rounded border px-2.5 py-1 text-[11px] font-medium transition-colors duration-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pf-copper ${
              onionSkin
                ? 'bg-pf-copper-tint border-pf-copper text-pf-copper-hi'
                : 'bg-pf-elevated/70 border-pf-border text-pf-muted hover:text-pf-text hover:bg-pf-elevated'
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
              <span className="font-mono tabular-nums text-[10px] opacity-85">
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
          <span className="text-[11px] font-mono tabular-nums text-pf-copper-hi mr-1">
            Frame {activeFrameIndex + 1}/{frameCount}
            {enabledCount < frameCount && (
              <span className="text-pf-warning ml-1">({enabledCount} active)</span>
            )}
          </span>

          <button
            type="button"
            onClick={openCreateTagDialog}
            title="Create Animation Tag for selected frame range (drag or Shift+Click frame numbers)"
            className="flex items-center gap-1 rounded border border-pf-copper/60 bg-pf-copper-tint px-2 py-1 text-[11px] font-medium text-pf-copper-hi hover:bg-pf-copper hover:text-pf-copper-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pf-copper transition-colors duration-100"
          >
            <Tag size={11} />
            <span className="tabular-nums">
              + Tag {selFrom === selTo ? `[${selFrom + 1}]` : `[${selFrom + 1}–${selTo + 1}]`}
            </span>
          </button>

          {/* Segmented Frame Edit Actions */}
          <div className="inline-flex items-center rounded border border-pf-border bg-pf-well p-0.5 gap-0.5">
            <button
              type="button"
              onClick={() =>
                executeCommands([{ type: 'ADD_FRAME', afterIndex: activeFrameIndex }])
              }
              title="Add Empty Frame"
              className="flex items-center gap-1 rounded-[3px] px-2 py-0.5 text-[11px] font-medium text-pf-text hover:bg-pf-elevated transition-colors duration-100"
            >
              <Plus size={11} />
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
              className="flex items-center gap-1 rounded-[3px] px-2 py-0.5 text-[11px] font-medium text-pf-text hover:bg-pf-elevated transition-colors duration-100"
            >
              <CopyPlus size={11} />
              <span>Dup</span>
            </button>
            <button
              type="button"
              disabled={frameCount <= 1}
              onClick={() =>
                executeCommands([{ type: 'DELETE_FRAME', frameIndex: activeFrameIndex }])
              }
              title="Delete Active Frame"
              className="flex items-center gap-1 rounded-[3px] px-2 py-0.5 text-[11px] font-medium text-pf-muted hover:bg-[#3a1f22] hover:text-pf-danger disabled:opacity-35 disabled:pointer-events-none transition-colors duration-100"
            >
              <Trash2 size={11} />
              <span>Del</span>
            </button>
          </div>
        </div>
      </div>

      {/* Layer × Frame Matrix with Tag Bar & Per-Frame Mute Toggle */}
      <div className="flex-1 overflow-auto min-h-0 bg-pf-well">
        <table className="border-collapse min-w-full text-xs">
          <thead className="sticky top-0 z-10 bg-pf-panel">
            {/* Animation Tags Row */}
            <tr>
              <th className="sticky left-0 z-20 w-36 min-w-36 bg-pf-panel border-b border-r border-pf-border px-2.5 py-1 text-left text-[10px] font-semibold uppercase tracking-wider text-pf-muted">
                Tags
              </th>
              {project.frameTags.length === 0 ? (
                <th
                  colSpan={frameCount + 1}
                  className="border-b border-pf-border bg-pf-well px-2.5 py-0 text-left align-middle whitespace-nowrap"
                  style={{ height: tagTrackHeight }}
                >
                  <span className="text-[10px] font-normal text-pf-subtle">
                    Drag or Shift+Click frame numbers, then click + Tag
                  </span>
                </th>
              ) : (
                <>
                  <th
                    colSpan={frameCount}
                    className="relative border-b border-r border-pf-border bg-pf-well p-0 text-left align-top"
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
                            className={`group absolute rounded-[3px] border flex items-center justify-between gap-0.5 select-none transition-colors ${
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
                  <th className="border-b border-pf-border bg-pf-well w-full" />
                </>
              )}
            </tr>

            {/* Frame Numbers + Active/Mute Toggle Row */}
            <tr>
              <th className="sticky left-0 z-20 w-36 min-w-36 bg-pf-bar border-b border-r border-pf-border px-2.5 py-1 text-left text-[10px] font-semibold uppercase tracking-wider text-pf-muted">
                Layer \ Frame
              </th>
              {project.frames.map((frame, fIdx) => {
                const isActiveCol = fIdx === activeFrameIndex;
                const isEnabled = frame.enabled !== false;
                const inRange = fIdx >= selFrom && fIdx <= selTo && selFrom !== selTo;
                return (
                  <th
                    key={frame.id}
                    className={`w-11 min-w-11 border-b border-r border-pf-border p-0 select-none transition-colors duration-100 ${
                      isActiveCol
                        ? 'bg-pf-copper-tint text-pf-copper-hi'
                        : inRange
                        ? 'bg-pf-copper/15 text-pf-copper-hi'
                        : !isEnabled
                        ? 'bg-pf-well text-pf-subtle opacity-60'
                        : 'bg-pf-bar text-pf-muted hover:bg-pf-elevated hover:text-pf-text'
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
                        className={`flex-1 font-mono tabular-nums text-[11px] text-center ${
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
                          isEnabled ? 'text-pf-success' : 'text-pf-subtle'
                        }`}
                      >
                        {isEnabled ? <Eye size={10} /> : <EyeOff size={10} />}
                      </button>
                    </div>
                  </th>
                );
              })}
              <th className="border-b border-pf-border bg-pf-bar w-full" />
            </tr>
          </thead>

          <tbody>
            {reversedLayers.map((layer) => {
              const isLayerActive = layer.id === activeLayerId;
              return (
                <tr key={layer.id} className="h-7">
                  <td
                    className={`sticky left-0 z-10 border-b border-r border-pf-border p-0 max-w-36 transition-colors duration-100 ${
                      isLayerActive
                        ? 'bg-pf-copper-tint/70 text-pf-text font-medium'
                        : 'bg-pf-panel text-pf-muted hover:bg-pf-elevated hover:text-pf-text'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setActiveLayerId(layer.id)}
                      className="w-full h-7 px-2.5 text-left truncate flex items-center justify-between gap-1"
                    >
                      <span className={`truncate ${!layer.visible ? 'opacity-50 line-through' : ''}`}>
                        {layer.name}
                      </span>
                      {isLayerActive && (
                        <span className="w-1.5 h-1.5 rounded-full bg-pf-copper shrink-0" />
                      )}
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
                        className={`border-b border-r border-pf-border/80 p-0 text-center transition-colors duration-100 ${
                          isActiveCell
                            ? 'bg-pf-copper-tint ring-1 ring-inset ring-pf-copper'
                            : isActiveFrame
                            ? 'bg-pf-elevated/70 hover:bg-pf-hover'
                            : !isEnabled
                            ? 'bg-pf-well/70 hover:bg-pf-panel/70'
                            : 'bg-pf-bar/40 hover:bg-pf-elevated/50'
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
                            !isEnabled ? 'opacity-40' : ''
                          }`}
                        >
                          <span
                            className={`inline-block w-2.5 h-2.5 rounded-full transition-transform ${
                              hasPixels
                                ? isActiveCell
                                  ? 'bg-pf-copper-hi scale-110'
                                  : 'bg-pf-copper'
                                : 'border border-pf-subtle'
                            }`}
                          />
                        </button>
                      </td>
                    );
                  })}

                  <td className="border-b border-pf-border/80 bg-pf-well" />
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Create / Edit Animation Tag Dialog */}
      {tagDialog && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="tag-dialog-title"
        >
          <form
            onSubmit={submitTagDialog}
            className="w-full max-w-sm rounded-lg border border-pf-border-strong bg-pf-panel shadow-2xl overflow-hidden"
          >
            <div className="flex items-center justify-between border-b border-pf-border bg-pf-bar px-3.5 py-2.5">
              <div className="flex items-center gap-2">
                <Tag size={14} className="text-pf-copper-hi" />
                <span id="tag-dialog-title" className="text-xs font-semibold text-pf-text">
                  {tagDialog.mode === 'create' ? 'Create Animation Tag' : 'Edit Animation Tag'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setTagDialog(null)}
                aria-label="Close Tag Dialog"
                className="rounded p-1 text-pf-muted hover:bg-pf-elevated hover:text-pf-text"
              >
                <X size={14} />
              </button>
            </div>

            <div className="p-3.5 flex flex-col gap-3 text-xs">
              <div className="flex flex-col gap-1">
                <label className="text-pf-text font-medium">Tag Name</label>
                <input
                  type="text"
                  autoFocus
                  value={tagDialog.name}
                  onChange={(e) =>
                    setTagDialog((d) => (d ? { ...d, name: e.target.value } : d))
                  }
                  placeholder="e.g. idle, walk, jump, attack"
                  className="rounded border border-pf-border bg-pf-well px-2.5 py-1.5 text-pf-text focus:border-pf-copper focus:outline-none"
                />
                <div className="flex flex-wrap gap-1 mt-1">
                  {TAG_SUGGESTIONS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() =>
                        setTagDialog((d) => (d ? { ...d, name: preset } : d))
                      }
                      className={`rounded-[3px] px-1.5 py-0.5 text-[10px] font-mono border transition-colors ${
                        tagDialog.name === preset
                          ? 'bg-pf-copper-tint border-pf-copper text-pf-copper-hi'
                          : 'bg-pf-well border-pf-border text-pf-muted hover:text-pf-text'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="flex flex-col gap-1">
                  <label className="text-pf-text font-medium">From Frame</label>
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
                    className="rounded border border-pf-border bg-pf-well px-2.5 py-1 font-mono tabular-nums text-pf-text focus:border-pf-copper focus:outline-none"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-pf-text font-medium">To Frame</label>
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
                    className="rounded border border-pf-border bg-pf-well px-2.5 py-1 font-mono tabular-nums text-pf-text focus:border-pf-copper focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-pf-text font-medium">Tag Color</label>
                <div className="flex items-center gap-1.5">
                  {TAG_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() =>
                        setTagDialog((d) => (d ? { ...d, color: c } : d))
                      }
                      className={`w-5 h-5 rounded-[3px] border transition-transform hover:scale-110 ${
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
                    className="ml-auto w-7 h-6 rounded border border-pf-border bg-transparent cursor-pointer"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-pf-border">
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
                    className="flex items-center gap-1 rounded border border-pf-danger/50 bg-[#3a1f22] px-2.5 py-1.5 text-xs text-pf-danger hover:bg-[#4d262b]"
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
                    className="rounded border border-pf-border bg-pf-elevated px-3 py-1.5 text-xs text-pf-text hover:bg-pf-hover"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="rounded bg-pf-copper px-3.5 py-1.5 text-xs font-semibold text-pf-copper-ink hover:bg-pf-copper-hi"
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
