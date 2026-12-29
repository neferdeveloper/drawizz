import { createId } from './factory';
import { refitText, textBox } from './textLayout';
import {
  elementBounds,
  elementCenter,
  handlePoint,
  HANDLES,
  linearBounds,
  linearEnds,
  normalizeAngle,
  resizeRect,
  rotatePoint,
  type Handle,
} from './geometry';
import {
  isLinear,
  isShape,
  LIMITS,
  type Bounds,
  type Element,
  type ShapeElement,
  type Style,
  type TextElement,
} from './types';

export interface SceneShapes {
  elements: Record<string, Element>;
  order: string[];
}

/** Font sizes a text element may reach; mirrors the inspector's clamp. */
const MIN_TEXT_FONT = 6;
const MAX_TEXT_FONT = 200;

export function addElements(shapes: SceneShapes, els: Element[]): SceneShapes {
  if (els.length === 0) return shapes;
  const room = LIMITS.maxElements - shapes.order.length;
  if (room <= 0) return shapes;
  const accepted = els.slice(0, room);
  const elements = { ...shapes.elements };
  const order = [...shapes.order];
  for (const el of accepted) {
    if (elements[el.id]) continue;
    elements[el.id] = el;
    order.push(el.id);
  }
  return { elements, order };
}

export function replaceElement(shapes: SceneShapes, el: Element): SceneShapes {
  if (!shapes.elements[el.id]) return shapes;
  return { elements: { ...shapes.elements, [el.id]: el }, order: shapes.order };
}

export function patchElement(
  shapes: SceneShapes,
  id: string,
  patch: Partial<Element> | ((el: Element) => Element),
): SceneShapes {
  const el = shapes.elements[id];
  if (!el) return shapes;
  const next: Element = typeof patch === 'function' ? patch(el) : ({ ...el, ...patch } as Element);
  return replaceElement(shapes, next);
}

export function patchElements(
  shapes: SceneShapes,
  ids: string[],
  patch: Partial<Style> | ((el: Element) => Element),
): SceneShapes {
  const elements = { ...shapes.elements };
  let changed = false;
  for (const id of ids) {
    const el = elements[id];
    if (!el) continue;
    if (typeof patch === 'function') {
      elements[id] = patch(el);
    } else {
      elements[id] = { ...el, style: { ...el.style, ...patch } };
    }
    changed = true;
  }
  return changed ? { elements, order: shapes.order } : shapes;
}

export function deleteElements(shapes: SceneShapes, ids: string[]): SceneShapes {
  const idSet = new Set(ids);
  if (idSet.size === 0) return shapes;
  const elements: Record<string, Element> = {};
  for (const [id, el] of Object.entries(shapes.elements)) {
    if (!idSet.has(id)) elements[id] = el;
  }
  const order = shapes.order.filter((id) => !idSet.has(id));
  return { elements, order };
}

export function duplicateElements(
  shapes: SceneShapes,
  ids: string[],
  offset = 20,
): { shapes: SceneShapes; newIds: string[] } {
  const idMap = new Map<string, string>();
  for (const id of ids) {
    if (shapes.elements[id]) idMap.set(id, createId('copy'));
  }
  const copies: Element[] = [];
  const groupMap = new Map<string, string>();
  for (const id of ids) {
    const el = shapes.elements[id];
    if (!el) continue;
    const newId = idMap.get(id)!;
    const copy: Element = { ...structuredClone(el), id: newId, x: el.x + offset, y: el.y + offset };
    if (copy.groupId) {
      // A copied group is a group of its own, not an extension of the original.
      if (!groupMap.has(copy.groupId)) groupMap.set(copy.groupId, createId('group'));
      copy.groupId = groupMap.get(copy.groupId);
    }
    if (isLinear(copy)) {
      copy.startBinding = copy.startBinding
        ? {
            ...copy.startBinding,
            elementId: idMap.get(copy.startBinding.elementId) ?? copy.startBinding.elementId,
          }
        : undefined;
      copy.endBinding = copy.endBinding
        ? {
            ...copy.endBinding,
            elementId: idMap.get(copy.endBinding.elementId) ?? copy.endBinding.elementId,
          }
        : undefined;
    }
    copies.push(copy);
  }
  if (copies.length === 0) return { shapes, newIds: [] };
  const next = addElements(shapes, copies);
  const newIds = copies.filter((c) => next.elements[c.id]).map((c) => c.id);
  return { shapes: next, newIds };
}

export function moveElements(
  shapes: SceneShapes,
  ids: string[],
  dx: number,
  dy: number,
): SceneShapes {
  if (dx === 0 && dy === 0) return shapes;
  const idSet = new Set(ids);
  const elements = { ...shapes.elements };
  let changed = false;
  // Dragging a connector on its own pulls it off its shapes. Moving it together with a
  // shape it is attached to must keep it attached, or moving a diagram would break it.
  const travels = (binding?: { elementId: string }) => {
    const target = binding && shapes.elements[binding.elementId];
    return Boolean(target && idSet.has(target.id) && !target.locked);
  };
  for (const id of shapes.order) {
    if (!idSet.has(id)) continue;
    const el = elements[id];
    if (!el || el.locked) continue;
    const moved: Element = { ...el, x: el.x + dx, y: el.y + dy };
    if (isLinear(moved) && !travels(moved.startBinding) && !travels(moved.endBinding)) {
      moved.startBinding = undefined;
      moved.endBinding = undefined;
    }
    elements[id] = moved;
    changed = true;
  }
  return changed ? { elements, order: shapes.order } : shapes;
}

function scalePoints(el: Element, group: Bounds, target: Bounds): Element | null {
  const sx = group.w === 0 ? 1 : target.w / group.w;
  const sy = group.h === 0 ? 1 : target.h / group.h;
  if (isLinear(el)) {
    const world = linearEnds(el);
    const mapped = world.map((p) => ({
      x: target.x + (p.x - group.x) * sx,
      y: target.y + (p.y - group.y) * sy,
    }));
    const bx = Math.min(...mapped.map((p) => p.x));
    const by = Math.min(...mapped.map((p) => p.y));
    return {
      ...el,
      x: bx,
      y: by,
      w: Math.max(...mapped.map((p) => p.x)) - bx,
      h: Math.max(...mapped.map((p) => p.y)) - by,
      points: mapped.map((p) => ({ x: p.x - bx, y: p.y - by })),
    };
  }
  if (el.type === 'freehand') {
    const world = el.points.map((p) => ({ x: el.x + p.x, y: el.y + p.y }));
    const mapped = world.map((p) => ({
      x: target.x + (p.x - group.x) * sx,
      y: target.y + (p.y - group.y) * sy,
    }));
    const bx = Math.min(...mapped.map((p) => p.x));
    const by = Math.min(...mapped.map((p) => p.y));
    return {
      ...el,
      x: bx,
      y: by,
      w: Math.max(1, Math.max(...mapped.map((p) => p.x)) - bx),
      h: Math.max(1, Math.max(...mapped.map((p) => p.y)) - by),
      points: mapped.map((p) => ({ x: p.x - bx, y: p.y - by })),
    };
  }
  if (el.type === 'text') {
    const scaled = scaleText(el, sx, sy, MIN_TEXT_FONT, MAX_TEXT_FONT);
    return {
      ...scaled,
      x: target.x + (el.x - group.x) * sx,
      y: target.y + (el.y - group.y) * sy,
    };
  }
  return {
    ...el,
    x: target.x + (el.x - group.x) * sx,
    y: target.y + (el.y - group.y) * sy,
    w: Math.max(1, el.w * sx),
    h: Math.max(1, el.h * sy),
  };
}

/**
 * A text box is defined by its glyphs, not by a free-floating rectangle. Scaling
 * one must therefore scale the type too, otherwise the frame shrinks while the
 * letters keep their old size and spill out of their own selection box.
 *
 * The factor follows the tighter axis so the text always fits: neither axis can
 * leave ink outside the frame. Rounding keeps the stored size an integer, which is
 * what the inspector shows.
 */
function scaleText(
  el: TextElement,
  sx: number,
  sy: number,
  minSize: number,
  maxSize: number,
): TextElement {
  const ratio = Math.abs(sx) <= Math.abs(sy) ? sx : sy;
  const scaled = Math.round(el.fontSize * Math.abs(ratio)) || el.fontSize;
  const fontSize = Math.max(minSize, Math.min(maxSize, scaled));
  const next = { ...el, fontSize, w: el.w * (fontSize / el.fontSize) };
  return { ...next, ...textBox(next) };
}

/** Room for about two letters: any narrower and a text is a column of single characters. */
const minTextWidth = (el: TextElement) => el.fontSize * 1.6;

/**
 * Resizing one text the way a word processor does. A side sets the width and the lines break
 * to it, at the same letter size; a corner makes everything larger or smaller around the
 * opposite corner.
 */
function resizeText(
  el: TextElement,
  frame: Bounds,
  handle: Handle,
  pointer: { x: number; y: number },
): TextElement {
  if (handle === 'e' || handle === 'w') {
    const right = el.x + el.w;
    const asked = handle === 'e' ? pointer.x - el.x : right - pointer.x;
    const w = Math.max(minTextWidth(el), asked);
    const wrapped = { ...el, wrap: true, w, x: handle === 'w' ? right - w : el.x };
    return { ...wrapped, h: textBox(wrapped).h };
  }
  const opposite = { nw: 'se', n: 's', ne: 'sw', se: 'nw', s: 'n', sw: 'ne' } as const;
  const fixed = handlePoint(frame, opposite[handle]);
  const grabbed = handlePoint(frame, handle);
  const diagonal = { x: grabbed.x - fixed.x, y: grabbed.y - fixed.y };
  // How far along the diagonal the pointer is; moving across it changes nothing.
  const along = (pointer.x - fixed.x) * diagonal.x + (pointer.y - fixed.y) * diagonal.y;
  const asked = along / (diagonal.x ** 2 + diagonal.y ** 2 || 1);
  const size = Math.max(MIN_TEXT_FONT, Math.min(MAX_TEXT_FONT, el.fontSize * asked));
  const fontSize = Math.round(size * 10) / 10;
  const ratio = fontSize / el.fontSize;
  const scaled = { ...el, fontSize, w: el.w * ratio };
  const box = textBox(scaled);
  if (el.angle === 0) {
    return {
      ...scaled,
      ...box,
      x: handle.includes('w') ? el.x + el.w - box.w : el.x,
      y: handle.includes('n') ? el.y + el.h - box.h : el.y,
    };
  }
  const middle = elementCenter(el);
  return {
    ...scaled,
    ...box,
    x: fixed.x + (middle.x - fixed.x) * ratio - box.w / 2,
    y: fixed.y + (middle.y - fixed.y) * ratio - box.h / 2,
  };
}

/**
 * The handles a selection offers. A text is as tall as its lines, so it has none on top and
 * at the bottom, and a turned one has no side that could stand for its width.
 */
export function resizeHandles(shapes: SceneShapes, ids: string[]): Handle[] {
  const only = ids.length === 1 ? shapes.elements[ids[0]!] : undefined;
  if (only?.type !== 'text') return HANDLES;
  return only.angle === 0 ? ['nw', 'ne', 'se', 'sw', 'e', 'w'] : ['nw', 'ne', 'se', 'sw'];
}

export function resizeElements(
  shapes: SceneShapes,
  ids: string[],
  startBounds: Bounds,
  handle: Handle,
  pointer: { x: number; y: number },
  keepAspect: boolean,
): SceneShapes {
  const only = ids.length === 1 ? shapes.elements[ids[0]!] : undefined;
  if (only?.type === 'text') {
    if (only.locked) return shapes;
    return replaceElement(shapes, resizeText(only, startBounds, handle, pointer));
  }
  const target = resizeRect(startBounds, handle, pointer, keepAspect);
  const idSet = new Set(ids);
  const elements = { ...shapes.elements };
  let changed = false;
  for (const id of shapes.order) {
    if (!idSet.has(id)) continue;
    const el = elements[id];
    if (!el || el.locked) continue;
    const next = scalePoints(el, startBounds, target);
    if (next) {
      elements[id] = next;
      changed = true;
    }
  }
  return changed ? { elements, order: shapes.order } : shapes;
}

export function setLinearEndpoint(
  shapes: SceneShapes,
  id: string,
  which: 'start' | 'end',
  worldPoint: { x: number; y: number },
): SceneShapes {
  const el = shapes.elements[id];
  if (!el || !isLinear(el)) return shapes;
  const pts = linearEnds(el);
  const start = which === 'start' ? worldPoint : (pts[0] ?? worldPoint);
  const end = which === 'end' ? worldPoint : (pts[pts.length - 1] ?? worldPoint);
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const minX = Math.min(start.x, end.x);
  const minY = Math.min(start.y, end.y);
  return {
    elements: {
      ...shapes.elements,
      [id]: {
        ...el,
        x: minX,
        y: minY,
        w: Math.abs(dx),
        h: Math.abs(dy),
        points: [
          { x: start.x - minX, y: start.y - minY },
          { x: end.x - minX, y: end.y - minY },
        ],
        startBinding: which === 'start' ? undefined : el.startBinding,
        endBinding: which === 'end' ? undefined : el.endBinding,
      },
    },
    order: shapes.order,
  };
}

// The layer list shows the topmost element first, opposite to paint order.
export function reorderLayer(
  shapes: SceneShapes,
  id: string,
  target: string,
  above: boolean,
): SceneShapes {
  if (id === target || !shapes.elements[id] || !shapes.elements[target]) return shapes;
  const order = shapes.order.filter((key) => key !== id);
  const index = order.indexOf(target);
  if (index < 0 || order.length === shapes.order.length) return shapes;
  order.splice(index + Number(above), 0, id);
  return order.every((key, i) => key === shapes.order[i]) ? shapes : { ...shapes, order };
}

export function bringToFront(shapes: SceneShapes, ids: string[]): SceneShapes {
  const idSet = new Set(ids);
  const moved = shapes.order.filter((id) => idSet.has(id));
  const rest = shapes.order.filter((id) => !idSet.has(id));
  if (moved.length === 0) return shapes;
  return { elements: shapes.elements, order: [...rest, ...moved] };
}

export function sendToBack(shapes: SceneShapes, ids: string[]): SceneShapes {
  const idSet = new Set(ids);
  const moved = shapes.order.filter((id) => idSet.has(id));
  const rest = shapes.order.filter((id) => !idSet.has(id));
  if (moved.length === 0) return shapes;
  return { elements: shapes.elements, order: [...moved, ...rest] };
}

export function bringForward(shapes: SceneShapes, ids: string[]): SceneShapes {
  const order = [...shapes.order];
  const idSet = new Set(ids);
  for (let i = order.length - 2; i >= 0; i--) {
    if (idSet.has(order[i]!) && !idSet.has(order[i + 1]!)) {
      const tmp = order[i]!;
      order[i] = order[i + 1]!;
      order[i + 1] = tmp;
    }
  }
  return { elements: shapes.elements, order };
}

export function sendBackward(shapes: SceneShapes, ids: string[]): SceneShapes {
  const order = [...shapes.order];
  const idSet = new Set(ids);
  for (let i = 1; i < order.length; i++) {
    if (idSet.has(order[i]!) && !idSet.has(order[i - 1]!)) {
      const tmp = order[i]!;
      order[i] = order[i - 1]!;
      order[i - 1] = tmp;
    }
  }
  return { elements: shapes.elements, order };
}

/** Adds the rest of every group touched by `ids`, keeping the given order first. */
export function expandGroups(shapes: SceneShapes, ids: string[]): string[] {
  const groups = new Set<string>();
  for (const id of ids) {
    const group = shapes.elements[id]?.groupId;
    if (group) groups.add(group);
  }
  if (groups.size === 0) return ids;
  const out = new Set(ids);
  for (const id of shapes.order) {
    const el = shapes.elements[id];
    if (el?.groupId && groups.has(el.groupId) && !el.hidden) out.add(id);
  }
  return [...out];
}

/**
 * Puts the elements in one new group. Groups are flat, so existing ones are merged. The members
 * move together in the stacking order, up to the topmost one: a group is one thing, with
 * nothing else in between, on the board and in the layer list.
 */
export function groupElements(shapes: SceneShapes, ids: string[]): SceneShapes {
  const wanted = new Set(ids);
  const members = shapes.order.filter((id) => wanted.has(id) && shapes.elements[id]);
  if (members.length < 2) return shapes;
  const groupId = createId('group');
  const { elements } = patchElements(shapes, members, (el) => ({ ...el, groupId }));
  const top = members[members.length - 1]!;
  const order = shapes.order.flatMap((id) =>
    id === top ? members : wanted.has(id) && shapes.elements[id] ? [] : [id],
  );
  return { elements, order };
}

/** Every group on the board, numbered in the order they lie on top of each other. */
export function listGroups(shapes: SceneShapes): Map<string, { number: number; ids: string[] }> {
  const groups = new Map<string, { number: number; ids: string[] }>();
  for (const id of shapes.order) {
    const groupId = shapes.elements[id]?.groupId;
    if (!groupId) continue;
    const known = groups.get(groupId);
    if (known) known.ids.push(id);
    else groups.set(groupId, { number: groups.size + 1, ids: [id] });
  }
  return groups;
}

export function ungroupElements(shapes: SceneShapes, ids: string[]): SceneShapes {
  const members = expandGroups(shapes, ids).filter((id) => shapes.elements[id]?.groupId);
  if (members.length === 0) return shapes;
  return patchElements(shapes, members, (el) => {
    const copy = { ...el };
    delete copy.groupId;
    return copy;
  });
}

export type GroupState = 'none' | 'group' | 'mixed';

/** `group` when the selection is exactly one group, `mixed` when it can still be grouped. */
export function groupStateOf(elements: Record<string, Element>, ids: string[]): GroupState {
  if (ids.length < 2) return 'none';
  const first = elements[ids[0]!]?.groupId;
  return first && ids.every((id) => elements[id]?.groupId === first) ? 'group' : 'mixed';
}

export function toggleLock(shapes: SceneShapes, id: string): SceneShapes {
  const el = shapes.elements[id];
  if (!el) return shapes;
  return replaceElement(shapes, { ...el, locked: !el.locked });
}

export function updateShapeLabel(shapes: SceneShapes, id: string, text: string): SceneShapes {
  const el = shapes.elements[id];
  if (!el) return shapes;
  const trimmed = text.slice(0, LIMITS.maxTextLength);
  if (isShape(el)) {
    const shape = el as ShapeElement;
    if (!trimmed) {
      const copy = { ...shape };
      delete copy.label;
      return replaceElement(shapes, copy);
    }
    return replaceElement(shapes, {
      ...shape,
      label: {
        ...shape.label,
        text: trimmed,
        fontSize: shape.label?.fontSize ?? 16,
        align: shape.label?.align ?? 'center',
      },
    });
  }
  if (el.type === 'text') {
    return replaceElement(shapes, refitText({ ...el, text: trimmed }));
  }
  if (isLinear(el)) {
    if (!trimmed) {
      const copy = { ...el };
      delete copy.label;
      return replaceElement(shapes, copy);
    }
    return replaceElement(shapes, {
      ...el,
      label: { ...el.label, text: trimmed, fontSize: el.label?.fontSize ?? 13 },
    });
  }
  return shapes;
}

export function selectionBounds(shapes: SceneShapes, ids: string[]): Bounds | null {
  const set = new Set(ids);
  const els = shapes.order
    .filter((id) => set.has(id))
    .map((id) => shapes.elements[id])
    .filter(Boolean) as Element[];
  if (els.length === 0) return null;
  if (els.length === 1) {
    const el = els[0]!;
    if (isLinear(el)) return linearBounds(el);
    return elementBounds(el);
  }
  const bounds = els.map((el) => elementBounds(el));
  const minX = Math.min(...bounds.map((b) => b.x));
  const minY = Math.min(...bounds.map((b) => b.y));
  const maxX = Math.max(...bounds.map((b) => b.x + b.w));
  const maxY = Math.max(...bounds.map((b) => b.y + b.h));
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

export function selectionCenter(
  shapes: SceneShapes,
  ids: string[],
): { x: number; y: number } | null {
  const b = selectionBounds(shapes, ids);
  if (!b) return null;
  return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
}

export function primaryElement(shapes: SceneShapes, ids: string[]): Element | null {
  for (const id of ids) {
    const el = shapes.elements[id];
    if (el) return el;
  }
  return null;
}

export function rotationOf(shapes: SceneShapes, ids: string[]): number {
  const el = primaryElement(shapes, ids);
  return el?.angle ?? 0;
}

/**
 * Rotates every selected element around a shared centre. A single element
 * spins in place because its own centre is the pivot.
 */
export function rotateElements(
  shapes: SceneShapes,
  ids: string[],
  center: { x: number; y: number },
  delta: number,
): SceneShapes {
  const turn = normalizeAngle(delta);
  if (turn === 0 || ids.length === 0) return shapes;
  let changed = false;
  let next = shapes;
  for (const id of ids) {
    const el = next.elements[id];
    if (!el) continue;
    if (isLinear(el)) {
      // A connector is drawn from its points alone, so the points are what has to turn.
      const points = linearEnds(el).map((p) => rotatePoint(p, center, turn));
      const x = Math.min(...points.map((p) => p.x));
      const y = Math.min(...points.map((p) => p.y));
      next = replaceElement(next, {
        ...el,
        x,
        y,
        w: Math.max(...points.map((p) => p.x)) - x,
        h: Math.max(...points.map((p) => p.y)) - y,
        points: points.map((p) => ({ x: p.x - x, y: p.y - y })),
      });
      changed = true;
      continue;
    }
    const own = elementCenter(el);
    const moved = rotatePoint(own, center, turn);
    next = replaceElement(next, {
      ...el,
      angle: normalizeAngle(el.angle + turn),
      x: el.x + moved.x - own.x,
      y: el.y + moved.y - own.y,
    });
    changed = true;
  }
  return changed ? next : shapes;
}

export type Alignment =
  'left' | 'centerX' | 'right' | 'top' | 'centerY' | 'bottom' | 'spaceX' | 'spaceY';

export function canAlign(el: Element) {
  return !el.locked && !(isLinear(el) && (el.startBinding || el.endBinding));
}

/** Work in world coordinates so rotated elements align at their visible edges.
 * Bound connectors follow their shapes and must not be moved independently. */
export function alignElements(shapes: SceneShapes, ids: string[], mode: Alignment): SceneShapes {
  const horizontal = ['left', 'centerX', 'right', 'spaceX'].includes(mode);
  const distribute = mode === 'spaceX' || mode === 'spaceY';
  const axis = horizontal ? 'x' : 'y';
  const dimension = horizontal ? 'w' : 'h';
  const entries = ids.flatMap((id) => {
    const el = shapes.elements[id];
    if (!el || !canAlign(el)) return [];
    const bounds = elementBounds(el);
    return [{ el, start: bounds[axis], size: bounds[dimension] }];
  });
  if (entries.length < (distribute ? 3 : 2)) return shapes;
  const start = Math.min(...entries.map((e) => e.start));
  const end = Math.max(...entries.map((e) => e.start + e.size));
  if (distribute) entries.sort((a, b) => a.start - b.start);
  const gap =
    (entries.at(-1)!.start - start - entries.slice(0, -1).reduce((sum, e) => sum + e.size, 0)) /
    (entries.length - 1);
  const factor =
    mode === 'left' || mode === 'top' ? 0 : mode === 'right' || mode === 'bottom' ? 1 : 0.5;
  const elements = { ...shapes.elements };
  let cursor = start;
  let changed = false;
  for (const entry of entries) {
    const target = distribute ? cursor : start + (end - start - entry.size) * factor;
    cursor += entry.size + gap;
    const delta = target - entry.start;
    if (Math.abs(delta) < 1e-6) continue;
    const el = entry.el;
    elements[el.id] = { ...el, [axis]: el[axis] + delta };
    changed = true;
  }
  if (!changed) return shapes;
  return { elements, order: shapes.order };
}
