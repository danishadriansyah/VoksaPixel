import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Gamepad2, RotateCcw, Sword, X } from 'lucide-react';
import { renderCompositeFrame } from '../engine/renderer';
import {
  findTagByName,
  getDefaultSandboxScaleOption,
  getEnabledFramesInRange,
  PLATFORMER_SOLIDS,
  resolvePlatformerAnimation,
  resolveSandboxScale,
  resolveTopDownAnimation,
  STAGE_HEIGHT,
  STAGE_WIDTH,
  stepPlatformerEntity,
  stepTopDownEntity,
  type SandboxEntity,
  type SandboxInput,
  type SandboxMode,
  type SandboxScaleOption,
} from '../engine/sandboxController';
import { useEditorStore } from '../store/useEditorStore';

interface OneShotState {
  tagName: string;
  frames: number[];
  stepIndex: number;
  elapsed: number;
}

export const CharacterSandboxModal: React.FC = () => {
  const showSandboxModal = useEditorStore((s) => s.showSandboxModal);
  const setShowSandboxModal = useEditorStore((s) => s.setShowSandboxModal);
  const project = useEditorStore((s) => s.project);
  const fps = useEditorStore((s) => s.fps);

  const [mode, setMode] = useState<SandboxMode>('platformer');
  const [scaleOption, setScaleOption] = useState<SandboxScaleOption>(() =>
    getDefaultSandboxScaleOption(project.width, project.height)
  );
  const effectiveScale = resolveSandboxScale(project.width, project.height, scaleOption);
  const [moveSpeed, setMoveSpeed] = useState(170);
  const [jumpForce, setJumpForce] = useState(480);
  const [gravity, setGravity] = useState(1100);
  const [actionTagName, setActionTagName] = useState('attack');
  const [liveBadge, setLiveBadge] = useState<{
    tagName: string;
    frameIndex: number;
    oneShot: boolean;
    flipX: boolean;
    missingAction?: string;
  }>({
    tagName: 'idle',
    frameIndex: 0,
    oneShot: false,
    flipX: false,
  });

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const frameCanvasesRef = useRef<HTMLCanvasElement[]>([]);
  const keysRef = useRef<SandboxInput & { spaceHeld: boolean }>({
    left: false,
    right: false,
    up: false,
    down: false,
    jump: false,
    spaceHeld: false,
  });
  const simConfigRef = useRef({ mode, scale: effectiveScale, moveSpeed, jumpForce, gravity, fps, project });
  simConfigRef.current = { mode, scale: effectiveScale, moveSpeed, jumpForce, gravity, fps, project };
  const entityRef = useRef<SandboxEntity>({
    x: 120,
    y: 200,
    vx: 0,
    vy: 0,
    onGround: false,
    facingX: 1,
    facingDir: 'down',
  });
  const oneShotRef = useRef<OneShotState | null>(null);
  const loopAnimRef = useRef<{ key: string; stepIndex: number; elapsed: number }>({
    key: '',
    stepIndex: 0,
    elapsed: 0,
  });

  // Sync default action tag selection if project tags exist
  const tagNames = useMemo(
    () => project.frameTags.map((t) => t.name),
    [project.frameTags]
  );

  useEffect(() => {
    if (!showSandboxModal) return;
    setActionTagName((current) => {
      if (findTagByName(project.frameTags, current)) {
        return current;
      }
      const hasAttack = findTagByName(project.frameTags, 'attack');
      if (hasAttack) return hasAttack.name;
      return project.frameTags[0]?.name ?? 'attack';
    });
  }, [showSandboxModal, project.frameTags]);

  // Pre-render all composite frames once when modal opens or project updates
  useEffect(() => {
    if (!showSandboxModal) return;
    frameCanvasesRef.current = project.frames.map((_, idx) => {
      const c = document.createElement('canvas');
      renderCompositeFrame(project, idx, c, null, `sandbox_${idx}`);
      return c;
    });
  }, [showSandboxModal, project]);

  const resetEntity = (targetMode: SandboxMode, targetScale: number) => {
    const spriteW = project.width * targetScale;
    const spriteH = project.height * targetScale;
    entityRef.current =
      targetMode === 'platformer'
        ? {
            x: 110,
            y: Math.max(20, PLATFORMER_SOLIDS[0].y - spriteH),
            vx: 0,
            vy: 0,
            onGround: true,
            facingX: 1,
            facingDir: 'right',
          }
        : {
            x: Math.round((STAGE_WIDTH - spriteW) / 2),
            y: Math.round((STAGE_HEIGHT - spriteH) / 2),
            vx: 0,
            vy: 0,
            onGround: true,
            facingX: 1,
            facingDir: 'down',
          };
    oneShotRef.current = null;
    loopAnimRef.current = { key: '', stepIndex: 0, elapsed: 0 };
  };

  useEffect(() => {
    if (showSandboxModal) {
      const nextOpt = getDefaultSandboxScaleOption(project.width, project.height);
      setScaleOption(nextOpt);
      resetEntity(mode, resolveSandboxScale(project.width, project.height, nextOpt));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showSandboxModal, project.width, project.height]);

  useEffect(() => {
    if (showSandboxModal) {
      resetEntity(mode, effectiveScale);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  const triggerOneShotAction = () => {
    const tag = findTagByName(project.frameTags, actionTagName);
    if (!tag) {
      setLiveBadge((b) => ({ ...b, missingAction: actionTagName }));
      return;
    }
    const frames = getEnabledFramesInRange(project.frames, tag.from, tag.to);
    oneShotRef.current = {
      tagName: tag.name,
      frames,
      stepIndex: 0,
      elapsed: 0,
    };
  };

  const triggerActionRef = useRef(triggerOneShotAction);
  triggerActionRef.current = triggerOneShotAction;

  // Keyboard listener isolated to Sandbox while open
  useEffect(() => {
    if (!showSandboxModal) return;

    const updateKey = (code: string, key: string, pressed: boolean, e: KeyboardEvent) => {
      const k = key.toLowerCase();
      if (
        code === 'Space' ||
        code === 'ArrowUp' ||
        code === 'ArrowDown' ||
        code === 'ArrowLeft' ||
        code === 'ArrowRight'
      ) {
        e.preventDefault();
      }

      if (k === 'a' || code === 'ArrowLeft') keysRef.current.left = pressed;
      if (k === 'd' || code === 'ArrowRight') keysRef.current.right = pressed;
      if (k === 'w' || code === 'ArrowUp') keysRef.current.up = pressed;
      if (k === 's' || code === 'ArrowDown') keysRef.current.down = pressed;
      if (code === 'Space') keysRef.current.spaceHeld = pressed;
      keysRef.current.jump = keysRef.current.up || keysRef.current.spaceHeld;

      if (pressed && k === 'j' && !e.repeat) {
        triggerActionRef.current();
      }
      if (pressed && code === 'Escape') {
        setShowSandboxModal(false);
      }
    };

    const onKeyDown = (e: KeyboardEvent) => updateKey(e.code, e.key, true, e);
    const onKeyUp = (e: KeyboardEvent) => updateKey(e.code, e.key, false, e);
    const onBlur = () => {
      keysRef.current = {
        left: false,
        right: false,
        up: false,
        down: false,
        jump: false,
        spaceHeld: false,
      };
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      onBlur();
    };
  }, [showSandboxModal, setShowSandboxModal]);

  // Isolated 60fps simulation & render loop
  useEffect(() => {
    if (!showSandboxModal) return;

    let rafId = 0;
    let lastTime = performance.now();
    let badgeTick = 0;

    const stepAndDraw = (now: number) => {
      const cfg = simConfigRef.current;
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const spriteW = cfg.project.width * cfg.scale;
      const spriteH = cfg.project.height * cfg.scale;
      const physConfig = {
        moveSpeed: cfg.moveSpeed,
        jumpForce: cfg.jumpForce,
        gravity: cfg.gravity,
        stageWidth: STAGE_WIDTH,
        stageHeight: STAGE_HEIGHT,
        spriteWidth: spriteW,
        spriteHeight: spriteH,
      };

      let movingTopDown = false;
      if (cfg.mode === 'platformer') {
        entityRef.current = stepPlatformerEntity(
          entityRef.current,
          keysRef.current,
          dt,
          physConfig
        );
      } else {
        const res = stepTopDownEntity(
          entityRef.current,
          keysRef.current,
          dt,
          physConfig
        );
        entityRef.current = res.entity;
        movingTopDown = res.moving;
      }

      const frameDur = 1 / Math.max(1, cfg.fps);
      const totalFrames = cfg.project.frames.length;

      // Resolve movement animation (and flip)
      const resolvedMove =
        cfg.mode === 'platformer'
          ? resolvePlatformerAnimation(cfg.project.frameTags, totalFrames, entityRef.current)
          : resolveTopDownAnimation(
              cfg.project.frameTags,
              totalFrames,
              movingTopDown,
              entityRef.current.facingDir
            );

      // Advance one-shot or loop animation
      let displayFrame = 0;
      let displayTagName = resolvedMove.tagName;
      let isOneShot = false;
      const flipX =
        cfg.mode === 'platformer' ? entityRef.current.facingX === -1 : resolvedMove.flipX;

      if (oneShotRef.current) {
        isOneShot = true;
        const os = oneShotRef.current;
        os.elapsed += dt;
        while (os.elapsed >= frameDur) {
          os.elapsed -= frameDur;
          os.stepIndex += 1;
          if (os.stepIndex >= os.frames.length) {
            oneShotRef.current = null;
            isOneShot = false;
            break;
          }
        }
        if (oneShotRef.current) {
          displayFrame = oneShotRef.current.frames[oneShotRef.current.stepIndex] ?? 0;
          displayTagName = oneShotRef.current.tagName;
        }
      }

      if (!isOneShot) {
        const activeList = getEnabledFramesInRange(
          cfg.project.frames,
          resolvedMove.from,
          resolvedMove.to
        );
        const key = `${resolvedMove.tagName}:${activeList.join(',')}`;
        if (loopAnimRef.current.key !== key) {
          loopAnimRef.current = {
            key,
            stepIndex: 0,
            elapsed: 0,
          };
        } else {
          loopAnimRef.current.elapsed += dt;
          while (loopAnimRef.current.elapsed >= frameDur) {
            loopAnimRef.current.elapsed -= frameDur;
            if (activeList.length > 1) {
              loopAnimRef.current.stepIndex =
                (loopAnimRef.current.stepIndex + 1) % activeList.length;
            }
          }
        }
        displayFrame = activeList[loopAnimRef.current.stepIndex] ?? 0;
      }

      // Draw Stage
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.imageSmoothingEnabled = false;

          if (cfg.mode === 'platformer') {
            // Sky backdrop
            const grad = ctx.createLinearGradient(0, 0, 0, STAGE_HEIGHT);
            grad.addColorStop(0, '#131624');
            grad.addColorStop(1, '#1d2236');
            ctx.fillStyle = grad;
            ctx.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);

            // Subtle pixel grid lines
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.03)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            for (let gx = 0; gx < STAGE_WIDTH; gx += 32) {
              ctx.moveTo(gx + 0.5, 0);
              ctx.lineTo(gx + 0.5, STAGE_HEIGHT);
            }
            for (let gy = 0; gy < STAGE_HEIGHT; gy += 32) {
              ctx.moveTo(0, gy + 0.5);
              ctx.lineTo(STAGE_WIDTH, gy + 0.5);
            }
            ctx.stroke();

            // Ground & Elevated Platform
            for (let i = 0; i < PLATFORMER_SOLIDS.length; i++) {
              const s = PLATFORMER_SOLIDS[i];
              ctx.fillStyle = '#2d3348';
              ctx.fillRect(s.x, s.y, s.w, s.h);
              ctx.fillStyle = '#4c9a6e';
              ctx.fillRect(s.x, s.y, s.w, 5);
              ctx.fillStyle = '#6bd197';
              ctx.fillRect(s.x, s.y, s.w, 2);
            }
          } else {
            // Top-Down tiled dungeon/grass floor
            ctx.fillStyle = '#181c26';
            ctx.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);

            const tile = 32;
            for (let ty = 0; ty < STAGE_HEIGHT; ty += tile) {
              for (let tx = 0; tx < STAGE_WIDTH; tx += tile) {
                const checker = ((tx / tile) + (ty / tile)) % 2 === 0;
                ctx.fillStyle = checker ? '#1f2432' : '#232939';
                ctx.fillRect(tx, ty, tile, tile);
              }
            }

            // Room border walls
            ctx.strokeStyle = '#3d455e';
            ctx.lineWidth = 4;
            ctx.strokeRect(10, 10, STAGE_WIDTH - 20, STAGE_HEIGHT - 20);
          }

          // Character ground shadow
          const ent = entityRef.current;
          ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
          const shadowY =
            cfg.mode === 'topdown' ? ent.y + spriteH - 4 : ent.y + spriteH - 3;
          ctx.beginPath();
          ctx.ellipse(
            ent.x + spriteW / 2,
            shadowY,
            Math.max(8, spriteW * 0.32),
            Math.max(3, cfg.scale * 1.4),
            0,
            0,
            Math.PI * 2
          );
          ctx.fill();

          // Character sprite (integer coordinates + horizontal flip support)
          const frameCanvas = frameCanvasesRef.current[displayFrame];
          if (frameCanvas) {
            const drawX = Math.round(ent.x);
            const drawY = Math.round(ent.y);
            ctx.save();
            ctx.imageSmoothingEnabled = false;
            if (flipX) {
              ctx.translate(drawX + spriteW, drawY);
              ctx.scale(-1, 1);
              ctx.drawImage(frameCanvas, 0, 0, spriteW, spriteH);
            } else {
              ctx.drawImage(frameCanvas, drawX, drawY, spriteW, spriteH);
            }
            ctx.restore();
          }
        }
      }

      // Throttle React badge state updates to ~15Hz
      badgeTick += dt;
      if (badgeTick >= 0.065) {
        badgeTick = 0;
        setLiveBadge((prev) => {
          if (
            prev.tagName === displayTagName &&
            prev.frameIndex === displayFrame &&
            prev.oneShot === isOneShot &&
            prev.flipX === flipX
          ) {
            return prev;
          }
          return {
            tagName: displayTagName,
            frameIndex: displayFrame,
            oneShot: isOneShot,
            flipX,
            missingAction: undefined,
          };
        });
      }

      rafId = requestAnimationFrame(stepAndDraw);
    };

    rafId = requestAnimationFrame(stepAndDraw);
    return () => cancelAnimationFrame(rafId);
  }, [showSandboxModal]);

  if (!showSandboxModal) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sandbox-modal-title"
    >
      <div className="w-full max-w-4xl rounded-lg border border-[#3f4149] bg-[#1a1b20] overflow-hidden flex flex-col">
        {/* Modal Top Header with Mode Switcher */}
        <div className="flex items-center justify-between border-b border-[#2f3035] bg-[#20232d] px-4 py-2.5 gap-4">
          <div className="flex items-center gap-2.5">
            <Gamepad2 size={17} className="text-[#ffb692]" />
            <h2 id="sandbox-modal-title" className="text-sm font-semibold text-white">
              Character Test Sandbox
            </h2>
            <span className="text-[11px] font-mono text-[#7c829b]">
              {project.width}×{project.height} @ {fps} FPS
            </span>
          </div>

          {/* Mode Switcher */}
          <div className="flex rounded border border-[#2f3035] bg-[#0d0e13] p-0.5">
            <button
              type="button"
              onClick={() => setMode('platformer')}
              className={`rounded-sm px-3 py-1 text-xs font-medium transition-colors ${
                mode === 'platformer'
                  ? 'bg-[#e07a42] text-[#1a0a00] font-semibold'
                  : 'text-[#b4b3bc] hover:text-white'
              }`}
            >
              Platformer
            </button>
            <button
              type="button"
              onClick={() => setMode('topdown')}
              className={`rounded-sm px-3 py-1 text-xs font-medium transition-colors ${
                mode === 'topdown'
                  ? 'bg-[#e07a42] text-[#1a0a00] font-semibold'
                  : 'text-[#b4b3bc] hover:text-white'
              }`}
            >
              Top-Down (8-Dir)
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowSandboxModal(false)}
            aria-label="Close Sandbox"
            className="rounded p-1 text-[#b4b3bc] hover:bg-[#34343a] hover:text-white transition-colors"
          >
            <X size={16} />
          </button>
        </div>

        {/* Main Content: Stage + Sidebar Controls */}
        <div className="flex flex-col lg:flex-row overflow-hidden">
          {/* Interactive Stage */}
          <div className="relative flex-1 bg-[#111319] p-3 flex flex-col items-center justify-center gap-2">
            <div className="relative w-full max-w-[640px] rounded border border-[#2d3142] overflow-hidden shadow-inner">
              <canvas
                ref={canvasRef}
                width={STAGE_WIDTH}
                height={STAGE_HEIGHT}
                onClick={triggerOneShotAction}
                title="Click stage or press J to trigger action"
                className="pixelated-canvas block w-full h-auto cursor-crosshair"
              />

              {/* Live Playing Tag Badge */}
              <div className="pointer-events-none absolute top-2.5 left-2.5 flex items-center gap-1.5 rounded border border-[#3a4058] bg-[#141720]/90 px-2.5 py-1 text-[11px] shadow">
                <span
                  className={`w-2 h-2 rounded-full ${
                    liveBadge.oneShot ? 'bg-[#ff6b6b]' : 'bg-[#4ade80]'
                  }`}
                />
                <span className="text-[#8e95b0]">Tag:</span>
                <span className="font-mono font-semibold text-white">
                  {liveBadge.tagName}
                </span>
                <span className="font-mono text-[#7c839e]">
                  F{liveBadge.frameIndex + 1}
                </span>
                {liveBadge.flipX && (
                  <span className="rounded bg-[#2b3042] px-1 text-[10px] text-[#ffb692]">
                    FLIP
                  </span>
                )}
              </div>

              {liveBadge.missingAction && (
                <div className="pointer-events-none absolute top-2.5 right-2.5 rounded border border-[#f59f00]/50 bg-[#262015]/95 px-2.5 py-1 text-[11px] text-[#ffd43b]">
                  Tag "{liveBadge.missingAction}" not defined in Timeline
                </div>
              )}
            </div>

            <div className="w-full max-w-[640px] flex items-center justify-between text-[11px] text-[#76767d]">
              <span>
                {mode === 'platformer'
                  ? 'Move: A/D or ←/→ · Jump: W or Space · Action: J or Click Stage'
                  : 'Move 8-Dir: WASD or Arrow Keys · Action: J or Click Stage'}
              </span>
              <button
                type="button"
                onClick={() => resetEntity(mode, effectiveScale)}
                className="flex items-center gap-1 rounded border border-[#2f3035] bg-[#1e212b] px-2 py-0.5 text-[#e3e2e8] hover:bg-[#2a2e3d]"
              >
                <RotateCcw size={11} />
                <span>Reset Pos</span>
              </button>
            </div>
          </div>

          {/* Control Sidebar */}
          <aside className="w-full lg:w-64 shrink-0 border-t lg:border-t-0 lg:border-l border-[#2f3035] bg-[#1a1b20] p-3.5 flex flex-col gap-4 text-xs">
            {/* Preview Scale */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <span className="font-medium text-[#e3e2e8]">Preview Scale</span>
                <span className="font-mono text-[#ffb692]">
                  {scaleOption === 'fit' ? `Fit (${effectiveScale}x)` : `${effectiveScale}x`}
                </span>
              </div>
              <div className="grid grid-cols-5 gap-1">
                {(['fit', 1, 2, 3, 4] as const).map((opt) => (
                  <button
                    key={String(opt)}
                    type="button"
                    onClick={() => {
                      const nextNum = resolveSandboxScale(project.width, project.height, opt);
                      if (mode === 'platformer' && entityRef.current.onGround) {
                        entityRef.current.y = Math.max(
                          0,
                          entityRef.current.y - project.height * (nextNum - effectiveScale)
                        );
                      }
                      setScaleOption(opt);
                    }}
                    className={`rounded border py-1 font-mono text-xs transition-colors ${
                      scaleOption === opt
                        ? 'border-[#e07a42] bg-[#e07a42]/20 text-white font-semibold'
                        : 'border-[#2f3035] bg-[#0d0e13] text-[#989eb8] hover:text-white'
                    }`}
                  >
                    {opt === 'fit' ? 'Fit' : `${opt}x`}
                  </button>
                ))}
              </div>
            </div>

            {/* Physics Sliders */}
            <div className="flex flex-col gap-3 border-t border-[#2f3035] pt-3">
              <div className="flex flex-col gap-1">
                <div className="flex justify-between">
                  <span className="text-[#b5bbd3]">Move Speed</span>
                  <span className="font-mono text-[#e3e2e8]">{moveSpeed} px/s</span>
                </div>
                <input
                  type="range"
                  min={40}
                  max={420}
                  step={10}
                  value={moveSpeed}
                  onChange={(e) => setMoveSpeed(Number(e.target.value))}
                  className="h-1.5 accent-[#e07a42] cursor-pointer"
                />
              </div>

              <div className={`flex flex-col gap-1 ${mode === 'topdown' ? 'opacity-40' : ''}`}>
                <div className="flex justify-between">
                  <span className="text-[#b5bbd3]">Jump Force</span>
                  <span className="font-mono text-[#e3e2e8]">{jumpForce} px/s</span>
                </div>
                <input
                  type="range"
                  min={200}
                  max={800}
                  step={10}
                  disabled={mode === 'topdown'}
                  value={jumpForce}
                  onChange={(e) => setJumpForce(Number(e.target.value))}
                  className="h-1.5 accent-[#e07a42] cursor-pointer"
                />
              </div>

              <div className={`flex flex-col gap-1 ${mode === 'topdown' ? 'opacity-40' : ''}`}>
                <div className="flex justify-between">
                  <span className="text-[#b5bbd3]">Gravity</span>
                  <span className="font-mono text-[#e3e2e8]">{gravity} px/s²</span>
                </div>
                <input
                  type="range"
                  min={300}
                  max={2200}
                  step={50}
                  disabled={mode === 'topdown'}
                  value={gravity}
                  onChange={(e) => setGravity(Number(e.target.value))}
                  className="h-1.5 accent-[#e07a42] cursor-pointer"
                />
              </div>
            </div>

            {/* Action / Combat One-Shot Trigger */}
            <div className="flex flex-col gap-2 border-t border-[#2f3035] pt-3">
              <span className="font-medium text-[#e3e2e8]">Action Trigger (One-Shot)</span>
              <select
                aria-label="Action Tag"
                value={actionTagName}
                onChange={(e) => setActionTagName(e.target.value)}
                className="rounded border border-[#2f3035] bg-[#0d0e13] px-2.5 py-1.5 text-xs text-white focus:border-[#e07a42] focus:outline-none"
              >
                {!tagNames.some((n) => n.toLowerCase() === 'attack') && (
                  <option value="attack">attack (not defined)</option>
                )}
                {tagNames.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={triggerOneShotAction}
                className="flex items-center justify-center gap-1.5 rounded bg-[#e03131]/90 py-1.5 text-xs font-semibold text-white hover:bg-[#e03131] transition-colors"
              >
                <Sword size={13} />
                <span>Trigger "{actionTagName}" (J)</span>
              </button>
            </div>

            {/* Defined Tags Overview */}
            <div className="flex flex-col gap-1.5 border-t border-[#2f3035] pt-3 mt-auto">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#8c92ac]">
                Project Tags ({project.frameTags.length})
              </span>
              {project.frameTags.length === 0 ? (
                <p className="text-[11px] text-[#737994] leading-snug">
                  Add tags in the Timeline (e.g. idle, walk, jump, attack, walk_up) to auto-bind animations.
                </p>
              ) : (
                <div className="flex flex-wrap gap-1 max-h-24 overflow-y-auto">
                  {project.frameTags.map((t) => (
                    <span
                      key={t.id}
                      className="rounded px-1.5 py-0.5 text-[10px] font-mono text-white border"
                      style={{
                        backgroundColor: `${t.color}28`,
                        borderColor: `${t.color}88`,
                      }}
                    >
                      {t.name} ({t.from + 1}–{t.to + 1})
                    </span>
                  ))}
                </div>
              )}
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
};
