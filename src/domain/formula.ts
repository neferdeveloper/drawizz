import { mathjax } from '@mathjax/src/js/mathjax.js';
import { TeX } from '@mathjax/src/js/input/tex.js';
import '@mathjax/src/js/input/tex/ams/AmsConfiguration.js';
import { SVG } from '@mathjax/src/js/output/svg.js';
import { liteAdaptor } from '@mathjax/src/js/adaptors/liteAdaptor.js';
import { RegisterHTMLHandler } from '@mathjax/src/js/handlers/html.js';
import type { LiteElement } from '@mathjax/src/js/adaptors/lite/Element.js';
import { MathJaxTexFont } from '@mathjax/mathjax-tex-font/js/svg.js';

export const FORMULA_MIN_FONT = 8;
export const FORMULA_MAX_FONT = 160;
export const FORMULA_MAX_LENGTH = 400;

interface Placement {
  x: number;
  y: number;
  sx: number;
  sy: number;
}

export type FormulaItem = Placement &
  (
    | { kind: 'path'; d: string; code: string; stroke: number }
    | { kind: 'text'; text: string; size: number }
  );

export interface FormulaLayout {
  w: number;
  h: number;
  d: number;
  items: FormulaItem[];
  error?: { id: string; detail: string };
}

// The static TeX font includes its own outlines. No web fonts, external references,
// DOM measurements or asynchronous font downloads are needed on the whiteboard.
const adaptor = liteAdaptor();
RegisterHTMLHandler(adaptor);
function createEngine() {
  const input = new TeX({
    packages: ['base', 'ams'],
    maxMacros: 500,
    formatError: (_jax: unknown, error: unknown) => {
      throw error;
    },
  });
  const doc = mathjax.document('', {
    InputJax: input,
    OutputJax: new SVG({ fontCache: 'none', fontData: MathJaxTexFont }),
    compileError: (_doc: unknown, _math: unknown, error: unknown) => {
      throw error;
    },
  });
  return { input, doc };
}
let engine: ReturnType<typeof createEngine> | undefined;
const cache = new Map<string, FormulaLayout>();

/** Accept pasted display/inline maths, including Unicode exponents and indices. */
export function normalizeLatex(raw: string): string {
  let source = raw.trim();
  for (const [open, close] of [
    ['$$', '$$'],
    ['$', '$'],
    ['\\[', '\\]'],
    ['\\(', '\\)'],
  ] as const) {
    if (
      source.startsWith(open) &&
      source.endsWith(close) &&
      source.length >= open.length + close.length
    ) {
      source = source.slice(open.length, -close.length).trim();
      break;
    }
  }
  return source
    .replace(/(?<![a-zA-Z\\])(frac|dfrac|tfrac|sqrt|binom)(?=\s*[[{])/g, '\\$1')
    .replace(/(?<![a-zA-Z\\])(int|iint|iiint|oint|sum|prod|lim)(?=[_^])/g, '\\$1')
    .replace(/\\degree(?![a-zA-Z])/g, '^{\\circ}')
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻ⁿ]+/g, (s) => '^{' + s.normalize('NFKC').replaceAll('−', '-') + '}')
    .replace(/[₀₁₂₃₄₅₆₇₈₉₊₋]+/g, (s) => '_{' + s.normalize('NFKC').replaceAll('−', '-') + '}');
}

// Flatten MathJax's translated/scaled groups into the same primitives for React,
// SVG and Canvas2D. Never copy markup or user-defined attributes into the DOM.
function collect(node: LiteElement, parent: Placement, items: FormulaItem[]) {
  const a = node.attributes;
  let { x, y, sx, sy } = parent;
  for (const match of String(a.transform ?? '').matchAll(/(translate|scale)\(([^)]+)\)/g)) {
    const [u = 0, v] = match[2]!
      .trim()
      .split(/[,\s]+/)
      .map(Number);
    if (match[1] === 'translate') {
      x += u * sx;
      y += (v ?? 0) * sy;
    } else {
      sx *= u;
      sy *= v ?? u;
    }
  }
  const position = { x, y, sx, sy };
  if (node.kind === 'text') {
    items.push({
      ...position,
      kind: 'text',
      text: adaptor.textContent(node),
      size: parseFloat(a['font-size']) || 884,
    });
    return;
  }
  if (node.kind === 'path' || node.kind === 'rect' || node.kind === 'line') {
    let d = String(a.d ?? '');
    if (node.kind === 'rect') {
      const w = Number(a.width);
      d = `M${Number(a.x ?? 0)} ${Number(a.y ?? 0)}h${w}v${Number(a.height)}h${-w}Z`;
    } else if (node.kind === 'line') {
      d = `M${Number(a.x1 ?? 0)} ${Number(a.y1 ?? 0)}L${Number(a.x2 ?? 0)} ${Number(a.y2 ?? 0)}`;
    }
    if (d)
      items.push({
        ...position,
        kind: 'path',
        d,
        code: String(a['data-c'] ?? node.kind),
        stroke: Number(a['stroke-width'] ?? 0),
      });
    return;
  }
  if (node.kind === 'g' || node.kind === 'svg') {
    for (const child of node.children) {
      if ('attributes' in child) collect(child, position, items);
    }
  }
}

function typeset(source: string, size: number): FormulaLayout {
  try {
    if (source.length > FORMULA_MAX_LENGTH) throw { id: 'TooLong' };
    engine ??= createEngine();
    engine.input.reset();
    const container: LiteElement = engine.doc.convert(normalizeLatex(source), { display: true });
    const svg = adaptor.tags(container, 'svg')[0]!;
    const [left, top, width, height] = String(svg.attributes.viewBox).split(/\s+/).map(Number) as [
      number,
      number,
      number,
      number,
    ];
    const unit = size / 1000;
    const items: FormulaItem[] = [];
    collect(svg, { x: -left * unit, y: 0, sx: unit, sy: unit }, items);
    if (!items.length || !(width > 0 && height > 0) || Math.max(width, height) * unit > 1_000_000) {
      throw { id: 'InvalidSize' };
    }
    return { w: width * unit, h: -top * unit, d: (height + top) * unit, items };
  } catch (err) {
    // Older boards can contain incomplete TeX. Keep their source visible and editable.
    const error = err as { id?: string; message?: string };
    const text = source.slice(0, FORMULA_MAX_LENGTH);
    return {
      w: Math.max(1, text.length * size * 0.6),
      h: size * 0.85,
      d: size * 0.25,
      items: [{ kind: 'text', text, x: 0, y: 0, sx: 1, sy: 1, size }],
      error: { id: error?.id ?? 'Syntax', detail: error?.message ?? '' },
    };
  }
}

export function layoutFormula(source: string, fontSize: number): FormulaLayout {
  const size = Math.min(FORMULA_MAX_FONT, Math.max(FORMULA_MIN_FONT, fontSize));
  const key = size + ':' + source;
  const cached = cache.get(key);
  if (cached) return cached;
  const layout = typeset(source, size);
  if (source.length <= FORMULA_MAX_LENGTH) {
    if (cache.size >= 160) cache.delete(cache.keys().next().value!);
    cache.set(key, layout);
  }
  return layout;
}

export function formulaSize(source: string, fontSize: number): { w: number; h: number } {
  const layout = layoutFormula(source, fontSize);
  return { w: Math.max(1, Math.ceil(layout.w)), h: Math.max(1, Math.ceil(layout.h + layout.d)) };
}

export function formulaFrame(
  el: { x: number; y: number; w: number; h: number },
  layout: FormulaLayout,
) {
  const scale = Math.min(el.w / layout.w, el.h / (layout.h + layout.d));
  const x = el.x + (el.w - layout.w * scale) / 2;
  const y = el.y + (el.h + (layout.h - layout.d) * scale) / 2;
  return { x, y, scale };
}

export function itemTransform(item: FormulaItem) {
  return 'translate(' + item.x + ' ' + item.y + ') scale(' + item.sx + ' ' + item.sy + ')';
}
