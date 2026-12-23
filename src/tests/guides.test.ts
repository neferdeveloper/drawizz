import { describe, expect, it } from 'vitest';
import { guideLines, guideTargets, matchGuides } from '../domain/guides';
import { createFreehand, createLinear, createShape } from '../domain/factory';
import type { Element } from '../domain/types';

const view = { x: 0, y: 0, w: 1000, h: 800 };
const target = { x: 100, y: 100, w: 100, h: 60 };

describe('alignment guides', () => {
  it('lines up the nearest edge or centre on each axis separately', () => {
    // Left edge 3 px off, vertical centre 2 px off.
    const moving = { x: 103, y: 252, w: 40, h: 40 };
    expect(matchGuides(moving, [target], 6)).toEqual({ dx: -3, dy: null });
    const beside = { x: 400, y: 112, w: 40, h: 40 };
    expect(matchGuides(beside, [target], 6)).toEqual({ dx: null, dy: -2 });
  });

  it('ignores neighbours outside the tolerance', () => {
    const moving = { x: 120, y: 400, w: 11, h: 10 };
    expect(matchGuides(moving, [target], 2)).toEqual({ dx: null, dy: null });
  });

  it('draws one line per position, long enough to reach both boxes', () => {
    const moved = { x: 100, y: 300, w: 40, h: 40 };
    const lines = guideLines(moved, [target], { x: true, y: true });
    expect(lines).toEqual([{ axis: 'x', at: 100, from: 100, to: 340 }]);
    expect(guideLines(moved, [target], { x: false, y: true })).toEqual([]);
  });

  it('skips moving, hidden, off-screen, ink and connector elements', () => {
    const make = (id: string, x: number, extra: Partial<Element> = {}) =>
      ({ ...createShape('rectangle', x, 10, 20, 20), id, ...extra }) as Element;
    const list: Element[] = [
      make('keep', 10),
      make('moving', 50),
      make('hidden', 90, { hidden: true }),
      make('away', 5000),
      { ...createLinear('arrow', { x: 0, y: 0 }, { x: 50, y: 50 }), id: 'arrow' } as Element,
      { ...createFreehand(0, 0, [{ x: 1, y: 1 }, { x: 9, y: 9 }]), id: 'ink' } as Element,
    ];
    const shapes = {
      elements: Object.fromEntries(list.map((el) => [el.id, el])),
      order: list.map((el) => el.id),
    };
    expect(guideTargets(shapes, ['moving'], view)).toEqual([{ x: 10, y: 10, w: 20, h: 20 }]);
  });
});
