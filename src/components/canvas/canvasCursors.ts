import type { Tool } from '../../domain/types';

// Native pointer images stay locked to the hardware hotspot, even while the board
// pans or zooms. Draw each once, in CSS pixels; never add a pointer-following layer.
const graphite = '#192433';
const blue = '#2775ed';

function cursor(art: string, x: number, y: number, fallback = 'default'): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28" stroke-linejoin="round" stroke-linecap="round">${art}</svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${x} ${y}, ${fallback}`;
}

// The white keyline is outside the dark silhouette, not a halo at the point.
function solid(path: string): string {
  return `<path d="${path}" fill="${graphite}" stroke="white" stroke-width="2.5" paint-order="stroke"/>`;
}

function outline(path: string, color = graphite): string {
  return `<path d="${path}" fill="none" stroke="white" stroke-width="4"/><path d="${path}" fill="none" stroke="${color}" stroke-width="2"/>`;
}

const pencil = cursor(
  solid('M4 23L5.5 16.5L17.5 4.5Q19.5 2.5 21.5 4.5L22.5 5.5Q24.5 7.5 22.5 9.5L10.5 21.5Z') +
    '<path d="M7 17L10 20L6.2 20.8Z" fill="white"/>' +
    '<path d="M16 7L20 11" stroke="#89c0ff" stroke-width="2.1"/>',
  4,
  23,
);

const eraser = cursor(
  solid('M4 23V17L16 5Q17.5 3.5 19 5L24 10Q25.5 11.5 24 13L14 23Z') +
    '<path d="M6 18L10 14L16 20L15 21H6Z" fill="white"/>' +
    '<path d="M12 12L17 7L22 12L17 17Z" fill="#8dbfff"/>',
  4,
  23,
);

export const CURSOR_PICKER = cursor(
  solid('M4 23L5 18L13 10L11 8L13 6L15 8L18 5A3 3 0 0 1 22 9L19 12L21 14L19 16L17 14L9 22Z') +
    '<path d="M7 19L14 12L15 13L8 20L6.8 20.2Z" fill="white"/>' +
    '<path d="M13 8L19 14" stroke="#89c0ff" stroke-width="1.8"/>',
  4,
  23,
);

// The inside of a drafting corner stays open. Once the preview is visible, the
// corner alone is enough: a second shape would conceal the live edge.
const corner = outline('M4.5 11.5V4.5H11.5');
export const CURSOR_PRECISE = cursor(corner, 4, 4);
const draft = (glyph: string) => cursor(corner + outline(glyph, blue), 4, 4);

export const CURSOR_CONNECT = cursor(
  outline('M4.5 22.5H11.5V10.5H21.5M17.5 6.5L21.5 10.5L17.5 14.5'),
  4,
  22,
  'alias',
);

export const TOOL_CURSOR: Record<Tool, string> = {
  select: 'default',
  pan: 'grab',
  text: 'text',
  freehand: pencil,
  eraser,
  rectangle: draft('M10 10H21V19H10Z'),
  ellipse: draft('M21 14.5A5.5 4.5 0 1 1 10 14.5A5.5 4.5 0 1 1 21 14.5Z'),
  diamond: draft('M15.5 9L22 15.5L15.5 22L9 15.5Z'),
  star: draft('M16 9.5L18 14L23 14.5L19.2 18L20.4 23L16 20.3L11.6 23L12.8 18L9 14.5L14 14Z'),
  arrow: draft('M10 20L20 10M13 10H20V17'),
  line: draft('M10 20L20 10'),
  formula: draft('M20 11V10H10L15 15.5L10 21H20V20'),
};

export type StageMode =
  'idle' | 'pan' | 'marquee' | 'move' | 'resize' | 'draw' | 'connect' | 'endpoint' | 'rotate';

export function stageCursor(tool: Tool, mode: StageMode, selectionCursor: string, space: boolean) {
  switch (mode) {
    case 'pan':
    case 'rotate':
      return 'grabbing';
    case 'move':
      return 'move';
    case 'resize':
      return selectionCursor;
    case 'draw':
      return tool === 'freehand' || tool === 'eraser' ? TOOL_CURSOR[tool] : CURSOR_PRECISE;
    case 'connect':
    case 'endpoint':
    case 'marquee':
      return CURSOR_PRECISE;
    case 'idle':
      if (space) return 'grab';
      return tool === 'select' ? selectionCursor : TOOL_CURSOR[tool];
  }
}
