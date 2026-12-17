import { distanceToPolyline } from './geometry';
import type { Bounds, Point } from './types';

export type RecognizedKind =
  | 'rectangle'
  | 'ellipse'
  | 'diamond'
  | 'star'
  | 'polygon'
  | 'line'
  | 'arrow';

export interface RecognizedShape {
  kind: RecognizedKind;
  bounds: Bounds;
  start: Point;
  end: Point;
  confidence: number;
  /** Vertex count when `kind` is `polygon`. */
  sides?: number;
}

const MIN_POINTS = 6;
const MIN_SIZE = 24;

export const RECOGNIZE_DEFAULTS = {
  minPathLength: 60,
  closeRatio: 0.34,
  maxShapeError: 0.17,
  maxLineDeviation: 0.05,
} as const;

function pathLength(points: Point[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += Math.hypot(points[i]!.x - points[i - 1]!.x, points[i]!.y - points[i - 1]!.y);
  }
  return total;
}

function boundsOf(points: Point[]): Bounds {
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
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}


function samplePoints(points: Point[], target = 48): Point[] {
  if (points.length <= target) return points;
  const step = (points.length - 1) / (target - 1);
  const out: Point[] = [];
  for (let i = 0; i < target; i++) {
    out.push(points[Math.round(i * step)]!);
  }
  return out;
}

function rectangleError(u: number, v: number): number {
  const dx = 1 - Math.abs(u);
  const dy = 1 - Math.abs(v);
  return Math.min(dx, dy);
}

function ellipseError(u: number, v: number): number {
  return Math.abs(Math.hypot(u, v) - 1);
}

function diamondError(u: number, v: number): number {
  return Math.abs(Math.abs(u) + Math.abs(v) - 1);
}

function shapeError(points: Point[], bounds: Bounds, fn: (u: number, v: number) => number): number {
  const halfW = Math.max(bounds.w / 2, 1);
  const halfH = Math.max(bounds.h / 2, 1);
  const cx = bounds.x + halfW;
  const cy = bounds.y + halfH;
  const sampled = samplePoints(points, 40);
  let total = 0;
  for (const p of sampled) {
    total += fn((p.x - cx) / halfW, (p.y - cy) / halfH);
  }
  return total / Math.max(sampled.length, 1);
}

function simplify(points: Point[], epsilon: number): Point[] {
  if (points.length <= 2) return points;
  const first = points[0]!;
  const last = points[points.length - 1]!;
  let maxDist = 0;
  let index = 0;
  const dx = last.x - first.x;
  const dy = last.y - first.y;
  const len = Math.hypot(dx, dy) || 1;
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i]!;
    const dist = Math.abs(dy * p.x - dx * p.y + last.x * first.y - last.y * first.x) / len;
    if (dist > maxDist) {
      maxDist = dist;
      index = i;
    }
  }
  if (maxDist <= epsilon) return [first, last];
  const left = simplify(points.slice(0, index + 1), epsilon);
  const right = simplify(points.slice(index), epsilon);
  return [...left.slice(0, -1), ...right];
}

function perpendicularDeviation(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  return Math.abs(dy * p.x - dx * p.y + b.x * a.y - b.y * a.x) / len;
}

function maxDeviation(points: Point[], a: Point, b: Point): number {
  let max = 0;
  for (const p of points) max = Math.max(max, perpendicularDeviation(p, a, b));
  return max;
}

function pointAtFraction(points: Point[], fraction: number): Point {
  const total = pathLength(points);
  const target = total * fraction;
  let travelled = 0;
  for (let i = 1; i < points.length; i++) {
    const step = Math.hypot(points[i]!.x - points[i - 1]!.x, points[i]!.y - points[i - 1]!.y);
    if (travelled + step >= target) return points[i]!;
    travelled += step;
  }
  return points[points.length - 1]!;
}

/**
 * Counts the corners of a closed stroke from an angular radius profile: for each
 * direction around the centre, the farthest point is kept. A triangle, pentagon or
 * hexagon then shows one tall lobe per vertex, which sampling along the path misses.
 */
function cornerCount(points: Point[], bounds: Bounds): number {
  const cx = bounds.x + bounds.w / 2;
  const cy = bounds.y + bounds.h / 2;
  const bins = 96;
  const profile = new Array<number>(bins).fill(0);
  for (const p of points) {
    const angle = Math.atan2(p.y - cy, p.x - cx);
    const index = Math.floor(((angle + Math.PI) / (Math.PI * 2)) * bins) % bins;
    profile[index] = Math.max(profile[index]!, Math.hypot(p.x - cx, p.y - cy));
  }
  for (let i = 0; i < bins; i++) {
    if (profile[i]! > 0) continue;
    let before = i;
    let after = i;
    while (profile[(before + bins) % bins] === 0) before--;
    while (profile[after % bins] === 0) after++;
    const a = profile[(before + bins) % bins]!;
    const b = profile[after % bins]!;
    profile[i] = (a + b) / 2;
  }
  const smooth = profile.map((_, i) => {
    const a = profile[(i - 1 + bins) % bins]!;
    const b = profile[i]!;
    const c = profile[(i + 1) % bins]!;
    return (a + b * 2 + c) / 4;
  });
  const max = Math.max(...smooth);
  const min = Math.min(...smooth);
  const threshold = min + (max - min) * 0.35;
  const gap = Math.max(2, Math.round(bins / 24));
  let peaks = 0;
  let lastPeak = -gap;
  for (let i = 0; i < bins; i++) {
    const curr = smooth[i]!;
    if (curr <= threshold) continue;
    let isPeak = true;
    for (let d = 1; d <= gap; d++) {
      if (
        smooth[(i - d + bins) % bins]! > curr ||
        smooth[(i + d) % bins]! > curr
      ) {
        isPeak = false;
        break;
      }
    }
    if (isPeak && i - lastPeak >= gap) {
      peaks++;
      lastPeak = i;
    }
  }
  return peaks;
}
/**
 * Evenly spaced points along the stroke. Pointer events cluster wherever the hand
 * moved slowly, so anything that averages or fits should use this instead of the
 * raw stream.
 */
function arcSamples(points: Point[], count: number): Point[] {
  const first = points[0];
  if (!first) return [];
  const total = pathLength(points);
  if (total <= 0 || points.length < 2) return Array.from({ length: count }, () => first);
  const step = total / count;
  const out: Point[] = [];
  let target = 0;
  let travelled = 0;
  for (let i = 1; i < points.length && out.length < count; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    const seg = Math.hypot(b.x - a.x, b.y - a.y);
    while (out.length < count && seg > 0 && travelled + seg >= target) {
      const t = Math.min(1, Math.max(0, (target - travelled) / seg));
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      target += step;
    }
    travelled += seg;
  }
  const last = points[points.length - 1]!;
  while (out.length < count) out.push(last);
  return out;
}

function centroidOf(points: Point[]): Point {
  const samples = arcSamples(points, 96);
  let x = 0;
  let y = 0;
  for (const p of samples) {
    x += p.x;
    y += p.y;
  }
  return { x: x / Math.max(samples.length, 1), y: y / Math.max(samples.length, 1) };
}

function strokeRadius(points: Point[], center: Point): number {
  let max = 0;
  for (const p of points) max = Math.max(max, Math.hypot(p.x - center.x, p.y - center.y));
  return max;
}

/** Vertices of a regular n-gon on a circle, first vertex up, rotated freely. */
function regularAt(center: Point, radius: number, sides: number, rotation: number): Point[] {
  const out: Point[] = [];
  for (let i = 0; i < sides; i++) {
    const angle = -Math.PI / 2 + rotation + (i * Math.PI * 2) / sides;
    out.push({ x: center.x + Math.cos(angle) * radius, y: center.y + Math.sin(angle) * radius });
  }
  return out;
}

function starAt(center: Point, radius: number, rotation: number): Point[] {
  const out: Point[] = [];
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? radius : radius * 0.42;
    const angle = -Math.PI / 2 + rotation + (i * Math.PI) / 5;
    out.push({ x: center.x + Math.cos(angle) * r, y: center.y + Math.sin(angle) * r });
  }
  return out;
}

/**
 * Symmetric distance between the ink and an ideal outline, both ways. The reverse
 * direction is required because a many-sided outline hugs any convex stroke, so a
 * one-way distance would always prefer the highest vertex count.
 */
function shapeFitError(points: Point[], verts: Point[], scale: number): number {
  const ring = [...verts, verts[0]!];
  const stroke = arcSamples(points, 80);
  const closedStroke = [...stroke, stroke[0]!];
  let drawnToIdeal = 0;
  for (const p of stroke) drawnToIdeal += distanceToPolyline(p, ring) / scale;
  let idealToDrawn = 0;
  for (const v of verts) idealToDrawn += distanceToPolyline(v, closedStroke) / scale;
  return (drawnToIdeal / Math.max(stroke.length, 1) + idealToDrawn / Math.max(verts.length, 1)) / 2;
}

function bestFit(
  points: Point[],
  make: (rotation: number) => Point[],
  scale: number,
  turn: number,
): number {
  let best = Infinity;
  for (let i = 0; i < 12; i++) {
    best = Math.min(best, shapeFitError(points, make((i / 12) * turn), scale));
  }
  return best;
}
export function recognizeStroke(points: Point[]): RecognizedShape | null {
  if (points.length < MIN_POINTS) return null;
  const bounds = boundsOf(points);
  if (bounds.w < MIN_SIZE && bounds.h < MIN_SIZE) return null;

  const length = pathLength(points);
  if (length < RECOGNIZE_DEFAULTS.minPathLength) return null;

  const start = points[0]!;
  const end = points[points.length - 1]!;
  const diag = Math.hypot(bounds.w, bounds.h) || 1;
  const closure = Math.hypot(end.x - start.x, end.y - start.y);
  const closed = closure <= diag * RECOGNIZE_DEFAULTS.closeRatio && length >= diag * 1.6;

  if (closed) {
    const corners = cornerCount(points, bounds);
    const center = centroidOf(points);
    const radius = Math.max(strokeRadius(points, center), 1);
    const candidates: Array<{ kind: RecognizedKind; error: number; weight: number; sides?: number }> = [
      { kind: 'rectangle', error: shapeError(points, bounds, rectangleError), weight: 0.94 },
      { kind: 'ellipse', error: shapeError(points, bounds, ellipseError), weight: 1 },
      { kind: 'diamond', error: shapeError(points, bounds, diamondError), weight: 0.98 },
    ];
    let best = candidates[0]!;
    for (const candidate of candidates) {
      if (candidate.error * candidate.weight < best.error * best.weight) best = candidate;
    }
    const baseBest = best;
    if (corners >= 5) {
      const error = bestFit(points, (rotation) => starAt(center, radius, rotation), radius, (Math.PI * 2) / 5);
      if (error < baseBest.error * baseBest.weight) {
        candidates.push({ kind: 'star', error, weight: 0.95 });
      }
    }
    // Triangles, pentagons, hexagons and so on. Every count from three to eight is
    // fitted and the best outline wins; a circle cannot win because a polygon fits
    // it only marginally better, which the guard below rejects.
    for (const sides of [3, 5, 6, 7, 8]) {
      const error = bestFit(
        points,
        (rotation) => regularAt(center, radius, sides, rotation),
        radius,
        (Math.PI * 2) / sides,
      );
      if (error >= baseBest.error * baseBest.weight) continue;
      candidates.push({ kind: 'polygon', error, weight: 0.95, sides });
    }
    for (const candidate of candidates) {
      if (candidate.error * candidate.weight < best.error * best.weight) best = candidate;
    }
    if (best.error > RECOGNIZE_DEFAULTS.maxShapeError) return null;
    const confidence = Math.max(0, Math.min(1, 1 - best.error / RECOGNIZE_DEFAULTS.maxShapeError));
    // Centre-fitted shapes get a box around their own outline, so the snap renders
    // exactly where the ink was rather than around a lopsided bounding box.
    let outBounds = bounds;
    if (best.kind === 'polygon') {
      outBounds = boundsOf(regularAt(center, radius, best.sides!, 0));
    } else if (best.kind === 'star') {
      outBounds = boundsOf(starAt(center, radius, 0));
    }
    return { kind: best.kind, bounds: outBounds, start, end, confidence, sides: best.sides };
  }

  const chord = Math.hypot(end.x - start.x, end.y - start.y);
  if (chord < MIN_SIZE) return null;

  const wholeDeviation = maxDeviation(samplePoints(points, 40), start, end);
  if (wholeDeviation <= chord * RECOGNIZE_DEFAULTS.maxLineDeviation) {
    return { kind: 'line', bounds, start, end, confidence: 0.92 };
  }

  const splitFraction = 0.62;
  const trunkEnd = pointAtFraction(points, splitFraction);
  const trunkLength = Math.hypot(trunkEnd.x - start.x, trunkEnd.y - start.y);
  if (trunkLength < chord * 0.45) return null;

  const trunk = points.filter((p) => {
    const along =
      ((p.x - start.x) * (trunkEnd.x - start.x) + (p.y - start.y) * (trunkEnd.y - start.y)) /
      Math.max(1, trunkLength ** 2);
    return along <= 1;
  });
  const trunkStraight = maxDeviation(trunk, start, trunkEnd) <= trunkLength * 0.07;
  if (!trunkStraight) return null;

  const tail = points.filter((p) => {
    const along =
      ((p.x - start.x) * (trunkEnd.x - start.x) + (p.y - start.y) * (trunkEnd.y - start.y)) /
      Math.max(1, trunkLength ** 2);
    return along > 1;
  });
  if (tail.length < 3) return null;

  const tailLength = pathLength([trunkEnd, ...tail]);
  if (tailLength < chord * 0.05) return null;

  const tailSocket = simplify(tail, Math.max(2, chord * 0.035));
  let sharpTurn = false;
  for (let i = 1; i < tailSocket.length - 1; i++) {
    const a = tailSocket[i - 1]!;
    const b = tailSocket[i]!;
    const c = tailSocket[i + 1]!;
    const inAngle = Math.atan2(b.y - a.y, b.x - a.x);
    const outAngle = Math.atan2(c.y - b.y, c.x - b.x);
    let turn = Math.abs(outAngle - inAngle);
    if (turn > Math.PI) turn = Math.PI * 2 - turn;
    if (turn > 1.05) {
      sharpTurn = true;
      break;
    }
  }

  const tailDeviation = maxDeviation(tail, start, trunkEnd);
  const endOffset = perpendicularDeviation(end, start, trunkEnd);
  const vHead = tailDeviation > chord * 0.09 && endOffset < chord * 0.07;

  if (sharpTurn || vHead) {
    return { kind: 'arrow', bounds, start, end, confidence: 0.85 };
  }

  return null;
}
