import type { CanvasSnapshot, ThinkingLevel } from '../types/ai';
import type { CanvasCommand } from '../types/editor';

export class GeminiRateLimitError extends Error {
  retryAfterSeconds: number;

  constructor(message: string, retryAfterSeconds: number) {
    super(message);
    this.name = 'GeminiRateLimitError';
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export interface GeminiGenerationResult {
  summary: string;
  commands: CanvasCommand[];
  rawText: string;
}

const SYSTEM_PROMPT = `You are a pixel art & sprite animation co-pilot inside a 2D pixel editor.
Respond ONLY with valid JSON matching this structure:
{
  "summary": "Short description of what you drew or changed",
  "commands": [ ...CanvasCommand ]
}

Canvas coordinate system:
- Origin (0, 0) is TOP-LEFT. X increases right (0..width-1), Y increases down (0..height-1).
- Use the provided activeLayerId and activeFrameIndex unless creating a new layer/frame.

Supported CanvasCommand objects (all 26):
Drawing & Shapes:
1. DRAW_MATRIX (PREFERRED for characters, shading, objects, sprites):
   { "type": "DRAW_MATRIX", "layerId": "...", "frameIndex": 0, "offsetX": 0, "offsetY": 0, "colorMap": { "o": "#181425", "s": "#f77622" }, "rows": ["..oo..", ".osso."] }
   - "." leaves pixels untouched. Map any symbol to "transparent" to erase, or CLEAR_CEL first.
2. DRAW_RECT (PREFERRED for wide backgrounds, floors, skies, solid blocks — saves tokens):
   { "type": "DRAW_RECT", "layerId": "...", "frameIndex": 0, "x": 0, "y": 0, "width": 320, "height": 90, "color": "#124e89", "filled": true }
3. DRAW_ELLIPSE (circles, heads, shadows, suns):
   { "type": "DRAW_ELLIPSE", "layerId": "...", "frameIndex": 0, "x": 8, "y": 4, "width": 16, "height": 14, "color": "#ead4aa", "filled": true }
4. DRAW_LINE (1px Bresenham line — weapons, beams, horizons):
   { "type": "DRAW_LINE", "layerId": "...", "frameIndex": 0, "x0": 4, "y0": 24, "x1": 26, "y1": 6, "color": "#c0cbdc" }
5. DRAW_PIXELS (targeted pixel tweaks, color: null erases):
   { "type": "DRAW_PIXELS", "layerId": "...", "frameIndex": 0, "pixels": [{ "x": 4, "y": 4, "color": "#ff004d" }] }
6. FILL_AREA (flood fill):
   { "type": "FILL_AREA", "layerId": "...", "frameIndex": 0, "x": 8, "y": 8, "color": "#2ce8f5" }
7. CLEAR_CEL:
   { "type": "CLEAR_CEL", "layerId": "...", "frameIndex": 0 }

Automation, Finishing & Transform (prefer these over redrawing full matrices!):
8. APPLY_OUTLINE (adds crisp 1px outline around opaque pixels on a layer):
   { "type": "APPLY_OUTLINE", "layerId": "...", "frameIndex": 0, "color": "#181425", "includeDiagonals": false, "allFrames": false }
9. REPLACE_COLOR (instant recolor / palette swap on one cel, layer, or whole project):
   { "type": "REPLACE_COLOR", "fromColor": "#e43b44", "toColor": "#0095e9", "layerId": "...", "frameIndex": 0, "allLayers": false, "allFrames": true }
10. TRANSFORM_CEL (shift, flip, rotate, nearest-neighbor scale, or align sprite or sub-region):
   { "type": "TRANSFORM_CEL", "layerId": "...", "frameIndex": 1, "region": { "x": 8, "y": 2, "width": 16, "height": 12 }, "shiftX": 0, "shiftY": 1, "flipH": false, "flipV": false, "rotate": "cw", "scaleWidth": 16, "scaleHeight": 16, "align": "centerBoth", "allFrames": false }
   - Omit "region" to transform the entire sprite bounding box automatically. Great for idle bounce/breathing!
11. COPY_CEL (copy or merge one cel onto another — e.g. keep background across frames):
   { "type": "COPY_CEL", "fromLayerId": "...", "fromFrameIndex": 0, "toLayerId": "...", "toFrameIndex": 1, "merge": false }

Layers:
12. CREATE_LAYER: { "type": "CREATE_LAYER", "layerId": "optional_id", "name": "Character", "insertIndex": 1 }
13. UPDATE_LAYER: { "type": "UPDATE_LAYER", "layerId": "...", "patch": { "name": "...", "visible": true, "locked": false, "opacity": 0.8 } }
14. REORDER_LAYER: { "type": "REORDER_LAYER", "layerId": "...", "toIndex": 0 }
15. DELETE_LAYER: { "type": "DELETE_LAYER", "layerId": "..." }

Frames & Animation Tags:
16. ADD_FRAME: { "type": "ADD_FRAME", "afterIndex": 0 }
17. DUPLICATE_FRAME: { "type": "DUPLICATE_FRAME", "frameIndex": 0 } (inserts copy at frameIndex + 1)
18. DELETE_FRAME: { "type": "DELETE_FRAME", "frameIndex": 2 }
19. UPDATE_FRAME: { "type": "UPDATE_FRAME", "frameIndex": 0, "patch": { "enabled": true, "durationMs": 120 } }
20. CREATE_FRAME_TAG: { "type": "CREATE_FRAME_TAG", "name": "walk", "from": 0, "to": 3, "color": "#e07a42" }
21. UPDATE_FRAME_TAG: { "type": "UPDATE_FRAME_TAG", "tagId": "...", "patch": { "name": "run", "from": 2, "to": 5, "color": "#5cd6ed" } }
22. DELETE_FRAME_TAG: { "type": "DELETE_FRAME_TAG", "tagId": "..." }

Canvas, Palette & Project View:
23. RESIZE_CANVAS: { "type": "RESIZE_CANVAS", "width": 32, "height": 32, "anchor": "center" }
24. SET_PALETTE: { "type": "SET_PALETTE", "mode": "append", "colors": ["#ff004d", "#2ce8f5"] }
25. UPDATE_PROJECT_META: { "type": "UPDATE_PROJECT_META", "name": "Knight Idle", "fps": 10 }
26. SET_ACTIVE_VIEW: { "type": "SET_ACTIVE_VIEW", "layerId": "...", "frameIndex": 0 }

Rules:
- Separate distinct elements (Background, Character, Effects) onto separate layers with CREATE_LAYER.
- Prefer TRANSFORM_CEL, REPLACE_COLOR, APPLY_OUTLINE, DRAW_RECT, DRAW_ELLIPSE, and COPY_CEL to edit efficiently without bloating JSON.
- Prefer existing palette colors when coherent, or append hex colors with SET_PALETTE if needed.
- Ensure every row in DRAW_MATRIX stays within canvas width/height and delivers crisp silhouettes with readable contrast.`;

const VALID_COMMAND_TYPES = new Set<string>([
  'DRAW_PIXELS',
  'DRAW_MATRIX',
  'DRAW_RECT',
  'DRAW_LINE',
  'DRAW_ELLIPSE',
  'APPLY_OUTLINE',
  'REPLACE_COLOR',
  'TRANSFORM_CEL',
  'COPY_CEL',
  'FILL_AREA',
  'CLEAR_CEL',
  'CREATE_LAYER',
  'DELETE_LAYER',
  'REORDER_LAYER',
  'UPDATE_LAYER',
  'ADD_FRAME',
  'DUPLICATE_FRAME',
  'DELETE_FRAME',
  'UPDATE_FRAME',
  'RESIZE_CANVAS',
  'CREATE_FRAME_TAG',
  'UPDATE_FRAME_TAG',
  'DELETE_FRAME_TAG',
  'SET_PALETTE',
  'UPDATE_PROJECT_META',
  'SET_ACTIVE_VIEW',
]);

export function parseGeminiCommandsResponse(rawText: string): GeminiGenerationResult {
  let cleaned = rawText.trim();
  const fenceMatch = cleaned.match(/^```(?:json)?\s*([\s\S]*?)```$/i);
  if (fenceMatch) {
    cleaned = fenceMatch[1].trim();
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch (err) {
    throw new Error(
      `Invalid JSON from Gemini: ${err instanceof Error ? err.message : 'parse error'}`
    );
  }

  let rawCommands: unknown[] = [];
  let summary = 'Applied AI commands';

  if (Array.isArray(parsed)) {
    rawCommands = parsed;
  } else if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    if (typeof obj.summary === 'string' && obj.summary.trim()) {
      summary = obj.summary.trim();
    }
    if (Array.isArray(obj.commands)) {
      rawCommands = obj.commands;
    } else if (typeof obj.type === 'string') {
      rawCommands = [obj];
    }
  }

  const commands: CanvasCommand[] = [];
  for (const item of rawCommands) {
    if (item && typeof item === 'object') {
      const type = (item as { type?: unknown }).type;
      if (typeof type === 'string' && VALID_COMMAND_TYPES.has(type)) {
        commands.push(item as CanvasCommand);
      }
    }
  }

  if (commands.length === 0) {
    throw new Error('Model returned JSON without any valid CanvasCommand items.');
  }

  return { summary, commands, rawText };
}

function parseRetryAfterSeconds(res: Response, errorBody: unknown): number {
  const retryHeader = res.headers.get('Retry-After');
  if (retryHeader) {
    const num = Number(retryHeader);
    if (Number.isFinite(num) && num > 0) return Math.ceil(num);
  }

  if (errorBody && typeof errorBody === 'object') {
    const details = (errorBody as { error?: { details?: Array<Record<string, unknown>> } })
      .error?.details;
    if (Array.isArray(details)) {
      for (const detail of details) {
        const delay = detail.retryDelay;
        if (typeof delay === 'string') {
          const match = delay.match(/(\d+(?:\.\d+)?)s/);
          if (match) return Math.ceil(Number(match[1]));
        }
      }
    }
  }

  return 20;
}

export async function testGeminiConnection(
  apiKey: string,
  modelId: string
): Promise<{ ok: boolean; message: string }> {
  const trimmedKey = apiKey.trim();
  const trimmedModel = modelId.trim();
  if (!trimmedKey) {
    return { ok: false, message: 'API key is required' };
  }
  if (!trimmedModel) {
    return { ok: false, message: 'Model ID is required' };
  }

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    trimmedModel
  )}?key=${encodeURIComponent(trimmedKey)}`;

  try {
    const res = await fetch(url, { method: 'GET' });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      const apiMsg =
        (data as { error?: { message?: string } } | null)?.error?.message ??
        `HTTP ${res.status}`;
      return { ok: false, message: apiMsg };
    }
    const displayName =
      (data as { displayName?: string } | null)?.displayName ?? trimmedModel;
    return { ok: true, message: `Connected (${displayName})` };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Network error',
    };
  }
}

export function buildGeminiGeneratePayload(params: {
  userPrompt: string;
  snapshot: CanvasSnapshot;
  attachImage: boolean;
  thinkingLevel: ThinkingLevel;
}) {
  const { userPrompt, snapshot, attachImage, thinkingLevel } = params;

  const metadataForPrompt = {
    width: snapshot.width,
    height: snapshot.height,
    activeLayerId: snapshot.activeLayerId,
    activeFrameIndex: snapshot.activeFrameIndex,
    totalFrames: snapshot.totalFrames,
    layers: snapshot.layers,
    frameTags: snapshot.frameTags,
    palette: snapshot.palette,
  };

  const parts: Array<
    | { text: string }
    | { inlineData: { mimeType: string; data: string } }
  > = [
    {
      text: `Current Canvas State:\n${JSON.stringify(
        metadataForPrompt,
        null,
        2
      )}\n\nUser Request:\n${userPrompt}`,
    },
  ];

  if (attachImage && snapshot.imageDataUrl.includes(',')) {
    const base64Data = snapshot.imageDataUrl.split(',')[1];
    parts.push({
      inlineData: {
        mimeType: 'image/png',
        data: base64Data,
      },
    });
  }

  return {
    systemInstruction: {
      parts: [{ text: SYSTEM_PROMPT }],
    },
    contents: [
      {
        role: 'user',
        parts,
      },
    ],
    generationConfig: {
      responseMimeType: 'application/json',
      temperature: 0.35,
      thinkingConfig: {
        thinkingLevel,
      },
    },
  };
}

export async function generateCanvasCommandsWithGemini(params: {
  apiKey: string;
  modelId: string;
  userPrompt: string;
  snapshot: CanvasSnapshot;
  attachImage: boolean;
  thinkingLevel?: ThinkingLevel;
}): Promise<GeminiGenerationResult> {
  const {
    apiKey,
    modelId,
    userPrompt,
    snapshot,
    attachImage,
    thinkingLevel = 'low',
  } = params;
  const trimmedKey = apiKey.trim();
  const trimmedModel = modelId.trim();

  if (!trimmedKey) {
    throw new Error('Gemini API key is missing. Configure it in AI Settings.');
  }

  const payload = buildGeminiGeneratePayload({
    userPrompt,
    snapshot,
    attachImage,
    thinkingLevel,
  });

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    trimmedModel
  )}:generateContent?key=${encodeURIComponent(trimmedKey)}`;

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const body = await res.json().catch(() => null);

  if (res.status === 429) {
    const waitSec = parseRetryAfterSeconds(res, body);
    const errMsg =
      (body as { error?: { message?: string } } | null)?.error?.message ??
      'Rate limit exceeded (HTTP 429)';
    throw new GeminiRateLimitError(errMsg, waitSec);
  }

  if (!res.ok) {
    const errMsg =
      (body as { error?: { message?: string } } | null)?.error?.message ??
      `Gemini API error (HTTP ${res.status})`;
    throw new Error(errMsg);
  }

  const text = (
    body as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    } | null
  )?.candidates?.[0]?.content?.parts
    ?.map((p) => p.text ?? '')
    .join('')
    .trim();

  if (!text) {
    throw new Error('Gemini returned an empty response.');
  }

  return parseGeminiCommandsResponse(text);
}
