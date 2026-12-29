import { makeBinding } from './bindings';
import { createLinear, createShape } from './factory';
import { elementBounds, intersects, sideAnchorPoint } from './geometry';
import type { SceneShapes } from './operations';
import { isLinear, isShape, type Bounds, type Element, type LinearElement } from './types';

type Side = 'top' | 'right' | 'bottom' | 'left';
const OPPOSITE: Record<Side, Side> = { top: 'bottom', right: 'left', bottom: 'top', left: 'right' };

/** Space between a shape and its branch, and between two branches. */
const REACH = 72;
const APART = 28;

export function canBranch(el: Element | undefined): boolean {
  return Boolean(el && isShape(el) && el.type !== 'pyramid' && !el.locked && !el.hidden);
}

/** The side of `from` that `to` lies on, going by the clear space between the two boxes. */
function sideOf(from: Bounds, to: Bounds): Side {
  const down = to.y - (from.y + from.h);
  const up = from.y - (to.y + to.h);
  const right = to.x - (from.x + from.w);
  const left = from.x - (to.x + to.w);
  const most = Math.max(down, up, right, left);
  // In a wide tree a child is further away sideways than below, yet it still hangs below.
  if (down > 0 && down === Math.max(down, up)) return 'bottom';
  if (up > 0) return 'top';
  return most === left ? 'left' : 'right';
}

/**
 * A new branch for a shape: the next box and the line to it, both ready to be added. It joins
 * the branches that are already there, on their row and in their style; the first one carries
 * on in the direction the tree came from. It never lands on top of anything.
 */
export function growBranch(
  shapes: SceneShapes,
  parentId: string,
): { child: Element; link: Element } | null {
  const parent = shapes.elements[parentId];
  if (!parent || !canBranch(parent)) return null;
  const from = elementBounds(parent);
  const links = shapes.order
    .map((id) => shapes.elements[id])
    .filter((el): el is LinearElement => Boolean(el && isLinear(el)));

  const branches = links.flatMap((link) => {
    const child =
      link.startBinding?.elementId === parentId && shapes.elements[link.endBinding?.elementId ?? ''];
    if (!child || !isShape(child)) return [];
    const box = elementBounds(child);
    return [{ link, child, box, side: sideOf(from, box) }];
  });
  let side: Side = 'bottom';
  if (branches.length > 0) {
    // The middle of a mind map has branches on several sides; the emptiest one is next.
    const count = new Map<Side, number>();
    for (const branch of branches) count.set(branch.side, (count.get(branch.side) ?? 0) + 1);
    side = [...count].sort((a, b) => a[1] - b[1])[0]![0];
  } else {
    const origin = links.find((link) => link.endBinding?.elementId === parentId)?.startBinding;
    const before = origin && shapes.elements[origin.elementId];
    if (before) side = sideOf(elementBounds(before), from);
  }

  const vertical = side === 'top' || side === 'bottom';
  const row = branches.filter((branch) => branch.side === side);
  const ends = (box: Bounds) => (vertical ? box.x + box.w : box.y + box.h);
  const model = row.sort((a, b) => ends(a.box) - ends(b.box)).at(-1);
  const w = model?.child.w ?? Math.min(Math.max(parent.w, 120), 200);
  const h = model?.child.h ?? Math.min(Math.max(parent.h, 56), 84);
  const spot: Bounds = {
    w,
    h,
    x: vertical ? from.x + from.w / 2 - w / 2 : side === 'right' ? from.x + from.w + REACH : from.x - REACH - w,
    y: vertical ? (side === 'bottom' ? from.y + from.h + REACH : from.y - REACH - h) : from.y + from.h / 2 - h / 2,
  };
  if (model && vertical) Object.assign(spot, { x: ends(model.box) + APART, y: model.box.y });
  if (model && !vertical) Object.assign(spot, { y: ends(model.box) + APART, x: model.box.x });

  const taken = shapes.order
    .map((id) => shapes.elements[id]!)
    .filter((el) => el && !el.hidden && !isLinear(el) && el.id !== parentId)
    .map(elementBounds)
    // A frame drawn around everything is a background, not an obstacle.
    .filter((box) => !(box.w > w * 3 && box.h > h * 3));
  const reach = APART / 2;
  for (let moved = true, turns = 0; moved && turns < 500; turns += 1) {
    const room = { x: spot.x - reach, y: spot.y - reach, w: w + reach * 2, h: h + reach * 2 };
    const hit = taken.find((box) => intersects(room, box));
    moved = Boolean(hit);
    if (hit && vertical) spot.x = hit.x + hit.w + APART;
    else if (hit) spot.y = hit.y + hit.h + APART;
  }

  const look = model?.child ?? parent;
  const kind = model ? model.child.type : parent.type === 'diamond' ? 'rectangle' : parent.type;
  const child = createShape(
    kind as 'rectangle',
    spot.x,
    spot.y,
    w,
    h,
    { ...look.style },
    'sides' in look ? look.sides : undefined,
  );
  if (isShape(child) && isShape(look) && look.label) child.label = { ...look.label, text: '' };
  const pattern = model?.link ?? links.find((link) => link.endBinding?.elementId === parentId);
  const link = createLinear(
    pattern?.type ?? 'arrow',
    sideAnchorPoint(from, side),
    sideAnchorPoint(spot, OPPOSITE[side]),
    pattern ? { ...pattern.style } : { ...parent.style, fill: 'transparent' },
  ) as LinearElement;
  if (pattern) link.arrowhead = pattern.arrowhead;
  const start = pattern?.startBinding;
  const end = pattern?.endBinding;
  // Free anchors keep looking right wherever the box is moved; trees use fixed sides.
  link.startBinding = { ...makeBinding(parentId, start?.gap ?? 4), anchor: start?.anchor === 'auto' ? 'auto' : side };
  link.endBinding = {
    ...makeBinding(child.id, end?.gap ?? 4),
    anchor: end?.anchor === 'auto' ? 'auto' : OPPOSITE[side],
  };
  if (!pattern || pattern.elbow) link.elbow = vertical ? 'v' : 'h';
  if (parent.groupId) {
    child.groupId = parent.groupId;
    link.groupId = parent.groupId;
  }
  return { child, link };
}
