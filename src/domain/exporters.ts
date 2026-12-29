import { syncBindings } from './bindings';
import {
  arrowheadPoints,
  fontForFamily,
  FORMULA_STACK,
  freehandPath,
  linearLabelPosition,
  linearShaft,
  polylinePoints,
  pyramidRows,
  shapeLabelLayout,
  shapePath,
  SANS_STACK,
  strokeDash,
  textAnchorFor,
  textX,
} from './render';
import { formulaFrame, itemTransform, layoutFormula } from './formula';
import { sketchOutline } from './sketch';
import { textLines } from './textLayout';
import { isLinear, isShape, type Element, type SceneDoc, type ShapeElement } from './types';
import { boundsOfElements } from './geometry';

export const PNG_MAX_DIMENSION = 8192;

/** Turns finished markup around the middle of its element, the way the canvas shows it. */
function turned(el: Element, markup: string): string {
  if (el.angle === 0) return markup;
  const degrees = ((el.angle * 180) / Math.PI).toFixed(2);
  const middle = `${(el.x + el.w / 2).toFixed(2)} ${(el.y + el.h / 2).toFixed(2)}`;
  return `<g transform="rotate(${degrees} ${middle})">${markup}</g>`;
}

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export interface ExportOptions {
  background?: string | null;
  padding?: number;
  scale?: number;
  title?: string;
  /**
   * Target width/height ratio. When set, the viewBox is grown (never cropped) to
   * that ratio and the content stays centred. Template thumbnails use it so every
   * card has the same shape instead of each picking its own.
   */
  aspect?: number;
}

function resolvedDoc(doc: SceneDoc): SceneDoc {
  return {
    ...doc,
    elements: syncBindings(doc),
    order: doc.order.filter((id) => !doc.elements[id]?.hidden),
  };
}

function dashMarkup(el: Element): string {
  const dash = strokeDash(el.style);
  return dash ? ` stroke-dasharray="${dash.join(' ')}"` : '';
}

function applyDash(ctx: CanvasRenderingContext2D, el: Element): void {
  const dash = strokeDash(el.style);
  if (!dash) return;
  ctx.setLineDash(dash);
  ctx.lineCap = 'round';
}

function shapeMarkup(el: ShapeElement): string {
  const d = shapePath(el);
  const dash = dashMarkup(el);
  const cap = dash ? `${dash} stroke-linecap="round"` : '';
  const fill = el.style.fill === 'transparent' ? 'none' : el.style.fill;
  const rotate =
    el.angle === 0
      ? ''
      : ` transform="rotate(${((el.angle * 180) / Math.PI).toFixed(2)} ${(el.x + el.w / 2).toFixed(2)} ${(el.y + el.h / 2).toFixed(2)})"`;
  const base = `<path d="${d}" fill="${escapeXml(fill)}" stroke="${escapeXml(el.style.stroke)}" stroke-width="${el.style.strokeWidth}" stroke-linejoin="round"${cap} opacity="${el.style.opacity}"${rotate}/>`;
  if (el.style.roughness !== 'sketch') return `<g>${base}</g>`;
  const outlines = sketchOutline(el);
  const first = outlines[0]!;
  const second = outlines[1] ?? first;
  const wash =
    fill === 'none'
      ? ''
      : `<path d="${first}" fill="${escapeXml(fill)}" stroke="none" opacity="${el.style.opacity}"${rotate}/>`;
  const penA = `<path d="${first}" fill="none" stroke="${escapeXml(el.style.stroke)}" stroke-width="${el.style.strokeWidth}" stroke-linecap="round" stroke-linejoin="round"${dash} opacity="${el.style.opacity}"${rotate}/>`;
  // A second, offset pass would fill the gaps of a dashed outline.
  if (dash) return `<g>${wash}${penA}</g>`;
  const penB = `<path d="${second}" fill="none" stroke="${escapeXml(el.style.stroke)}" stroke-width="${Math.max(0.6, el.style.strokeWidth * 0.6)}" stroke-linecap="round" stroke-linejoin="round" opacity="${el.style.opacity * 0.55}"${rotate}/>`;
  return `<g>${wash}${penA}${penB}</g>`;
}

function textMarkup(
  text: string,
  x: number,
  firstBaseline: number,
  fontSize: number,
  align: 'left' | 'center' | 'right',
  color: string,
  opacity: number,
  family = SANS_STACK,
): string {
  const lines = text.split('\n');
  const lineHeight = fontSize * 1.25;
  const anchor = textAnchorFor(align);
  const parts = lines.map(
    (line, i) =>
      `<text x="${x.toFixed(2)}" y="${(firstBaseline + i * lineHeight).toFixed(2)}" font-family="${escapeXml(family)}" font-size="${fontSize}" fill="${escapeXml(color)}" text-anchor="${anchor}">${escapeXml(line)}</text>`,
  );
  return `<g opacity="${opacity}">${parts.join('')}</g>`;
}

function formulaMarkup(el: Extract<Element, { type: 'formula' }>): string {
  const layout = layoutFormula(el.source, el.fontSize);
  const frame = formulaFrame(el, layout);
  const rotate =
    el.angle === 0
      ? ''
      : ` transform="rotate(${((el.angle * 180) / Math.PI).toFixed(2)} ${(el.x + el.w / 2).toFixed(2)} ${(el.y + el.h / 2).toFixed(2)})"`;
  const ink = escapeXml(el.style.stroke);
  const parts = layout.items.map((item) => {
    const transform = itemTransform(item);
    if (item.kind === 'text') {
      return `<text transform="${transform}" font-family="${escapeXml(FORMULA_STACK)}" font-size="${item.size}">${escapeXml(item.text)}</text>`;
    }
    const stroke = item.stroke ? ` fill="none" stroke="${ink}" stroke-width="${item.stroke}"` : '';
    return `<path transform="${transform}" d="${escapeXml(item.d)}"${stroke}/>`;
  });
  return `<g opacity="${el.style.opacity}"${rotate}><title>${escapeXml(el.source)}</title><g fill="${ink}" transform="translate(${frame.x} ${frame.y}) scale(${frame.scale})">${parts.join('')}</g></g>`;
}

function textLinesMarkup(
  lines: string[],
  x: number,
  firstBaseline: number,
  fontSize: number,
  lineHeight: number,
  align: 'left' | 'center' | 'right',
  color: string,
  opacity: number,
  family = SANS_STACK,
): string {
  const anchor = textAnchorFor(align);
  const parts = lines.map(
    (line, i) =>
      `<text x="${x.toFixed(2)}" y="${(firstBaseline + i * lineHeight).toFixed(2)}" font-family="${escapeXml(family)}" font-size="${fontSize}" fill="${escapeXml(color)}" text-anchor="${anchor}">${escapeXml(line)}</text>`,
  );
  return `<g opacity="${opacity}">${parts.join('')}</g>`;
}

function elementMarkup(el: Element): string {
  if (el.type === 'image') {
    const rotate =
      el.angle === 0
        ? ''
        : ` transform="rotate(${((el.angle * 180) / Math.PI).toFixed(2)} ${(el.x + el.w / 2).toFixed(2)} ${(el.y + el.h / 2).toFixed(2)})"`;
    const href = escapeXml(el.src);
    if (el.crop) {
      return `<g opacity="${el.style.opacity}"${rotate}><svg x="${el.x}" y="${el.y}" width="${el.w}" height="${el.h}" viewBox="${el.crop.x} ${el.crop.y} ${el.crop.w} ${el.crop.h}" preserveAspectRatio="none" overflow="hidden"><image href="${href}" x="0" y="0" width="${el.crop.naturalW}" height="${el.crop.naturalH}" preserveAspectRatio="none"/></svg></g>`;
    }
    return `<image href="${href}" x="${el.x}" y="${el.y}" width="${el.w}" height="${el.h}" preserveAspectRatio="none" opacity="${el.style.opacity}"${rotate}/>`;
  }
  if (el.type === 'pyramid') {
    const rows = pyramidRows(el);
    const rotate =
      el.angle === 0
        ? ''
        : ` transform="rotate(${((el.angle * 180) / Math.PI).toFixed(2)} ${(el.x + el.w / 2).toFixed(2)} ${(el.y + el.h / 2).toFixed(2)})"`;
    const stroke = escapeXml(el.style.stroke);
    const dash = dashMarkup(el);
    const cap = dash ? `${dash} stroke-linecap="round"` : '';
    const bands = rows
      .map(
        (row) =>
          `<path d="${row.d}" fill="${row.color}" fill-opacity="0.24" stroke="${stroke}" stroke-width="${el.style.strokeWidth}" stroke-linejoin="round"${cap}/>`,
      )
      .join('');
    const labels = rows
      .filter((row) => row.text)
      .map(
        (row) =>
          `<text x="${row.cx.toFixed(2)}" y="${row.labelY.toFixed(2)}" font-family="${escapeXml(SANS_STACK)}" font-size="${row.fontSize}" fill="${stroke}" text-anchor="middle">${escapeXml(row.text)}</text>`,
      )
      .join('');
    return `<g opacity="${el.style.opacity}"${rotate}>${bands}${labels}</g>`;
  }
  if (isShape(el)) {
    const label = el.label;
    if (!label) return shapeMarkup(el);
    const layout = shapeLabelLayout(el);
    if (!layout) return shapeMarkup(el);
    return `${shapeMarkup(el)}${turned(el, textLinesMarkup(layout.lines, layout.x, layout.y, layout.fontSize, layout.lineHeight, label.align ?? 'center', el.style.stroke, el.style.opacity, layout.family))}`;
  }
  if (el.type === 'formula') {
    return formulaMarkup(el);
  }
  if (el.type === 'text') {
    const markup = textMarkup(
      textLines(el).join('\n'),
      textX(el),
      el.y + el.fontSize,
      el.fontSize,
      el.align,
      el.style.stroke,
      el.style.opacity,
      fontForFamily(el.fontFamily),
    );
    return turned(el, markup);
  }
  if (el.type === 'freehand') {
    const rotate =
      el.angle === 0
        ? ''
        : ` transform="rotate(${((el.angle * 180) / Math.PI).toFixed(2)} ${(el.x + el.w / 2).toFixed(2)} ${(el.y + el.h / 2).toFixed(2)})"`;
    return `<path d="${freehandPath(el)}" fill="none" stroke="${escapeXml(el.style.stroke)}" stroke-width="${el.style.strokeWidth}" stroke-linecap="round" stroke-linejoin="round"${dashMarkup(el)} opacity="${el.style.opacity}"${rotate}/>`;
  }
  if (isLinear(el)) {
    const pts = polylinePoints(el);
    const heads: string[] = [];
    if (el.arrowhead === 'end' || el.arrowhead === 'both') {
      heads.push(
        `<polygon points="${arrowheadPoints(el, 'end')}" fill="${escapeXml(el.style.stroke)}"/>`,
      );
    }
    if (el.arrowhead === 'both') {
      heads.push(
        `<polygon points="${arrowheadPoints(el, 'start')}" fill="${escapeXml(el.style.stroke)}"/>`,
      );
    }
    const label = el.label;
    let labelMarkup = '';
    if (label) {
      const pos = linearLabelPosition(el);
      const baseline = pos.y - 8;
      labelMarkup = textMarkup(
        label.text,
        pos.x,
        baseline,
        label.fontSize,
        'center',
        el.style.stroke,
        el.style.opacity,
        fontForFamily(label.fontFamily ?? 'sans'),
      );
    }
    return `<g opacity="${el.style.opacity}"><polyline points="${pts}" fill="none" stroke="${escapeXml(el.style.stroke)}" stroke-width="${el.style.strokeWidth}" stroke-linecap="round" stroke-linejoin="round"${dashMarkup(el)}/>${heads.join('')}</g>${labelMarkup}`;
  }
  return '';
}

export function contentBounds(doc: SceneDoc) {
  const resolved = resolvedDoc(doc);
  const els = resolved.order.map((id) => resolved.elements[id]).filter(Boolean) as Element[];
  return boundsOfElements(els);
}

export interface ExportOptions {
  padding?: number;
  background?: string | null;
  title?: string;
  /**
   * Target width/height ratio. When set, the viewBox is grown (never cropped) to
   * that ratio and the content stays centred. Template thumbnails use it so every
   * card has the same shape instead of each picking its own.
   */
  aspect?: number;
}

export function sceneToSvg(doc: SceneDoc, options: ExportOptions = {}): string {
  const resolved = resolvedDoc(doc);
  const padding = options.padding ?? 32;
  const bg = options.background ?? null;
  const bounds = boundsOfElements(
    resolved.order.map((id) => resolved.elements[id]).filter(Boolean) as Element[],
  ) ?? { x: 0, y: 0, w: 800, h: 500 };

  let x = Math.floor(bounds.x - padding);
  let y = Math.floor(bounds.y - padding);
  let w = Math.ceil(bounds.w + padding * 2);
  let h = Math.ceil(bounds.h + padding * 2);

  if (options.aspect && options.aspect > 0) {
    const current = w / h;
    if (current > options.aspect) {
      // Too wide: grow the height and re-centre vertically.
      const nextH = Math.ceil(w / options.aspect);
      y -= Math.round((nextH - h) / 2);
      h = nextH;
    } else if (current < options.aspect) {
      // Too tall: grow the width and re-centre horizontally.
      const nextW = Math.ceil(h * options.aspect);
      x -= Math.round((nextW - w) / 2);
      w = nextW;
    }
  }

  const title = options.title ?? doc.name;

  const parts = resolved.order.map((id) => {
    const el = resolved.elements[id];
    return el ? elementMarkup(el) : '';
  });

  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${x} ${y} ${w} ${h}" role="img" aria-label="${escapeXml(title)}">`,
    `<title>${escapeXml(title)}</title>`,
    bg ? `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${escapeXml(bg)}"/>` : '',
    `<g>${parts.join('')}</g>`,
    `</svg>`,
  ]
    .filter(Boolean)
    .join('\n');
}

export class PngExportError extends Error {
  code: 'empty' | 'canvas' | 'encode';

  constructor(code: 'empty' | 'canvas' | 'encode', message: string) {
    super(message);
    this.code = code;
    this.name = 'PngExportError';
  }
}

function drawShape(ctx: CanvasRenderingContext2D, el: ShapeElement): void {
  const path = new Path2D(shapePath(el));
  ctx.save();
  if (el.angle !== 0) {
    const cx = el.x + el.w / 2;
    const cy = el.y + el.h / 2;
    ctx.translate(cx, cy);
    ctx.rotate(el.angle);
    ctx.translate(-cx, -cy);
  }
  ctx.globalAlpha = el.style.opacity;
  ctx.lineJoin = 'round';
  ctx.lineWidth = el.style.strokeWidth;
  ctx.strokeStyle = el.style.stroke;
  ctx.fillStyle = el.style.fill === 'transparent' ? 'transparent' : el.style.fill;
  applyDash(ctx, el);
  if (el.style.roughness === 'sketch') {
    // Same two-pass hand-drawn outline the live canvas uses.
    const outlines = sketchOutline(el);
    const first = new Path2D(outlines[0]!);
    const second = outlines[1] ? new Path2D(outlines[1]) : null;
    if (el.style.fill !== 'transparent') {
      ctx.globalAlpha = el.style.opacity * 0.92;
      ctx.fill(first);
    }
    ctx.globalAlpha = el.style.opacity;
    ctx.stroke(first);
    if (second && !strokeDash(el.style)) {
      ctx.save();
      ctx.globalAlpha = el.style.opacity * 0.55;
      ctx.lineWidth = Math.max(0.6, el.style.strokeWidth * 0.6);
      ctx.stroke(second);
      ctx.restore();
    }
    ctx.restore();
    return;
  }
  if (el.style.fill !== 'transparent') ctx.fill(path);
  ctx.stroke(path);
  ctx.restore();
}

function drawTextBlock(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  firstBaseline: number,
  fontSize: number,
  align: 'left' | 'center' | 'right',
  color: string,
  opacity: number,
  family = SANS_STACK,
): void {
  ctx.save();
  ctx.globalAlpha = opacity;
  ctx.fillStyle = color;
  ctx.font = `${fontSize}px ${family}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  const lines = text.split('\n');
  const lineHeight = fontSize * 1.25;
  lines.forEach((line, i) => {
    ctx.fillText(line, x, firstBaseline + i * lineHeight);
  });
  ctx.restore();
}

/** Draws a typeset formula onto the export canvas, matching the on-screen layout. */
function drawFormula(
  ctx: CanvasRenderingContext2D,
  el: Extract<Element, { type: 'formula' }>,
): void {
  const layout = layoutFormula(el.source, el.fontSize);
  const frame = formulaFrame(el, layout);
  ctx.save();
  ctx.globalAlpha = el.style.opacity;
  if (el.angle !== 0) {
    const cx = el.x + el.w / 2;
    const cy = el.y + el.h / 2;
    ctx.translate(cx, cy);
    ctx.rotate(el.angle);
    ctx.translate(-cx, -cy);
  }
  ctx.translate(frame.x, frame.y);
  ctx.scale(frame.scale, frame.scale);
  ctx.fillStyle = el.style.stroke;
  ctx.strokeStyle = el.style.stroke;
  ctx.textBaseline = 'alphabetic';
  for (const item of layout.items) {
    ctx.save();
    ctx.translate(item.x, item.y);
    ctx.scale(item.sx, item.sy);
    if (item.kind === 'text') {
      ctx.font = `${item.size}px ${FORMULA_STACK}`;
      ctx.fillText(item.text, 0, 0);
    } else {
      const path = new Path2D(item.d);
      if (item.stroke) {
        ctx.lineWidth = item.stroke;
        ctx.stroke(path);
      } else {
        ctx.fill(path);
      }
    }
    ctx.restore();
  }
  ctx.restore();
}

/** Turns the canvas around the middle of an element; the caller saves and restores it. */
function turn(ctx: CanvasRenderingContext2D, el: Element): void {
  if (el.angle === 0) return;
  const x = el.x + el.w / 2;
  const y = el.y + el.h / 2;
  ctx.translate(x, y);
  ctx.rotate(el.angle);
  ctx.translate(-x, -y);
}

function drawElement(
  ctx: CanvasRenderingContext2D,
  el: Element,
  images: Map<string, HTMLImageElement>,
): void {
  if (el.type === 'image') {
    const img = images.get(el.src);
    if (!img) return;
    ctx.save();
    ctx.globalAlpha = el.style.opacity;
    if (el.angle !== 0) {
      const cx = el.x + el.w / 2;
      const cy = el.y + el.h / 2;
      ctx.translate(cx, cy);
      ctx.rotate(el.angle);
      ctx.translate(-cx, -cy);
    }
    if (el.crop) {
      ctx.drawImage(img, el.crop.x, el.crop.y, el.crop.w, el.crop.h, el.x, el.y, el.w, el.h);
    } else {
      ctx.drawImage(img, el.x, el.y, el.w, el.h);
    }
    ctx.restore();
    return;
  }
  if (el.type === 'pyramid') {
    const rows = pyramidRows(el);
    ctx.save();
    if (el.angle !== 0) {
      const cx = el.x + el.w / 2;
      const cy = el.y + el.h / 2;
      ctx.translate(cx, cy);
      ctx.rotate(el.angle);
      ctx.translate(-cx, -cy);
    }
    ctx.globalAlpha = el.style.opacity;
    ctx.lineWidth = el.style.strokeWidth;
    ctx.strokeStyle = el.style.stroke;
    ctx.lineJoin = 'round';
    applyDash(ctx, el);
    for (const row of rows) {
      const path = new Path2D(row.d);
      ctx.globalAlpha = el.style.opacity * 0.24;
      ctx.fillStyle = row.color;
      ctx.fill(path);
      ctx.globalAlpha = el.style.opacity;
      ctx.stroke(path);
    }
    // Still inside the turned frame, so the labels turn along with their levels.
    for (const row of rows) {
      if (!row.text) continue;
      drawTextBlock(
        ctx,
        row.text,
        row.cx,
        row.labelY,
        row.fontSize,
        'center',
        el.style.stroke,
        el.style.opacity,
      );
    }
    ctx.restore();
    return;
  }
  if (isShape(el)) {
    drawShape(ctx, el);
    const layout = el.label ? shapeLabelLayout(el) : null;
    if (layout) {
      ctx.save();
      turn(ctx, el);
      ctx.globalAlpha = el.style.opacity;
      ctx.fillStyle = el.style.stroke;
      ctx.font = `${layout.fontSize}px ${layout.family}`;
      ctx.textAlign = el.label?.align ?? 'center';
      ctx.textBaseline = 'alphabetic';
      layout.lines.forEach((line, i) => {
        ctx.fillText(line, layout.x, layout.y + i * layout.lineHeight);
      });
      ctx.restore();
    }
    return;
  }
  if (el.type === 'formula') {
    drawFormula(ctx, el);
    return;
  }
  if (el.type === 'text') {
    ctx.save();
    turn(ctx, el);
    drawTextBlock(
      ctx,
      textLines(el).join('\n'),
      textX(el),
      el.y + el.fontSize,
      el.fontSize,
      el.align,
      el.style.stroke,
      el.style.opacity,
      fontForFamily(el.fontFamily),
    );
    ctx.restore();
    return;
  }
  if (el.type === 'freehand') {
    const path = new Path2D(freehandPath(el));
    ctx.save();
    turn(ctx, el);
    ctx.globalAlpha = el.style.opacity;
    ctx.strokeStyle = el.style.stroke;
    ctx.lineWidth = el.style.strokeWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    applyDash(ctx, el);
    ctx.stroke(path);
    ctx.restore();
    return;
  }
  if (isLinear(el)) {
    ctx.save();
    ctx.globalAlpha = el.style.opacity;
    ctx.strokeStyle = el.style.stroke;
    ctx.fillStyle = el.style.stroke;
    ctx.lineWidth = el.style.strokeWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    applyDash(ctx, el);
    ctx.beginPath();
    linearShaft(el).forEach((p, i) => {
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.stroke();
    const head = (at: 'start' | 'end') => {
      const poly = arrowheadPoints(el, at);
      if (!poly) return;
      const pairs = poly.split(' ').map((p) => p.split(',').map(Number));
      ctx.beginPath();
      pairs.forEach((pair, i) => {
        if (pair.length < 2) return;
        if (i === 0) ctx.moveTo(pair[0]!, pair[1]!);
        else ctx.lineTo(pair[0]!, pair[1]!);
      });
      ctx.closePath();
      ctx.fill();
    };
    if (el.arrowhead === 'end' || el.arrowhead === 'both') head('end');
    if (el.arrowhead === 'both') head('start');
    ctx.restore();
    if (el.label) {
      const pos = linearLabelPosition(el);
      drawTextBlock(
        ctx,
        el.label.text,
        pos.x,
        pos.y - 8,
        el.label.fontSize,
        'center',
        el.style.stroke,
        el.style.opacity,
        fontForFamily(el.label.fontFamily ?? 'sans'),
      );
    }
  }
}

const imageCache = new Map<string, Promise<HTMLImageElement | null>>();

function loadImage(src: string): Promise<HTMLImageElement | null> {
  const cached = imageCache.get(src);
  if (cached) return cached;
  const task = new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.decoding = 'sync';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
  imageCache.set(src, task);
  return task;
}

export async function sceneToPngBlob(doc: SceneDoc, options: ExportOptions = {}): Promise<Blob> {
  const resolved = resolvedDoc(doc);
  if (resolved.order.length === 0) {
    throw new PngExportError('empty', 'This board is empty, so there is nothing to export.');
  }
  if (typeof document === 'undefined') {
    throw new PngExportError('canvas', 'PNG export needs a browser canvas.');
  }
  const padding = options.padding ?? 32;
  const bounds = boundsOfElements(
    resolved.order.map((id) => resolved.elements[id]).filter(Boolean) as Element[],
  );
  if (!bounds)
    throw new PngExportError('empty', 'This board is empty, so there is nothing to export.');

  const requestedScale = Math.min(4, Math.max(1, options.scale ?? 2));
  const contentW = bounds.w + padding * 2;
  const contentH = bounds.h + padding * 2;
  const scale = Math.min(
    requestedScale,
    PNG_MAX_DIMENSION / Math.max(contentW, 1),
    PNG_MAX_DIMENSION / Math.max(contentH, 1),
  );

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(contentW * scale));
  canvas.height = Math.max(1, Math.ceil(contentH * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new PngExportError('canvas', 'Canvas is not available in this environment.');

  if (options.background) {
    ctx.fillStyle = options.background;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.scale(scale, scale);
  ctx.translate(-Math.floor(bounds.x - padding), -Math.floor(bounds.y - padding));

  if (typeof document !== 'undefined' && 'fonts' in document) {
    try {
      await document.fonts.ready;
    } catch {
      /* Font loading is best-effort; export falls back to system fonts. */
    }
  }

  const images = new Map<string, HTMLImageElement>();
  const sources = resolved.order
    .map((id) => resolved.elements[id])
    .filter((el): el is Extract<Element, { type: 'image' }> => el?.type === 'image')
    .map((el) => el.src);
  await Promise.all(
    [...new Set(sources)].map(async (src) => {
      const img = await loadImage(src);
      if (img) images.set(src, img);
    }),
  );

  for (const id of resolved.order) {
    const el = resolved.elements[id];
    if (el) drawElement(ctx, el, images);
  }

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new PngExportError('encode', 'The image could not be encoded.'));
    }, 'image/png');
  });
}
