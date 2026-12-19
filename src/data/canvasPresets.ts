export interface CanvasPresetItem {
  label: string;
  desc: string;
  width: number;
  height: number;
}

export interface CanvasPresetCategory {
  id: string;
  title: string;
  items: CanvasPresetItem[];
}

export const CANVAS_PRESET_CATEGORIES: CanvasPresetCategory[] = [
  {
    id: 'square',
    title: 'Sprites & Icons (1:1)',
    items: [
      { label: '16×16', desc: 'Micro Icon', width: 16, height: 16 },
      { label: '24×24', desc: 'Small Item', width: 24, height: 24 },
      { label: '32×32', desc: 'Standard Sprite', width: 32, height: 32 },
      { label: '48×48', desc: 'Detailed Hero', width: 48, height: 48 },
      { label: '64×64', desc: 'Boss / Portrait', width: 64, height: 64 },
      { label: '128×128', desc: 'HD Pixel Scene', width: 128, height: 128 },
    ],
  },
  {
    id: 'tall',
    title: 'Characters / Tall (1:2 & 2:3)',
    items: [
      { label: '16×32', desc: '1:2 Tall Sprite', width: 16, height: 32 },
      { label: '24×32', desc: '3:4 RPG Chibi', width: 24, height: 32 },
      { label: '32×48', desc: '2:3 Character', width: 32, height: 48 },
      { label: '32×64', desc: '1:2 Tall Hero', width: 32, height: 64 },
    ],
  },
  {
    id: 'retro',
    title: 'Tilesets & Retro Viewports',
    items: [
      { label: '64×32', desc: '2:1 Tileset', width: 64, height: 32 },
      { label: '160×144', desc: 'Game Boy (10:9)', width: 160, height: 144 },
      { label: '256×224', desc: 'SNES (8:7)', width: 256, height: 224 },
      { label: '320×180', desc: '16:9 Retro', width: 320, height: 180 },
      { label: '320×240', desc: '4:3 Retro', width: 320, height: 240 },
    ],
  },
];
