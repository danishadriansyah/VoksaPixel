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

Supported CanvasCommand objects:
1. DRAW_MATRIX (PREFERRED for characters, shading, objects, sprites):
   { "type": "DRAW_MATRIX", "layerId": "...", "frameIndex": 0, "offsetX": 0, "offsetY": 0, "colorMap": { "o": "#181425", "s": "#f77622" }, "rows": ["..oo..", ".osso."] }
   - "." leaves the pixel transparent/untouched (useful when adding shading on an existing layer).
   - Map any symbol to "transparent" in colorMap to erase pixels, or issue CLEAR_CEL first to replace a cel cleanly.
2. DRAW_RECT (PREFERRED for large backgrounds, floors, skies, solid blocks — saves tokens):
   { "type": "DRAW_RECT", "layerId": "...", "frameIndex": 0, "x": 0, "y": 0, "width": 320, "height": 90, "color": "#124e89", "filled": true }
   - Use filled: false for 1px outline boxes, or color: null to erase a rectangular region.
3. DRAW_PIXELS:
   { "type": "DRAW_PIXELS", "layerId": "...", "frameIndex": 0, "pixels": [{ "x": 4, "y": 4, "color": "#ff004d" }] }
   - Use color: null to erase a pixel.
4. FILL_AREA:
   { "type": "FILL_AREA", "layerId": "...", "frameIndex": 0, "x": 8, "y": 8, "color": "#2ce8f5" }
5. CLEAR_CEL:
   { "type": "CLEAR_CEL", "layerId": "...", "frameIndex": 0 }
6. CREATE_LAYER:
   { "type": "CREATE_LAYER", "layerId": "optional_id", "name": "Shading" }
7. UPDATE_LAYER:
   { "type": "UPDATE_LAYER", "layerId": "...", "patch": { "name": "...", "visible": true, "locked": false, "opacity": 0.8 } }
8. ADD_FRAME:
   { "type": "ADD_FRAME", "afterIndex": 0 }
9. DUPLICATE_FRAME:
   { "type": "DUPLICATE_FRAME", "frameIndex": 0 }
   - Note: DUPLICATE_FRAME inserts a copy at frameIndex + 1, so draw subsequent modifications on frameIndex + 1!
10. CREATE_FRAME_TAG:
   { "type": "CREATE_FRAME_TAG", "name": "walk", "from": 0, "to": 3, "color": "#e08232" }
11. SET_PALETTE:
   { "type": "SET_PALETTE", "mode": "append", "colors": ["#ff004d", "#2ce8f5"] }

Rules:
- Prefer the existing palette colors when coherent, or append new hex colors with SET_PALETTE if needed.
- Ensure every row in DRAW_MATRIX stays within canvas width/height.
- Return crisp pixel art with clear silhouettes, readable contrast, and purposeful shading.`;

const VALID_COMMAND_TYPES = new Set<string>([
  'DRAW_PIXELS',
  'DRAW_MATRIX',
  'DRAW_RECT',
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
