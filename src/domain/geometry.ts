import {
  isLinear,
  type Bounds,
  type Element,
  type FormulaElement,
  type FreehandElement,
  type LinearElement,
  type Point,
  type ShapeElement,
  type TextElement,
  type Viewport,
} from './types';

export const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

export const snapTo = (v: number, step: number) => Math.round(v / step) * step;

/** Wraps any angle into (-π, π] so stored values never drift. */
export const normalizeAngle = (angle: number) => {
  const turn = Math.PI * 2;
  let next = angle % turn;
  if (next > Math.PI) next -= turn;
  if (next <= -Math.PI) next += turn;
  return next;
};

export function normalizeRect(x: number, y: number, w: number, h: number): Bounds {
  return {
    x: Math.min(x, x + w),
    y: Math.min(y, y + h),
    w: Math.abs(w),
    h: Math.abs(h),
  };
}

export function screenToWorld(vp: Viewport, sx: number, sy: number): Point {
  return { x: (sx - vp.x) / vp.zoom, y: (sy - vp.y) / vp.zoom };
}

export function worldToScreen(vp: Viewport, wx: number, wy: number): Point {
  return { x: wx * vp.zoom + vp.x, y: wy * vp.zoom + vp.y };
}

export function zoomAtPoint(vp: Viewport, sx: number, sy: number, nextZoom: number): Viewport {
  const z = clamp(nextZoom, 0.1, 8);
  const wx = (sx - vp.x) / vp.zoom;
  const wy = (sy - vp.y) / vp.zoom;
  return { x: sx - wx * z, y: sy - wy * z, zoom: z };
}

export function rotatePoint(p: Point, center: Point, angle: number): Point {
  if (angle === 0) return p;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const dx = p.x - center.x;
  const dy = p.y - center.y;
  return { x: center.x + dx * cos - dy * sin, y: center.y + dx * sin + dy * cos };
}

export function elementCenter(el: Element): Point {
  if (isLinear(el)) {
    const b = linearBounds(el);
    return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
  }
  return { x: el.x + el.w / 2, y: el.y + el.h / 2 };
}

/** The points a connector stores: its two ends. */
export function linearEnds(el: LinearElement): Point[] {
  return el.points.map((p) => ({ x: el.x + p.x, y: el.y + p.y }));
}

/** The points a connector is drawn through; an elbow adds its two corners halfway. */
export function linearPoints(el: LinearElement): Point[] {
  const ends = linearEnds(el);
  const [a, b] = ends;
  if (!el.elbow || !a || !b || ends.length !== 2) return ends;
  if (Math.abs(a.x - b.x) < 1 || Math.abs(a.y - b.y) < 1) return ends;
  // Between a side and a top or bottom, one corner is enough.
  const from = el.startBinding?.anchor;
  const to = el.endBinding?.anchor;
  const upright = (anchor: string) => anchor === 'top' || anchor === 'bottom';
  if (from && to && from !== 'auto' && to !== 'auto' && upright(from) !== upright(to)) {
    return [a, upright(from) ? { x: a.x, y: b.y } : { x: b.x, y: a.y }, b];
  }
  if (el.elbow === 'v') {
    const y = (a.y + b.y) / 2;
    return [a, { x: a.x, y }, { x: b.x, y }, b];
  }
  const x = (a.x + b.x) / 2;
  return [a, { x, y: a.y }, { x, y: b.y }, b];
}

/** A pen stroke in board space, turned the way it is drawn. */
export function freehandPoints(el: FreehandElement): Point[] {
  const center = { x: el.x + el.w / 2, y: el.y + el.h / 2 };
  return el.points.map((p) => rotatePoint({ x: el.x + p.x, y: el.y + p.y }, center, el.angle));
}

export function linearBounds(el: LinearElement): Bounds {
  const pts = linearPoints(el);
  if (pts.length === 0) return { x: el.x, y: el.y, w: 0, h: 0 };
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

export function elementBounds(el: Element): Bounds {
  if (isLinear(el)) {
    const b = linearBounds(el);
    const pad = el.style.strokeWidth / 2;
    return { x: b.x - pad, y: b.y - pad, w: b.w + pad * 2, h: b.h + pad * 2 };
  }
  if (el.type === 'freehand') {
    // Derive the box from the points themselves: older boards can carry an inflated
    // x/y/w/h left behind by the freehand factory, which broke selection boxes.
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const q of freehandPoints(el)) {
      minX = Math.min(minX, q.x);
      minY = Math.min(minY, q.y);
      maxX = Math.max(maxX, q.x);
      maxY = Math.max(maxY, q.y);
    }
    if (!Number.isFinite(minX)) return { x: el.x, y: el.y, w: el.w, h: el.h };
    return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
  }
  if (el.angle === 0) return { x: el.x, y: el.y, w: el.w, h: el.h };
  const c = elementCenter(el);
  const corners = [
    { x: el.x, y: el.y },
    { x: el.x + el.w, y: el.y },
    { x: el.x + el.w, y: el.y + el.h },
    { x: el.x, y: el.y + el.h },
  ].map((p) => rotatePoint(p, c, el.angle));
  const xs = corners.map((p) => p.x);
  const ys = corners.map((p) => p.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  return { x: minX, y: minY, w: Math.max(...xs) - minX, h: Math.max(...ys) - minY };
}

export function unionBounds(bounds: Bounds[]): Bounds | null {
  if (bounds.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const b of bounds) {
    minX = Math.min(minX, b.x);
    minY = Math.min(minY, b.y);
    maxX = Math.max(maxX, b.x + b.w);
    maxY = Math.max(maxY, b.y + b.h);
  }
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

export function boundsOfElements(elements: Element[]): Bounds | null {
  return unionBounds(elements.map(elementBounds));
}

export function intersects(a: Bounds, b: Bounds): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

/** True when `inner` lies completely within `outer`. */
export function containsBounds(outer: Bounds, inner: Bounds): boolean {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.w <= outer.x + outer.w &&
    inner.y + inner.h <= outer.y + outer.h
  );
}

/** True when any part of a segment lies in the box (Liang–Barsky clipping). */
export function segmentTouchesBounds(a: Point, b: Point, box: Bounds): boolean {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  let enter = 0;
  let leave = 1;
  const edges: Array<[number, number]> = [
    [-dx, a.x - box.x],
    [dx, box.x + box.w - a.x],
    [-dy, a.y - box.y],
    [dy, box.y + box.h - a.y],
  ];
  for (const [step, room] of edges) {
    if (step === 0) {
      if (room < 0) return false;
      continue;
    }
    const at = room / step;
    if (step < 0) enter = Math.max(enter, at);
    else leave = Math.min(leave, at);
    if (enter > leave) return false;
  }
  return true;
}

export function containsPoint(b: Bounds, p: Point): boolean {
  return p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h;
}

export function distanceToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq;
  t = clamp(t, 0, 1);
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

export function distanceToPolyline(p: Point, pts: Point[]): number {
  if (pts.length === 0) return Infinity;
  if (pts.length === 1) return Math.hypot(p.x - pts[0]!.x, p.y - pts[0]!.y);
  let min = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    min = Math.min(min, distanceToSegment(p, pts[i]!, pts[i + 1]!));
  }
  return min;
}

export const STAR_POINTS = 5;
export const STAR_INNER_RATIO = 0.42;
export const MIN_POLYGON_SIDES = 3;
export const MAX_POLYGON_SIDES = 16;

export function polygonSides(el: { sides?: number }): number {
  const sides = el.sides ?? 5;
  return Math.round(clamp(sides, MIN_POLYGON_SIDES, MAX_POLYGON_SIDES));
}

export function starVertices(el: { x: number; y: number; w: number; h: number }): Point[] {
  const rx = el.w / 2;
  const ry = el.h / 2;
  const cx = el.x + rx;
  const cy = el.y + ry;
  const out: Point[] = [];
  for (let i = 0; i < STAR_POINTS * 2; i++) {
    const radius = i % 2 === 0 ? 1 : STAR_INNER_RATIO;
    const angle = -Math.PI / 2 + (i * Math.PI) / STAR_POINTS;
    out.push({ x: cx + Math.cos(angle) * rx * radius, y: cy + Math.sin(angle) * ry * radius });
  }
  return out;
}

/** Regular n-gon fitted to the element box, first vertex at the top. */
export function polygonVertices(el: {
  x: number;
  y: number;
  w: number;
  h: number;
  sides?: number;
}): Point[] {
  const sides = polygonSides(el);
  const angles: number[] = [];
  for (let i = 0; i < sides; i++) angles.push(-Math.PI / 2 + (i * Math.PI * 2) / sides);
  // A polygon whose vertices sit at these angles only reaches cos/sin of them, so
  // scale the radii by the extremes to make the shape fill the element box exactly.
  const maxCos = Math.max(...angles.map((a) => Math.abs(Math.cos(a))), 1e-6);
  const maxSin = Math.max(...angles.map((a) => Math.abs(Math.sin(a))), 1e-6);
  const rx = el.w / 2 / maxCos;
  const ry = el.h / 2 / maxSin;
  const cx = el.x + el.w / 2;
  const cy = el.y + el.h / 2;
  return angles.map((angle) => ({ x: cx + Math.cos(angle) * rx, y: cy + Math.sin(angle) * ry }));
}

export function pointInPolygon(p: Point, polygon: Point[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i]!;
    const b = polygon[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y || 1e-9) + a.x) {
      inside = !inside;
    }
  }
  return inside;
}

export function pointInShape(el: ShapeElement | TextElement | FormulaElement, p: Point): boolean {
  const center = elementCenter(el);
  const local = rotatePoint(p, center, -el.angle);
  const nx = (local.x - el.x) / Math.max(el.w, 0.001);
  const ny = (local.y - el.y) / Math.max(el.h, 0.001);
  if (nx < 0 || nx > 1 || ny < 0 || ny > 1) return false;
  if (el.type === 'ellipse') {
    const cx = nx * 2 - 1;
    const cy = ny * 2 - 1;
    return cx * cx + cy * cy <= 1;
  }
  if (el.type === 'diamond') {
    return Math.abs(nx * 2 - 1) + Math.abs(ny * 2 - 1) <= 1;
  }
  if (el.type === 'star') {
    return pointInPolygon(local, starVertices(el));
  }
  if (el.type === 'polygon') {
    return pointInPolygon(local, polygonVertices(el));
  }
  if (el.type === 'pyramid') {
    // Outer triangle: width grows linearly from the apex to the base.
    return Math.abs(nx * 2 - 1) <= ny;
  }
  return true;
}

/** Distance from a point to a shape's outline, used to hit unfilled shapes by their border. */
export function distanceToShapeOutline(el: ShapeElement, p: Point): number {
  const local = rotatePoint(p, elementCenter(el), -el.angle);
  if (el.type === 'star') {
    const poly = starVertices(el);
    return distanceToPolyline(local, [...poly, poly[0]!]);
  }
  if (el.type === 'polygon') {
    const poly = polygonVertices(el);
    return distanceToPolyline(local, [...poly, poly[0]!]);
  }
  if (el.type === 'pyramid') {
    return distanceToPolyline(local, [
      { x: el.x + el.w / 2, y: el.y },
      { x: el.x + el.w, y: el.y + el.h },
      { x: el.x, y: el.y + el.h },
      { x: el.x + el.w / 2, y: el.y },
    ]);
  }
  if (el.type === 'ellipse') {
    const rx = Math.max(el.w / 2, 0.001);
    const ry = Math.max(el.h / 2, 0.001);
    const cx = el.x + el.w / 2;
    const cy = el.y + el.h / 2;
    const ux = (local.x - cx) / rx;
    const uy = (local.y - cy) / ry;
    // Distance to an ellipse has no closed form; scale the radial error by the mean radius.
    return Math.abs(Math.hypot(ux, uy) - 1) * Math.min(rx, ry);
  }
  if (el.type === 'diamond') {
    return distanceToPolyline(local, [
      { x: el.x + el.w / 2, y: el.y },
      { x: el.x + el.w, y: el.y + el.h / 2 },
      { x: el.x + el.w / 2, y: el.y + el.h },
      { x: el.x, y: el.y + el.h / 2 },
      { x: el.x + el.w / 2, y: el.y },
    ]);
  }
  return distanceToPolyline(local, [
    { x: el.x, y: el.y },
    { x: el.x + el.w, y: el.y },
    { x: el.x + el.w, y: el.y + el.h },
    { x: el.x, y: el.y + el.h },
    { x: el.x, y: el.y },
  ]);
}

/**
 * How far a point is from an element, in world units. `0` means the point is on or
 * inside it, so a nearer stroke wins over a topmost one that only just misses.
 * Returns Infinity when the element is locked.
 */
export function hitDistance(el: Element, p: Point): number {
  if (el.locked || el.hidden) return Infinity;
  if (isLinear(el)) {
    return distanceToPolyline(p, linearPoints(el)) - el.style.strokeWidth / 2;
  }
  if (el.type === 'freehand') {
    return distanceToPolyline(p, freehandPoints(el)) - el.style.strokeWidth / 2;
  }
  if (el.type === 'text' || el.type === 'image' || el.type === 'formula') {
    const local = rotatePoint(p, elementCenter(el), -el.angle);
    const inside = containsPoint({ x: el.x - 4, y: el.y - 4, w: el.w + 8, h: el.h + 8 }, local);
    if (inside) return 0;
    const b = { x: el.x, y: el.y, w: el.w, h: el.h };
    const closest = {
      x: clamp(local.x, b.x, b.x + b.w),
      y: clamp(local.y, b.y, b.y + b.h),
    };
    return Math.hypot(local.x - closest.x, local.y - closest.y);
  }
  return pointInShape(el, p) ? 0 : distanceToShapeOutline(el, p) - el.style.strokeWidth / 2;
}

export function hitTest(
  elements: Record<string, Element>,
  order: string[],
  p: Point,
  tolerance = 6,
): Element | null {
  // Prefer the nearest element, so a pen tap between two close strokes grabs the one
  // it actually touched. Equal distances fall back to the topmost element.
  let best: Element | null = null;
  let bestDistance = Infinity;
  for (let i = order.length - 1; i >= 0; i--) {
    const el = elements[order[i]!];
    if (!el) continue;
    const d = hitDistance(el, p);
    if (d <= tolerance && d < bestDistance) {
      best = el;
      bestDistance = d;
    }
  }
  return best;
}

/** The ink of an element as points in board space, and whether it encloses an area. */
function elementOutline(el: Element): { points: Point[]; closed: boolean } {
  if (isLinear(el)) return { points: linearPoints(el), closed: false };
  if (el.type === 'freehand') return { points: freehandPoints(el), closed: false };
  const cx = el.x + el.w / 2;
  const cy = el.y + el.h / 2;
  let points: Point[];
  if (el.type === 'ellipse') {
    points = Array.from({ length: 40 }, (_, i) => {
      const angle = (i / 40) * Math.PI * 2;
      return { x: cx + (Math.cos(angle) * el.w) / 2, y: cy + (Math.sin(angle) * el.h) / 2 };
    });
  } else if (el.type === 'diamond') {
    points = [
      { x: cx, y: el.y },
      { x: el.x + el.w, y: cy },
      { x: cx, y: el.y + el.h },
      { x: el.x, y: cy },
    ];
  } else if (el.type === 'star') {
    points = starVertices(el);
  } else if (el.type === 'polygon') {
    points = polygonVertices(el);
  } else if (el.type === 'pyramid') {
    points = [
      { x: cx, y: el.y },
      { x: el.x + el.w, y: el.y + el.h },
      { x: el.x, y: el.y + el.h },
    ];
  } else {
    points = [
      { x: el.x, y: el.y },
      { x: el.x + el.w, y: el.y },
      { x: el.x + el.w, y: el.y + el.h },
      { x: el.x, y: el.y + el.h },
    ];
  }
  const center = { x: cx, y: cy };
  return { points: points.map((p) => rotatePoint(p, center, el.angle)), closed: true };
}

/** True when the drawn line or area of an element reaches into the box, not just its frame. */
export function inkTouchesBounds(el: Element, box: Bounds): boolean {
  const pad = el.style.strokeWidth / 2;
  const area = { x: box.x - pad, y: box.y - pad, w: box.w + pad * 2, h: box.h + pad * 2 };
  const { points, closed } = elementOutline(el);
  if (points.length === 0) return false;
  if (points.length === 1) return containsPoint(area, points[0]!);
  for (let i = 1; i < points.length; i += 1) {
    if (segmentTouchesBounds(points[i - 1]!, points[i]!, area)) return true;
  }
  if (!closed) return false;
  if (segmentTouchesBounds(points[points.length - 1]!, points[0]!, area)) return true;
  return pointInPolygon({ x: box.x, y: box.y }, points);
}

/**
 * What a selection box picks up. Elements that fit completely inside win on their own, so
 * a box drawn around two strokes does not drag along neighbours it only clips. When nothing
 * fits inside, the box picks whatever its area really touches.
 */
export function elementsInBox(
  elements: Record<string, Element>,
  order: string[],
  box: Bounds,
): string[] {
  const inside: string[] = [];
  const touched: string[] = [];
  for (const id of order) {
    const el = elements[id];
    if (!el || el.hidden || el.locked) continue;
    if (containsBounds(box, elementBounds(el))) inside.push(id);
    else if (inside.length === 0 && inkTouchesBounds(el, box)) touched.push(id);
  }
  return inside.length > 0 ? inside : touched;
}

export type Handle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

export const HANDLES: Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

export function handlePoint(b: Bounds, h: Handle): Point {
  const midX = b.x + b.w / 2;
  const midY = b.y + b.h / 2;
  switch (h) {
    case 'nw':
      return { x: b.x, y: b.y };
    case 'n':
      return { x: midX, y: b.y };
    case 'ne':
      return { x: b.x + b.w, y: b.y };
    case 'e':
      return { x: b.x + b.w, y: midY };
    case 'se':
      return { x: b.x + b.w, y: b.y + b.h };
    case 's':
      return { x: midX, y: b.y + b.h };
    case 'sw':
      return { x: b.x, y: b.y + b.h };
    case 'w':
      return { x: b.x, y: midY };
  }
}

export interface ResizeResult {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function resizeRect(
  start: Bounds,
  handle: Handle,
  pointer: Point,
  keepAspect: boolean,
  minSize = 8,
): ResizeResult {
  let left = start.x;
  let top = start.y;
  let right = start.x + start.w;
  let bottom = start.y + start.h;

  if (handle.includes('w')) left = Math.min(pointer.x, right - minSize);
  if (handle.includes('e')) right = Math.max(pointer.x, left + minSize);
  if (handle.includes('n')) top = Math.min(pointer.y, bottom - minSize);
  if (handle.includes('s')) bottom = Math.max(pointer.y, top + minSize);

  let w = right - left;
  let h = bottom - top;

  if (
    keepAspect &&
    start.w > 0 &&
    start.h > 0 &&
    (handle === 'nw' || handle === 'ne' || handle === 'se' || handle === 'sw')
  ) {
    const ratio = start.w / start.h;
    if (w / h > ratio) {
      w = h * ratio;
    } else {
      h = w / ratio;
    }
    if (handle.includes('w')) left = right - w;
    if (handle.includes('n')) top = bottom - h;
  }

  return { x: left, y: top, w, h };
}

export function sideAnchorPoint(
  b: Bounds,
  side: 'top' | 'right' | 'bottom' | 'left',
  gap = 0,
): Point {
  switch (side) {
    case 'top':
      return { x: b.x + b.w / 2, y: b.y - gap };
    case 'right':
      return { x: b.x + b.w + gap, y: b.y + b.h / 2 };
    case 'bottom':
      return { x: b.x + b.w / 2, y: b.y + b.h + gap };
    case 'left':
      return { x: b.x - gap, y: b.y + b.h / 2 };
  }
}

export interface ShapeEdgeHit {
  point: Point;
  side: 'top' | 'right' | 'bottom' | 'left';
}

/**
 * Where a line from `from` into the shape exits (or enters) its outline.
 * Supports rectangle, ellipse and diamond via normalized quadratic solve.
 */
export function rayToShapeEdge(
  el: ShapeElement | TextElement | FormulaElement,
  from: Point,
): ShapeEdgeHit {
  const b = { x: el.x, y: el.y, w: Math.max(el.w, 0.001), h: Math.max(el.h, 0.001) };
  const c = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
  const dx = from.x - c.x;
  const dy = from.y - c.y;

  if (dx === 0 && dy === 0) {
    return { point: sideAnchorPoint(b, 'right'), side: 'right' };
  }

  const nx = dx / (b.w / 2);
  const ny = dy / (b.h / 2);
  let t = 1;
  if (el.type === 'ellipse') {
    t = 1 / Math.hypot(nx, ny);
  } else if (el.type === 'diamond') {
    t = 1 / (Math.abs(nx) + Math.abs(ny));
  } else {
    t = Math.min(
      Math.abs(dx) < 1e-6 ? Infinity : 1 / Math.abs(nx),
      Math.abs(dy) < 1e-6 ? Infinity : 1 / Math.abs(ny),
    );
    if (!Number.isFinite(t)) t = 1;
  }

  const px = c.x + dx * t;
  const py = c.y + dy * t;

  const distances: Array<['top' | 'right' | 'bottom' | 'left', number]> = [
    ['top', Math.abs(py - b.y)],
    ['bottom', Math.abs(py - (b.y + b.h))],
    ['left', Math.abs(px - b.x)],
    ['right', Math.abs(px - (b.x + b.w))],
  ];
  distances.sort((a, z) => a[1] - z[1]);

  return { point: { x: px, y: py }, side: distances[0]![0] };
}

export function viewportForBounds(
  b: Bounds | null,
  width: number,
  height: number,
  padding = 80,
  maxZoom = 1.4,
): Viewport {
  if (!b || width <= 0 || height <= 0) return { x: width / 2, y: height / 2, zoom: 1 };
  const availW = Math.max(50, width - padding * 2);
  const availH = Math.max(50, height - padding * 2);
  const zoom = clamp(Math.min(availW / Math.max(b.w, 1), availH / Math.max(b.h, 1)), 0.1, maxZoom);
  return {
    x: width / 2 - (b.x + b.w / 2) * zoom,
    y: height / 2 - (b.y + b.h / 2) * zoom,
    zoom,
  };
}

export function zoomLabel(zoom: number): string {
  return `${Math.round(zoom * 100)}%`;
}
