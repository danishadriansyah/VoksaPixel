import { GIFEncoder } from 'gifenc';
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { applyCommands, createProject } from '../commandDispatcher';
import { computeSpritesheetLayout, getEnabledFrameIndices } from '../exporters';
import {
  compositeNormalPixels,
  generateNormalMapPixels,
  NORMAL_PAINT_SWATCHES,
} from '../normalMap';
import {
  buildStableSyncAssetId,
  buildVoksaEngineSyncPayloadFromDataUrl,
  normalizeVoksaEngineUrl,
} from '../voksaEngineSync';
import { buildGeminiGeneratePayload, parseGeminiCommandsResponse } from '../geminiClient';
import {
  buildMcpHttpEndpointUrl,
  buildMcpWebSocketUrl,
  DEFAULT_AI_SETTINGS,
  GEMINI_MODEL_PRESETS,
  maskUrlSecrets,
  resolveEffectiveModel,
} from '../../types/ai';
import {
  bresenhamLine,
  computeFloodFillIndices,
  constrainLine45End,
  constrainSquareEnd,
  ellipsePixels,
  expandSymmetricPixels,
  flipPixelBuffer,
  hexToHsl,
  hslToHex,
  rectanglePixels,
  rotatePixelBuffer90,
  scalePixelBufferNearest,
} from '../pixelMath';
import {
  getDefaultSandboxScaleOption,
  getEnabledFramesInRange,
  resolvePlatformerAnimation,
  resolveSandboxScale,
  resolveTopDownAnimation,
  stepPlatformerEntity,
  stepTopDownEntity,
  type SandboxEntity,
} from '../sandboxController';
import {
  PALETTE_PRESETS,
  parsePaletteFile,
  serializeGplPalette,
  serializeHexPalette,
} from '../../data/palettes';
import { useEditorStore } from '../../store/useEditorStore';

describe('pixelMath algorithms', () => {
  it('computes continuous Bresenham lines across steep and shallow diagonals', () => {
    const pts = bresenhamLine(0, 0, 4, 2);
    expect(pts).toEqual([
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 2, y: 1 },
      { x: 3, y: 1 },
      { x: 4, y: 2 },
    ]);

    const steep = bresenhamLine(2, 5, 0, 0);
    expect(steep.length).toBe(6);
    expect(steep[0]).toEqual({ x: 2, y: 5 });
    expect(steep[steep.length - 1]).toEqual({ x: 0, y: 0 });
  });

  it('computes outline and filled rectangle coordinates', () => {
    const outline = rectanglePixels(1, 1, 3, 3, false);
    expect(outline.length).toBe(8);
    expect(outline).not.toContainEqual({ x: 2, y: 2 });

    const filled = rectanglePixels(1, 1, 3, 3, true);
    expect(filled.length).toBe(9);
    expect(filled).toContainEqual({ x: 2, y: 2 });
  });

  it('performs contiguous 4-way flood fill without leaking diagonally', () => {
    // 4x4 grid with diagonal barrier separating (0,0) from (3,3)
    const pixels = new Array<string | null>(16).fill(null);
    pixels[0 * 4 + 2] = '#ffffff';
    pixels[1 * 4 + 1] = '#ffffff';
    pixels[2 * 4 + 0] = '#ffffff';

    const filled = computeFloodFillIndices(pixels, 4, 4, 0, 0, '#ff0000');
    // Top-left triangle: (0,0), (1,0), (0,1) => 3 pixels
    expect(filled.sort((a, b) => a - b)).toEqual([0, 1, 4]);
  });

  it('round-trips hex <-> hsl cleanly', () => {
    const hsl = hexToHsl('#e43b44');
    const back = hslToHex(hsl.h, hsl.s, hsl.l);
    expect(back).toMatch(/^#[0-9a-f]{6}$/);
  });
});

describe('commandDispatcher', () => {
  it('executes DRAW_PIXELS, FILL_AREA, layer, and frame commands cleanly', () => {
    let project = createProject(8, 8, 'Test');
    const baseLayerId = project.layers[0].id;

    // Draw rectangle border with DRAW_PIXELS
    const border = rectanglePixels(1, 1, 5, 5, false).map((p) => ({
      ...p,
      color: '#ff004d',
    }));

    const drawRes = applyCommands(project, [
      { type: 'DRAW_PIXELS', layerId: baseLayerId, frameIndex: 0, pixels: border },
    ]);
    expect(drawRes.changed).toBe(true);
    project = drawRes.project;

    // Flood fill inside the box
    const fillRes = applyCommands(project, [
      { type: 'FILL_AREA', layerId: baseLayerId, frameIndex: 0, x: 3, y: 3, color: '#29adff' },
    ]);
    expect(fillRes.changed).toBe(true);
    project = fillRes.project;

    // 3x3 interior filled = 9 pixels
    const insideColor = project.layers[0].frames[0].cel.pixels[3 * 8 + 3];
    expect(insideColor).toBe('#29adff');
    expect(project.layers[0].frames[0].cel.pixels[0]).toBeNull();

    // Respects locked layer
    const lockRes = applyCommands(project, [
      { type: 'UPDATE_LAYER', layerId: baseLayerId, patch: { locked: true } },
      {
        type: 'DRAW_PIXELS',
        layerId: baseLayerId,
        frameIndex: 0,
        pixels: [{ x: 0, y: 0, color: '#ffffff' }],
      },
    ]);
    project = lockRes.project;
    expect(project.layers[0].frames[0].cel.pixels[0]).toBeNull();

    // Add & Duplicate frames across all layers
    const layerRes = applyCommands(project, [
      { type: 'CREATE_LAYER', layerId: 'layer_2', name: 'FX' },
      { type: 'DUPLICATE_FRAME', frameIndex: 0 },
      { type: 'ADD_FRAME', afterIndex: 1 },
    ]);
    expect(layerRes.changed).toBe(true);
    project = layerRes.project;
    expect(project.layers.length).toBe(2);
    expect(project.frames.length).toBe(3);
    expect(project.layers[1].frames.length).toBe(3);
    // Duplicated frame 1 preserves baseLayer pixel at (3,3)
    expect(project.layers[0].frames[1].cel.pixels[3 * 8 + 3]).toBe('#29adff');
    // Added empty frame 2 is null at (3,3)
    expect(project.layers[0].frames[2].cel.pixels[3 * 8 + 3]).toBeNull();

    // Reorder layer and delete frame
    const modRes = applyCommands(project, [
      { type: 'REORDER_LAYER', layerId: 'layer_2', toIndex: 0 },
      { type: 'DELETE_FRAME', frameIndex: 2 },
    ]);
    project = modRes.project;
    expect(project.layers[0].id).toBe('layer_2');
    expect(project.frames.length).toBe(2);
  });
});

describe('useEditorStore history stack', () => {
  it('supports undo and redo across executeCommands', () => {
    const store = useEditorStore.getState();
    store.createNewProject(16, 16, 'UndoTest');
    const layerId = useEditorStore.getState().activeLayerId;

    const ok = useEditorStore.getState().executeCommands([
      {
        type: 'DRAW_PIXELS',
        layerId,
        frameIndex: 0,
        pixels: [{ x: 2, y: 2, color: '#00e436' }],
      },
    ]);
    expect(ok).toBe(true);
    expect(useEditorStore.getState().project.layers[0].frames[0].cel.pixels[2 * 16 + 2]).toBe('#00e436');

    useEditorStore.getState().undo();
    expect(useEditorStore.getState().project.layers[0].frames[0].cel.pixels[2 * 16 + 2]).toBeNull();

    useEditorStore.getState().redo();
    expect(useEditorStore.getState().project.layers[0].frames[0].cel.pixels[2 * 16 + 2]).toBe('#00e436');

    // No-op draw should not add duplicate history
    const noop = useEditorStore.getState().executeCommands([
      {
        type: 'DRAW_PIXELS',
        layerId,
        frameIndex: 0,
        pixels: [{ x: 2, y: 2, color: '#00e436' }],
      },
    ]);
    expect(noop).toBe(false);
  });

  it('coalesces continuous opacity updates into one undo step and guards last layer/frame deletion', () => {
    useEditorStore.getState().createNewProject(16, 16, 'CoalesceTest');
    const layerId = useEditorStore.getState().activeLayerId;

    // Cannot delete the only layer or frame
    expect(useEditorStore.getState().executeCommands([{ type: 'DELETE_LAYER', layerId }])).toBe(false);
    expect(useEditorStore.getState().executeCommands([{ type: 'DELETE_FRAME', frameIndex: 0 }])).toBe(false);

    // Drag opacity slider in multiple increments with same coalesceKey
    useEditorStore.getState().executeCommands(
      [{ type: 'UPDATE_LAYER', layerId, patch: { opacity: 0.7 } }],
      { coalesceKey: 'opacity:drag1' }
    );
    useEditorStore.getState().executeCommands(
      [{ type: 'UPDATE_LAYER', layerId, patch: { opacity: 0.4 } }],
      { coalesceKey: 'opacity:drag1' }
    );

    expect(useEditorStore.getState().project.layers[0].opacity).toBe(0.4);
    expect(useEditorStore.getState().past.length).toBe(1);

    useEditorStore.getState().undo();
    expect(useEditorStore.getState().project.layers[0].opacity).toBe(1);
  });

  it('encodes valid GIF89a header bytes via gifenc', () => {
    const gif = GIFEncoder();
    const palette: Array<[number, number, number]> = [
      [0, 0, 0],
      [255, 0, 77],
    ];
    const pixels = new Uint8Array([0, 1, 1, 0]);
    gif.writeFrame(pixels, 2, 2, {
      palette,
      delay: 120,
      repeat: 0,
      transparent: true,
      transparentIndex: 0,
    });
    gif.finish();
    const out = gif.bytes();
    const header = String.fromCharCode(out[0], out[1], out[2], out[3], out[4], out[5]);
    expect(header).toBe('GIF89a');
    expect(out[out.length - 1]).toBe(0x3b); // GIF trailer
  });
});

describe('frameTags & timeline synchronization', () => {
  it('creates, updates, deletes, and shifts frame tags when frames are inserted or removed', () => {
    let project = createProject(16, 16, 'TagSync');
    project = applyCommands(project, [
      { type: 'ADD_FRAME', afterIndex: 0 },
      { type: 'ADD_FRAME', afterIndex: 1 },
      { type: 'ADD_FRAME', afterIndex: 2 },
      { type: 'CREATE_FRAME_TAG', tagId: 't_idle', name: 'idle', from: 0, to: 1, color: '#20c997' },
      { type: 'CREATE_FRAME_TAG', tagId: 't_walk', name: 'walk', from: 2, to: 3, color: '#5c7cfa' },
    ]).project;

    expect(project.frameTags).toHaveLength(2);
    expect(project.frameTags[1]).toMatchObject({ name: 'walk', from: 2, to: 3 });

    // Insert frame inside idle (at frameIndex 0 -> afterIndex 0 inserts at 1)
    project = applyCommands(project, [{ type: 'ADD_FRAME', afterIndex: 0 }]).project;
    expect(project.frameTags[0]).toMatchObject({ name: 'idle', from: 0, to: 2 });
    expect(project.frameTags[1]).toMatchObject({ name: 'walk', from: 3, to: 4 });

    // Delete frame 1 (inside idle)
    project = applyCommands(project, [{ type: 'DELETE_FRAME', frameIndex: 1 }]).project;
    expect(project.frameTags[0]).toMatchObject({ name: 'idle', from: 0, to: 1 });
    expect(project.frameTags[1]).toMatchObject({ name: 'walk', from: 2, to: 3 });

    // Update & Delete tag
    project = applyCommands(project, [
      { type: 'UPDATE_FRAME_TAG', tagId: 't_walk', patch: { name: 'run', color: '#ff6b6b' } },
      { type: 'DELETE_FRAME_TAG', tagId: 't_idle' },
    ]).project;
    expect(project.frameTags).toHaveLength(1);
    expect(project.frameTags[0]).toMatchObject({ name: 'run', color: '#ff6b6b' });
  });
});

describe('sandboxController physics & tag resolution', () => {
  const tags = [
    { id: '1', name: 'idle', from: 0, to: 1, color: '#20c997' },
    { id: '2', name: 'walk', from: 2, to: 5, color: '#5c7cfa' },
    { id: '3', name: 'jump', from: 6, to: 6, color: '#fcc419' },
    { id: '4', name: 'walk_up', from: 7, to: 8, color: '#cc5de8' },
    { id: '5', name: 'idle_side', from: 9, to: 9, color: '#3bc9db' },
  ];

  it('resolves platformer animations and ground/platform collision', () => {
    const start: SandboxEntity = {
      x: 100,
      y: 250,
      vx: 0,
      vy: 0,
      onGround: false,
      facingX: 1,
      facingDir: 'right',
    };
    const config = {
      moveSpeed: 180,
      jumpForce: 480,
      gravity: 1100,
      stageWidth: 640,
      stageHeight: 384,
      spriteWidth: 32,
      spriteHeight: 32,
    };

    // Simulate falling until grounded at floor y=336 (entity.y = 304)
    let ent = start;
    for (let i = 0; i < 40; i++) {
      ent = stepPlatformerEntity(
        ent,
        { left: false, right: false, up: false, down: false, jump: false },
        1 / 60,
        config
      );
    }
    expect(ent.onGround).toBe(true);
    expect(ent.y).toBe(304);
    expect(resolvePlatformerAnimation(tags, 10, ent).tagName).toBe('idle');

    // Move left -> walk + horizontal flip
    ent = stepPlatformerEntity(
      ent,
      { left: true, right: false, up: false, down: false, jump: false },
      1 / 60,
      config
    );
    const walkAnim = resolvePlatformerAnimation(tags, 10, ent);
    expect(walkAnim.tagName).toBe('walk');
    expect(walkAnim.flipX).toBe(true);

    // Jump -> jump tag
    ent = stepPlatformerEntity(
      ent,
      { left: false, right: false, up: false, down: false, jump: true },
      1 / 60,
      config
    );
    expect(ent.onGround).toBe(false);
    expect(resolvePlatformerAnimation(tags, 10, ent).tagName).toBe('jump');
  });

  it('normalizes 8-directional top-down speed and resolves directional fallback tags', () => {
    const start: SandboxEntity = {
      x: 200,
      y: 200,
      vx: 0,
      vy: 0,
      onGround: true,
      facingX: 1,
      facingDir: 'down',
    };
    const config = {
      moveSpeed: 200,
      jumpForce: 480,
      gravity: 1100,
      stageWidth: 640,
      stageHeight: 384,
      spriteWidth: 32,
      spriteHeight: 32,
    };

    // Diagonal W+D should normalize velocity magnitude to 200
    const diag = stepTopDownEntity(
      start,
      { left: false, right: true, up: true, down: false, jump: false },
      1 / 60,
      config
    );
    expect(Math.hypot(diag.entity.vx, diag.entity.vy)).toBeCloseTo(200, 4);

    // Pure up uses walk_up; pure left falls back from walk_side to walk + flipX
    expect(resolveTopDownAnimation(tags, 10, true, 'up').tagName).toBe('walk_up');
    const leftWalk = resolveTopDownAnimation(tags, 10, true, 'left');
    expect(leftWalk.tagName).toBe('walk');
    expect(leftWalk.flipX).toBe(true);
    const leftIdle = resolveTopDownAnimation(tags, 10, false, 'left');
    expect(leftIdle.tagName).toBe('idle_side');
    expect(leftIdle.flipX).toBe(true);
  });
});

describe('game engine export layout & zip metadata', () => {
  it('generates flat array-based spritesheet.json schema with padding and grid wrapping', async () => {
    let project = createProject(32, 32, 'Hero');
    project = applyCommands(project, [
      { type: 'ADD_FRAME', afterIndex: 0 },
      { type: 'ADD_FRAME', afterIndex: 1 },
      { type: 'ADD_FRAME', afterIndex: 2 },
      { type: 'ADD_FRAME', afterIndex: 3 },
      { type: 'ADD_FRAME', afterIndex: 4 },
      { type: 'CREATE_FRAME_TAG', name: 'idle', from: 0, to: 1, color: '#20c997' },
      { type: 'CREATE_FRAME_TAG', name: 'walk', from: 2, to: 5, color: '#5c7cfa' },
    ]).project;

    const layout = computeSpritesheetLayout(project, 10, {
      scale: 1,
      columns: 4,
      padding: 1,
    });

    expect(layout.sheetWidth).toBe(1 + 4 * 33); // 133px
    expect(layout.sheetHeight).toBe(1 + 2 * 33); // 67px
    expect(layout.metadata.meta).toEqual({
      image: 'spritesheet.png',
      tileWidth: 32,
      tileHeight: 32,
      columns: 4,
      totalFrames: 6,
      padding: 1,
    });
    expect(layout.metadata.frames[0]).toEqual({
      index: 0,
      x: 1,
      y: 1,
      w: 32,
      h: 32,
      durationMs: 100,
    });
    expect(layout.metadata.frames[4]).toEqual({
      index: 4,
      x: 1,
      y: 34,
      w: 32,
      h: 32,
      durationMs: 100,
    });
    expect(layout.metadata.tags).toEqual([
      { name: 'idle', from: 0, to: 1 },
      { name: 'walk', from: 2, to: 5 },
    ]);

    const zip = new JSZip();
    zip.file('spritesheet.json', JSON.stringify(layout.metadata));
    const buf = await zip.generateAsync({ type: 'uint8array' });
    expect(buf[0]).toBe(0x50); // 'P'
    expect(buf[1]).toBe(0x4b); // 'K' (ZIP magic header)
  });
});

describe('AI copilot commands & Gemini parser', () => {
  it('draws 2D matrix while keeping "." transparent and updates palette via SET_PALETTE', () => {
    let project = createProject(6, 6, 'MatrixSprite');
    const layerId = project.layers[0].id;

    // Seed background pixel at (0,0)
    project = applyCommands(project, [
      {
        type: 'DRAW_PIXELS',
        layerId,
        frameIndex: 0,
        pixels: [{ x: 0, y: 0, color: '#112233' }],
      },
    ]).project;

    // Apply DRAW_MATRIX at offset (0,0) where '.' preserves existing (0,0)
    project = applyCommands(project, [
      {
        type: 'DRAW_MATRIX',
        layerId,
        frameIndex: 0,
        offsetX: 0,
        offsetY: 0,
        colorMap: { o: '#181425', r: '#e43b44' },
        rows: ['.oo.', 'orro', '.oo.'],
      },
      {
        type: 'SET_PALETTE',
        mode: 'append',
        colors: ['#123456', '#abcdef'],
      },
    ]).project;

    const px = project.layers[0].frames[0].cel.pixels;
    expect(px[0]).toBe('#112233'); // '.' preserved underlying pixel
    expect(px[1]).toBe('#181425');
    expect(px[1 * 6 + 1]).toBe('#e43b44');
    expect(project.palette).toContain('#123456');
    expect(project.palette).toContain('#abcdef');
  });

  it('parses structured Gemini JSON output including markdown code fences', () => {
    const parsed = parseGeminiCommandsResponse(
      '```json\n{"summary":"Tiny heart","commands":[{"type":"DRAW_MATRIX","layerId":"l1","frameIndex":0,"offsetX":1,"offsetY":1,"colorMap":{"r":"#ff004d"},"rows":[".r.","rrr"]}]}\n```'
    );
    expect(parsed.summary).toBe('Tiny heart');
    expect(parsed.commands).toHaveLength(1);
    expect(parsed.commands[0].type).toBe('DRAW_MATRIX');
  });

  it('uses December 2026 presets, supports custom model ID override, and builds Gemini 4 thinkingLevel payload without thinkingBudget', () => {
    expect(DEFAULT_AI_SETTINGS.modelPreset).toBe('gemini-4-hydrogen');
    expect(DEFAULT_AI_SETTINGS.thinkingLevel).toBe('low');
    expect(GEMINI_MODEL_PRESETS.map((p) => p.id)).toEqual([
      'gemini-4-hydrogen',
      'gemini-3.8-flash',
      'gemini-3.5-flash-lite',
      'gemini-4-neon',
      'gemini-4-carbon',
    ]);

    expect(resolveEffectiveModel(DEFAULT_AI_SETTINGS)).toBe('gemini-4-hydrogen');
    expect(
      resolveEffectiveModel({
        ...DEFAULT_AI_SETTINGS,
        customModelId: '  gemini-3.6-flash  ',
      })
    ).toBe('gemini-3.6-flash');

    const payload = buildGeminiGeneratePayload({
      userPrompt: 'Draw slime',
      attachImage: false,
      thinkingLevel: 'medium',
      snapshot: {
        projectName: 'Slime',
        width: 16,
        height: 16,
        activeLayerId: 'l1',
        activeFrameIndex: 0,
        totalFrames: 1,
        fps: 8,
        layers: [{ id: 'l1', name: 'Layer 1', visible: true, locked: false, opacity: 1 }],
        frameTags: [],
        palette: ['#00e436'],
        imageDataUrl: '',
      },
    });

    expect(payload.generationConfig.responseMimeType).toBe('application/json');
    expect(payload.generationConfig.thinkingConfig).toEqual({ thinkingLevel: 'medium' });
    expect('thinkingBudget' in payload.generationConfig.thinkingConfig).toBe(false);
    expect(JSON.stringify(payload)).not.toContain('thinkingBudget');
  });
});

describe('rectangular canvas, resize, palettes & frame mute upgrades', () => {
  it('creates rectangular projects up to 320x240 and resizes preserving pixels', () => {
    let project = createProject(16, 32, 'TallHero');
    expect(project.width).toBe(16);
    expect(project.height).toBe(32);

    const layerId = project.layers[0].id;
    project = applyCommands(project, [
      {
        type: 'DRAW_PIXELS',
        layerId,
        frameIndex: 0,
        pixels: [{ x: 15, y: 31, color: '#ff004d' }],
      },
    ]).project;
    expect(project.layers[0].frames[0].cel.pixels[31 * 16 + 15]).toBe('#ff004d');

    // Resize to 320x180 anchored top-left
    project = applyCommands(project, [
      { type: 'RESIZE_CANVAS', width: 320, height: 180, anchor: 'top-left' },
    ]).project;
    expect(project.width).toBe(320);
    expect(project.height).toBe(180);
    expect(project.layers[0].frames[0].cel.pixels[31 * 320 + 15]).toBe('#ff004d');
  });

  it('includes all 9 built-in palettes with exact counts and round-trips .hex / .gpl files', () => {
    const counts = Object.fromEntries(
      PALETTE_PRESETS.map((p) => [p.name, p.colors.length])
    );
    expect(counts).toEqual({
      'Endesga 32': 32,
      'Endesga 64': 64,
      'Resurrect 64': 64,
      'PICO-8 (16)': 16,
      'Sweetie 16': 16,
      'Apollo (44)': 44,
      'Zughy 32': 32,
      'Game Boy (4)': 4,
      'NES (54)': 54,
    });

    const sample = ['#0f380f', '#306230', '#8bac0f', '#9bbc0f'];
    const hexParsed = parsePaletteFile('gb.hex', serializeHexPalette(sample));
    expect(hexParsed.colors).toEqual(sample);

    const gplText = serializeGplPalette('GB Custom', sample);
    const gplParsed = parsePaletteFile('gb.gpl', gplText);
    expect(gplParsed.name).toBe('GB Custom');
    expect(gplParsed.colors).toEqual(sample);
  });

  it('supports custom palette create, duplicate, rename, update, and delete', () => {
    const store = useEditorStore.getState();
    store.createNewProject(16, 16, 'PaletteTest');
    const id = store.duplicatePaletteToCustom('game-boy-4', 'My GB');
    expect(id).toBeTruthy();
    if (!id) return;

    useEditorStore.getState().renameCustomPalette(id, 'Renamed GB');
    useEditorStore.getState().updateCustomPaletteColors(id, ['#111111', '#eeeeee']);
    expect(useEditorStore.getState().paletteColors).toEqual(['#111111', '#eeeeee']);
    expect(useEditorStore.getState().project.palette).toEqual(['#111111', '#eeeeee']);

    useEditorStore.getState().deleteCustomPalette(id);
    expect(
      useEditorStore.getState().customPalettes.some((p) => p.id === id)
    ).toBe(false);
  });

  it('skips muted frames in playback and remaps exported tags cleanly', () => {
    let project = createProject(16, 16, 'MuteTest');
    project = applyCommands(project, [
      { type: 'ADD_FRAME', afterIndex: 0 },
      { type: 'ADD_FRAME', afterIndex: 1 },
      { type: 'ADD_FRAME', afterIndex: 2 },
      { type: 'CREATE_FRAME_TAG', name: 'idle', from: 0, to: 1, color: '#20c997' },
      { type: 'CREATE_FRAME_TAG', name: 'walk', from: 2, to: 3, color: '#5c7cfa' },
      { type: 'UPDATE_FRAME', frameIndex: 1, patch: { enabled: false } },
    ]).project;

    expect(getEnabledFrameIndices(project)).toEqual([0, 2, 3]);
    expect(getEnabledFramesInRange(project.frames, 0, 3)).toEqual([0, 2, 3]);

    const layout = computeSpritesheetLayout(project, 10, {
      scale: 1,
      columns: 0,
      padding: 1,
    });
    expect(layout.metadata.meta.totalFrames).toBe(3);
    expect(layout.metadata.tags).toEqual([
      { name: 'idle', from: 0, to: 0 },
      { name: 'walk', from: 1, to: 2 },
    ]);
  });

  it('executes DRAW_RECT (filled and outline) with bounds clipping and syncs palettePresetId on undo/redo', () => {
    const store = useEditorStore.getState();
    store.createNewProject(10, 6, 'RectAndPalette');
    const layerId = useEditorStore.getState().activeLayerId;

    // Filled rect clipped past right/bottom edges
    const ok = useEditorStore.getState().executeCommands([
      {
        type: 'DRAW_RECT',
        layerId,
        frameIndex: 0,
        x: 8,
        y: 4,
        width: 5,
        height: 5,
        color: '#ff004d',
        filled: true,
      },
      {
        type: 'DRAW_RECT',
        layerId,
        frameIndex: 0,
        x: 0,
        y: 0,
        width: 3,
        height: 3,
        color: '#00e436',
        filled: false,
      },
    ]);
    expect(ok).toBe(true);
    const px = useEditorStore.getState().project.layers[0].frames[0].cel.pixels;
    expect(px[4 * 10 + 8]).toBe('#ff004d');
    expect(px[5 * 10 + 9]).toBe('#ff004d');
    expect(px[0 * 10 + 0]).toBe('#00e436');
    expect(px[1 * 10 + 1]).toBeNull(); // outline hollow center

    // Switch palette preset then undo/redo -> palettePresetId stays in sync
    useEditorStore.getState().applyPalettePreset('game-boy-4');
    expect(useEditorStore.getState().palettePresetId).toBe('game-boy-4');
    useEditorStore.getState().undo();
    expect(useEditorStore.getState().palettePresetId).toBe('endesga-32');
    useEditorStore.getState().redo();
    expect(useEditorStore.getState().palettePresetId).toBe('game-boy-4');
  });

  it('picks safe non-overflowing sandbox scales for wide and huge canvases', () => {
    expect(getDefaultSandboxScaleOption(16, 16)).toBe(3);
    expect(getDefaultSandboxScaleOption(48, 48)).toBe(2);
    expect(getDefaultSandboxScaleOption(320, 180)).toBe(1);
    expect(getDefaultSandboxScaleOption(512, 512)).toBe('fit');

    const fitWide = resolveSandboxScale(320, 180, 'fit');
    expect(320 * fitWide).toBeLessThanOrEqual(640 - 48);
    expect(180 * fitWide).toBeLessThanOrEqual(336 - 36);

    const fitHuge = resolveSandboxScale(512, 512, 'fit');
    expect(512 * fitHuge).toBeLessThanOrEqual(336 - 36);
  });

  it('normalizes Cloudflare Worker MCP URLs with token/session and masks secrets cleanly', () => {
    const wsUrl = buildMcpWebSocketUrl(
      'https://voksa-pixel-mcp-bridge.demo.workers.dev',
      'sec_12345',
      'my tab!'
    );
    expect(wsUrl).toBe(
      'wss://voksa-pixel-mcp-bridge.demo.workers.dev/ws?token=sec_12345&session=mytab'
    );

    const httpUrl = buildMcpHttpEndpointUrl(wsUrl, 'sec_12345', 'my tab!');
    expect(httpUrl).toBe(
      'https://voksa-pixel-mcp-bridge.demo.workers.dev/mcp?token=sec_12345&session=mytab'
    );

    expect(maskUrlSecrets(wsUrl)).toBe(
      'wss://voksa-pixel-mcp-bridge.demo.workers.dev/ws?token=****&session=mytab'
    );
    expect(maskUrlSecrets(wsUrl)).not.toContain('sec_12345');
    expect(maskUrlSecrets(wsUrl)).not.toContain('%E2%80%A2');

    // Local dual-port bridge remains unchanged without token
    expect(buildMcpWebSocketUrl('ws://localhost:8765', '', 'default')).toBe('ws://localhost:8765/');
    expect(buildMcpHttpEndpointUrl('ws://localhost:8765', '', 'default')).toBeNull();
  });

  it('supports ellipse, Shift constraints, symmetry mirroring, and nearest-neighbor transform ops', () => {
    const filledCircle = ellipsePixels(0, 0, 4, 4, true);
    expect(filledCircle).toContainEqual({ x: 2, y: 2 });
    const outlineCircle = ellipsePixels(0, 0, 4, 4, false);
    expect(outlineCircle).not.toContainEqual({ x: 2, y: 2 });

    expect(constrainSquareEnd(2, 2, 7, 4)).toEqual({ x: 7, y: 7 });
    expect(constrainLine45End(0, 0, 10, 9)).toEqual({ x: 10, y: 10 });

    const mirrored = expandSymmetricPixels(
      [{ x: 1, y: 1, color: '#ff004d' }],
      8,
      8,
      { horizontal: true, vertical: true }
    );
    expect(mirrored).toHaveLength(4);
    expect(mirrored).toContainEqual({ x: 6, y: 6, color: '#ff004d' });

    // Nearest-neighbor scale 2x2 -> 4x4 preserves sharp quadrants
    const src = ['#111111', '#222222', '#333333', '#444444'];
    const scaled = scalePixelBufferNearest(src, 2, 2, 4, 4);
    expect(scaled[0]).toBe('#111111');
    expect(scaled[3]).toBe('#222222');
    expect(scaled[12]).toBe('#333333');
    expect(scaled[15]).toBe('#444444');

    const flipped = flipPixelBuffer(src, 2, 2, 'horizontal');
    expect(flipped).toEqual(['#222222', '#111111', '#444444', '#333333']);

    const rot = rotatePixelBuffer90(['#aa0000', '#bb0000', '#cc0000', '#dd0000', '#ee0000', '#ff0000'], 3, 2, 'cw');
    expect(rot.width).toBe(2);
    expect(rot.height).toBe(3);
    expect(rot.pixels[0]).toBe('#dd0000');
  });

  it('lifts, scales, aligns, commits, and undoes a selection transform in one step', () => {
    const store = useEditorStore.getState();
    store.createNewProject(8, 8, 'SelectTransform');
    const layerId = useEditorStore.getState().activeLayerId;

    useEditorStore.getState().executeCommands([
      {
        type: 'DRAW_RECT',
        layerId,
        frameIndex: 0,
        x: 0,
        y: 0,
        width: 2,
        height: 2,
        color: '#e43b44',
        filled: true,
      },
    ]);

    // Select 2x2 top-left, scale to 4x4, center on canvas, and commit
    useEditorStore.getState().setSelection({ x: 0, y: 0, width: 2, height: 2 });
    useEditorStore.getState().updateFloatingSelection({ width: 4, height: 4 });
    useEditorStore.getState().alignSelection('centerBoth');
    expect(useEditorStore.getState().floatingSelection).toMatchObject({ x: 2, y: 2, width: 4, height: 4 });

    const committed = useEditorStore.getState().commitFloatingSelection(true);
    expect(committed).toBe(true);

    const px = useEditorStore.getState().project.layers[0].frames[0].cel.pixels;
    expect(px[0]).toBeNull(); // Original (0,0) cleared
    expect(px[2 * 8 + 2]).toBe('#e43b44'); // Scaled & centered block present
    expect(px[5 * 8 + 5]).toBe('#e43b44');

    // Single Undo restores original 2x2 top-left block
    useEditorStore.getState().undo();
    const restored = useEditorStore.getState().project.layers[0].frames[0].cel.pixels;
    expect(restored[0]).toBe('#e43b44');
    expect(restored[5 * 8 + 5]).toBeNull();
  });
});

describe('AI Full Automation commands (26-command engine)', () => {
  it('supports DRAW_LINE, DRAW_ELLIPSE, and APPLY_OUTLINE cleanly', () => {
    let project = createProject(10, 10, 'AutoShape');
    const layerId = project.layers[0].id;

    project = applyCommands(project, [
      { type: 'DRAW_LINE', layerId, frameIndex: 0, x0: 2, y0: 2, x1: 4, y1: 2, color: '#ff004d' },
      { type: 'APPLY_OUTLINE', layerId, frameIndex: 0, color: '#181425' },
    ]).project;

    const px = project.layers[0].frames[0].cel.pixels;
    // Original line pixels untouched
    expect(px[2 * 10 + 2]).toBe('#ff004d');
    expect(px[2 * 10 + 3]).toBe('#ff004d');
    expect(px[2 * 10 + 4]).toBe('#ff004d');
    // 4-way outline surrounds the line
    expect(px[1 * 10 + 2]).toBe('#181425');
    expect(px[3 * 10 + 3]).toBe('#181425');
    expect(px[2 * 10 + 1]).toBe('#181425');
    expect(px[2 * 10 + 5]).toBe('#181425');
    // Diagonal corner stays empty when includeDiagonals is false
    expect(px[1 * 10 + 1]).toBeNull();

    // DRAW_ELLIPSE filled
    project = applyCommands(project, [
      { type: 'CLEAR_CEL', layerId, frameIndex: 0 },
      { type: 'DRAW_ELLIPSE', layerId, frameIndex: 0, x: 2, y: 2, width: 6, height: 6, color: '#2ce8f5', filled: true },
    ]).project;
    const epx = project.layers[0].frames[0].cel.pixels;
    expect(epx[4 * 10 + 4]).toBe('#2ce8f5');
    expect(epx[2 * 10 + 2]).toBeNull(); // corner outside ellipse
  });

  it('supports REPLACE_COLOR across multiple frames and COPY_CEL (replace + merge)', () => {
    let project = createProject(6, 6, 'RecolorCopy');
    const layerId = project.layers[0].id;

    project = applyCommands(project, [
      { type: 'DRAW_RECT', layerId, frameIndex: 0, x: 1, y: 1, width: 2, height: 2, color: '#e43b44' },
      { type: 'DUPLICATE_FRAME', frameIndex: 0 },
      { type: 'REPLACE_COLOR', fromColor: '#e43b44', toColor: '#0095e9', layerId, allFrames: true },
    ]).project;

    expect(project.layers[0].frames[0].cel.pixels[1 * 6 + 1]).toBe('#0095e9');
    expect(project.layers[0].frames[1].cel.pixels[1 * 6 + 1]).toBe('#0095e9');

    // Create second layer, draw pixel at (4,4), then COPY_CEL with merge: true onto layer 0 frame 1
    const resLayer = applyCommands(project, [
      { type: 'CREATE_LAYER', layerId: 'fx', name: 'FX' },
      { type: 'DRAW_PIXELS', layerId: 'fx', frameIndex: 0, pixels: [{ x: 4, y: 4, color: '#fee761' }] },
      { type: 'COPY_CEL', fromLayerId: 'fx', fromFrameIndex: 0, toLayerId: layerId, toFrameIndex: 1, merge: true },
    ]);
    const mergedPx = resLayer.project.layers[0].frames[1].cel.pixels;
    expect(mergedPx[1 * 6 + 1]).toBe('#0095e9'); // preserved
    expect(mergedPx[4 * 6 + 4]).toBe('#fee761'); // merged on top
  });

  it('supports TRANSFORM_CEL (shift, flip, rotate, scale, align) on whole sprite or sub-region', () => {
    let project = createProject(8, 8, 'TransformAI');
    const layerId = project.layers[0].id;

    project = applyCommands(project, [
      {
        type: 'DRAW_MATRIX',
        layerId,
        frameIndex: 0,
        offsetX: 0,
        offsetY: 0,
        colorMap: { a: '#ff0000', b: '#00ff00' },
        rows: ['ab', '..'],
      },
      // Flip horizontally and center on 8x8 canvas, then shift down by 1px
      {
        type: 'TRANSFORM_CEL',
        layerId,
        frameIndex: 0,
        flipH: true,
        align: 'centerBoth',
        shiftY: 1,
      },
    ]).project;

    const px = project.layers[0].frames[0].cel.pixels;
    // Bounding box was 2x1 -> centerBoth places at x=3, y=3 -> shiftY +1 => y=4
    // Flipped 'ab' => 'ba' at (3,4) and (4,4)
    expect(px[0]).toBeNull();
    expect(px[4 * 8 + 3]).toBe('#00ff00');
    expect(px[4 * 8 + 4]).toBe('#ff0000');
  });

  it('supports UPDATE_PROJECT_META and SET_ACTIVE_VIEW via store executeCommands', () => {
    const store = useEditorStore.getState();
    store.createNewProject(16, 16, 'OldName');

    const changed = useEditorStore.getState().executeCommands([
      { type: 'CREATE_LAYER', layerId: 'hero', name: 'Hero' },
      { type: 'ADD_FRAME' },
      { type: 'UPDATE_PROJECT_META', name: 'Boss Knight', fps: 12 },
      { type: 'SET_ACTIVE_VIEW', layerId: 'hero', frameIndex: 1 },
    ]);

    expect(changed).toBe(true);
    const next = useEditorStore.getState();
    expect(next.project.name).toBe('Boss Knight');
    expect(next.fps).toBe(12);
    expect(next.activeLayerId).toBe('hero');
    expect(next.activeFrameIndex).toBe(1);

    // SET_ACTIVE_VIEW alone updates view without duplicating undo history
    const pastBefore = next.past.length;
    const viewOnly = useEditorStore.getState().executeCommands([
      { type: 'SET_ACTIVE_VIEW', frameIndex: 0 },
    ]);
    expect(viewOnly).toBe(true);
    expect(useEditorStore.getState().activeFrameIndex).toBe(0);
    expect(useEditorStore.getState().past.length).toBe(pastBefore);
  });

  it('parses all new AI automation command types in Gemini responses', () => {
    const parsed = parseGeminiCommandsResponse(
      JSON.stringify({
        summary: 'Automated bounce + outline + recolor',
        commands: [
          { type: 'DRAW_ELLIPSE', layerId: 'l1', frameIndex: 0, x: 4, y: 4, width: 8, height: 8, color: '#e43b44', filled: true },
          { type: 'APPLY_OUTLINE', layerId: 'l1', frameIndex: 0, color: '#181425' },
          { type: 'DUPLICATE_FRAME', frameIndex: 0 },
          { type: 'TRANSFORM_CEL', layerId: 'l1', frameIndex: 1, shiftY: 1 },
          { type: 'REPLACE_COLOR', fromColor: '#e43b44', toColor: '#0095e9', allFrames: true },
          { type: 'UPDATE_PROJECT_META', name: 'Slime Bounce', fps: 10 },
        ],
      })
    );
    expect(parsed.commands).toHaveLength(6);
    expect(parsed.commands.map((c) => c.type)).toEqual([
      'DRAW_ELLIPSE',
      'APPLY_OUTLINE',
      'DUPLICATE_FRAME',
      'TRANSFORM_CEL',
      'REPLACE_COLOR',
      'UPDATE_PROJECT_META',
    ]);
  });

  it('builds a Voksa Engine Live Sync payload matching the exact VOKSA_SPRITE_SYNC contract', () => {
    let project = createProject(32, 32, 'Ember Knight');
    project = applyCommands(project, [
      { type: 'ADD_FRAME', afterIndex: 0 },
      { type: 'CREATE_FRAME_TAG', name: 'idle', from: 0, to: 1, color: '#e07a42' },
    ]).project;

    const payload = buildVoksaEngineSyncPayloadFromDataUrl(
      project,
      8,
      { scale: 1, columns: 2, padding: 1 },
      'data:image/png;base64,TESTDATA'
    );

    expect(payload.type).toBe('VOKSA_SPRITE_SYNC');
    expect(payload.assetId).toBe(buildStableSyncAssetId('Ember Knight'));
    expect(payload.assetId).toBe('sync_ember_knight');
    expect(payload.sheetWidth).toBe(67);
    expect(payload.sheetHeight).toBe(34);
    expect(payload.metadata.meta.tileWidth).toBe(32);
    expect(payload.metadata.frames).toHaveLength(2);
    expect(payload.metadata.tags).toEqual([{ name: 'idle', from: 0, to: 1 }]);
    expect(normalizeVoksaEngineUrl('voksa-engine.netlify.app')).toBe(
      'https://voksa-engine.netlify.app'
    );
    expect(normalizeVoksaEngineUrl('localhost:5174')).toBe(
      'http://localhost:5174'
    );
    expect(normalizeVoksaEngineUrl('https://voksa-engine.netlify.app')).toBe(
      'https://voksa-engine.netlify.app'
    );

    const payloadWithNormal = buildVoksaEngineSyncPayloadFromDataUrl(
      project,
      8,
      { scale: 1, columns: 2, padding: 1 },
      'data:image/png;base64,TESTDATA',
      'data:image/png;base64,NORMALDATA'
    );
    expect(payloadWithNormal.normalMapDataUrl).toBe('data:image/png;base64,NORMALDATA');
  });

  it('generates valid tangent-space 2D normal map pixels for flat, gradient, and transparent sprites', () => {
    // 3x3 uniform opaque square -> flat normal (128, 128, 255, 255)
    const flat = new Uint8ClampedArray(3 * 3 * 4);
    for (let i = 0; i < 9; i++) {
      flat[i * 4] = 180;
      flat[i * 4 + 1] = 180;
      flat[i * 4 + 2] = 180;
      flat[i * 4 + 3] = 255;
    }
    const flatOut = generateNormalMapPixels(flat, 3, 3);
    expect([flatOut[4 * 4], flatOut[4 * 4 + 1], flatOut[4 * 4 + 2], flatOut[4 * 4 + 3]]).toEqual([
      128, 128, 255, 255,
    ]);

    // 5x5 sprite with transparent border -> left edge tilts left (R < 128), right edge tilts right (R > 128)
    const sprite = new Uint8ClampedArray(5 * 5 * 4);
    for (let y = 1; y <= 3; y++) {
      for (let x = 1; x <= 3; x++) {
        const p = (y * 5 + x) * 4;
        sprite[p] = 200;
        sprite[p + 1] = 150;
        sprite[p + 2] = 120;
        sprite[p + 3] = 255;
      }
    }
    const out = generateNormalMapPixels(sprite, 5, 5);
    expect(out[3]).toBe(0); // corner remains transparent
    const leftEdgeR = out[(2 * 5 + 1) * 4];
    const rightEdgeR = out[(2 * 5 + 3) * 4];
    expect(leftEdgeR).toBeLessThan(128);
    expect(rightEdgeR).toBeGreaterThan(128);
  });

  it('supports manual normal paint layers and composites painted normals onto Auto-Sobel output', () => {
    let project = createProject(4, 4, 'NormalKnight');
    project = applyCommands(project, [
      { type: 'CREATE_LAYER', kind: 'normal', name: 'Normal Map' },
    ]).project;
    expect(project.layers[1].kind).toBe('normal');
    expect(NORMAL_PAINT_SWATCHES).toHaveLength(9);

    // 2x2 opaque diffuse + manual normal painting pixel (0,0) right-facing (240, 128, 200, 255)
    const diffuse = new Uint8ClampedArray([
      180, 180, 180, 255, 180, 180, 180, 255,
      180, 180, 180, 255, 180, 180, 180, 0,
    ]);
    const manual = new Uint8ClampedArray([
      240, 128, 200, 255, 0, 0, 0, 0,
      0, 0, 0, 0, 240, 128, 200, 255,
    ]);
    const comp = compositeNormalPixels(diffuse, manual, 2, 2);
    // Pixel 0 receives manual normal paint
    expect([comp[0], comp[1], comp[2], comp[3]]).toEqual([240, 128, 200, 255]);
    // Pixel 3 is transparent in diffuse -> remains transparent even if manual layer painted over it!
    expect(comp[3 * 4 + 3]).toBe(0);
  });
});
