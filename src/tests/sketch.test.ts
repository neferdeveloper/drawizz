import { describe, expect, it } from 'vitest';
import { sketchOutline, sketchLine } from '../domain/sketch';
import { createShape, defaultStyle } from '../domain/factory';
import { shapePath } from '../domain/render';
import type { ShapeElement } from '../domain/types';

const rect = () => createShape('rectangle', 100, 100, 300, 180, defaultStyle('#1b1a17')) as ShapeElement;

describe('sketch outlines', () => {
  it('produces two visibly different passes per shape', () => {
    const el = rect();
    const [a, b] = sketchOutline(el);
    expect(a).toBeTruthy();
    expect(b).toBeTruthy();
    expect(a).not.toBe(b);
  });

  it('draws many more points than the clean path, so the edge can actually wobble', () => {
    const el = rect();
    const clean = shapePath(el);
    const [sketch] = sketchOutline(el);
    const cleanCommands = clean.split(/[MLQCZ]/).filter(Boolean).length;
    const sketchCommands = sketch!.split(/[MLQCZ]/).filter(Boolean).length;
    expect(sketchCommands).toBeGreaterThan(cleanCommands * 4);
  });

  it('stays inside a small margin of the shape, so hit testing still matches the ink', () => {
    const el = rect();
    const [first] = sketchOutline(el);
    const coords = [...first!.matchAll(/(-?\d+\.\d+)/g)].map((m) => Number(m[1]));
    const xs = coords.filter((_, i) => i % 2 === 0);
    const ys = coords.filter((_, i) => i % 2 === 1);
    const margin = 6;
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(el.x - margin);
    expect(Math.max(...xs)).toBeLessThanOrEqual(el.x + el.w + margin);
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(el.y - margin);
    expect(Math.max(...ys)).toBeLessThanOrEqual(el.y + el.h + margin);
  });

  it('is deterministic: the same element paints the same outline every time', () => {
    const el = rect();
    expect(sketchOutline(el)).toEqual(sketchOutline(el));
  });

  it('gives different elements different outlines', () => {
    const a = rect();
    const b = { ...rect(), id: 'a-different-id' };
    expect(sketchOutline(a)[0]).not.toBe(sketchOutline(b)[0]);
  });

  it('handles ellipses, diamonds, stars and polygons without the rounded-corner path', () => {
    for (const kind of ['ellipse', 'diamond', 'star', 'polygon'] as const) {
      const el = createShape(kind, 0, 0, 120, 120, defaultStyle('#000')) as ShapeElement;
      const outlines = sketchOutline(el);
      expect(outlines).toHaveLength(2);
      expect(outlines[0]!.length).toBeGreaterThan(50);
      // A hand-drawn outline never uses the clean rounded-rectangle shorthands.
      expect(outlines[0]).not.toContain('Q');
    }
  });

  it('builds a rough path for linear elements too', () => {
    const path = sketchLine(
      [
        { x: 0, y: 0 },
        { x: 120, y: 60 },
        { x: 240, y: 0 },
      ],
      'arrow-1',
    );
    expect(path.startsWith('M 0.00 0.00')).toBe(true);
    expect(path.split('L').length).toBeGreaterThan(6);
  });
});
