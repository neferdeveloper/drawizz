import { elementCenter, linearPoints, polygonVertices, rotatePoint, starVertices } from './geometry';
import { type Element, type FontFamily, type Point, type ShapeElement, type Style, type TextElement } from './types';

export const SANS_STACK = "'Inter Variable', 'Inter', 'Segoe UI', system-ui, sans-serif";
export const SERIF_STACK =
  "'Source Serif 4 Variable', 'Source Serif 4', 'Georgia', 'Times New Roman', serif";
export const MONO_STACK = "'JetBrains Mono', 'Cascadia Code', Consolas, monospace";
export const HAND_STACK = "'Caveat Variable', 'Caveat', 'Segoe Print', 'Comic Sans MS', cursive";

/** Every text family the board offers, in the order the inspector lists them. */
export const FONT_FAMILIES = ['sans', 'serif', 'hand', 'mono'] as const;

export function starPath(el: { x: number; y: number; w: number; h: number }): string {
  const pts = starVertices(el);
  return `${pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join(' ')} Z`;
}

export function polygonPath(el: {
  x: number;
  y: number;
  w: number;
  h: number;
  sides?: number;
}): string {
  const pts = polygonVertices(el);
  return `${pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join(' ')} Z`;
}

export const PYRAMID_COLORS = [
  '#5aa9ff',
  '#8b7bff',
  '#e879b9',
  '#f0a13c',
  '#37c98b',
  '#22b8cf',
  '#ff7a6b',
  '#9bc53d',
] as const;

export interface PyramidRow {
  d: string;
  cx: number;
  /** Baseline of the label, already centred in the band. */
  labelY: number;
  fontSize: number;
  color: string;
  /** 0-based index from the top. */
  index: number;
  text: string;
}

/**
 * Y coordinates of every band's top edge, plus the level count. The top band is the
 * narrowest, so it gets slightly more height; otherwise a short label has nowhere to
 * sit and appears to spill out of the triangle. `pyramidRows` (drawing) and
 * `pyramidRowAt` (hit testing) both read this, so a click always lands on the band the
 * user sees under the pointer.
 */
export function pyramidBandTops(el: ShapeElement): { tops: number[]; n: number } {
  const labels = el.rows && el.rows.length ? el.rows : ['', '', ''];
  const n = labels.length;
  const weights = labels.map((_, i) => (n === 1 ? 1 : 1.28 - (0.28 * i) / (n - 1)));
  const weightSum = weights.reduce((sum, w) => sum + w, 0);
  const tops: number[] = [];
  let cursor = el.y;
  for (const weight of weights) {
    tops.push(cursor);
    cursor += (el.h * weight) / weightSum;
  }
  return { tops, n };
}

export function pyramidRows(el: ShapeElement): PyramidRow[] {
  const labels = el.rows && el.rows.length ? el.rows : ['', '', ''];
  const { tops, n } = pyramidBandTops(el);
  const cx = el.x + el.w / 2;
  const baseFont = Math.max(9, Math.min(22, (el.h / n) * 0.4));
  return labels.map((text, i) => {
    const yTop = tops[i]!;
    const yBottom = i === n - 1 ? el.y + el.h : tops[i + 1]!;
    const band = yBottom - yTop;
    const topW = (el.w * i) / n;
    const bottomW = (el.w * (i + 1)) / n;
    const d = [
      `M ${(cx - topW / 2).toFixed(2)} ${yTop.toFixed(2)}`,
      `L ${(cx + topW / 2).toFixed(2)} ${yTop.toFixed(2)}`,
      `L ${(cx + bottomW / 2).toFixed(2)} ${yBottom.toFixed(2)}`,
      `L ${(cx - bottomW / 2).toFixed(2)} ${yBottom.toFixed(2)}`,
      'Z',
    ].join(' ');
    // Sit the label low in its band, where the triangle is widest, and measure the
    // width at that exact row — measuring at the band's base let the apex label spill
    // out of the silhouette even though it looked like it "fitted".
    const rowT = 0.68;
    const rowWidth = topW + (bottomW - topW) * rowT;
    const available = Math.max(rowWidth * 0.94, 12);
    const fitted = fitLabel(text, baseFont, available);
    return {
      d,
      cx,
      labelY: yTop + band * rowT + fitted.fontSize * 0.35,
      fontSize: fitted.fontSize,
      color: PYRAMID_COLORS[i % PYRAMID_COLORS.length]!,
      index: i,
      text: fitted.text,
    };
  });
}

/** Roughly 0.55em per character, which is close enough for the UI sans stack. */
function textWidthAt(text: string, fontSize: number): number {
  return text.length * fontSize * 0.55;
}

function fitLabel(
  text: string,
  baseFont: number,
  available: number,
): { text: string; fontSize: number } {
  if (!text) return { text: '', fontSize: baseFont };
  const minFont = Math.max(8, Math.round(baseFont * 0.62));
  const needed = textWidthAt(text, baseFont);
  if (needed <= available) return { text, fontSize: baseFont };
  const scaled = Math.max(minFont, Math.floor((baseFont * available) / needed));
  if (textWidthAt(text, scaled) <= available) return { text, fontSize: scaled };
  // Still too wide at the smallest readable size: cut it, so nothing escapes the band.
  const maxChars = Math.max(1, Math.floor(available / (scaled * 0.55)));
  return { text: `${text.slice(0, Math.max(1, maxChars - 1))}…`, fontSize: scaled };
}

/** Outer triangle, used for hit testing and the export bounds. */
export function pyramidSilhouettePath(el: ShapeElement): string {
  const cx = el.x + el.w / 2;
  return [
    `M ${cx.toFixed(2)} ${el.y.toFixed(2)}`,
    `L ${(el.x + el.w).toFixed(2)} ${(el.y + el.h).toFixed(2)}`,
    `L ${el.x.toFixed(2)} ${(el.y + el.h).toFixed(2)}`,
    'Z',
  ].join(' ');
}

/**
 * Which level a point falls on, or -1 when it misses the pyramid. Bands are not
 * equal height (see `pyramidBandTops`), so the band is found by comparing against the
 * real top edges, and the width is interpolated at the point's own y — otherwise a
 * click just above a band's base counts as a hit even though it is outside the
 * triangle there.
 */
export function pyramidRowAt(el: ShapeElement, worldPoint: Point): number {
  // The whole pyramid is drawn inside a rotate() group, so the pointer has to be taken
  // back into the shape's own frame before any band maths — otherwise a rotated pyramid
  // reports the wrong level (or misses) for every click off the horizontal.
  const p = el.angle === 0 ? worldPoint : rotatePoint(worldPoint, elementCenter(el), -el.angle);
  if (p.y < el.y || p.y > el.y + el.h) return -1;
  if (el.w <= 0 || el.h <= 0) return -1;
  const { tops, n } = pyramidBandTops(el);
  let index = n - 1;
  for (let i = 0; i < n; i += 1) {
    const nextTop = i === n - 1 ? el.y + el.h : tops[i + 1]!;
    if (p.y >= tops[i]! && p.y < nextTop) {
      index = i;
      break;
    }
  }
  const yTop = tops[index]!;
  const yBottom = index === n - 1 ? el.y + el.h : tops[index + 1]!;
  const bandHeight = Math.max(yBottom - yTop, 0.001);
  const t = Math.min(1, Math.max(0, (p.y - yTop) / bandHeight));
  const topW = (el.w * index) / n;
  const bottomW = (el.w * (index + 1)) / n;
  const halfWidth = (topW + (bottomW - topW) * t) / 2;
  return Math.abs(p.x - (el.x + el.w / 2)) <= Math.max(halfWidth, 0.001) ? index : -1;
}

export function shapePath(el: ShapeElement): string {
  const { x, y, w, h } = el;
  const x2 = x + w;
  const y2 = y + h;
  if (el.type === 'pyramid') {
    return pyramidSilhouettePath(el);
  }
  if (el.type === 'ellipse') {
    const rx = Math.abs(w) / 2;
    const ry = Math.abs(h) / 2;
    const cx = x + w / 2;
    const cy = y + h / 2;
    return `M ${cx - rx} ${cy} a ${rx} ${ry} 0 1 0 ${rx * 2} 0 a ${rx} ${ry} 0 1 0 ${-rx * 2} 0 Z`;
  }
  if (el.type === 'diamond') {
    const cx = x + w / 2;
    const cy = y + h / 2;
    return `M ${cx} ${y} L ${x2} ${cy} L ${cx} ${y2} L ${x} ${cy} Z`;
  }
  if (el.type === 'star') {
    return starPath(el);
  }
  if (el.type === 'polygon') {
    return polygonPath(el);
  }
  const r = Math.min(8, Math.abs(w) / 4, Math.abs(h) / 4);
  return [
    `M ${x + r} ${y}`,
    `H ${x2 - r}`,
    `Q ${x2} ${y} ${x2} ${y + r}`,
    `V ${y2 - r}`,
    `Q ${x2} ${y2} ${x2 - r} ${y2}`,
    `H ${x + r}`,
    `Q ${x} ${y2} ${x} ${y2 - r}`,
    `V ${y + r}`,
    `Q ${x} ${y} ${x + r} ${y}`,
    'Z',
  ].join(' ');
}

export function freehandPath(el: Extract<Element, { type: 'freehand' }>): string {
  const pts = el.points.map((p) => ({ x: el.x + p.x, y: el.y + p.y }));
  if (pts.length === 0) return '';
  if (pts.length === 1) {
    return `M ${pts[0]!.x} ${pts[0]!.y} l 0.01 0`;
  }
  let d = `M ${pts[0]!.x.toFixed(2)} ${pts[0]!.y.toFixed(2)}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const midX = (pts[i]!.x + pts[i + 1]!.x) / 2;
    const midY = (pts[i]!.y + pts[i + 1]!.y) / 2;
    d += ` Q ${pts[i]!.x.toFixed(2)} ${pts[i]!.y.toFixed(2)} ${midX.toFixed(2)} ${midY.toFixed(2)}`;
  }
  const last = pts[pts.length - 1]!;
  d += ` L ${last.x.toFixed(2)} ${last.y.toFixed(2)}`;
  return d;
}

type LinearLike = Extract<Element, { type: 'arrow' | 'line' }>;

/** Half the opening angle of an arrowhead. */
const HEAD_SPREAD = Math.PI / 7;

/** Side length of an arrowhead. A short arrow gets a smaller head, so it still has a shaft. */
function arrowheadSize(el: LinearLike): number {
  const pts = linearPoints(el);
  let length = 0;
  for (let i = 1; i < pts.length; i += 1) {
    length += Math.hypot(pts[i]!.x - pts[i - 1]!.x, pts[i]!.y - pts[i - 1]!.y);
  }
  const heads = el.arrowhead === 'both' ? 2 : 1;
  return Math.min(Math.max(7, el.style.strokeWidth * 3.4), (length * 0.9) / heads);
}

/**
 * The line of a connector as it is drawn. Under an arrowhead it stops inside the head:
 * the head narrows to a point, so a stroke running all the way would stick out around it.
 */
export function linearShaft(el: LinearLike): Point[] {
  const pts = linearPoints(el);
  if (el.arrowhead === 'none' || pts.length < 2) return pts;
  const inset = arrowheadSize(el) * Math.cos(HEAD_SPREAD) * 0.9;
  const pull = (tip: Point, from: Point): Point => {
    const span = Math.hypot(tip.x - from.x, tip.y - from.y);
    if (span === 0) return tip;
    const t = Math.min(1, inset / span);
    return { x: tip.x + (from.x - tip.x) * t, y: tip.y + (from.y - tip.y) * t };
  };
  const out = [...pts];
  const last = pts.length - 1;
  out[last] = pull(pts[last]!, pts[last - 1]!);
  if (el.arrowhead === 'both') out[0] = pull(pts[0]!, pts[1]!);
  return out;
}

export function polylinePoints(el: LinearLike): string {
  return linearShaft(el)
    .map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`)
    .join(' ');
}

export function arrowheadPoints(el: LinearLike, at: 'start' | 'end'): string {
  const pts = linearPoints(el);
  if (pts.length < 2) return '';
  const tip = at === 'end' ? pts[pts.length - 1]! : pts[0]!;
  const prev = at === 'end' ? pts[pts.length - 2]! : pts[1]!;
  const angle = Math.atan2(tip.y - prev.y, tip.x - prev.x);
  const size = arrowheadSize(el);
  const a = {
    x: tip.x - size * Math.cos(angle - HEAD_SPREAD),
    y: tip.y - size * Math.sin(angle - HEAD_SPREAD),
  };
  const b = {
    x: tip.x - size * Math.cos(angle + HEAD_SPREAD),
    y: tip.y - size * Math.sin(angle + HEAD_SPREAD),
  };
  return `${tip.x.toFixed(2)},${tip.y.toFixed(2)} ${a.x.toFixed(2)},${a.y.toFixed(2)} ${b.x.toFixed(2)},${b.y.toFixed(2)}`;
}

/** Dash pattern for a stroke, or null for a solid one. Dots rely on round line caps. */
export function strokeDash(style: Style, width = style.strokeWidth): [number, number] | null {
  if (style.strokeStyle === 'dashed') return [width * 2 + 6, width * 2 + 5];
  if (style.strokeStyle === 'dotted') return [0.1, width * 2 + 3];
  return null;
}

export function textAnchorFor(align: 'left' | 'center' | 'right'): 'start' | 'middle' | 'end' {
  return align === 'center' ? 'middle' : align === 'right' ? 'end' : 'start';
}

export function textX(el: TextElement): number {
  if (el.align === 'center') return el.x + el.w / 2;
  if (el.align === 'right') return el.x + el.w;
  return el.x;
}

/**
 * How much room a label really has inside each shape. An ellipse, diamond,
 * star and polygon lose corners, so a label that fits the bounding box can
 * still spill out of the ink.
 */
const LABEL_INSET: Record<string, { w: number; h: number }> = {
  rectangle: { w: 0.9, h: 0.86 },
  ellipse: { w: 0.72, h: 0.72 },
  diamond: { w: 0.56, h: 0.56 },
  star: { w: 0.42, h: 0.42 },
  polygon: { w: 0.62, h: 0.62 },
  pyramid: { w: 0.9, h: 0.9 },
};

export interface ShapeLabelLayout {
  lines: string[];
  fontSize: number;
  lineHeight: number;
  x: number;
  y: number;
  anchor: 'start' | 'middle' | 'end';
  /** Resolved CSS font stack for the label. */
  family: string;
  /** True when the text had to shrink to stay inside the shape. */
  shrunk: boolean;
}

/** Average letter width per em. The handwriting runs narrow, the typewriter wide. */
const LETTER_WIDTH: Record<FontFamily, number> = { sans: 0.55, serif: 0.52, hand: 0.45, mono: 0.61 };

/** Rough width of one line, in pixels. */
export function measureLineWidth(
  text: string,
  fontSize: number,
  family: FontFamily = 'sans',
): number {
  return text.length * fontSize * LETTER_WIDTH[family];
}

/**
 * Wraps a label to a width, keeping explicit newlines and, where possible,
 * whole words. A single word longer than the line is broken by character.
 */
export function wrapLabelText(
  text: string,
  fontSize: number,
  maxWidth: number,
  family: FontFamily = 'sans',
): string[] {
  return wrapText(text, maxWidth, (line) => measureLineWidth(line, fontSize, family));
}

export function wrapText(
  text: string,
  maxWidth: number,
  measure: (line: string) => number,
): string[] {
  const out: string[] = [];
  for (const paragraph of text.split('\n')) {
    const words = paragraph.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      out.push('');
      continue;
    }
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (measure(candidate) <= maxWidth) {
        current = candidate;
        continue;
      }
      if (current) {
        out.push(current);
        current = '';
      }
      if (measure(word) <= maxWidth) {
        current = word;
        continue;
      }
      // A single word too wide for the line: break it across lines.
      let chunk = '';
      for (const char of word) {
        if (measure(chunk + char) <= maxWidth) {
          chunk += char;
        } else {
          if (chunk) out.push(chunk);
          chunk = char;
        }
      }
      current = chunk;
    }
    if (current) out.push(current);
  }
  return out.length > 0 ? out : [''];
}

const MIN_LABEL_FONT = 7;

/**
 * Fits a shape label inside the shape's ink. The requested size is used when
 * it fits; otherwise the text is wrapped and then shrunk until the block fits
 * both the width and the height, so shrinking a frame never lets the label
 * escape it or overlap the outline.
 */
export function shapeLabelLayout(el: ShapeElement): ShapeLabelLayout | null {
  const label = el.label;
  if (!label || !label.text.trim()) return null;
  const inset = LABEL_INSET[el.type] ?? LABEL_INSET.rectangle!;
  const availableW = Math.max(12, Math.abs(el.w) * inset.w);
  const availableH = Math.max(10, Math.abs(el.h) * inset.h - 6);
  const requested = Math.max(MIN_LABEL_FONT, label.fontSize);
  let fontSize = requested;
  let lines = wrapLabelText(label.text, fontSize, availableW, label.fontFamily);
  const heightOf = (count: number, size: number) => count * size * 1.25;
  while (fontSize > MIN_LABEL_FONT && heightOf(lines.length, fontSize) > availableH) {
    fontSize = Math.max(MIN_LABEL_FONT, fontSize - 1);
    lines = wrapLabelText(label.text, fontSize, availableW, label.fontFamily);
  }
  const shrunk = fontSize < requested;
  // Still too tall at the floor: keep the lines that fit rather than drawing
  // text on top of the frame edge.
  const maxLines = Math.max(1, Math.floor(availableH / (fontSize * 1.25)));
  if (lines.length > maxLines) {
    lines = lines.slice(0, maxLines);
    const last = lines[maxLines - 1] ?? '';
    lines[maxLines - 1] = last.length > 1 ? `${last.slice(0, -1)}…` : last;
  }
  const align = label.align ?? 'center';
  const family = fontForFamily(label.fontFamily ?? 'sans');
  const x = align === 'center' ? el.x + el.w / 2 : align === 'right' ? el.x + el.w - 10 : el.x + 10;
  const lineHeight = fontSize * 1.25;
  const y = el.y + el.h / 2 - ((lines.length - 1) * lineHeight) / 2 + fontSize * 0.35;
  return {
    lines,
    fontSize,
    lineHeight,
    x,
    y,
    anchor: textAnchorFor(align),
    family,
    shrunk,
  };
}

/**
 * Where a connector's label goes. Its baseline is drawn a little above this point. The label
 * stands next to the line rather than on it, so a line going down does not strike it through.
 * On an elbow it belongs to the last stretch: several branches share the first one.
 */
export function linearLabelPosition(el: LinearLike): Point {
  const pts = linearPoints(el);
  const b = pts[pts.length - 1] ?? { x: el.x, y: el.y };
  const a = (pts.length > 2 ? pts[pts.length - 2] : pts[0]) ?? b;
  const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  if (!el.label || length === 0) return middle;
  const { text, fontSize, fontFamily } = el.label;
  const lines = text.split('\n');
  const across = Math.max(...lines.map((line) => measureLineWidth(line, fontSize, fontFamily))) / 2;
  const up = (lines.length * fontSize * 1.25) / 2;
  // Straight away from the line, to its upper side, until the label's box is clear of it.
  const steep = Math.abs(b.y - a.y) / length;
  const level = Math.abs(b.x - a.x) / length;
  const side = Math.sign((b.x - a.x) * (b.y - a.y)) || 1;
  const away = steep * (across + 6) + level * (up + 4);
  return {
    x: middle.x + side * steep * away,
    y: middle.y - level * away - up + fontSize * 0.98 + 8,
  };
}

export function fontForFamily(family: FontFamily): string {
  switch (family) {
    case 'mono':
      return MONO_STACK;
    case 'serif':
      return SERIF_STACK;
    case 'hand':
      return HAND_STACK;
    default:
      return SANS_STACK;
  }
}

/** Typeface used for formula glyphs and function names. */
export const FORMULA_STACK =
  "'Source Serif 4 Variable', 'Source Serif 4', 'Cambria Math', Georgia, 'Times New Roman', serif";
