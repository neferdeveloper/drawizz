import { describe, expect, it } from 'vitest';
import {
  addElements,
  alignElements,
  bringForward,
  bringToFront,
  deleteElements,
  duplicateElements,
  moveElements,
  resizeElements,
  selectionBounds,
  sendBackward,
  sendToBack,
  toggleLock,
  updateShapeLabel,
  type SceneShapes,
} from '../domain/operations';
import { createLinear, createShape } from '../domain/factory';
import { emptyHistory, redoHistory, undoHistory, withSnapshot } from '../domain/history';

function base(): SceneShapes {
  const a = { ...createShape('rectangle', 0, 0, 100, 100), id: 'a' };
  const b = { ...createShape('ellipse', 200, 0, 100, 100), id: 'b' };
  return { elements: { a, b }, order: ['a', 'b'] };
}

describe('element operations', () => {
  it('adds elements and caps at the limit', () => {
    const shapes = base();
    const extra = { ...createShape('diamond', 0, 200, 50, 50), id: 'c' };
    const next = addElements(shapes, [extra]);
    expect(next.order).toEqual(['a', 'b', 'c']);
    expect(next.elements.c).toBeDefined();
  });

  it('deletes elements and order entries', () => {
    const next = deleteElements(base(), ['a']);
    expect(next.order).toEqual(['b']);
    expect(next.elements.a).toBeUndefined();
  });

  it('duplicates with fresh ids and remaps internal bindings', () => {
    const shapes = base();
    const arrow = {
      ...createLinear('arrow', { x: 100, y: 50 }, { x: 200, y: 50 }),
      id: 'arrow',
      startBinding: { elementId: 'a', anchor: 'auto' as const, gap: 8 },
      endBinding: { elementId: 'b', anchor: 'auto' as const, gap: 8 },
    };
    const withArrow: SceneShapes = {
      elements: { ...shapes.elements, arrow },
      order: [...shapes.order, 'arrow'],
    };
    const { shapes: duped, newIds } = duplicateElements(withArrow, ['a', 'arrow']);
    expect(newIds).toHaveLength(2);
    const newArrow = newIds.map((id) => duped.elements[id]!).find((el) => el.type === 'arrow');
    expect(newArrow).toBeDefined();
    if (newArrow?.type !== 'arrow') throw new Error('missing arrow');
    expect(newArrow.startBinding?.elementId).toBe(
      newIds.find((id) => duped.elements[id]?.type === 'rectangle'),
    );
    expect(newArrow.endBinding?.elementId).toBe('b');
  });

  it('moves selected elements and detaches bound connectors', () => {
    const shapes = base();
    const arrow = {
      ...createLinear('arrow', { x: 100, y: 50 }, { x: 200, y: 50 }),
      id: 'arrow',
      startBinding: { elementId: 'a', anchor: 'auto' as const, gap: 8 },
    };
    const withArrow: SceneShapes = {
      elements: { ...shapes.elements, arrow },
      order: ['a', 'arrow'],
    };
    const moved = moveElements(withArrow, ['arrow'], 10, 5);
    const movedArrow = moved.elements.arrow!;
    expect(movedArrow.type).toBe('arrow');
    if (movedArrow.type !== 'arrow') throw new Error('missing arrow');
    expect(movedArrow.startBinding).toBeUndefined();
    expect(movedArrow.x).toBe(110);
    expect(movedArrow.y).toBe(55);
  });

  it('resizes a group proportionally', () => {
    const shapes = base();
    const start = selectionBounds(shapes, ['a', 'b'])!;
    expect(start).toEqual({ x: 0, y: 0, w: 300, h: 100 });
    const next = resizeElements(shapes, ['a', 'b'], start, 'se', { x: 600, y: 200 }, false);
    const b = next.elements.b!;
    expect(b.x).toBe(400);
    expect(b.w).toBe(200);
    expect(b.h).toBe(200);
  });

  it('reorders elements', () => {
    const shapes = base();
    expect(bringToFront(shapes, ['a']).order).toEqual(['b', 'a']);
    expect(sendToBack(shapes, ['b']).order).toEqual(['b', 'a']);
    expect(bringForward(shapes, ['a']).order).toEqual(['b', 'a']);
    expect(sendBackward(shapes, ['b']).order).toEqual(['b', 'a']);
  });

  it('toggles locks', () => {
    const next = toggleLock(base(), 'a');
    expect(next.elements.a?.locked).toBe(true);
    expect(toggleLock(next, 'a').elements.a?.locked).toBe(false);
  });

  it('updates shape labels and clears empty labels', () => {
    const labeled = updateShapeLabel(base(), 'a', 'Hello');
    const shape = labeled.elements.a!;
    expect(shape.type).toBe('rectangle');
    if (shape.type !== 'rectangle') throw new Error('expected shape');
    expect(shape.label?.text).toBe('Hello');
    const cleared = updateShapeLabel(labeled, 'a', '');
    const clearedShape = cleared.elements.a!;
    if (clearedShape.type !== 'rectangle') throw new Error('expected shape');
    expect(clearedShape.label).toBeUndefined();
  });
});

describe('history', () => {
  it('undoes and redoes a snapshot', () => {
    const shapes = base();
    const history = withSnapshot(emptyHistory(), shapes);
    const changed = moveElements(shapes, ['a'], 10, 0);
    const undone = undoHistory(history, changed);
    expect(undone).not.toBeNull();
    expect(undone!.shapes.elements.a?.x).toBe(0);
    const redone = redoHistory(undone!.history, undone!.shapes);
    expect(redone).not.toBeNull();
    expect(redone!.shapes.elements.a?.x).toBe(10);
  });

  it('drops the redo stack when a new snapshot is pushed', () => {
    const shapes = base();
    let history = withSnapshot(emptyHistory(), shapes);
    const moved = moveElements(shapes, ['a'], 10, 0);
    const undone = undoHistory(history, moved)!;
    history = withSnapshot(undone.history, undone.shapes);
    expect(history.future).toHaveLength(0);
  });

  it('caps the number of snapshots', () => {
    let history = emptyHistory(5);
    const shapes = base();
    for (let i = 0; i < 20; i++) history = withSnapshot(history, shapes);
    expect(history.past).toHaveLength(5);
  });

  it('returns null when there is nothing to undo or redo', () => {
    expect(undoHistory(emptyHistory(), base())).toBeNull();
    expect(redoHistory(emptyHistory(), base())).toBeNull();
  });
});

describe('selection arrangement', () => {
  it('distributes unequal widths without moving the end objects or locked elements', () => {
    const elements = {
      a: { ...createShape('rectangle', 10, 0, 70, 20), id: 'a' },
      b: { ...createShape('ellipse', 140, 40, 35, 20), id: 'b' },
      c: { ...createShape('rectangle', 315, 10, 20, 20), id: 'c' },
      d: { ...createShape('rectangle', 100, 80, 20, 20), id: 'd', locked: true },
    };
    const shapes = { elements, order: Object.keys(elements) };
    const next = alignElements(shapes, ['d', 'b', 'a', 'c'], 'spaceX');
    expect(next.elements.b?.x).toEqual(180);
    expect(next.elements.c).toBe(elements.c);
    expect(next.elements.d).toBe(elements.d);
    expect(elements.b.x).toEqual(140);
    expect(alignElements(next, shapes.order, 'spaceX')).toBe(next);
  });
  it('ignores attached arrows and aligns rotated visual edges', () => {
    const shapes = base();
    shapes.elements.a = { ...shapes.elements.a!, h: 50, angle: Math.PI / 2 };
    const arrow = createLinear('arrow', { x: -30, y: 40 }, { x: 120, y: 30 });
    if (arrow.type !== 'arrow') throw new Error();
    arrow.startBinding = { elementId: 'a', anchor: 'left', gap: 0 };
    shapes.elements[arrow.id] = arrow;
    const result = alignElements(shapes, ['a', 'b', arrow.id], 'left');
    expect(result.elements.b?.x).toBeCloseTo(25);
    expect(result.elements[arrow.id]).toBe(arrow);
    expect(alignElements(shapes, ['b', arrow.id], 'top')).toBe(shapes);
  });
});
