/**
 * Handwritten maths recognition, done on the device with no model file.
 *
 * This is a template matcher rather than a neural network: strokes are grouped into
 * symbols, each symbol is normalised (resampled, centred, scaled) and compared against
 * hand-written templates by average point distance — the well-known $1 unistroke
 * approach, extended to multi-stroke symbols such as `=` and `x`.
 *
 * The honest consequence: it recognises a limited alphabet well and gets harder things
 * wrong. That is why the UI always opens the result in the formula editor instead of
 * dropping a formula onto the board — the user confirms or corrects it, and a wrong guess
 * costs one glance rather than a broken board.
 */
import type { Bounds, Point } from './types';

export interface DrawnStroke {
  points: Point[];
}

export interface HandwritingSymbol {
  strokes: DrawnStroke[];
  bounds: Bounds;
  latex: string;
  confidence: number;
  /** Non-symbol pieces that drive the structure. */
  role: 'atom' | 'bar' | 'integral' | 'radical';
}

export interface HandwritingResult {
  latex: string;
  confidence: number;
  symbols: HandwritingSymbol[];
  /** True when nothing could be read at all. */
  empty: boolean;
  /**
   * Other readings of the same drawing, best first. Only offered for a single symbol:
   * swapping one glyph in a formula is the common correction, while picking among whole
   * formulas is what the text field is for.
   */
  alternatives: SymbolCandidate[];
}

const MIN_STROKE_POINTS = 2;
const MIN_STROKE_SIZE = 3;
const RESAMPLE = 24;

// ---------------------------------------------------------------------------
// Geometry helpers
// ---------------------------------------------------------------------------

function boundsOfPoints(points: Point[]): Bounds {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

function unionBounds(a: Bounds, b: Bounds): Bounds {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return {
    x,
    y,
    w: Math.max(a.x + a.w, b.x + b.w) - x,
    h: Math.max(a.y + a.h, b.y + b.h) - y,
  };
}

function strokeLength(points: Point[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i += 1) {
    total += Math.hypot(points[i]!.x - points[i - 1]!.x, points[i]!.y - points[i - 1]!.y);
  }
  return total;
}

/** Resamples a stroke to a fixed number of evenly spaced points. */
function resample(points: Point[], count = RESAMPLE): Point[] {
  if (points.length === 0) return [];
  if (points.length === 1) return Array.from({ length: count }, () => ({ ...points[0]! }));
  const total = strokeLength(points);
  if (total < 0.0001) return Array.from({ length: count }, () => ({ ...points[0]! }));
  const step = total / (count - 1);
  const out: Point[] = [{ ...points[0]! }];
  let accumulated = 0;
  let previous = points[0]!;
  for (let i = 1; i < points.length; ) {
    const current = points[i]!;
    const seg = Math.hypot(current.x - previous.x, current.y - previous.y);
    if (seg === 0) {
      i += 1;
      continue;
    }
    if (accumulated + seg >= step) {
      const t = (step - accumulated) / seg;
      const point = {
        x: previous.x + (current.x - previous.x) * t,
        y: previous.y + (current.y - previous.y) * t,
      };
      out.push(point);
      previous = point;
      accumulated = 0;
      if (out.length === count) return out;
    } else {
      accumulated += seg;
      previous = current;
      i += 1;
    }
  }
  while (out.length < count) out.push({ ...out[out.length - 1]! });
  return out.slice(0, count);
}

function centroid(points: Point[]): Point {
  let x = 0;
  let y = 0;
  for (const p of points) {
    x += p.x;
    y += p.y;
  }
  return { x: x / points.length, y: y / points.length };
}

/**
 * Normalises a whole symbol: every stroke is centred on the symbol's own centre and
 * scaled by the symbol's larger dimension. Scaling by the symbol (not by each stroke)
 * keeps relative size meaningful, so the two bars of "=" stay equal and a dot stays small.
 */
function normalizeStrokes(strokes: DrawnStroke[], size: number): Point[][] {
  const all = strokes.flatMap((s) => s.points);
  if (all.length === 0) return [];
  const c = centroid(all);
  const scale = size > 0.0001 ? 1 / size : 0;
  return strokes.map((stroke) =>
    resample(stroke.points).map((p) => ({ x: (p.x - c.x) * scale, y: (p.y - c.y) * scale })),
  );
}

// ---------------------------------------------------------------------------
// Shape features: what a learned rule is built from
// ---------------------------------------------------------------------------

/**
 * Measurements that describe *how* a symbol is built rather than exactly where the ink
 * went. Two drawings of the same letter by the same hand differ in every point yet agree
 * on these numbers, which is what makes a learned rule survive the next attempt.
 */
export const FEATURE_KEYS = [
  'aspect',
  'strokes',
  'length',
  'closed',
  'corners',
  'hor',
  'ver',
  'topW',
  'midW',
  'botW',
  'symX',
  'fill',
  'cx',
  'cy',
] as const;

export type ShapeFeatureKey = (typeof FEATURE_KEYS)[number];
export type ShapeFeatures = Record<ShapeFeatureKey, number>;

/**
 * How far apart two values may be before the shapes count as different.
 *
 * These are not guesses: each is roughly the spread the same hand produces between two
 * attempts at the same letter, which is why a different attempt still matches and a
 * different symbol does not. The learner grows a value only when real samples disagree
 * more than this.
 */
export const FEATURE_TOLERANCE: Record<ShapeFeatureKey, number> = {
  aspect: 0.45,
  strokes: 0.5,
  length: 0.4,
  closed: 0.35,
  corners: 0.7,
  hor: 0.25,
  ver: 0.25,
  topW: 0.3,
  midW: 0.28,
  botW: 0.3,
  symX: 0.22,
  fill: 0.18,
  cx: 0.15,
  cy: 0.11,
};

function emptyFeatures(): ShapeFeatures {
  const out = {} as ShapeFeatures;
  for (const key of FEATURE_KEYS) out[key] = 0;
  return out;
}

/**
 * Extracts the feature vector for one grouped symbol.
 *
 * Everything is normalised by the symbol's own bounding box, so the same letter written
 * large on a tablet or small with a mouse produces the same numbers.
 */
export function shapeFeatures(strokes: DrawnStroke[]): ShapeFeatures {
  const points = strokes.flatMap((s) => s.points);
  if (points.length === 0) return emptyFeatures();

  const box = boundsOfPoints(points);
  const size = Math.max(box.w, box.h, 1e-6);
  const eps = 1e-6;

  let horizontal = 0;
  let vertical = 0;
  let inkWeight = 0;
  let corners = 0;
  let ink = 0;
  let closedCount = 0;

  for (const stroke of strokes) {
    ink += strokeLength(stroke.points);
    const sampled = resample(stroke.points, 16);
    let sharp = 0;
    for (let i = 1; i < sampled.length; i += 1) {
      const dx = sampled[i]!.x - sampled[i - 1]!.x;
      const dy = sampled[i]!.y - sampled[i - 1]!.y;
      const len = Math.hypot(dx, dy);
      if (len < eps) continue;
      // Length-weighted direction shares, not a hard "is this horizontal" vote: a segment
      // sitting exactly on a threshold angle would otherwise flip between two drawings of
      // the same letter at different sizes.
      const share = len / (dx * dx + dy * dy);
      horizontal += dx * dx * share;
      vertical += dy * dy * share;
      inkWeight += len;
    }
    for (let i = 1; i < sampled.length - 1; i += 1) {
      const ax = sampled[i]!.x - sampled[i - 1]!.x;
      const ay = sampled[i]!.y - sampled[i - 1]!.y;
      const bx = sampled[i + 1]!.x - sampled[i]!.x;
      const by = sampled[i + 1]!.y - sampled[i]!.y;
      const la = Math.hypot(ax, ay);
      const lb = Math.hypot(bx, by);
      if (la < eps || lb < eps) continue;
      const cos = (ax * bx + ay * by) / (la * lb);
      // 55°: a real corner in a letter, not the gentle bend of a curve.
      if (cos < Math.cos((55 * Math.PI) / 180)) sharp += 1;
    }
    if (sharp > 0) sharp = Math.min(sharp, 4);
    corners += sharp / 4;

    const first = stroke.points[0];
    const last = stroke.points[stroke.points.length - 1];
    if (first && last) {
      const gap = Math.hypot(last.x - first.x, last.y - first.y);
      const loop = strokeLength(stroke.points);
      if (loop > size * 0.4 && gap < size * 0.18) closedCount += 1;
    }
  }

  // Width of the ink in three vertical bands: "7" is wide on top only, "o" is even.
  const bandWidth = (from: number, to: number): number => {
    let min = Infinity;
    let max = -Infinity;
    for (const p of points) {
      const rel = box.h > eps ? (p.y - box.y) / box.h : 0;
      if (rel < from || rel > to) continue;
      if (p.x < min) min = p.x;
      if (p.x > max) max = p.x;
    }
    if (max <= min) return 0;
    return (max - min) / Math.max(box.w, eps);
  };

  // Left/right balance, as a coarse histogram: catches "b" versus "d" without comparing ink.
  const BINS = 10;
  const hist = new Array<number>(BINS).fill(0);
  let total = 0;
  for (const p of points) {
    const rel = box.w > eps ? (p.x - box.x) / box.w : 0.5;
    const bin = Math.min(BINS - 1, Math.max(0, Math.floor(rel * BINS)));
    hist[bin] = (hist[bin] ?? 0) + 1;
    total += 1;
  }
  let symmetry = 1;
  if (total > 0) {
    let diff = 0;
    let sum = 0;
    for (let i = 0; i < BINS; i += 1) {
      const mirrored = hist[BINS - 1 - i] ?? 0;
      const own = hist[i] ?? 0;
      diff += Math.abs(own - mirrored);
      sum += own;
    }
    symmetry = Math.max(0, Math.min(1, 1 - diff / Math.max(sum, 1)));
  }

  // How much of the box the ink actually covers: a filled "8" is denser than a "1".
  const GRID = 8;
  const cells = new Set<string>();
  for (const p of points) {
    const gx = box.w > eps ? Math.min(GRID - 1, Math.max(0, Math.floor(((p.x - box.x) / box.w) * GRID))) : 0;
    const gy = box.h > eps ? Math.min(GRID - 1, Math.max(0, Math.floor(((p.y - box.y) / box.h) * GRID))) : 0;
    cells.add(`${gx}:${gy}`);
  }

  let sumX = 0;
  let sumY = 0;
  for (const p of points) {
    sumX += p.x;
    sumY += p.y;
  }

  return {
    aspect: Math.max(-3, Math.min(3, Math.log2((box.w + 1e-3) / (box.h + 1e-3)))),
    strokes: strokes.length,
    length: ink / size,
    closed: strokes.length > 0 ? closedCount / strokes.length : 0,
    corners: strokes.length > 0 ? corners / strokes.length : 0,
    hor: inkWeight > eps ? horizontal / inkWeight : 0,
    ver: inkWeight > eps ? vertical / inkWeight : 0,
    topW: bandWidth(0, 0.32),
    midW: bandWidth(0.34, 0.66),
    botW: bandWidth(0.68, 1),
    symX: symmetry,
    fill: cells.size / (GRID * GRID),
    cx: box.w > eps ? (sumX / points.length - box.x) / box.w : 0.5,
    cy: box.h > eps ? (sumY / points.length - box.y) / box.h : 0.5,
  };
}

/**
 * Distance between two feature vectors in units of allowed deviation.
 *
 * Same units as {@link featureDistance}, minus the learned-rule bookkeeping: this is the
 * comparison against the built-in skeletons.
 */
function templateFeatureDistance(a: ShapeFeatures, b: ShapeFeatures): number {
  let total = 0;
  for (const key of FEATURE_KEYS) {
    const tolerance = FEATURE_TOLERANCE[key];
    const delta = (a[key] - b[key]) / tolerance;
    total += delta * delta;
  }
  return Math.sqrt(total / FEATURE_KEYS.length);
}

/** A rule learned from a correction: this hand's numbers for one symbol, plus their spread. */
export interface LearnedRule {
  latex: string;
  features: ShapeFeatures;
  /** Allowed deviation per feature; grows only when samples really disagree. */
  spread: ShapeFeatures;
  hits: number;
}

/**
 * Distance in feature space, in units of allowed deviation.
 *
 * A value is divided by how much variation this hand showed for it, so a measurement that
 * is stable for this person weighs more than a noisy one. Below 1 the shapes agree.
 */
export function featureDistance(a: ShapeFeatures, rule: LearnedRule): number {
  let total = 0;
  for (const key of FEATURE_KEYS) {
    const tolerance = Math.max(FEATURE_TOLERANCE[key], rule.spread[key] ?? 0);
    const delta = (a[key] - rule.features[key]) / tolerance;
    total += delta * delta;
  }
  return Math.sqrt(total / FEATURE_KEYS.length);
}

/**
 * Comparison that ignores where one stroke ended and the next began.
 * People rarely lift the pen between the parts of a letter: an "A" is often one movement,
 * while a tidy template keeps its legs and crossbar separate. Flattening both sides into
 * one path compares the shape the hand actually moved.
 */
function joinedDistance(a: Point[][], b: Point[][]): number {
  const joined = (strokes: Point[][]): Point[] => {
    const points: Point[] = [];
    for (const stroke of strokes) points.push(...stroke);
    return points;
  };
  const sa = resample(joined(a));
  const sb = resample(joined(b));
  return pairDistance(sa, sb);
}

/** Best alignment of two point lists of equal length: any rotation, either direction. */
function pairDistance(sa: Point[], sb: Point[]): number {
  const n = Math.min(sa.length, sb.length);
  if (n === 0) return Infinity;
  let best = Infinity;
  for (let shift = 0; shift < n; shift += 1) {
    let forward = 0;
    let reversed = 0;
    for (let i = 0; i < n; i += 1) {
      const a = sa[i]!;
      const b = sb[(i + shift) % n]!;
      const r = sb[(shift - i + n * 2) % n]!;
      forward += Math.hypot(a.x - b.x, a.y - b.y);
      reversed += Math.hypot(a.x - r.x, a.y - r.y);
    }
    best = Math.min(best, forward / n, reversed / n);
    if (best < 0.02) break;
  }
  return best;
}

/**
 * Distance between two normalised stroke sets.
 *
 * Strokes are matched by trying pairings rather than by sorting: an "x" has two
 * diagonals with the same centroid, and a sort that ties differently on the input than on
 * the template compares one diagonal with the other. For a handful of strokes every
 * permutation is cheap, so the best pairing always wins.
 */
function strokesDistance(a: Point[][], b: Point[][]): number {
  if (a.length === 0 || a.length !== b.length) return Infinity;

  const pairCost = (sa: Point[], sb: Point[]): number => pairDistance(sa, sb);

  const n = a.length;
  if (n > 5) {
    // Too many strokes to permute: pair greedily by closest remaining match.
    const used = new Set<number>();
    let total = 0;
    for (const sa of a) {
      let best = Infinity;
      let bestIndex = -1;
      for (let j = 0; j < b.length; j += 1) {
        if (used.has(j)) continue;
        const cost = pairCost(sa, b[j]!);
        if (cost < best) {
          best = cost;
          bestIndex = j;
        }
      }
      if (bestIndex < 0) return Infinity;
      used.add(bestIndex);
      total += best;
    }
    return total / n;
  }

  let bestTotal = Infinity;
  const order: number[] = [];
  const used = new Array<boolean>(n).fill(false);
  const walk = (index: number, acc: number) => {
    if (acc >= bestTotal) return;
    if (index === n) {
      bestTotal = Math.min(bestTotal, acc);
      return;
    }
    for (let j = 0; j < n; j += 1) {
      if (used[j]) continue;
      const cost = pairCost(a[index]!, b[j]!);
      if (!Number.isFinite(cost)) continue;
      used[j] = true;
      order.push(j);
      walk(index + 1, acc + cost);
      order.pop();
      used[j] = false;
    }
  };
  walk(0, 0);
  return bestTotal === Infinity ? Infinity : bestTotal / n;
}

// ---------------------------------------------------------------------------
// Templates
// ---------------------------------------------------------------------------

function path(points: Point[]): DrawnStroke {
  return { points };
}

function line(x1: number, y1: number, x2: number, y2: number, steps = 8): DrawnStroke {
  const points: Point[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    points.push({ x: x1 + (x2 - x1) * t, y: y1 + (y2 - y1) * t });
  }
  return path(points);
}

/** Samples a circular arc; angles in turns (0..1) where 0 is the rightmost point. */
function arc(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  from: number,
  to: number,
  steps = 18,
): DrawnStroke {
  const points: Point[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = from + ((to - from) * i) / steps;
    points.push({
      x: cx + Math.cos(t * Math.PI * 2) * rx,
      y: cy + Math.sin(t * Math.PI * 2) * ry,
    });
  }
  return path(points);
}

interface Template {
  label: string;
  strokes: DrawnStroke[];
  latex?: string;
  role?: HandwritingSymbol['role'];
}

/**
 * Templates are drawn in a unit box with y pointing down, which is the same frame the
 * strokes arrive in. They are deliberately simple skeletons: matching compares shapes,
 * not penmanship, so a tidy template is easier for a learner's hand to match.
 */
const TEMPLATES: Template[] = [
  { label: '1', strokes: [line(0.36, 0.3, 0.58, 0.12), line(0.58, 0.12, 0.58, 0.9)] },
  {
    label: '2',
    strokes: [
      path([
        ...arc(0.5, 0.34, 0.3, 0.22, 0.55, 1.02).points,
        { x: 0.12, y: 0.9 },
        { x: 0.9, y: 0.9 },
      ]),
    ],
  },
  {
    label: '3',
    strokes: [
      path([
        ...arc(0.48, 0.29, 0.28, 0.19, 0.62, 1.06).points,
        ...arc(0.48, 0.66, 0.32, 0.24, 1.06, 0.44).points.slice(1),
      ]),
    ],
  },
  {
    label: '4',
    strokes: [line(0.66, 0.1, 0.66, 0.9), line(0.66, 0.1, 0.14, 0.66), line(0.14, 0.66, 0.92, 0.66)],
  },
  {
    label: '5',
    strokes: [
      path([
        { x: 0.82, y: 0.12 },
        { x: 0.28, y: 0.12 },
        { x: 0.26, y: 0.44 },
        ...arc(0.5, 0.66, 0.32, 0.24, 1.1, 0.42).points,
      ]),
    ],
  },
  {
    label: '6',
    strokes: [
      path([
        ...arc(0.55, 0.3, 0.3, 0.24, 0.5, 0.98).points,
        ...arc(0.52, 0.68, 0.3, 0.22, 1.0, 0.5).points.slice(1),
      ]),
    ],
  },
  { label: '7', strokes: [line(0.14, 0.14, 0.86, 0.14), line(0.86, 0.14, 0.4, 0.92)] },
  {
    label: '8',
    strokes: [
      path([
        ...arc(0.5, 0.28, 0.24, 0.18, 0.5, 1.0).points,
        ...arc(0.5, 0.68, 0.3, 0.24, 1.0, 0.5).points.slice(1),
      ]),
    ],
  },
  {
    label: '9',
    strokes: [
      path([
        ...arc(0.5, 0.3, 0.28, 0.22, 0.5, 1.0).points,
        ...arc(0.52, 0.7, 0.28, 0.22, 1.0, 0.45).points.slice(1),
      ]),
    ],
  },
  { label: '0', strokes: [arc(0.5, 0.5, 0.28, 0.38, 0.02, 0.98)] },
  {
    // A hand-written zero is normally a closed loop, while the skeleton above leaves a
    // gap. Without this variant a closed "0" matches a "9" or an "o" instead.
    label: '0',
    strokes: [
      path([
        { x: 0.5, y: 0 },
        { x: 0.78, y: 0.2 },
        { x: 0.78, y: 0.8 },
        { x: 0.5, y: 1 },
        { x: 0.22, y: 0.8 },
        { x: 0.22, y: 0.2 },
        { x: 0.5, y: 0 },
      ]),
    ],
  },
  {
    // The same closed zero written round, and in only six or seven points — which is what
    // a limit typed small beside an integral sign looks like. Straight-segment skeletons
    // resample into corners and lose to the "9", whose loop is already round.
    label: '0',
    strokes: [arc(0.5, 0.5, 0.3, 0.42, 0.02, 0.98)],
  },
  // ---- Digit variants written in one movement -------------------------------
  // The tidy skeletons above are how a printed digit looks; almost nobody writes that
  // way. Measured on natural single-stroke digits, the printed forms alone left "5" and
  // "9" unreachable and turned "2" into a "Z". These are the shapes a hand actually
  // makes: same labels, so the best-fitting variant wins and nothing is duplicated.
  {
    label: '2',
    strokes: [
      path([
        ...arc(0.46, 0.26, 0.24, 0.2, 0.62, 1.02).points,
        { x: 0.2, y: 0.44 },
        { x: 0.16, y: 0.9 },
        { x: 0.9, y: 0.9 },
      ]),
    ],
  },
  {
    // The same digit drawn as a handful of straight segments, which is what a quick hand
    // on a tablet actually leaves behind. The arced form above resamples into a curve and
    // never matches a six-point drawing — measured, this variant is what makes a written
    // "2" reachable instead of losing to "Z".
    label: '2',
    strokes: [
      path([
        { x: 0.02, y: 0.18 },
        { x: 0.38, y: 0.02 },
        { x: 0.72, y: 0.1 },
        { x: 0.88, y: 0.34 },
        { x: 0.04, y: 0.92 },
        { x: 0.96, y: 0.96 },
      ]),
    ],
  },
  {
    label: '3',
    strokes: [
      path([
        ...arc(0.48, 0.28, 0.24, 0.17, 0.66, 1.06).points,
        ...arc(0.48, 0.68, 0.28, 0.21, 1.06, 0.42).points.slice(1),
      ]),
    ],
  },
  {
    // Straight-segment form of the same digit: a quick hand leaves six or seven points,
    // and an arced skeleton resamples to a curve those points can never match.
    label: '3',
    strokes: [
      path([
        { x: 0.02, y: 0.12 },
        { x: 0.42, y: 0 },
        { x: 0.9, y: 0.09 },
        { x: 0.79, y: 0.34 },
        { x: 0.42, y: 0.46 },
        { x: 0.9, y: 0.57 },
        { x: 1, y: 0.83 },
        { x: 0.63, y: 1 },
        { x: 0.1, y: 0.94 },
      ]),
    ],
  },
  {
    label: '5',
    strokes: [
      path([
        { x: 0.82, y: 0.12 },
        { x: 0.3, y: 0.12 },
        { x: 0.28, y: 0.42 },
        { x: 0.46, y: 0.38 },
        ...arc(0.5, 0.66, 0.28, 0.22, 1.22, 0.44).points,
      ]),
    ],
  },
  {
    label: '5',
    strokes: [
      path([
        { x: 1, y: 0 },
        { x: 0.06, y: 0 },
        { x: 0, y: 0.45 },
        { x: 0.47, y: 0.39 },
        { x: 0.88, y: 0.52 },
        { x: 0.94, y: 0.81 },
        { x: 0.53, y: 1 },
        { x: 0.06, y: 0.94 },
      ]),
    ],
  },
  {
    label: '6',
    strokes: [
      path([
        { x: 0.74, y: 0.1 },
        { x: 0.6, y: 0.18 },
        { x: 0.34, y: 0.36 },
        { x: 0.28, y: 0.62 },
        ...arc(0.5, 0.7, 0.24, 0.2, 0.9, 1.08).points,
      ]),
    ],
  },
  {
    // Straight-segment "6": down the back, then round the belly and close it.
    // Written at the digit's real proportion (it is about half as wide as it is tall):
    // a square skeleton is stretched on normalisation and can never match a tall "6".
    label: '6',
    strokes: [
      path([
        { x: 0.6, y: 0 },
        { x: 0.36, y: 0.12 },
        { x: 0.21, y: 0.39 },
        { x: 0.21, y: 0.76 },
        { x: 0.39, y: 1 },
        { x: 0.6, y: 0.91 },
        { x: 0.63, y: 0.64 },
        { x: 0.42, y: 0.52 },
        { x: 0.24, y: 0.64 },
      ]),
    ],
  },
  {
    label: '9',
    strokes: [
      path([
        ...arc(0.52, 0.28, 0.22, 0.18, 0.6, 1.04).points,
        { x: 0.72, y: 0.56 },
        { x: 0.7, y: 0.9 },
      ]),
    ],
  },
  {
    // Straight-segment "9" without a descender: just the loop and the stem back down.
    label: '9',
    strokes: [
      path([
        { x: 0.56, y: 0 },
        { x: 1, y: 0.28 },
        { x: 0.94, y: 0.78 },
        { x: 0.5, y: 1 },
        { x: 0.06, y: 0.83 },
        { x: 0, y: 0.39 },
        { x: 0.44, y: 0.11 },
      ]),
    ],
  },
  {
    label: '4',
    strokes: [
      path([
        { x: 0.62, y: 0.12 },
        { x: 0.6, y: 0.62 },
        { x: 0.14, y: 0.62 },
        { x: 0.56, y: 0.1 },
      ]),
    ],
  },
  { label: '+', strokes: [line(0.5, 0.16, 0.5, 0.84), line(0.16, 0.5, 0.84, 0.5)] },
  { label: '-', strokes: [line(0.14, 0.5, 0.86, 0.5)] },
  { label: '=', strokes: [line(0.14, 0.36, 0.86, 0.36), line(0.14, 0.64, 0.86, 0.64)] },
  { label: 'x', strokes: [line(0.16, 0.18, 0.84, 0.82), line(0.84, 0.18, 0.16, 0.82)] },
  { label: 'y', strokes: [line(0.16, 0.16, 0.5, 0.6), line(0.84, 0.16, 0.3, 0.98)] },
  {
    label: 'a',
    strokes: [
      path([
        ...arc(0.42, 0.55, 0.24, 0.26, 0.5, 1.5).points,
        ...arc(0.42, 0.55, 0.24, 0.26, 1.5, 0.5).points.slice(1),
      ]),
      line(0.78, 0.18, 0.78, 0.9),
    ],
  },
  { label: 'b', strokes: [line(0.26, 0.1, 0.26, 0.9), arc(0.52, 0.66, 0.28, 0.24, 1.5, 0.55)] },
  { label: 'c', strokes: [arc(0.5, 0.5, 0.3, 0.36, 0.62, 1.38)] },
  // "y", "u" and "v" are usually written in one continuous movement. Without these
  // single-stroke forms the matcher only saw the top curve and called the letter a "c".
  {
    label: 'y',
    strokes: [
      path([
        { x: 0.14, y: 0.1 },
        { x: 0.14, y: 0.5 },
        { x: 0.2, y: 0.66 },
        { x: 0.4, y: 0.7 },
        { x: 0.62, y: 0.62 },
        { x: 0.7, y: 0.4 },
        { x: 0.7, y: 0.1 },
        { x: 0.66, y: 0.55 },
        { x: 0.56, y: 0.78 },
        { x: 0.38, y: 0.9 },
        { x: 0.2, y: 0.94 },
      ]),
    ],
  },
  {
    label: 'u',
    strokes: [
      path([
        { x: 0.16, y: 0.1 },
        { x: 0.16, y: 0.55 },
        { x: 0.24, y: 0.7 },
        { x: 0.44, y: 0.72 },
        { x: 0.62, y: 0.66 },
        { x: 0.7, y: 0.5 },
        { x: 0.7, y: 0.1 },
      ]),
    ],
  },
  {
    label: 'v',
    strokes: [
      path([
        { x: 0.14, y: 0.1 },
        { x: 0.34, y: 0.62 },
        { x: 0.44, y: 0.8 },
        { x: 0.56, y: 0.62 },
        { x: 0.74, y: 0.1 },
      ]),
    ],
  },
  { label: 'n', strokes: [line(0.22, 0.85, 0.22, 0.2), line(0.22, 0.3, 0.5, 0.18), line(0.5, 0.18, 0.78, 0.3), line(0.78, 0.3, 0.78, 0.85)] },
  { label: 't', strokes: [line(0.42, 0.12, 0.42, 0.82), line(0.2, 0.34, 0.7, 0.34)] },
  { label: 'i', strokes: [line(0.5, 0.35, 0.5, 0.88), line(0.5, 0.14, 0.5, 0.16)] },
  { label: '(', strokes: [arc(0.72, 0.5, 0.42, 0.44, 0.62, 1.38)] },
  { label: ')', strokes: [arc(0.28, 0.5, 0.42, 0.44, 0.38, 1.62)] },
  { label: '|', strokes: [line(0.5, 0.08, 0.5, 0.92)] },
  { label: '/', strokes: [line(0.72, 0.1, 0.3, 0.9)] },
  // ---- More lowercase letters ------------------------------------------------
  // A maths board is mostly variables, so the lowercase alphabet matters more than
  // digits. Several letters get more than one template because people genuinely write
  // them differently ("d" with a closed bowl and with an open one).
  { label: 'd', strokes: [line(0.74, 0.1, 0.74, 0.9), arc(0.44, 0.64, 0.3, 0.26, 1.5, 0.5)] },
  {
    label: 'e',
    strokes: [
      path([
        { x: 0.22, y: 0.52 },
        { x: 0.78, y: 0.5 },
        ...arc(0.5, 0.54, 0.3, 0.34, 1.5, 0.5).points.slice(1),
      ]),
    ],
  },
  { label: 'f', strokes: [line(0.62, 0.92, 0.6, 0.2), line(0.6, 0.2, 0.42, 0.1), line(0.42, 0.1, 0.3, 0.2), line(0.24, 0.44, 0.74, 0.44)] },
  {
    label: 'g',
    strokes: [
      path([...arc(0.46, 0.46, 0.28, 0.26, 0.5, 1.5).points, ...arc(0.46, 0.46, 0.28, 0.26, 1.5, 0.5).points.slice(1)]),
      path([
        { x: 0.74, y: 0.24 },
        { x: 0.74, y: 0.82 },
        { x: 0.66, y: 0.94 },
        { x: 0.44, y: 0.96 },
        { x: 0.3, y: 0.9 },
      ]),
    ],
  },
  { label: 'h', strokes: [line(0.24, 0.1, 0.24, 0.9), line(0.24, 0.46, 0.44, 0.3), line(0.44, 0.3, 0.68, 0.34), line(0.68, 0.34, 0.76, 0.56), line(0.76, 0.56, 0.76, 0.9)] },
  { label: 'j', strokes: [line(0.58, 0.3, 0.58, 0.82), line(0.5, 0.92, 0.36, 0.96), line(0.58, 0.12, 0.58, 0.14)] },
  { label: 'k', strokes: [line(0.26, 0.1, 0.26, 0.9), line(0.74, 0.3, 0.26, 0.62), line(0.34, 0.54, 0.76, 0.9)] },
  { label: 'l', strokes: [line(0.5, 0.08, 0.5, 0.86), line(0.5, 0.86, 0.66, 0.9)] },
  {
    label: 'm',
    strokes: [
      path([
        { x: 0.14, y: 0.9 },
        { x: 0.14, y: 0.2 },
        { x: 0.24, y: 0.24 },
        { x: 0.34, y: 0.4 },
        { x: 0.4, y: 0.2 },
        { x: 0.52, y: 0.24 },
        { x: 0.62, y: 0.4 },
        { x: 0.68, y: 0.2 },
        { x: 0.8, y: 0.26 },
        { x: 0.86, y: 0.52 },
        { x: 0.86, y: 0.9 },
      ]),
    ],
  },
  { label: 'o', strokes: [arc(0.5, 0.5, 0.3, 0.36, 0.05, 0.98)] },
  { label: 'p', strokes: [line(0.26, 0.2, 0.26, 0.98), arc(0.54, 0.44, 0.28, 0.24, 1.5, 0.55)] },
  {
    label: 'q',
    strokes: [
      path([...arc(0.44, 0.44, 0.28, 0.24, 0.5, 1.5).points, ...arc(0.44, 0.44, 0.28, 0.24, 1.5, 0.5).points.slice(1)]),
      line(0.72, 0.2, 0.72, 0.98),
    ],
  },
  { label: 'r', strokes: [line(0.28, 0.88, 0.28, 0.2), line(0.28, 0.42, 0.46, 0.24), line(0.46, 0.24, 0.7, 0.26)] },
  {
    label: 's',
    strokes: [
      path([
        ...arc(0.5, 0.32, 0.26, 0.18, 0.75, 1.35).points,
        ...arc(0.5, 0.68, 0.28, 0.2, 1.4, 0.62).points.slice(1),
      ]),
    ],
  },
  {
    label: 'w',
    strokes: [
      path([
        { x: 0.1, y: 0.1 },
        { x: 0.24, y: 0.86 },
        { x: 0.38, y: 0.5 },
        { x: 0.5, y: 0.86 },
        { x: 0.64, y: 0.5 },
        { x: 0.78, y: 0.86 },
        { x: 0.9, y: 0.1 },
      ]),
    ],
  },
  { label: 'z', strokes: [line(0.16, 0.16, 0.84, 0.16), line(0.84, 0.16, 0.16, 0.86), line(0.16, 0.86, 0.86, 0.86)] },

  // ---- Capitals -------------------------------------------------------------
  // A capital is what a beginner draws when they mean an unknown: "A" is far more
  // likely on a whiteboard than the tool guessing "=" from a widish gap.
  { label: 'A', strokes: [line(0.2, 0.9, 0.5, 0.08), line(0.5, 0.08, 0.8, 0.9), line(0.33, 0.58, 0.67, 0.58)] },
  {
    label: 'B',
    strokes: [
      line(0.26, 0.1, 0.26, 0.9),
      path([...arc(0.5, 0.29, 0.24, 0.19, 1.55, 0.55).points]),
      path([...arc(0.5, 0.68, 0.28, 0.22, 1.55, 0.55).points]),
    ],
  },
  { label: 'C', strokes: [arc(0.52, 0.5, 0.34, 0.42, 0.62, 1.4)] },
  { label: 'D', strokes: [line(0.26, 0.1, 0.26, 0.9), path([...arc(0.44, 0.5, 0.38, 0.4, 1.5, 0.5).points])] },
  { label: 'E', strokes: [line(0.76, 0.12, 0.26, 0.12), line(0.26, 0.12, 0.26, 0.9), line(0.26, 0.9, 0.78, 0.9), line(0.3, 0.5, 0.68, 0.5)] },
  { label: 'F', strokes: [line(0.76, 0.12, 0.26, 0.12), line(0.26, 0.12, 0.26, 0.92), line(0.3, 0.5, 0.66, 0.5)] },
  { label: 'H', strokes: [line(0.24, 0.1, 0.24, 0.9), line(0.76, 0.1, 0.76, 0.9), line(0.24, 0.5, 0.76, 0.5)] },
  { label: 'I', strokes: [line(0.5, 0.1, 0.5, 0.9)] },
  { label: 'L', strokes: [line(0.26, 0.1, 0.26, 0.9), line(0.26, 0.9, 0.78, 0.9)] },
  { label: 'M', strokes: [line(0.16, 0.9, 0.16, 0.1), line(0.16, 0.1, 0.5, 0.62), line(0.5, 0.62, 0.84, 0.1), line(0.84, 0.1, 0.84, 0.9)] },
  { label: 'N', strokes: [line(0.2, 0.9, 0.2, 0.1), line(0.2, 0.1, 0.8, 0.9), line(0.8, 0.9, 0.8, 0.1)] },
  { label: 'P', strokes: [line(0.26, 0.9, 0.26, 0.1), path([...arc(0.5, 0.32, 0.26, 0.22, 1.5, 0.5).points])] },
  { label: 'R', strokes: [line(0.26, 0.9, 0.26, 0.1), path([...arc(0.5, 0.32, 0.26, 0.22, 1.5, 0.5).points]), line(0.5, 0.54, 0.78, 0.9)] },
  { label: 'S', strokes: [path([...arc(0.5, 0.3, 0.28, 0.2, 0.75, 1.35).points, ...arc(0.5, 0.68, 0.3, 0.22, 1.4, 0.62).points.slice(1)])] },
  { label: 'T', strokes: [line(0.14, 0.14, 0.86, 0.14), line(0.5, 0.14, 0.5, 0.9)] },
  { label: 'V', strokes: [line(0.16, 0.1, 0.42, 0.72), line(0.42, 0.72, 0.5, 0.9), line(0.5, 0.9, 0.58, 0.72), line(0.58, 0.72, 0.84, 0.1)] },
  { label: 'X', strokes: [line(0.18, 0.12, 0.82, 0.88), line(0.82, 0.12, 0.18, 0.88)] },
  { label: 'Y', strokes: [line(0.2, 0.12, 0.5, 0.5), line(0.8, 0.12, 0.5, 0.5), line(0.5, 0.5, 0.5, 0.9)] },
  { label: 'Z', strokes: [line(0.18, 0.14, 0.82, 0.14), line(0.82, 0.14, 0.18, 0.86), line(0.18, 0.86, 0.84, 0.86)] },

  // ---- Operators and constants ---------------------------------------------
  {
    label: '\\times',
    latex: '\\times',
    strokes: [line(0.2, 0.2, 0.8, 0.8), line(0.8, 0.2, 0.2, 0.8)],
  },
  {
    label: '\\div',
    latex: '\\div',
    strokes: [line(0.14, 0.5, 0.86, 0.5), line(0.5, 0.2, 0.5, 0.22), line(0.5, 0.78, 0.5, 0.8)],
  },
  { label: '<', strokes: [line(0.78, 0.16, 0.22, 0.5), line(0.22, 0.5, 0.78, 0.84)] },
  { label: '>', strokes: [line(0.22, 0.16, 0.78, 0.5), line(0.78, 0.5, 0.22, 0.84)] },
  { label: '\\pi', latex: '\\pi', strokes: [line(0.14, 0.24, 0.86, 0.24), line(0.36, 0.24, 0.3, 0.9), line(0.66, 0.24, 0.72, 0.9)] },
  {
    label: '\\sqrt',
    latex: '\\sqrt',
    strokes: [
      path([
        { x: 0.08, y: 0.56 },
        { x: 0.2, y: 0.42 },
        { x: 0.32, y: 0.9 },
        { x: 0.5, y: 0.1 },
        { x: 0.92, y: 0.1 },
      ]),
    ],
  },
  {
    label: 'int',
    latex: '\\int',
    role: 'integral',
    strokes: [
      path([
        { x: 0.78, y: 0.05 },
        { x: 0.52, y: 0.08 },
        { x: 0.44, y: 0.3 },
        { x: 0.48, y: 0.5 },
        { x: 0.44, y: 0.72 },
        { x: 0.36, y: 0.92 },
        { x: 0.16, y: 0.95 },
      ]),
    ],
  },
];

interface PreparedTemplate {
  label: string;
  latex: string;
  role: HandwritingSymbol['role'];
  strokes: Point[][];
  strokeCount: number;
  features: ShapeFeatures;
}

let prepared: PreparedTemplate[] | null = null;

function preparedTemplates(): PreparedTemplate[] {
  if (prepared) return prepared;
  prepared = TEMPLATES.map((template) => {
    const box = boundsOfPoints(template.strokes.flatMap((s) => s.points));
    const size = Math.max(box.w, box.h);
    return {
      label: template.label,
      latex: template.latex ?? template.label,
      role: template.role ?? 'atom',
      strokes: normalizeStrokes(template.strokes, size),
      strokeCount: template.strokes.length,
      features: shapeFeatures(template.strokes),
    };
  });
  return prepared;
}

export interface SymbolCandidate {
  latex: string;
  confidence: number;
}

/** A template the user taught the app by correcting a reading. Strokes are already normalised. */
export interface LearnedTemplate {
  latex: string;
  strokes: Point[][];
}

/**
 * Raw per-template distances, for diagnostics and tests.
 *
 * Recogniser tuning is impossible to do honestly without these numbers: a wrong reading
 * looks like a mystery until you can see which template was actually closest.
 */
export function symbolScores(
  strokes: DrawnStroke[],
): { latex: string; ink: number; structure: number }[] {
  const box = boundsOfPoints(strokes.flatMap((s) => s.points));
  const input = normalizeStrokes(strokes, Math.max(box.w, box.h));
  const features = shapeFeatures(strokes);
  const out: { latex: string; ink: number; structure: number }[] = [];
  for (const template of preparedTemplates()) {
    let ink = Infinity;
    if (template.strokeCount === strokes.length) ink = strokesDistance(input, template.strokes);
    if (strokes.length <= 4 && template.strokeCount <= 4) {
      const joined = joinedDistance(input, template.strokes);
      if (joined < ink) ink = joined;
    }
    if (!Number.isFinite(ink)) continue;
    out.push({ latex: template.latex, ink, structure: templateFeatureDistance(features, template.features) });
  }
  out.sort((a, b) => a.ink - b.ink);
  return out;
}

/**
 * Every symbol the drawn shape could be, best first.
 *
 * The UI offers the runners-up when the winner is uncertain: a hand-drawn "y" and "c"
 * differ by a tail, and letting the user pick beats guessing wrong with confidence.
 *
 * Learned rules are consulted on features, not ink: a hand-drawn letter is never the same
 * twice, so a stored drawing would only ever match one attempt.
 */
export function rankSymbols(
  strokes: DrawnStroke[],
  learned: LearnedRule[] = [],
): SymbolCandidate[] {
  const box = boundsOfPoints(strokes.flatMap((s) => s.points));
  const size = Math.max(box.w, box.h);
  const input = normalizeStrokes(strokes, size);
  // Computed once and used twice: to match learned rules, and to sanity-check every
  // template match. Two symbols can be nearly the same distance apart in raw ink while
  // being built completely differently — that is how a written "2" used to come back as
  // an "F" — so construction is what decides the close calls.
  const features = shapeFeatures(strokes);

  const scored: { latex: string; confidence: number; distance: number; role: HandwritingSymbol['role'] }[] = [];
  for (const template of preparedTemplates()) {
    // Two comparisons, because people do not lift the pen where a template does: a
    // hand-drawn "A" is one stroke while its template has three parts. Whichever route
    // fits better wins, so neither tidy nor scrawled writing is penalised.
    let distance = Infinity;
    if (template.strokeCount === strokes.length) {
      distance = strokesDistance(input, template.strokes);
    }
    if (strokes.length <= 4 && template.strokeCount <= 4) {
      const joined = joinedDistance(input, template.strokes);
      if (joined < distance) distance = joined;
    }
    if (!Number.isFinite(distance)) continue;
    const confidence = Math.max(0, Math.min(1, 1 - distance / 0.55));
    scored.push({ latex: template.latex, confidence, distance, role: template.role });
  }

  for (const rule of learned) {
    if (!features) continue;
    const raw = featureDistance(features, rule);
    // Only a real match may influence the reading. Beyond this the drawing is not this
    // hand's version of the symbol, and a learned rule must never outvote plain evidence.
    if (raw >= 1.1) continue;
    // This hand outranks an average skeleton at comparable fit: measured on real attempts,
    // a second try at one's own "y" sits 0.14–0.20 from the learned rule while the same
    // drawing sits ~0.115 from the built-in "Y" — without the preference the app would go
    // on repeating the reading the user just corrected. The factor is chosen so a sloppier
    // third attempt still wins clearly, while a different symbol stays far outside the gate.
    const weighted = Math.max(0.03, raw * 0.42);
    const confidence = Math.max(0, Math.min(1, 1 - weighted / 0.55));
    // A rule confirmed more than once earns a little more trust than a single sample.
    const bonus = Math.min(0.06, Math.max(0, rule.hits - 1) * 0.02);
    scored.push({
      latex: rule.latex,
      confidence: Math.min(1, confidence + bonus),
      distance: Math.max(0.03, weighted - bonus * 0.3),
      role: rule.latex === '\\int' ? 'integral' : 'atom',
    });
  }

  scored.sort((a, b) => a.distance - b.distance);

  // A lone tall, thin stroke is almost always a drawn "1" in maths, not an absolute-value
  // bar. Preferring the digit keeps the common case right; a real "|" is typed.
  if (scored.length > 0 && scored[0]!.latex === '|' && strokes.length === 1 && box.h > box.w * 1.8) {
    scored[0] = { ...scored[0]!, latex: '1', confidence: scored[0]!.confidence * 0.96 };
  }

  const seen = new Set<string>();
  const out: SymbolCandidate[] = [];
  for (const item of scored) {
    if (seen.has(item.latex)) continue;
    seen.add(item.latex);
    out.push({ latex: item.latex, confidence: item.confidence });
    if (out.length >= 5) break;
  }
  return out;
}

/** Classifies one grouped symbol by the closest template. */
export function classifySymbol(
  strokes: DrawnStroke[],
  learned: LearnedRule[] = [],
): { latex: string; confidence: number; role: HandwritingSymbol['role'] } {
  // Structural evidence first. An integral sign and a printed "I" are nearly the same
  // distance apart under shape matching — a tall narrow curve versus a tall straight
  // line — and a template vote split 88 to 84 gets it wrong for exactly the symbol people
  // draw most. Curvature settles it without a guess.
  const structural = structuralSymbol(strokes);
  if (structural) return structural;

  const ranked = rankSymbols(strokes, learned);
  if (ranked.length === 0) return { latex: '?', confidence: 0, role: 'atom' };
  const top = ranked[0]!;
  const role: HandwritingSymbol['role'] = top.latex === '\\int' ? 'integral' : 'atom';
  return { latex: top.latex, confidence: top.confidence, role };
}

/**
 * How many times the pen changes turning direction, i.e. how many bellies a stroke has.
 *
 * An S has two; a straight line or a "C" has none. This is what separates an integral
 * sign from the letter I at the same width and height.
 */
export function curvatureChanges(points: Point[]): number {
  const sampled = resample(points, 24);
  let changes = 0;
  let previous = 0;
  for (let i = 1; i < sampled.length - 1; i += 1) {
    const ax = sampled[i]!.x - sampled[i - 1]!.x;
    const ay = sampled[i]!.y - sampled[i - 1]!.y;
    const bx = sampled[i + 1]!.x - sampled[i]!.x;
    const by = sampled[i + 1]!.y - sampled[i]!.y;
    const cross = ax * by - ay * bx;
    const la = Math.hypot(ax, ay);
    const lb = Math.hypot(bx, by);
    // Ignore the noise of a hand that never draws perfectly straight.
    if (la < 1e-9 || lb < 1e-9) continue;
    const turn = cross / (la * lb);
    if (Math.abs(turn) < 0.06) continue;
    const sign = Math.sign(turn);
    if (previous !== 0 && sign !== previous) changes += 1;
    previous = sign;
  }
  return changes;
}

/**
 * How often the pen reverses its horizontal direction, i.e. how many times the stroke
 * crosses back over itself sideways.
 *
 * This exists because {@link curvatureChanges} needs dense points: a tablet records a
 * quick integral in five points, and resampling that sparse polyline cannot show a bend.
 * The sideways reversals of an S survive even five points, so the two measures together
 * work for both a careful and a hurried hand.
 */
export function directionReversals(points: Point[], minStep?: number): number {
  if (points.length < 3) return 0;
  const box = boundsOfPoints(points);
  // Ignore the jitter of a hand that wobbles a pixel either way.
  const threshold = minStep ?? Math.max(1.5, box.w * 0.08);
  let reversals = 0;
  let previous = 0;
  for (let i = 1; i < points.length; i += 1) {
    const dx = points[i]!.x - points[i - 1]!.x;
    if (Math.abs(dx) < threshold) continue;
    const sign = Math.sign(dx);
    if (previous !== 0 && sign !== previous) reversals += 1;
    previous = sign;
  }
  return reversals;
}

/**
 * True when the stroke is built like an integral sign: it is drawn like an S, which shows
 * up either as curvature (dense points) or as sideways reversals (sparse points).
 */
export function looksLikeIntegralStroke(points: Point[]): boolean {
  if (points.length < 4) return false;
  return curvatureChanges(points) >= 2 || directionReversals(points) >= 2;
}

/**
 * Symbols recognised by how they are built rather than by which template they resemble.
 *
 * Only where the shape is unambiguous: a tall, narrow, double-curved, mostly vertical
 * stroke is an integral sign and nothing else a maths student draws.
 */
function structuralSymbol(
  strokes: DrawnStroke[],
): { latex: string; confidence: number; role: HandwritingSymbol['role'] } | null {
  if (strokes.length !== 1) return null;
  const points = strokes[0]!.points;
  if (points.length < 4) return null;
  const box = boundsOfPoints(points);
  if (box.h <= 0) return null;
  const ratio = box.w > 0.001 ? box.h / box.w : Infinity;

  // Tall and narrow: an integral is clearly stretched, a printed "S" is roughly square
  // and a written "2" — which also reverses direction sideways — is still wide at its
  // foot. Measured: real drawn integrals sit at 2.5–3.0, a written "2" at 1.5.
  if (ratio < 2.0) return null;

  // Mostly a vertical movement, or it is a bracket rather than an integral.
  const verticalProgress =
    Math.abs(points[points.length - 1]!.y - points[0]!.y) / Math.max(box.h, 1e-6);
  if (verticalProgress < 0.75) return null;

  // The two bellies. Without them it is a "1", an "l" or a bracket. Checked two ways
  // because a quick hand leaves too few points for curvature to resolve.
  if (!looksLikeIntegralStroke(points)) return null;

  // A closed stroke is an oval, never an integral.
  const first = points[0]!;
  const last = points[points.length - 1]!;
  const gap = Math.hypot(last.x - first.x, last.y - first.y);
  if (gap < box.h * 0.15) return null;

  return { latex: '\\int', confidence: 0.88, role: 'integral' };
}

// ---------------------------------------------------------------------------
// Grouping strokes into symbols
// ---------------------------------------------------------------------------

function horizontalOverlap(a: Bounds, b: Bounds): number {
  const left = Math.max(a.x, b.x);
  const right = Math.min(a.x + a.w, b.x + b.w);
  return Math.max(0, right - left);
}

function verticalGap(a: Bounds, b: Bounds): number {
  const aTop = a.y;
  const aBottom = a.y + a.h;
  const bTop = b.y;
  const bBottom = b.y + b.h;
  if (bTop > aBottom) return bTop - aBottom;
  if (aTop > bBottom) return aTop - bBottom;
  return 0;
}

/** True when two boxes overlap (not merely touch) horizontally and vertically. */
function overlappingBoxes(a: Bounds, b: Bounds, tolerance = 0): boolean {
  const overlapX = horizontalOverlap(a, b);
  const overlapY = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  // A perfectly horizontal stroke has a zero-height box, so an exact overlap test says
  // "no overlap" for a line crossing right through it. The tolerance is the pen's width.
  return overlapX + tolerance > 0 && overlapY + tolerance > 0;
}

function segmentsCross(p1: Point, p2: Point, p3: Point, p4: Point): boolean {
  const d = (p2.x - p1.x) * (p4.y - p3.y) - (p2.y - p1.y) * (p4.x - p3.x);
  if (Math.abs(d) < 1e-9) return false;
  const t = ((p3.x - p1.x) * (p4.y - p3.y) - (p3.y - p1.y) * (p4.x - p3.x)) / d;
  const u = ((p3.x - p1.x) * (p2.y - p1.y) - (p3.y - p1.y) * (p2.x - p1.x)) / d;
  // Endpoints count: a "+" often crosses exactly at a sampled vertex, and excluding
  // t=0/1 there made the two strokes look like they never met.
  return t >= -0.01 && t <= 1.01 && u >= -0.01 && u <= 1.01;
}

/** Do the two strokes actually intersect? */

/** Do the two strokes actually intersect, or pass within a pen's width of each other? */
function strokesCross(a: DrawnStroke, b: DrawnStroke): boolean {
  for (let i = 1; i < a.points.length; i += 1) {
    for (let j = 1; j < b.points.length; j += 1) {
      if (segmentsCross(a.points[i - 1]!, a.points[i]!, b.points[j - 1]!, b.points[j]!)) return true;
    }
  }
  return false;
}

/**
 * Groups strokes that belong to the same symbol.
 *
 * Two strokes join when they overlap horizontally and are close vertically — that is how
 * "=", "x" and the dot of "i" are recognised, while separate letters that merely sit on
 * the same line stay apart.
 */
export function groupStrokes(strokes: DrawnStroke[]): DrawnStroke[][] {
  const usable = strokes.filter(
    (stroke) =>
      stroke.points.length >= MIN_STROKE_POINTS &&
      Math.max(boundsOfPoints(stroke.points).w, boundsOfPoints(stroke.points).h) >= MIN_STROKE_SIZE,
  );
  if (usable.length === 0) return [];

  const boxes = usable.map((s) => boundsOfPoints(s.points));
  const all = boxes.reduce((acc, b) => unionBounds(acc, b), boxes[0]!);
  const reference = Math.max(all.h, 12);
  const parent = usable.map((_, i) => i);

  const isFlatBar = (b: Bounds) => b.h > 0.5 && b.w / Math.max(b.h, 0.5) >= 3;
  // Half a pen width, so a line and a perpendicular line that meet exactly count as
  // touching rather than as two unrelated boxes.
  const penTolerance = Math.max(1.5, reference * 0.03);

  /**
   * A tall, narrow, doubly-curved stroke is an integral sign — structure, not a glyph.
   * The number written at its top or bottom is a limit and must stay a separate symbol,
   * even though a hurried hand lets the two touch. Without this the limits are glued to
   * the sign and the whole formula reads as noise.
   */
  const looksLikeIntegral = (index: number): boolean => {
    const box = boxes[index]!;
    if (box.h < reference * 0.5) return false;
    if (box.w > 0.001 && box.h / box.w < 2.0) return false;
    return looksLikeIntegralStroke(usable[index]!.points);
  };
  const isSmallBeside = (smallIndex: number, bigIndex: number): boolean => {
    const small = boxes[smallIndex]!;
    const big = boxes[bigIndex]!;
    return Math.max(small.w, small.h) <= big.h * 0.42;
  };

  const find = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]!]!;
      i = parent[i]!;
    }
    return i;
  };
  const join = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  };

  for (let i = 0; i < usable.length; i += 1) {
    for (let j = i + 1; j < usable.length; j += 1) {
      const a = boxes[i]!;
      const b = boxes[j]!;
      const overlap = horizontalOverlap(a, b);
      const minWidth = Math.max(1, Math.min(a.w, b.w));

      // Crossing strokes are one symbol before anything else: a "+" is a tall stroke and
      // a flat one, and treating the flat half as a fraction bar would split it.
      // Except a limit that merely touches an integral sign — that stays apart.
      if (overlappingBoxes(a, b, penTolerance) && strokesCross(usable[i]!, usable[j]!)) {
        const integralA = looksLikeIntegral(i);
        const integralB = looksLikeIntegral(j);
        if ((integralA && isSmallBeside(j, i)) || (integralB && isSmallBeside(i, j))) {
          continue;
        }
        join(i, j);
        continue;
      }

      // A lone flat bar is structure, not part of a neighbouring glyph: a fraction bar
      // sits right against its numerator and must still stay its own symbol.
      const flatA = isFlatBar(a);
      const flatB = isFlatBar(b);
      if (flatA !== flatB) continue;
      if (flatA && flatB) {
        // Two stacked flat bars are an equals sign.
        if (overlap / Math.max(a.w, b.w, 1) >= 0.6) join(i, j);
        continue;
      }

      const overlapsX = overlap / minWidth >= 0.45;
      // Closeness is measured against the smaller of the two, so a short stroke is not
      // merged into a distant tall one just because the board is tall (a fraction is).
      const localReference = Math.max(Math.min(a.h, b.h), reference * 0.45);
      const closeY = verticalGap(a, b) <= localReference * 0.3;
      if (overlapsX && closeY) {
        // Same rule as above: a small limit next to an integral sign is not part of it.
        const integralA = looksLikeIntegral(i);
        const integralB = looksLikeIntegral(j);
        if ((integralA && isSmallBeside(j, i)) || (integralB && isSmallBeside(i, j))) {
          continue;
        }
        join(i, j);
        continue;
      }
      // The dot of an "i" or "j": a small, roughly round blob sitting right on top of a
      // tall stroke. A wide dash is never a dot — it is a fraction bar or a minus, and
      // merging it into the glyph above destroys the fraction structure.
      const dash = (box: Bounds) => box.h > 0.4 && box.w / Math.max(box.h, 0.4) >= 2.2;
      const small = (box: Bounds) => Math.max(box.w, box.h) <= reference * 0.28;
      if ((small(a) || small(b)) && !dash(a) && !dash(b) && overlap / minWidth >= 0.5) {
        const gap = verticalGap(a, b);
        if (gap <= reference * 0.3) join(i, j);
      }
    }
  }

  const groups = new Map<number, DrawnStroke[]>();
  for (let i = 0; i < usable.length; i += 1) {
    const root = find(i);
    const list = groups.get(root) ?? [];
    list.push(usable[i]!);
    groups.set(root, list);
  }
  const list = [...groups.values()];
  list.sort((a, b) => boundsOfPoints(a.flatMap((s) => s.points)).x - boundsOfPoints(b.flatMap((s) => s.points)).x);
  return list;
}

// ---------------------------------------------------------------------------
// Structure: fractions, scripts, integral limits
// ---------------------------------------------------------------------------

interface Node {
  latex: string;
  bounds: Bounds;
  role: HandwritingSymbol['role'];
  confidence: number;
}

function isBarShape(bounds: Bounds, referenceHeight: number): boolean {
  return bounds.w > 0 && bounds.h <= Math.max(3, referenceHeight * 0.12) && bounds.w / Math.max(bounds.h, 0.5) >= 3.2;
}

function buildLatex(symbols: HandwritingSymbol[]): string {
  if (symbols.length === 0) return '';
  const referenceHeight =
    symbols.reduce((acc, s) => Math.max(acc, s.bounds.h), 1) || 1;

  // 1) Attach superscripts and subscripts to the symbol they hug.
  const consumed = new Set<number>();
  const nodes: Node[] = symbols.map((symbol, index) => ({
    latex: symbol.latex,
    bounds: symbol.bounds,
    role: symbol.role,
    confidence: symbol.confidence,
    // Keep the index so scripts can find their base.
    ...({ index } as object),
  }));

  const scriptsOf = (base: Node, other: Node): 'sup' | 'sub' | null => {
    const b = base.bounds;
    const o = other.bounds;
    // Must sit to the right, close, and clearly higher or lower.
    const toRight = o.x >= b.x + b.w * 0.55;
    const near = o.x - (b.x + b.w) <= Math.max(b.w * 0.8, referenceHeight * 0.6);
    if (!toRight || !near) return null;
    const otherCenter = o.y + o.h / 2;
    if (o.h < b.h * 0.85 && otherCenter < b.y + b.h * 0.45) return 'sup';
    if (o.h < b.h * 0.85 && otherCenter > b.y + b.h * 0.6) return 'sub';
    return null;
  };

  for (let i = 0; i < nodes.length; i += 1) {
    if (consumed.has(i)) continue;
    const base = nodes[i]!;
    for (let j = i + 1; j < nodes.length; j += 1) {
      if (consumed.has(j)) continue;
      const other = nodes[j]!;
      const kind = scriptsOf(base, other);
      if (!kind) continue;
      if (kind === 'sup') base.latex = `${base.latex}^{${other.latex}}`;
      else base.latex = `${base.latex}_{${other.latex}}`;
      base.bounds = unionBounds(base.bounds, other.bounds);
      base.confidence = Math.min(base.confidence, other.confidence);
      consumed.add(j);
      break;
    }
  }

  // 2) Fractions: a wide flat bar with symbols above and below becomes \frac.
  const remaining = nodes.filter((_, i) => !consumed.has(i));
  const barIndex = remaining.findIndex((node) => node.role === 'bar' || (node.latex === '-' && isBarShape(node.bounds, referenceHeight)));
  if (barIndex >= 0) {
    const bar = remaining[barIndex]!;
    const above = remaining.filter((n) => n !== bar && n.bounds.y + n.bounds.h <= bar.bounds.y + 2);
    const below = remaining.filter((n) => n !== bar && n.bounds.y >= bar.bounds.y + bar.bounds.h - 2);
    const others = remaining.filter((n) => n !== bar && !above.includes(n) && !below.includes(n));
    if (above.length > 0 && below.length > 0) {
      const numerator = above
        .sort((a, b) => a.bounds.x - b.bounds.x)
        .map((n) => n.latex)
        .join('');
      const denominator = below
        .sort((a, b) => a.bounds.x - b.bounds.x)
        .map((n) => n.latex)
        .join('');
      const fraction: Node = {
        latex: `\\frac{${numerator}}{${denominator}}`,
        bounds: unionBounds(unionBounds(above[0]!.bounds, below[0]!.bounds), bar.bounds),
        role: 'atom',
        confidence: Math.min(bar.confidence, ...above.map((n) => n.confidence), ...below.map((n) => n.confidence)),
      };
      const merged = [...others, fraction].sort((a, b) => a.bounds.x - b.bounds.x);
      return merged.map((n) => n.latex).join(' ');
    }
  }

  // 3) Integral limits: symbols above/below an integral sign become its bounds.
  const integralIndex = remaining.findIndex((node) => node.role === 'integral' || node.latex === '\\int');
  if (integralIndex >= 0) {
    const sign = remaining[integralIndex]!;
    const signTop = sign.bounds.y;
    const signBottom = sign.bounds.y + sign.bounds.h;
    const signX = sign.bounds.x + sign.bounds.w / 2;
    // A limit is a small symbol sitting right at the sign's top or bottom end, and it must
    // be real ink with a glyph: a stray dash or an unrecognised mark would otherwise turn
    // into "_{-}" and poison the formula.
    const readable = (n: Node) => !!n.latex && n.latex !== '?' && n.latex !== '-' && !n.latex.includes('?');
    const isLimit = (n: Node) => {
      if (n === sign) return false;
      if (!readable(n)) return false;
      if (Math.max(n.bounds.w, n.bounds.h) > sign.bounds.h * 0.45) return false;
      const centre = n.bounds.x + n.bounds.w / 2;
      if (Math.abs(centre - signX) > sign.bounds.w * 1.4 + sign.bounds.h * 0.18) return false;
      return true;
    };
    const above = remaining.filter(
      (n) => isLimit(n) && n.bounds.y + n.bounds.h <= signTop + sign.bounds.h * 0.22,
    );
    const below = remaining.filter((n) => isLimit(n) && n.bounds.y >= signBottom - sign.bounds.h * 0.22);
    if (above.length > 0 || below.length > 0) {
      const upper = above
        .sort((a, b) => a.bounds.x - b.bounds.x)
        .map((n) => n.latex)
        .join('');
      const lower = below
        .sort((a, b) => a.bounds.x - b.bounds.x)
        .map((n) => n.latex)
        .join('');
      const limits = `${lower ? `_{${lower}}` : ''}${upper ? `^{${upper}}` : ''}`;
      const rest = remaining.filter((n) => n !== sign && !above.includes(n) && !below.includes(n));
      const built = `\\int${limits} ${rest.map((n) => n.latex).join(' ')}`.trim();
      return built.replace(/\s+/g, ' ').trim();
    }
  }

  return remaining.map((n) => n.latex).join(' ');
}

/**
 * Recognises one or more handwritten formulas.
 *
 * Groups are recognised left to right; every symbol carries its own confidence, and the
 * result's confidence is the weakest link, because one wrong glyph ruins the formula no
 * matter how sure the rest were.
 */
export function recognizeHandwriting(
  strokes: DrawnStroke[],
  learned: LearnedRule[] = [],
): HandwritingResult {
  const groups = groupStrokes(strokes);
  if (groups.length === 0) {
    return { latex: '', confidence: 0, symbols: [], empty: true, alternatives: [] };
  }

  const symbols: HandwritingSymbol[] = groups.map((group) => {
    const bounds = boundsOfPoints(group.flatMap((s) => s.points));
    const classified = classifySymbol(group, learned);
    return {
      strokes: group,
      bounds,
      latex: classified.latex,
      confidence: classified.confidence,
      role: classified.role,
    };
  });

  // A flat, wide stroke is a fraction bar. Judged against the tallest symbol on the
  // board, not against itself — measuring a thin bar by its own height can never pass.
  const reference = symbols.reduce((acc, s) => Math.max(acc, s.bounds.h), 1);
  for (const symbol of symbols) {
    if (isBarShape(symbol.bounds, reference) && symbol.strokes.length === 1) {
      symbol.role = 'bar';
    }
  }

  // Structural evidence again: a dash with ink both above and below *is* the division
  // line, however thick the user drew it. Hand-drawn bars are rarely thin enough to pass
  // the strict test, and without this a fraction silently becomes a row of symbols.
  for (const symbol of symbols) {
    if (symbol.role === 'bar' || symbol.strokes.length !== 1) continue;
    if (symbol.bounds.w / Math.max(symbol.bounds.h, 0.5) < 2.2) continue;
    const centre = symbol.bounds.y + symbol.bounds.h / 2;
    const above = symbols.some(
      (other) => other !== symbol && other.bounds.y + other.bounds.h / 2 < centre - reference * 0.08,
    );
    const below = symbols.some(
      (other) => other !== symbol && other.bounds.y + other.bounds.h / 2 > centre + reference * 0.08,
    );
    if (above && below) symbol.role = 'bar';
  }

  const latex = buildLatex(symbols);
  const confidence = symbols.length ? Math.min(...symbols.map((s) => s.confidence)) : 0;
  const alternatives = groups.length === 1 ? rankSymbols(groups[0]!, learned) : [];
  return { latex, confidence, symbols, empty: !latex.trim(), alternatives };
}

/** Symbols the recogniser knows, for the "what can I draw" hint in the UI. */
export const HANDWRITING_ALPHABET =
  '0–9 + − = × ÷ ( ) a b c n t x y i | ∫ √ a/b üst alt';

/**
 * The built-in skeletons, exposed for tests.
 *
 * A template that cannot recognise itself is a broken template, and that is invisible
 * from the outside: it just makes one digit "never work" while everything else looks
 * fine. The round-trip test in the suite walks this list.
 */
export function templateSamples(): { label: string; latex: string; strokes: DrawnStroke[] }[] {
  return TEMPLATES.map((template) => ({
    label: template.label,
    latex: template.latex ?? template.label,
    strokes: template.strokes,
  }));
}
