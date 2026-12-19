import { normalizeColor } from '../engine/pixelMath';
import type { PalettePreset } from '../types/editor';

// Endesga 32 by Lospec / Endesga
export const ENDESGA_32: string[] = [
  '#be4a2f', '#d77643', '#ead4aa', '#e4a672',
  '#b86f50', '#733e39', '#3e2731', '#a22633',
  '#e43b44', '#f77622', '#feae34', '#fee761',
  '#63c74d', '#3e8948', '#265c42', '#193c3e',
  '#124e89', '#0099db', '#2ce8f5', '#ffffff',
  '#c0cbdc', '#8b9bb4', '#5a6988', '#3a4466',
  '#262b44', '#181425', '#ff0044', '#68386c',
  '#b55088', '#f6757a', '#e8b796', '#c28569',
];

// Endesga 64 (Lospec / Endesga)
export const ENDESGA_64: string[] = [
  '#ff0040', '#131313', '#1b1b1b', '#272727', '#3d3d3d', '#5d5d5d', '#858585', '#b4b4b4',
  '#ffffff', '#c7cfdd', '#92a1b9', '#657392', '#424c6e', '#2a2f4e', '#1a1932', '#0e071b',
  '#1c121c', '#391f21', '#5d2c28', '#8a4836', '#bf6f4a', '#e69c69', '#f6ca9f', '#f9e6cf',
  '#edab50', '#e07438', '#c64524', '#8e251d', '#ff5000', '#ed7614', '#ffa214', '#ffc825',
  '#ffeb57', '#d3fc7e', '#99e65f', '#5ac54f', '#33984b', '#1e6f50', '#134c4c', '#0c2e44',
  '#00396d', '#0069aa', '#0098dc', '#00cdf9', '#0cf1ff', '#94fdff', '#fdd2ed', '#f389f5',
  '#db3ffd', '#7a09fa', '#3003d9', '#0c0293', '#03193f', '#3b1443', '#622461', '#93388f',
  '#ca52c9', '#c85086', '#f68187', '#f5555d', '#ea323c', '#c42430', '#891e2b', '#571c27',
];

// Resurrect 64 (Kerrie Lake / Lospec)
export const RESURRECT_64: string[] = [
  '#2e222f', '#3e3546', '#625565', '#966c6c', '#ab947a', '#694f62', '#7f708a', '#9babb2',
  '#c7dcd0', '#ffffff', '#6e2727', '#b33831', '#ea4f36', '#f57d4a', '#ae2334', '#e83b3b',
  '#fb6b1d', '#f79617', '#f9c22b', '#7a3045', '#9e4539', '#cd683d', '#e6904e', '#fbb954',
  '#4c3e24', '#676633', '#a2a947', '#d5e04b', '#fbff86', '#165a4c', '#239063', '#1ebc73',
  '#91db69', '#cddf6c', '#313638', '#374e4a', '#547e64', '#92a984', '#b2ba90', '#0b5e65',
  '#0b8a8f', '#0eaf9b', '#30e1b9', '#8ff8e2', '#323353', '#484a77', '#4d65b4', '#4d9be6',
  '#8fd3ff', '#45293f', '#6b3e75', '#905ea9', '#a884f3', '#eaaded', '#753c54', '#a24b6f',
  '#cf657f', '#ed8099', '#831c5d', '#c32454', '#f04f78', '#f68181', '#fca790', '#fdcbb0',
];

// PICO-8 16-color fantasy console palette
export const PICO_8: string[] = [
  '#000000', '#1d2b53', '#7e2553', '#008751',
  '#ab5236', '#5f574f', '#c2c3c7', '#fff1e8',
  '#ff004d', '#ffa300', '#ffec27', '#00e436',
  '#29adff', '#83769c', '#ff77a8', '#ffccaa',
];

// Sweetie 16 (GrafxKid / Lospec)
export const SWEETIE_16: string[] = [
  '#1a1c2c', '#5d275d', '#b13e53', '#ef7d57',
  '#ffcd75', '#a7f070', '#38b764', '#257179',
  '#29366f', '#3b5dc9', '#41a6f6', '#73eff7',
  '#f4f4f4', '#94b0c2', '#566c86', '#333c57',
];

// Apollo 44 (AdamCYounis / Lospec)
export const APOLLO_44: string[] = [
  '#172038', '#253a5e', '#3c5e8b', '#4f8fba', '#73bed3', '#a4dddb', '#19332d', '#25562e', '#468232', '#75a743', '#a8ca58',
  '#d0da91', '#4d2b32', '#7a4841', '#ad7757', '#c09473', '#d7b594', '#e7d5b3', '#341c27', '#602c2c', '#884b2b', '#be772b',
  '#de9e41', '#e8c170', '#241527', '#411d31', '#752438', '#a53030', '#cf573c', '#da863e', '#1e1d39', '#402751', '#7a367b',
  '#a23e8c', '#c65197', '#df84a5', '#090a14', '#10141f', '#151d28', '#202e37', '#394a50', '#577277', '#819796', '#a8b5b2',
];

// Zughy 32 (Zughy / Lospec)
export const ZUGHY_32: string[] = [
  '#472d3c', '#5e3643', '#7a444a', '#a05b53', '#bf7958', '#eea160', '#f4cca1', '#b6d53c',
  '#71aa34', '#397b44', '#3c5956', '#302c2e', '#5a5353', '#7d7071', '#a0938e', '#cfc6b8',
  '#dff6f5', '#8aebf1', '#28ccdf', '#3978a8', '#394778', '#39314b', '#564064', '#8e478c',
  '#cd6093', '#ffaeb6', '#f4b41b', '#f47e1b', '#e6482e', '#a93b3b', '#827094', '#4f546b',
];

// Classic DMG Game Boy (4 shades)
export const GAME_BOY_4: string[] = [
  '#0f380f', '#306230', '#8bac0f', '#9bbc0f',
];

// Canonical NES (54 unique Ricoh 2C02 colors)
export const NES_54: string[] = [
  '#626262', '#001fb2', '#2404c8', '#5200b2', '#730076', '#800024', '#730b00', '#522800', '#244400', '#005700', '#005c00', '#005324', '#003c76', '#000000',
  '#ababab', '#0d57ff', '#4b30ff', '#8a13ff', '#bc08d6', '#d21269', '#c72e00', '#9d5400', '#607b00', '#209800', '#00a300', '#009942', '#0075b4',
  '#ffffff', '#53aeff', '#9085ff', '#d365ff', '#ff57ff', '#ff5dcf', '#ff7757', '#fa9e00', '#bdc700', '#7ae700', '#43f611', '#26ef7e', '#2cd5f6', '#4e4e4e',
  '#b6e1ff', '#ced1ff', '#e9c3ff', '#ffbcff', '#ffbdf4', '#ffc6c3', '#ffd59a', '#e9e681', '#cef481', '#b6fb9a', '#a9f9c3', '#a9f0f4', '#b8b8b8',
];

export const PALETTE_PRESETS: PalettePreset[] = [
  { id: 'endesga-32', name: 'Endesga 32', colors: ENDESGA_32 },
  { id: 'endesga-64', name: 'Endesga 64', colors: ENDESGA_64 },
  { id: 'resurrect-64', name: 'Resurrect 64', colors: RESURRECT_64 },
  { id: 'pico-8', name: 'PICO-8 (16)', colors: PICO_8 },
  { id: 'sweetie-16', name: 'Sweetie 16', colors: SWEETIE_16 },
  { id: 'apollo-44', name: 'Apollo (44)', colors: APOLLO_44 },
  { id: 'zughy-32', name: 'Zughy 32', colors: ZUGHY_32 },
  { id: 'game-boy-4', name: 'Game Boy (4)', colors: GAME_BOY_4 },
  { id: 'nes-54', name: 'NES (54)', colors: NES_54 },
];

export function serializeHexPalette(colors: string[]): string {
  return colors.map((c) => c.replace(/^#/, '').toLowerCase()).join('\n') + '\n';
}

export function serializeGplPalette(name: string, colors: string[]): string {
  const lines = [
    'GIMP Palette',
    `Name: ${name.trim() || 'Custom Palette'}`,
    'Columns: 8',
    '#',
  ];
  for (const hex of colors) {
    const clean = hex.replace(/^#/, '');
    if (clean.length < 6) continue;
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    lines.push(
      `${String(r).padStart(3, ' ')} ${String(g).padStart(3, ' ')} ${String(b).padStart(3, ' ')}\t${hex.toUpperCase()}`
    );
  }
  return lines.join('\n') + '\n';
}

export function parsePaletteFile(
  filename: string,
  content: string
): { name: string; colors: string[] } {
  const lower = filename.toLowerCase();
  const baseName = filename.replace(/\.(hex|gpl)$/i, '') || 'Imported Palette';
  const lines = content.split(/\r?\n/);

  if (lower.endsWith('.gpl') || content.trimStart().startsWith('GIMP Palette')) {
    let parsedName = baseName;
    const colors: string[] = [];
    const seen = new Set<string>();

    for (const raw of lines) {
      const line = raw.trim();
      if (!line || line === 'GIMP Palette' || line.startsWith('#')) continue;
      if (line.toLowerCase().startsWith('name:')) {
        const val = line.slice(5).trim();
        if (val) parsedName = val;
        continue;
      }
      if (line.toLowerCase().startsWith('columns:')) continue;

      const match = line.match(/^(\d{1,3})\s+(\d{1,3})\s+(\d{1,3})/);
      if (match) {
        const clamp = (n: number) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0');
        const hex = `#${clamp(Number(match[1]))}${clamp(Number(match[2]))}${clamp(Number(match[3]))}`;
        if (!seen.has(hex)) {
          seen.add(hex);
          colors.push(hex);
        }
      }
    }
    return { name: parsedName, colors };
  }

  // Default: .hex file (supports #rrggbb or rrggbb per line)
  const colors: string[] = [];
  const seen = new Set<string>();
  for (const raw of lines) {
    const token = raw.trim().replace(/^#/, '');
    if (!token || token.startsWith('//') || token.startsWith(';')) continue;
    const match = token.match(/^([0-9a-fA-F]{6})/);
    if (match) {
      const norm = normalizeColor(`#${match[1]}`);
      if (norm && !seen.has(norm)) {
        seen.add(norm);
        colors.push(norm);
      }
    }
  }
  return { name: baseName, colors };
}
