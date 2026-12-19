import type { FrameMeta, FrameTag } from '../types/editor';

export type SandboxMode = 'platformer' | 'topdown';
export type FacingDir = 'up' | 'down' | 'left' | 'right';
export type SandboxScaleOption = 'fit' | 1 | 2 | 3 | 4;

export interface SandboxRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SandboxPhysicsConfig {
  moveSpeed: number;
  jumpForce: number;
  gravity: number;
  stageWidth: number;
  stageHeight: number;
  spriteWidth: number;
  spriteHeight: number;
}

export interface SandboxEntity {
  x: number;
  y: number;
  vx: number;
  vy: number;
  onGround: boolean;
  facingX: 1 | -1;
  facingDir: FacingDir;
}

export interface ResolvedAnimation {
  tag: FrameTag | null;
  tagName: string;
  from: number;
  to: number;
  flipX: boolean;
  isFallback: boolean;
}

export interface SandboxInput {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  jump: boolean;
}

export const STAGE_WIDTH = 640;
export const STAGE_HEIGHT = 384;
export const PLATFORMER_SOLIDS: SandboxRect[] = [
  // Solid ground floor
  { x: 0, y: 336, w: STAGE_WIDTH, h: 48 },
  // Elevated platform
  { x: 370, y: 244, w: 190, h: 20 },
];

export function resolveSandboxScale(
  projectWidth: number,
  projectHeight: number,
  option: SandboxScaleOption
): number {
  const safeW = Math.max(1, projectWidth);
  const safeH = Math.max(1, projectHeight);
  const maxStageW = STAGE_WIDTH - 48;
  const maxStageH = PLATFORMER_SOLIDS[0].y - 36;
  const fitRaw = Math.min(maxStageW / safeW, maxStageH / safeH);

  if (option === 'fit') {
    return fitRaw >= 1
      ? Math.min(4, Math.floor(fitRaw))
      : Math.max(0.25, Math.floor(fitRaw * 8) / 8);
  }
  return option;
}

export function getDefaultSandboxScaleOption(
  projectWidth: number,
  projectHeight: number
): SandboxScaleOption {
  const maxStageW = STAGE_WIDTH - 48;
  const maxStageH = PLATFORMER_SOLIDS[0].y - 36;
  if (projectWidth > maxStageW || projectHeight > maxStageH) {
    return 'fit';
  }
  if (projectWidth * 2 > maxStageW || projectHeight * 2 > maxStageH) {
    return 1;
  }
  if (projectWidth >= 48 || projectHeight >= 48) {
    return 2;
  }
  return 3;
}

export function findTagByName(
  tags: FrameTag[],
  name: string
): FrameTag | undefined {
  const needle = name.trim().toLowerCase();
  return tags.find((t) => t.name.trim().toLowerCase() === needle);
}

export function getEnabledFramesInRange(
  frames: FrameMeta[],
  from: number,
  to: number
): number[] {
  const minF = Math.max(0, Math.min(from, to));
  const maxF = Math.min(frames.length - 1, Math.max(from, to));
  const active: number[] = [];
  for (let i = minF; i <= maxF; i++) {
    if (frames[i]?.enabled !== false) {
      active.push(i);
    }
  }
  if (active.length > 0) return active;

  // Fallback to any enabled frame in project, or frame 0
  for (let i = 0; i < frames.length; i++) {
    if (frames[i]?.enabled !== false) return [i];
  }
  return [Math.max(0, minF)];
}

function resolveFromPriority(
  tags: FrameTag[],
  candidates: string[],
  totalFrames: number,
  flipX: boolean
): ResolvedAnimation {
  for (let i = 0; i < candidates.length; i++) {
    const found = findTagByName(tags, candidates[i]);
    if (found) {
      return {
        tag: found,
        tagName: found.name,
        from: Math.max(0, Math.min(totalFrames - 1, found.from)),
        to: Math.max(0, Math.min(totalFrames - 1, found.to)),
        flipX,
        isFallback: i > 0,
      };
    }
  }

  return {
    tag: null,
    tagName: candidates[0] ? `${candidates[0]} (untagged)` : 'all frames',
    from: 0,
    to: Math.max(0, totalFrames - 1),
    flipX,
    isFallback: true,
  };
}

export function resolvePlatformerAnimation(
  tags: FrameTag[],
  totalFrames: number,
  entity: Pick<SandboxEntity, 'onGround' | 'vx' | 'facingX'>
): ResolvedAnimation {
  const flipX = entity.facingX === -1;

  if (!entity.onGround) {
    return resolveFromPriority(tags, ['jump', 'idle'], totalFrames, flipX);
  }
  if (Math.abs(entity.vx) > 1) {
    return resolveFromPriority(tags, ['walk', 'run', 'idle'], totalFrames, flipX);
  }
  return resolveFromPriority(tags, ['idle'], totalFrames, flipX);
}

export function resolveTopDownAnimation(
  tags: FrameTag[],
  totalFrames: number,
  moving: boolean,
  facingDir: FacingDir
): ResolvedAnimation {
  const flipX = facingDir === 'left';

  if (moving) {
    if (facingDir === 'up') {
      return resolveFromPriority(
        tags,
        ['walk_up', 'walk', 'idle_up', 'idle'],
        totalFrames,
        false
      );
    }
    if (facingDir === 'down') {
      return resolveFromPriority(
        tags,
        ['walk_down', 'walk', 'idle_down', 'idle'],
        totalFrames,
        false
      );
    }
    return resolveFromPriority(
      tags,
      ['walk_side', 'walk', 'idle_side', 'idle'],
      totalFrames,
      flipX
    );
  }

  if (facingDir === 'up') {
    return resolveFromPriority(tags, ['idle_up', 'idle'], totalFrames, false);
  }
  if (facingDir === 'down') {
    return resolveFromPriority(tags, ['idle_down', 'idle'], totalFrames, false);
  }
  return resolveFromPriority(tags, ['idle_side', 'idle'], totalFrames, flipX);
}

function rectsOverlap(a: SandboxRect, b: SandboxRect): boolean {
  return (
    a.x < b.x + b.w &&
    a.x + a.w > b.x &&
    a.y < b.y + b.h &&
    a.y + a.h > b.y
  );
}

export function stepPlatformerEntity(
  entity: SandboxEntity,
  input: SandboxInput,
  dt: number,
  config: SandboxPhysicsConfig,
  solids: SandboxRect[] = PLATFORMER_SOLIDS
): SandboxEntity {
  const next = { ...entity };
  const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);

  next.vx = dir * config.moveSpeed;
  if (dir !== 0) {
    next.facingX = dir > 0 ? 1 : -1;
    next.facingDir = dir > 0 ? 'right' : 'left';
  }

  if (input.jump && next.onGround) {
    next.vy = -config.jumpForce;
    next.onGround = false;
  }

  next.vy = Math.min(1600, next.vy + config.gravity * dt);

  // Horizontal movement & AABB solid resolution
  next.x += next.vx * dt;
  const maxX = Math.max(0, config.stageWidth - config.spriteWidth);
  next.x = Math.max(0, Math.min(maxX, next.x));

  for (let i = 0; i < solids.length; i++) {
    const s = solids[i];
    const box: SandboxRect = {
      x: next.x,
      y: next.y,
      w: config.spriteWidth,
      h: config.spriteHeight,
    };
    if (rectsOverlap(box, s)) {
      if (next.vx > 0) {
        next.x = s.x - config.spriteWidth;
      } else if (next.vx < 0) {
        next.x = s.x + s.w;
      }
      next.vx = 0;
    }
  }

  // Vertical movement & AABB solid resolution
  next.y += next.vy * dt;
  next.onGround = false;

  if (next.y < 0) {
    next.y = 0;
    if (next.vy < 0) next.vy = 0;
  }

  for (let i = 0; i < solids.length; i++) {
    const s = solids[i];
    const box: SandboxRect = {
      x: next.x,
      y: next.y,
      w: config.spriteWidth,
      h: config.spriteHeight,
    };
    if (rectsOverlap(box, s)) {
      if (next.vy >= 0) {
        next.y = s.y - config.spriteHeight;
        next.vy = 0;
        next.onGround = true;
      } else {
        next.y = s.y + s.h;
        next.vy = 0;
      }
    }
  }

  return next;
}

export function stepTopDownEntity(
  entity: SandboxEntity,
  input: SandboxInput,
  dt: number,
  config: SandboxPhysicsConfig
): { entity: SandboxEntity; moving: boolean } {
  const next = { ...entity };
  let ix = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  let iy = (input.down ? 1 : 0) - (input.up ? 1 : 0);
  const moving = ix !== 0 || iy !== 0;

  if (moving) {
    const len = Math.hypot(ix, iy);
    ix /= len;
    iy /= len;

    next.vx = ix * config.moveSpeed;
    next.vy = iy * config.moveSpeed;

    if (ix !== 0) {
      next.facingX = ix > 0 ? 1 : -1;
      next.facingDir = ix > 0 ? 'right' : 'left';
    } else if (iy < 0) {
      next.facingDir = 'up';
    } else if (iy > 0) {
      next.facingDir = 'down';
    }

    const margin = 12;
    const maxTopX = Math.max(margin, config.stageWidth - config.spriteWidth - margin);
    const maxTopY = Math.max(margin, config.stageHeight - config.spriteHeight - margin);
    next.x = Math.max(margin, Math.min(maxTopX, next.x + next.vx * dt));
    next.y = Math.max(margin, Math.min(maxTopY, next.y + next.vy * dt));
  } else {
    next.vx = 0;
    next.vy = 0;
  }

  next.onGround = true;
  return { entity: next, moving };
}
