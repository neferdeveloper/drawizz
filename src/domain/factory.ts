import {
  SCHEMA_VERSION,
  type Element,
  type FontFamily,
  type SceneDoc,
  type ShapeKind,
  type Style,
  type Tool,
} from './types';
import { formulaSize } from './formula';
import { withAlpha } from './color';
import { textBox } from './textLayout';

let counter = 0;

export function createId(prefix = 'el'): string {
  counter = (counter + 1) % 1_000_000;
  const rand = Math.random().toString(36).slice(2, 9);
  return `${prefix}_${Date.now().toString(36)}${counter.toString(36)}${rand}`;
}

/** Offered wherever a colour is picked, so the pen, outlines and fills can match. */
export const PALETTE: readonly string[] = [
  '#5aa9ff',
  '#4265ea',
  '#9156de',
  '#c084fc',
  '#e34b78',
  '#ff6b6b',
  '#ed8630',
  '#ffb454',
  '#4ade80',
  '#29a764',
  '#119fa4',
];

export const FILL_PRESETS: readonly string[] = [
  'transparent',
  ...PALETTE.map((color) => withAlpha(color, 0.22)),
];

export const INK = { dark: '#e9ebef', light: '#1b1a17' } as const;
export const MUTED = { dark: '#a2a9b4', light: '#5c594f' } as const;

export const inkForTheme = (theme: 'dark' | 'light'): string => INK[theme];
export const mutedForTheme = (theme: 'dark' | 'light'): string => MUTED[theme];

export const defaultStyle = (stroke: string = INK.dark): Style => ({
  stroke,
  fill: 'transparent',
  strokeWidth: 2,
  roughness: 'clean',
  opacity: 1,
});

export const TOOL_SHORTCUTS: Record<Tool, string> = {
  select: 'V',
  pan: 'H',
  rectangle: 'R',
  ellipse: 'O',
  diamond: 'D',
  star: 'S',
  arrow: 'A',
  line: 'L',
  text: 'T',
  formula: 'M',
  freehand: 'P',
  eraser: 'E',
};


export function createPyramid(
  x: number,
  y: number,
  w: number,
  h: number,
  rows: string[] = [],
  style: Style = defaultStyle(),
): Element {
  const labels = rows.length >= 2 ? rows.slice(0, 8) : ['', '', ''];
  return {
    id: createId('py'),
    type: 'pyramid',
    x,
    y,
    w,
    h,
    angle: 0,
    style: { ...style, fill: 'transparent' },
    locked: false,
    rows: labels,
  };
}

export function createShape(
  kind: ShapeKind,
  x: number,
  y: number,
  w: number,
  h: number,
  style: Style = defaultStyle(),
  sides?: number,
): Element {
  return {
    id: createId(kind[0] ?? 's'),
    type: kind,
    x,
    y,
    w,
    h,
    angle: 0,
    style,
    locked: false,
    ...(kind === 'polygon' ? { sides: Math.round(sides ?? 5) } : {}),
  };
}

export function createText(
  x: number,
  y: number,
  text: string,
  style: Style = defaultStyle(),
  fontSize = 20,
  fontFamily: FontFamily = 'sans',
): Element {
  const box = textBox({ text, fontSize, fontFamily, w: 0 });
  return {
    id: createId('t'),
    type: 'text',
    x,
    y,
    w: Math.max(60, box.w),
    h: box.h,
    angle: 0,
    style,
    locked: false,
    text,
    fontSize,
    fontFamily,
    align: 'left',
  };
}

/**
 * A formula element sized to its own ink, so the selection box hugs the typeset result
 * instead of a guessed text width.
 */
export function createFormula(
  x: number,
  y: number,
  source: string,
  style: Style = defaultStyle(),
  fontSize = 28,
  spoken?: string,
): Element {
  const size = formulaSize(source, fontSize);
  return {
    id: createId('m'),
    type: 'formula',
    x,
    y,
    w: size.w,
    h: size.h,
    angle: 0,
    style: { ...style, fill: 'transparent' },
    locked: false,
    source,
    fontSize,
    ...(spoken ? { spoken } : {}),
  };
}

export function createLinear(
  kind: 'arrow' | 'line',
  start: { x: number; y: number },
  end: { x: number; y: number },
  style: Style = defaultStyle(),
): Element {
  return {
    id: createId('l'),
    type: kind,
    x: start.x,
    y: start.y,
    w: end.x - start.x,
    h: end.y - start.y,
    angle: 0,
    style,
    locked: false,
    points: [
      { x: 0, y: 0 },
      { x: end.x - start.x, y: end.y - start.y },
    ],
    arrowhead: kind === 'arrow' ? 'end' : 'none',
  };
}

export function createFreehand(
  x: number,
  y: number,
  points: { x: number; y: number }[],
  style: Style = defaultStyle(),
): Element {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  if (!points.length) {
    minX = 0;
    minY = 0;
    maxX = 0;
    maxY = 0;
  }
  return {
    id: createId('f'),
    type: 'freehand',
    x: x + minX,
    y: y + minY,
    w: Math.max(1, maxX - minX),
    h: Math.max(1, maxY - minY),
    angle: 0,
    style: { ...style, fill: 'transparent' },
    locked: false,
    points: points.map((p) => ({ x: p.x - minX, y: p.y - minY })),
  };
}

const CHAR_RATIO = 0.56;

export function estimateTextWidth(text: string, fontSize: number): number {
  const longest = text.split('\n').reduce((max, line) => Math.max(max, line.length), 0);
  return Math.round(Math.max(fontSize, longest * fontSize * CHAR_RATIO));
}

export function estimateTextHeight(text: string, fontSize: number): number {
  const lines = Math.max(1, text.split('\n').length);
  return Math.round(lines * fontSize * 1.35);
}

export function createScene(name = 'Untitled board', isSample = false): SceneDoc {
  const now = new Date().toISOString();
  return {
    schemaVersion: SCHEMA_VERSION,
    id: createId('scene'),
    name,
    createdAt: now,
    updatedAt: now,
    isSample,
    elements: {},
    order: [],
    appState: {
      viewport: { x: 0, y: 0, zoom: 1 },
      grid: true,
      snap: true,
    },
  };
}
