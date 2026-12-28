import { describe, expect, it } from 'vitest';
import { createFreehand, createLinear, createShape } from '../domain/factory';
import { elementBounds, elementsInBox, hitTest } from '../domain/geometry';
import { rotateElements } from '../domain/operations';
import { sceneToSvg } from '../domain/exporters';
import { createScene } from '../domain/factory';
import type { Element } from '../domain/types';

const board = (...els: Element[]) => ({
  elements: Object.fromEntries(els.map((el) => [el.id, el])),
  order: els.map((el) => el.id),
});

/** A hand-drawn diagonal: slightly wavy, so its frame is far bigger than its ink. */
const stroke = (x: number) =>
  createFreehand(
    0,
    0,
    Array.from({ length: 21 }, (_, i) => ({ x: x + i * 10, y: i * 10 + Math.sin(i) * 2 })),
  );

describe('selecting with a box', () => {
  const lines = [stroke(0), stroke(14), stroke(28), stroke(42)];
  const { elements, order } = board(...lines);
  const pick = (x: number, y: number, w: number, h: number) =>
    elementsInBox(elements, order, { x, y, w, h }).map((id) => order.indexOf(id));

  it('takes only the strokes the box was drawn around, however close the others are', () => {
    // The frames of all four overlap this box almost completely.
    expect(pick(-6, -6, 226, 214)).toEqual([0, 1]);
  });

  it('takes what it touches when nothing fits inside', () => {
    expect(pick(94, 98, 6, 6)).toEqual([0]);
    expect(pick(90, 98, 30, 4)).toEqual([0, 1]);
  });

  it('takes nothing from the empty corner of a frame', () => {
    expect(pick(150, 4, 40, 40)).toEqual([]);
  });

  it('follows the outline of shapes, not their frames', () => {
    const ellipse = createShape('ellipse', 0, 0, 200, 200);
    const one = board(ellipse);
    const at = (x: number, y: number, size: number) =>
      elementsInBox(one.elements, one.order, { x, y, w: size, h: size });
    expect(at(0, 0, 20)).toEqual([]);
    expect(at(20, 20, 20)).toEqual([ellipse.id]);
    expect(at(90, 90, 10)).toEqual([ellipse.id]);
  });

  it('leaves locked and hidden elements out', () => {
    const locked = { ...createShape('rectangle', 0, 0, 50, 50), locked: true };
    const hidden = { ...createShape('rectangle', 60, 0, 50, 50), hidden: true };
    const all = board(locked, hidden);
    expect(elementsInBox(all.elements, all.order, { x: -10, y: -10, w: 300, h: 300 })).toEqual([]);
  });
});

describe('turning lines', () => {
  it('turns handwriting itself, not only its frame', () => {
    const line = createFreehand(0, 0, [
      { x: 0, y: 0 },
      { x: 100, y: 4 },
      { x: 200, y: 0 },
    ]);
    const { elements } = rotateElements(board(line), [line.id], { x: 100, y: 2 }, Math.PI / 2);
    const turned = elements[line.id]!;
    expect(hitTest(elements, [line.id], { x: 100, y: 90 }, 6)).toBe(turned);
    expect(hitTest(elements, [line.id], { x: 10, y: 2 }, 6)).toBeNull();
    const svg = sceneToSvg({ ...createScene('Turned'), elements, order: [line.id] });
    expect(svg).toMatch(/<path [^>]*transform="rotate\(90\.00 /);
  });

  it('turns a connector that is rotated together with other elements', () => {
    const arrow = createLinear('arrow', { x: 0, y: 0 }, { x: 100, y: 0 });
    const { elements } = rotateElements(board(arrow), [arrow.id], { x: 50, y: 0 }, Math.PI / 2);
    const box = elementBounds(elements[arrow.id]!);
    expect(box.w).toBeLessThan(5);
    expect(box.h).toBeGreaterThan(98);
  });
});
