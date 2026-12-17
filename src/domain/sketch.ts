/**
 * Hand-drawn ("sketch") outlines.
 *
 * The clean path stays the source of truth for hit testing and for everything the
 * user has not switched to sketch. This module only produces the *look*: each edge
 * is broken into segments whose offsets wobble deterministically, and the outline
 * is drawn twice with different seed phases, the way a pen retraces a stroke.
 *
 * Everything is seeded from the element id, so a shape looks the same on every
 * render, after reload, and in the exported SVG. No randomness at paint time.
 */

const SEGMENT_TARGET = 26;
const MAX_SEGMENTS_PER_EDGE = 14;
const MIN_SEGMENTS_PER_EDGE = 3;

/** Small, fast, deterministic hash → float in [-1, 1]. */
function noise(seed: number): number {
  let x = Math.sin(seed * 12.9898) * 43758.5453;
  x -= Math.floor(x);
  return x * 2 - 1;
}

function seedFrom(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i += 1) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h % 100000);
}

/** Wobbles one straight edge into a slightly bent polyline. */
function roughEdge(
  a: { x: number; y: number },
  b: { x: number; y: number },
  seed: number,
  amplitude: number,
): string {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.hypot(dx, dy);
  if (length < 1) return '';
  const count = Math.max(
    MIN_SEGMENTS_PER_EDGE,
    Math.min(MAX_SEGMENTS_PER_EDGE, Math.round(length / SEGMENT_TARGET)),
  );
  // Normal of the edge, used to push the midpoints sideways.
  const nx = -dy / length;
  const ny = dx / length;
  const parts: string[] = [];
  for (let i = 1; i <= count; i += 1) {
    const t = i / count;
    // Push the interior points, pin the endpoints so corners still meet.
    const endWeight = Math.sin(Math.PI * t);
    const jitter = noise(seed + i * 7.13) * amplitude * endWeight;
    const x = a.x + dx * t + nx * jitter;
    const y = a.y + dy * t + ny * jitter;
    parts.push(`L ${x.toFixed(2)} ${y.toFixed(2)}`);
  }
  return parts.join(' ');
}

/** An ellipse drawn as a wobbling ring of polar points. */
function roughEllipse(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  seed: number,
  amplitude: number,
): string {
  const steps = Math.max(14, Math.min(40, Math.round((rx + ry) / 9)));
  const parts: string[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = (i / steps) * Math.PI * 2;
    const wobble = noise(seed + i * 3.7) * amplitude;
    const x = cx + Math.cos(t) * (rx + wobble);
    const y = cy + Math.sin(t) * (ry + wobble);
    parts.push(`${i === 0 ? 'M' : 'L'} ${x.toFixed(2)} ${y.toFixed(2)}`);
  }
  return `${parts.join(' ')} Z`;
}

function cornersOf(el: { x: number; y: number; w: number; h: number }) {
  return [
    { x: el.x, y: el.y },
    { x: el.x + el.w, y: el.y },
    { x: el.x + el.w, y: el.y + el.h },
    { x: el.x, y: el.y + el.h },
  ];
}

function closedRoughPath(
  points: Array<{ x: number; y: number }>,
  seed: number,
  amplitude: number,
): string {
  const parts: string[] = [`M ${points[0]!.x.toFixed(2)} ${points[0]!.y.toFixed(2)}`];
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i]!;
    const b = points[(i + 1) % points.length]!;
    const edge = roughEdge(a, b, seed + i * 31, amplitude);
    if (edge) parts.push(edge);
  }
  return `${parts.join(' ')} Z`;
}

/** Vertices for the shapes the renderer draws as straight polygons. */
function polygonOf(el: {
  x: number;
  y: number;
  w: number;
  h: number;
  type: string;
  sides?: number;
}): Array<{ x: number; y: number }> | null {
  const cx = el.x + el.w / 2;
  const cy = el.y + el.h / 2;
  if (el.type === 'diamond') {
    return [
      { x: cx, y: el.y },
      { x: el.x + el.w, y: cy },
      { x: cx, y: el.y + el.h },
      { x: el.x, y: cy },
    ];
  }
  if (el.type === 'star' || el.type === 'polygon') {
    const sides = el.type === 'star' ? 5 : Math.max(3, Math.min(16, el.sides ?? 5));
    const total = el.type === 'star' ? sides * 2 : sides;
    const rx = Math.abs(el.w) / 2;
    const ry = Math.abs(el.h) / 2;
    const out: Array<{ x: number; y: number }> = [];
    for (let i = 0; i < total; i += 1) {
      const inner = el.type === 'star' && i % 2 === 1;
      const scale = inner ? 0.42 : 1;
      const angle = -Math.PI / 2 + (i * Math.PI * 2) / total;
      out.push({ x: cx + Math.cos(angle) * rx * scale, y: cy + Math.sin(angle) * ry * scale });
    }
    return out;
  }
  return null;
}

/**
 * Two overlaid sketch outlines for a shape. The second pass is drawn with a
 * different seed phase and a tiny offset, which is what reads as "hand drawn"
 * rather than as one slightly wobbly line.
 */
export function sketchOutline(
  el: {
    id: string;
    x: number;
    y: number;
    w: number;
    h: number;
    type: string;
    sides?: number;
  },
  strength = 1,
): string[] {
  const seed = seedFrom(el.id);
  const size = Math.min(Math.abs(el.w), Math.abs(el.h));
  // Keep the wobble visible at small sizes but not silly on huge shapes.
  const amplitude = Math.max(0.6, Math.min(3.2, size * 0.012)) * strength;

  if (el.type === 'ellipse') {
    const cx = el.x + el.w / 2;
    const cy = el.y + el.h / 2;
    return [
      roughEllipse(cx, cy, Math.abs(el.w) / 2, Math.abs(el.h) / 2, seed, amplitude),
      roughEllipse(cx, cy, Math.abs(el.w) / 2, Math.abs(el.h) / 2, seed + 997, amplitude * 0.7),
    ];
  }

  const polygon = polygonOf(el);
  if (polygon) {
    return [
      closedRoughPath(polygon, seed, amplitude),
      closedRoughPath(polygon, seed + 997, amplitude * 0.7),
    ];
  }

  // Rectangle family: the rounded-corner clean path is ignored on purpose — a hand
  // drawn box has sharp corners and uneven edges.
  const corners = cornersOf(el);
  return [
    closedRoughPath(corners, seed, amplitude),
    closedRoughPath(corners, seed + 997, amplitude * 0.7),
  ];
}

/** Rough outline for a freehand-like linear element, used by arrows and lines. */
export function sketchLine(
  points: Array<{ x: number; y: number }>,
  id: string,
): string {
  if (points.length < 2) return '';
  const seed = seedFrom(id);
  const parts: string[] = [];
  for (let i = 0; i < points.length - 1; i += 1) {
    const a = points[i]!;
    const b = points[i + 1]!;
    const edge = roughEdge(a, b, seed + i * 53, 1.4);
    parts.push(i === 0 ? `M ${a.x.toFixed(2)} ${a.y.toFixed(2)} ${edge}` : edge);
  }
  return parts.join(' ');
}

export { seedFrom as sketchSeed };
