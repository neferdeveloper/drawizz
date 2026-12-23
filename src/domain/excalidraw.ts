import { t } from '../i18n';
import { createId, estimateTextHeight, estimateTextWidth, INK } from './factory';
import { contrastRatio, hexLuminance, isSafeColor, shadeColor } from './color';
import { syncBindings } from './bindings';
import { boundsOfElements, clamp, elementBounds, viewportForBounds } from './geometry';
import { imageCropFrom, isSafeImageSrc, missingImageSrc } from './image';
import {
  LIMITS,
  SCHEMA_VERSION,
  type Element,
  type FontFamily,
  type ImageElement,
  type LabelStyle,
  type LinearElement,
  type SceneDoc,
  type ShapeElement,
  type Style,
  type TextAlign,
  type TextElement,
} from './types';

type Raw = Record<string, unknown>;
type Theme = 'dark' | 'light';

const MAX_COORD = 1_000_000;
const MAX_POINTS = 5000;

const SHAPES = new Set(['rectangle', 'ellipse', 'diamond']);
const LINEAR = new Set(['arrow', 'line']);
const KNOWN = new Set(['rectangle', 'ellipse', 'diamond', 'text', 'arrow', 'line', 'freedraw']);
const IMAGE_TYPES = new Set(['image']);

/**
 * Excalidraw numbers its families: 1 = hand-drawn (Virgil), 2 = normal
 * (Helvetica), 3 = code (Cascadia). Drawizz keeps the closest of its own.
 */
function excalidrawFontFamily(raw: Raw): FontFamily {
  const value = Math.round(num(raw.fontFamily, 2));
  if (value === 1) return 'hand';
  if (value === 3) return 'mono';
  return 'sans';
}

interface Counters {
  images: number;
  missingImages: number;
  unsupported: number;
  patternFill: number;
  multiSegment: number;
  contrast: number;
  truncated: number;
}

export type ExcalidrawConversion =
  | { ok: true; doc: SceneDoc; warnings: string[] }
  | { ok: false; issues: string[] };

const isRaw = (value: unknown): value is Raw =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const str = (value: unknown): string => (typeof value === 'string' ? value : '');

function num(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function clampCoord(value: number): number {
  return clamp(value, -MAX_COORD, MAX_COORD);
}

function looksExcalidrawish(el: Raw): boolean {
  return (
    'strokeColor' in el ||
    'versionNonce' in el ||
    'boundElements' in el ||
    'seed' in el ||
    'fillStyle' in el
  );
}

export function looksLikeExcalidraw(value: unknown): boolean {
  if (Array.isArray(value)) {
    if (value.length === 0) return true;
    return value.some((el) => isRaw(el) && looksExcalidrawish(el));
  }
  if (!isRaw(value)) return false;
  const type = str(value.type);
  if (type === 'excalidraw') return true;
  if (type === 'excalidrawlib') return false;
  if (Array.isArray(value.elements)) {
    const els = value.elements;
    if (els.length === 0) return type === 'excalidraw';
    return els.slice(0, 20).some((el) => isRaw(el) && looksExcalidrawish(el));
  }
  return false;
}

function rawElements(input: unknown): unknown[] | null {
  if (Array.isArray(input)) return input;
  if (isRaw(input) && Array.isArray(input.elements)) return input.elements;
  return null;
}

function textAlignOf(value: unknown): TextAlign {
  const align = str(value);
  if (align === 'left' || align === 'right') return align;
  return 'center';
}

function pointList(raw: Raw): { x: number; y: number }[] | null {
  const points = raw.points;
  if (!Array.isArray(points) || points.length < 2) return null;
  const out: { x: number; y: number }[] = [];
  for (const point of points.slice(0, MAX_POINTS)) {
    if (Array.isArray(point) && point.length >= 2) {
      const px = num(point[0], Number.NaN);
      const py = num(point[1], Number.NaN);
      if (Number.isFinite(px) && Number.isFinite(py)) {
        out.push({ x: clampCoord(px), y: clampCoord(py) });
      }
    } else if (isRaw(point)) {
      const px = num(point.x, Number.NaN);
      const py = num(point.y, Number.NaN);
      if (Number.isFinite(px) && Number.isFinite(py)) {
        out.push({ x: clampCoord(px), y: clampCoord(py) });
      }
    }
  }
  return out.length >= 2 ? out : null;
}

function styleOf(raw: Raw, theme: Theme, counters: Counters): Style {
  const rawFill = str(raw.backgroundColor);
  const fill =
    rawFill && rawFill !== 'transparent' && isSafeColor(rawFill) ? rawFill : 'transparent';
  const fillLuminance = fill === 'transparent' ? null : hexLuminance(fill);

  const rawStroke = str(raw.strokeColor);
  let stroke: string = INK[theme];
  if (rawStroke && isSafeColor(rawStroke) && rawStroke !== 'transparent') {
    stroke = rawStroke;
    const luminance = hexLuminance(rawStroke);
    if (fill === 'transparent') {
      if (theme === 'dark' && luminance !== null && luminance < 0.24) {
        stroke = INK.dark;
        counters.contrast++;
      } else if (theme === 'light' && luminance !== null && luminance > 0.82) {
        stroke = INK.light;
        counters.contrast++;
      }
    } else if (fillLuminance !== null) {
      const ratio = contrastRatio(stroke, fill);
      const lightFill = fillLuminance > 0.5;
      if (ratio !== null && ratio < 3) {
        stroke = shadeColor(stroke, lightFill ? 'black' : 'white', 0.55);
        counters.contrast++;
      } else if (lightFill && luminance !== null && luminance > 0.82) {
        stroke = INK.light;
        counters.contrast++;
      }
    }
  }

  const strokeStyle = str(raw.strokeStyle);

  const fillStyle = str(raw.fillStyle);
  if (fill !== 'transparent' && fillStyle && fillStyle !== 'solid') counters.patternFill++;

  return {
    stroke,
    fill,
    strokeWidth: clamp(num(raw.strokeWidth, 2), 0.5, 8),
    roughness: Math.round(num(raw.roughness, 1)) === 0 ? 'clean' : 'sketch',
    opacity: clamp(num(raw.opacity, 100) / 100, 0.05, 1),
    ...(strokeStyle === 'dashed' || strokeStyle === 'dotted' ? { strokeStyle } : {}),
  };
}

function baseOf(raw: Raw, style: Style) {
  return {
    x: clampCoord(num(raw.x, 0)),
    y: clampCoord(num(raw.y, 0)),
    angle: clamp(num(raw.angle, 0), -Math.PI * 2, Math.PI * 2),
    style,
    locked: raw.locked === true,
  };
}

function buildShape(
  raw: Raw,
  type: 'rectangle' | 'ellipse' | 'diamond',
  style: Style,
): ShapeElement {
  return {
    id: createId(type[0] ?? 's'),
    type,
    w: Math.max(1, Math.abs(num(raw.width, 1))),
    h: Math.max(1, Math.abs(num(raw.height, 1))),
    ...baseOf(raw, style),
  };
}

function buildText(raw: Raw, style: Style): TextElement | null {
  const text = str(raw.text).slice(0, LIMITS.maxTextLength);
  if (text.trim().length === 0) return null;
  const fontSize = clamp(num(raw.fontSize, 20), 6, 200);
  return {
    id: createId('t'),
    type: 'text',
    w: Math.max(40, estimateTextWidth(text, fontSize)),
    h: estimateTextHeight(text, fontSize),
    ...baseOf(raw, style),
    text,
    fontSize,
    fontFamily: excalidrawFontFamily(raw),
    align: textAlignOf(raw.textAlign),
  };
}

function buildLinear(
  raw: Raw,
  type: 'arrow' | 'line',
  style: Style,
): LinearElement | null {
  const points = pointList(raw);
  if (!points) return null;
  const minX = Math.min(...points.map((p) => p.x));
  const minY = Math.min(...points.map((p) => p.y));
  const maxX = Math.max(...points.map((p) => p.x));
  const maxY = Math.max(...points.map((p) => p.y));
  const startsWithHead = raw.startArrowhead !== null && raw.startArrowhead !== undefined;
  const endsWithHead = raw.endArrowhead !== null && raw.endArrowhead !== undefined;
  const arrowhead =
    type === 'line' ? 'none' : startsWithHead && endsWithHead ? 'both' : 'end';
  return {
    id: createId(type === 'arrow' ? 'a' : 'l'),
    type,
    x: clampCoord(num(raw.x, 0) + minX),
    y: clampCoord(num(raw.y, 0) + minY),
    angle: clamp(num(raw.angle, 0), -Math.PI * 2, Math.PI * 2),
    w: maxX - minX,
    h: maxY - minY,
    style,
    locked: raw.locked === true,
    points: points.map((p) => ({ x: p.x - minX, y: p.y - minY })),
    arrowhead,
  };
}

function buildFreehand(raw: Raw, style: Style): Element | null {
  const points = pointList(raw);
  if (!points) return null;
  const minX = Math.min(...points.map((p) => p.x));
  const minY = Math.min(...points.map((p) => p.y));
  const maxX = Math.max(...points.map((p) => p.x));
  const maxY = Math.max(...points.map((p) => p.y));
  return {
    id: createId('f'),
    type: 'freehand',
    x: clampCoord(num(raw.x, 0) + minX),
    y: clampCoord(num(raw.y, 0) + minY),
    angle: clamp(num(raw.angle, 0), -Math.PI * 2, Math.PI * 2),
    w: Math.max(1, maxX - minX),
    h: Math.max(1, maxY - minY),
    style: { ...style, fill: 'transparent' },
    locked: raw.locked === true,
    points: points.map((p) => ({ x: p.x - minX, y: p.y - minY })),
  };
}

function buildImage(raw: Raw, style: Style, files: Record<string, Raw> | null): ImageElement | null {
  if (!files) return null;
  const fileId = str(raw.fileId);
  if (!fileId) return null;
  const file = files[fileId];
  if (!isRaw(file)) return null;
  const src = str(file.dataURL) || str(file.dataUrl);
  if (!isSafeImageSrc(src)) return null;
  return {
    id: createId('img'),
    type: 'image',
    w: Math.max(1, Math.abs(num(raw.width, 1))),
    h: Math.max(1, Math.abs(num(raw.height, 1))),
    ...baseOf(raw, style),
    src,
    crop: imageCropFrom(raw.crop),
  };
}

function buildMissingImage(raw: Raw, style: Style): ImageElement {
  const w = Math.max(1, Math.abs(num(raw.width, 1)));
  const h = Math.max(1, Math.abs(num(raw.height, 1)));
  return {
    id: createId('img'),
    type: 'image',
    w,
    h,
    ...baseOf(raw, style),
    src: missingImageSrc(w, h, t('excalidraw.placeholder')),
  };
}

/** Excalidraw has shipped `files` as both an object and an array over time. */
function filesIndex(input: unknown): Record<string, Raw> | null {
  if (!isRaw(input)) return null;
  const files = input.files;
  if (isRaw(files)) return files as Record<string, Raw>;
  if (Array.isArray(files)) {
    const map: Record<string, Raw> = {};
    for (const file of files) {
      if (!isRaw(file)) continue;
      const id = str(file.id);
      if (id) map[id] = file;
    }
    return map;
  }
  return null;
}

function labelOf(raw: Raw): LabelStyle | null {
  const text = str(raw.text).slice(0, LIMITS.maxTextLength);
  if (text.trim().length === 0) return null;
  return {
    text,
    fontSize: clamp(num(raw.fontSize, 16), 6, 200),
    align: textAlignOf(raw.textAlign),
  };
}

export function convertExcalidraw(
  input: unknown,
  fallbackName: string,
  theme: Theme = 'dark',
): ExcalidrawConversion {
  const raws = rawElements(input);
  if (!raws) return { ok: false, issues: [t('excalidraw.invalid')] };

  const counters: Counters = {
    images: 0,
    missingImages: 0,
    unsupported: 0,
    patternFill: 0,
    multiSegment: 0,
    contrast: 0,
    truncated: 0,
  };

  const files = filesIndex(input);
  const removedImageBoxes: { x: number; y: number; w: number; h: number }[] = [];
  for (const raw of raws) {
    if (!isRaw(raw) || raw.isDeleted !== true) continue;
    if (!IMAGE_TYPES.has(str(raw.type))) continue;
    const w = Math.abs(num(raw.width, 0));
    const h = Math.abs(num(raw.height, 0));
    if (w <= 0 || h <= 0) continue;
    removedImageBoxes.push({
      x: clampCoord(num(raw.x, 0)),
      y: clampCoord(num(raw.y, 0)),
      w,
      h,
    });
  }
  const items = raws.filter(isRaw).filter((el) => el.isDeleted !== true);
  const supportedContainers = new Set<string>();
  for (const raw of items) {
    const type = str(raw.type);
    const id = str(raw.id);
    if (id && (SHAPES.has(type) || LINEAR.has(type))) supportedContainers.add(id);
  }

  const elements: Record<string, Element> = {};
  const order: string[] = [];
  const created = new Map<string, Element>();
  const labels: Array<{ containerId: string; raw: Raw }> = [];
  const bindings: Array<{ elementId: string; which: 'start' | 'end'; raw: Raw }> = [];

  const groups = new Map<string, string>();
  const groupOf = (raw: Raw): string | undefined => {
    // Excalidraw nests groups, innermost first. Drawizz groups are flat, so keep the outermost.
    const outer = Array.isArray(raw.groupIds) ? str(raw.groupIds[raw.groupIds.length - 1]) : '';
    if (!outer) return undefined;
    if (!groups.has(outer)) groups.set(outer, createId('group'));
    return groups.get(outer);
  };

  const push = (raw: Raw, el: Element) => {
    const rawId = str(raw.id);
    const groupId = groupOf(raw);
    if (groupId) el.groupId = groupId;
    elements[el.id] = el;
    order.push(el.id);
    created.set(rawId, el);
  };

  for (const raw of items) {
    const type = str(raw.type);
    if (IMAGE_TYPES.has(type)) {
      const rawId = str(raw.id);
      if (!rawId) {
        counters.unsupported++;
        continue;
      }
      if (order.length >= LIMITS.maxElements) {
        counters.truncated++;
        continue;
      }
      const image = buildImage(raw, styleOf(raw, theme, counters), files);
      if (image) {
        push(raw, image);
        counters.images++;
      } else {
        // Keep the box (and therefore the user's strokes on top of it) in place.
        push(raw, buildMissingImage(raw, styleOf(raw, theme, counters)));
        counters.missingImages++;
      }
      continue;
    }
    if (!KNOWN.has(type)) {
      counters.unsupported++;
      continue;
    }
    const rawId = str(raw.id);
    if (!rawId) {
      counters.unsupported++;
      continue;
    }

    if (type === 'text') {
      const containerId = str(raw.containerId);
      if (containerId && supportedContainers.has(containerId)) {
        labels.push({ containerId, raw });
        continue;
      }
      if (order.length >= LIMITS.maxElements) {
        counters.truncated++;
        continue;
      }
      const el = buildText(raw, styleOf(raw, theme, counters));
      if (el) push(raw, el);
      else counters.unsupported++;
      continue;
    }

    if (order.length >= LIMITS.maxElements) {
      counters.truncated++;
      continue;
    }

    const style = styleOf(raw, theme, counters);
    if (SHAPES.has(type)) {
      const shape = buildShape(raw, type as 'rectangle' | 'ellipse' | 'diamond', style);
      if (shape) push(raw, shape);
    } else if (LINEAR.has(type)) {
      const linear = buildLinear(raw, type as 'arrow' | 'line', style);
      if (!linear) {
        counters.unsupported++;
        continue;
      }
      if (linear.points.length > 2) counters.multiSegment++;
      const startBinding = isRaw(raw.startBinding) ? raw.startBinding : null;
      const endBinding = isRaw(raw.endBinding) ? raw.endBinding : null;
      if (linear.points.length === 2) {
        if (startBinding) bindings.push({ elementId: linear.id, which: 'start', raw: startBinding });
        if (endBinding) bindings.push({ elementId: linear.id, which: 'end', raw: endBinding });
      }
      push(raw, linear);
    } else if (type === 'freedraw') {
      const stroke = buildFreehand(raw, style);
      if (stroke) push(raw, stroke);
    }
  }

  for (const { containerId, raw } of labels) {
    const container = created.get(containerId);
    const label = labelOf(raw);
    if (!label) continue;
    if (container && (SHAPES.has(container.type) || LINEAR.has(container.type))) {
      (container as ShapeElement | LinearElement).label = label;
      continue;
    }
    const standalone = buildText(raw, styleOf(raw, theme, counters));
    if (standalone && order.length < LIMITS.maxElements) {
      elements[standalone.id] = standalone;
      order.push(standalone.id);
    }
  }

  for (const binding of bindings) {
    const el = elements[binding.elementId];
    if (!el || (el.type !== 'arrow' && el.type !== 'line')) continue;
    const targetRawId = str(binding.raw.elementId);
    const target = created.get(targetRawId);
    if (!target || (!SHAPES.has(target.type) && target.type !== 'text')) continue;
    const gap = clamp(num(binding.raw.gap, 8), 0, 64);
    const mapped = { elementId: target.id, anchor: 'auto' as const, gap };
    if (binding.which === 'start') el.startBinding = mapped;
    else el.endBinding = mapped;
  }

  if (order.length === 0) {
    return { ok: false, issues: [t('excalidraw.empty')] };
  }

  const now = new Date().toISOString();
  const draft: SceneDoc = {
    schemaVersion: SCHEMA_VERSION,
    id: createId('scene'),
    name: fallbackName,
    createdAt: now,
    updatedAt: now,
    isSample: false,
    elements,
    order,
    appState: { viewport: { x: 0, y: 0, zoom: 1 }, grid: true, snap: true },
  };

  draft.elements = syncBindings(draft);
  const bounds = boundsOfElements(
    draft.order.map((id) => draft.elements[id]).filter(Boolean) as Element[],
  );
  draft.appState.viewport = viewportForBounds(bounds, 1200, 800, 96, 1.4);

  const warnings: string[] = [];
  if (removedImageBoxes.length > 0) {
    const stray = Object.values(elements).filter(
      (el) =>
        el.type === 'freehand' &&
        removedImageBoxes.some((box) => {
          const b = elementBounds(el);
          return b.x < box.x + box.w && b.x + b.w > box.x && b.y < box.y + box.h && b.y + b.h > box.y;
        }),
    ).length;
    if (stray > 0) warnings.push(t('excalidraw.drawnOverRemovedImage', { count: stray }));
  }
  if (counters.missingImages > 0) {
    warnings.push(t('excalidraw.missingImages', { count: counters.missingImages }));
  }
  if (counters.unsupported > 0) {
    warnings.push(t('excalidraw.skippedUnsupported', { count: counters.unsupported }));
  }
  if (counters.patternFill > 0) {
    warnings.push(t('excalidraw.patternFill', { count: counters.patternFill }));
  }
  if (counters.multiSegment > 0) {
    warnings.push(t('excalidraw.multiSegment', { count: counters.multiSegment }));
  }
  if (counters.contrast > 0) warnings.push(t('excalidraw.contrast', { count: counters.contrast }));
  if (counters.truncated > 0) {
    warnings.push(
      t('excalidraw.truncated', {
        count: counters.truncated + order.length,
        max: LIMITS.maxElements.toLocaleString(),
      }),
    );
  }

  return { ok: true, doc: draft, warnings };
}
