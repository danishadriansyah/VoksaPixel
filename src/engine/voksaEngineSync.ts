import type { EngineExportConfig, Project } from '../types/editor';
import {
  computeSpritesheetLayout,
  renderGameEngineNormalSheetCanvas,
  renderGameEngineSpritesheetCanvas,
  sanitizeFilename,
  type GameEngineMetadata,
} from './exporters';

export const VOKSA_SYNC_CHANNEL = 'voksa_ecosystem_sync';
export const VOKSA_ENGINE_URL_STORAGE_KEY = 'voksa_pixel_engine_url';
export const DEFAULT_LOCAL_VOKSA_ENGINE_URL = 'http://localhost:5174';
export const DEFAULT_PROD_VOKSA_ENGINE_URL = 'https://voksa-engine.netlify.app';

export function getDefaultVoksaEngineUrl(): string {
  if (typeof window !== 'undefined') {
    const host = window.location.hostname;
    if (host === 'localhost' || host === '127.0.0.1') {
      return DEFAULT_LOCAL_VOKSA_ENGINE_URL;
    }
    return DEFAULT_PROD_VOKSA_ENGINE_URL;
  }
  return DEFAULT_LOCAL_VOKSA_ENGINE_URL;
}

export interface VoksaLiveSyncPayload {
  type: 'VOKSA_SPRITE_SYNC';
  assetId: string;
  name: string;
  imageDataUrl: string;
  normalMapDataUrl?: string;
  metadata: GameEngineMetadata;
  sheetWidth: number;
  sheetHeight: number;
}

export interface SendToEngineResult {
  confirmed: boolean;
  assetId: string;
  name: string;
  targetUrl: string;
}

let cachedEngineWindow: Window | null = null;

export function getSavedVoksaEngineUrl(): string {
  try {
    const raw = localStorage.getItem(VOKSA_ENGINE_URL_STORAGE_KEY)?.trim();
    if (raw) return raw;
  } catch {
    // Ignore storage restriction
  }
  return getDefaultVoksaEngineUrl();
}

export function setSavedVoksaEngineUrl(url: string): string {
  const normalized = normalizeVoksaEngineUrl(url);
  try {
    localStorage.setItem(VOKSA_ENGINE_URL_STORAGE_KEY, normalized);
  } catch {
    // Ignore storage restriction
  }
  return normalized;
}

export function normalizeVoksaEngineUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return getDefaultVoksaEngineUrl();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^(localhost|127\.0\.0\.1)(:|\/|$)/i.test(trimmed)) {
    return `http://${trimmed}`;
  }
  return `https://${trimmed}`;
}

export function buildStableSyncAssetId(projectName: string): string {
  return `sync_${sanitizeFilename(projectName)}`;
}

/**
 * Pure metadata builder (usable in headless/Vitest environments without DOM Canvas).
 */
export function buildVoksaEngineSyncPayloadFromDataUrl(
  project: Project,
  fps: number,
  config: EngineExportConfig,
  imageDataUrl: string,
  normalMapDataUrl?: string
): VoksaLiveSyncPayload {
  const layout = computeSpritesheetLayout(project, fps, config);
  return {
    type: 'VOKSA_SPRITE_SYNC',
    assetId: buildStableSyncAssetId(project.name),
    name: project.name.trim() || 'Voksa Sprite',
    imageDataUrl,
    ...(normalMapDataUrl ? { normalMapDataUrl } : {}),
    metadata: layout.metadata,
    sheetWidth: layout.sheetWidth,
    sheetHeight: layout.sheetHeight,
  };
}

/**
 * Renders the current project into a crisp pixel-art spritesheet PNG data URL
 * plus a tangent-space normal map PNG data URL, wrapped in the exact
 * `VOKSA_SPRITE_SYNC` payload consumed by Voksa Engine.
 */
export function buildVoksaEngineSyncPayload(
  project: Project,
  fps: number,
  config: EngineExportConfig
): VoksaLiveSyncPayload {
  const { canvas, layout } = renderGameEngineSpritesheetCanvas(
    project,
    fps,
    config
  );
  const imageDataUrl = canvas.toDataURL('image/png');
  const normalMapDataUrl = renderGameEngineNormalSheetCanvas(
    project,
    fps,
    config,
    canvas
  ).toDataURL('image/png');
  return {
    type: 'VOKSA_SPRITE_SYNC',
    assetId: buildStableSyncAssetId(project.name),
    name: project.name.trim() || 'Voksa Sprite',
    imageDataUrl,
    normalMapDataUrl,
    metadata: layout.metadata,
    sheetWidth: layout.sheetWidth,
    sheetHeight: layout.sheetHeight,
  };
}

/**
 * Pushes the current animated sprite directly to Voksa Engine across ports or domains:
 * 1. Same-origin BroadcastChannel ('voksa_ecosystem_sync')
 * 2. Cross-port / cross-domain named window (`window.open` + `postMessage` + ACK retry)
 */
export async function sendProjectToVoksaEngine(
  project: Project,
  fps: number,
  config: EngineExportConfig,
  customUrl?: string
): Promise<SendToEngineResult> {
  const targetUrl = normalizeVoksaEngineUrl(customUrl || getSavedVoksaEngineUrl());
  const payload = buildVoksaEngineSyncPayload(project, fps, config);

  // 1. Fire same-origin BroadcastChannel (works when hosted on same origin)
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const ch = new BroadcastChannel(VOKSA_SYNC_CHANNEL);
      ch.postMessage(payload);
      ch.close();
    } catch {
      // Ignore BroadcastChannel restriction
    }
  }

  // 2. Reuse existing Engine tab or open/focus named tab for cross-port postMessage
  let targetWin =
    cachedEngineWindow && !cachedEngineWindow.closed ? cachedEngineWindow : null;

  if (!targetWin) {
    targetWin = window.open(targetUrl, 'voksa_engine_sync_target');
    if (!targetWin) {
      throw new Error(
        `Browser blocked opening ${targetUrl}. Allow popups for Voksa Pixel or export _engine.zip.`
      );
    }
    cachedEngineWindow = targetWin;
  } else {
    try {
      targetWin.focus();
    } catch {
      // Ignore focus errors
    }
  }

  // 3. Handshake + retry postMessage until Voksa Engine replies VOKSA_SYNC_ACK
  const confirmed = await new Promise<boolean>((resolve) => {
    let settled = false;
    let attempts = 0;
    const maxAttempts = 24; // ~6 seconds for cold-start Engine tab

    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      window.removeEventListener('message', onMsg);
      clearInterval(timer);
      resolve(ok);
    };

    const tryPost = () => {
      if (!targetWin || targetWin.closed) {
        finish(false);
        return;
      }
      try {
        targetWin.postMessage(payload, '*');
      } catch {
        // Retry until loaded
      }
    };

    const onMsg = (e: MessageEvent) => {
      if (!e.data || typeof e.data !== 'object') return;
      if (e.data.type === 'VOKSA_ENGINE_READY') {
        tryPost();
      } else if (
        e.data.type === 'VOKSA_SYNC_ACK' &&
        e.data.assetId === payload.assetId
      ) {
        finish(true);
      }
    };

    window.addEventListener('message', onMsg);
    tryPost();

    const timer = setInterval(() => {
      attempts += 1;
      if (attempts >= maxAttempts) {
        finish(false);
        return;
      }
      tryPost();
    }, 250);
  });

  return {
    confirmed,
    assetId: payload.assetId,
    name: payload.name,
    targetUrl,
  };
}
