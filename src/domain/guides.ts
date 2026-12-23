import { elementBounds } from './geometry';
import type { SceneShapes } from './operations';
import type { Bounds } from './types';

/** A line drawn while dragging: `axis: 'x'` is vertical at x = `at`, `'y'` is horizontal. */
export interface GuideLine {
  axis: 'x' | 'y';
  at: number;
  from: number;
  to: number;
}

export interface GuideMatch {
  /** Correction that lines the moving box up; null when nothing on that axis is close. */
  dx: number | null;
  dy: number | null;
}

/** More neighbours than this add noise and per-move cost without helping alignment. */
const MAX_TARGETS = 300;
const EPSILON = 0.01;

const stops = (start: number, size: number) => [start, start + size / 2, start + size];

/**
 * Boxes a drag may line up with: visible shapes, text, formulas and images on screen that
 * are not being moved. Ink and connectors are left out because their boxes rarely mean
 * anything to the eye.
 */
export function guideTargets(shapes: SceneShapes, moving: string[], view: Bounds): Bounds[] {
  const skip = new Set(moving);
  const out: Bounds[] = [];
  for (let i = shapes.order.length - 1; i >= 0 && out.length < MAX_TARGETS; i--) {
    const id = shapes.order[i]!;
    const el = shapes.elements[id];
    if (!el || el.hidden || skip.has(id)) continue;
    if (el.type === 'arrow' || el.type === 'line' || el.type === 'freehand') continue;
    const b = elementBounds(el);
    if (b.x > view.x + view.w || b.x + b.w < view.x) continue;
    if (b.y > view.y + view.h || b.y + b.h < view.y) continue;
    out.push(b);
  }
  return out;
}

function closest(own: number[], others: number[], tolerance: number): number | null {
  let best: number | null = null;
  for (const other of others) {
    for (const mine of own) {
      const delta = other - mine;
      if (Math.abs(delta) > tolerance) continue;
      if (best === null || Math.abs(delta) < Math.abs(best)) best = delta;
    }
  }
  return best;
}

/** Finds the smallest nudge per axis that lines an edge or centre up with a neighbour. */
export function matchGuides(moving: Bounds, targets: Bounds[], tolerance: number): GuideMatch {
  return {
    dx: closest(
      stops(moving.x, moving.w),
      targets.flatMap((b) => stops(b.x, b.w)),
      tolerance,
    ),
    dy: closest(
      stops(moving.y, moving.h),
      targets.flatMap((b) => stops(b.y, b.h)),
      tolerance,
    ),
  };
}

/** Lines to draw for a box that already sits in its final place. */
export function guideLines(
  moved: Bounds,
  targets: Bounds[],
  axes: { x: boolean; y: boolean },
): GuideLine[] {
  const lines = new Map<string, GuideLine>();
  const add = (axis: 'x' | 'y', at: number, from: number, to: number) => {
    const key = axis + at.toFixed(1);
    const line = lines.get(key);
    if (line) {
      line.from = Math.min(line.from, from);
      line.to = Math.max(line.to, to);
    } else {
      lines.set(key, { axis, at, from, to });
    }
  };
  for (const b of targets) {
    if (axes.x) {
      for (const at of stops(b.x, b.w)) {
        if (stops(moved.x, moved.w).some((own) => Math.abs(own - at) < EPSILON)) {
          add('x', at, Math.min(moved.y, b.y), Math.max(moved.y + moved.h, b.y + b.h));
        }
      }
    }
    if (axes.y) {
      for (const at of stops(b.y, b.h)) {
        if (stops(moved.y, moved.h).some((own) => Math.abs(own - at) < EPSILON)) {
          add('y', at, Math.min(moved.x, b.x), Math.max(moved.x + moved.w, b.x + b.w));
        }
      }
    }
  }
  return [...lines.values()];
}
