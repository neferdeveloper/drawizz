import {
  isBindable,
  isLinear,
  type Binding,
  type Element,
  type LinearElement,
  type Point,
  type SceneDoc,
} from './types';
import { sideAnchorPoint, rayToShapeEdge, linearEnds, elementBounds } from './geometry';

export function resolveBindingPoint(
  doc: SceneDoc,
  binding: Binding,
  toward: Point,
): Point | null {
  const target = doc.elements[binding.elementId];
  if (!target || !isBindable(target)) return null;
  const bounds = elementBounds(target);
  let point: Point;
  if (binding.anchor === 'auto') {
    const hit = rayToShapeEdge(target, toward);    point = hit.point;
    const center = { x: bounds.x + bounds.w / 2, y: bounds.y + bounds.h / 2 };
    const vx = point.x - center.x;
    const vy = point.y - center.y;
    const len = Math.hypot(vx, vy) || 1;
    point = { x: point.x + (vx / len) * binding.gap, y: point.y + (vy / len) * binding.gap };
  } else {
    point = sideAnchorPoint(bounds, binding.anchor, binding.gap);
  }
  return point;
}

/** Middle of what an end is attached to, or the end itself when it is loose. */
function aim(doc: SceneDoc, binding: Binding | undefined, loose: Point): Point {
  const target = binding && doc.elements[binding.elementId];
  if (!target) return loose;
  const b = elementBounds(target);
  return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
}

/** An elbow leaves a shape in the middle of a side; which one follows from where it goes. */
function elbowSide(axis: 'v' | 'h', from: Point, to: Point) {
  if (axis === 'v') return to.y >= from.y ? 'bottom' : 'top';
  return to.x >= from.x ? 'right' : 'left';
}

export function makeBinding(elementId: string, gap = 8): Binding {
  return { elementId, anchor: 'auto', gap };
}

/**
 * Recomputes every bound connector so it tracks moved/resized targets.
 * Returns a new elements record only when something actually changed.
 */
export function syncBindings(doc: SceneDoc): Record<string, Element> {
  let changed = false;
  const next: Record<string, Element> = { ...doc.elements };

  for (const id of doc.order) {
    const el = doc.elements[id];
    if (!el || !isLinear(el)) continue;
    if (!el.startBinding && !el.endBinding) continue;

    let startBinding = el.startBinding;
    let endBinding = el.endBinding;

    if (startBinding && !doc.elements[startBinding.elementId]) {
      startBinding = undefined;
      changed = true;
    }
    if (endBinding && !doc.elements[endBinding.elementId]) {
      endBinding = undefined;
      changed = true;
    }

    const pts = linearEnds(el);
    const rawStart = pts[0] ?? { x: el.x, y: el.y };
    const rawEnd = pts[pts.length - 1] ?? rawStart;

    let elbow = el.elbow;
    let startAt = startBinding;
    let endAt = endBinding;
    if (elbow && (startAt?.anchor === 'auto' || endAt?.anchor === 'auto')) {
      const from = aim(doc, startAt, rawStart);
      const to = aim(doc, endAt, rawEnd);
      elbow = Math.abs(to.y - from.y) >= Math.abs(to.x - from.x) ? 'v' : 'h';
      if (startAt?.anchor === 'auto') startAt = { ...startAt, anchor: elbowSide(elbow, from, to) };
      if (endAt?.anchor === 'auto') endAt = { ...endAt, anchor: elbowSide(elbow, to, from) };
    }

    const start = startAt ? resolveBindingPoint(doc, startAt, rawEnd) : rawStart;
    const end = endAt ? resolveBindingPoint(doc, endAt, start ?? rawStart) : rawEnd;

    if (!start || !end) continue;

    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const p0 = el.points[0] ?? { x: 0, y: 0 };
    const p1 = el.points[1] ?? { x: 0, y: 0 };
    const geometryChanged =
      elbow !== el.elbow ||
      Math.abs(el.x - start.x) > 0.001 ||
      Math.abs(el.y - start.y) > 0.001 ||
      Math.abs(el.w - dx) > 0.001 ||
      Math.abs(el.h - dy) > 0.001 ||
      el.points.length !== 2 ||
      Math.abs(p0.x) > 0.001 ||
      Math.abs(p0.y) > 0.001 ||
      Math.abs(p1.x - dx) > 0.001 ||
      Math.abs(p1.y - dy) > 0.001;

    const bindingChanged =
      startBinding?.elementId !== el.startBinding?.elementId ||
      endBinding?.elementId !== el.endBinding?.elementId;

    if (geometryChanged || bindingChanged) {
      changed = true;
      next[id] = {
        ...el,
        x: start.x,
        y: start.y,
        w: dx,
        h: dy,
        points: [
          { x: 0, y: 0 },
          { x: dx, y: dy },
        ],
        startBinding,
        endBinding,
        ...(elbow ? { elbow } : {}),
      };
    }
  }

  return changed ? next : doc.elements;
}

export function findBoundConnectors(doc: SceneDoc, elementId: string): LinearElement[] {
  const out: LinearElement[] = [];
  for (const id of doc.order) {
    const el = doc.elements[id];
    if (!el || !isLinear(el)) continue;
    if (el.startBinding?.elementId === elementId || el.endBinding?.elementId === elementId) {
      out.push(el);
    }
  }
  return out;
}
