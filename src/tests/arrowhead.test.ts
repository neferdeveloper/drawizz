import { describe, expect, it } from 'vitest';
import { createLinear, createScene, defaultStyle } from '../domain/factory';
import { arrowheadPoints, linearShaft } from '../domain/render';
import { sceneToSvg } from '../domain/exporters';
import { pointInPolygon } from '../domain/geometry';
import type { LinearElement, Point } from '../domain/types';

const arrow = (length: number, strokeWidth: number, arrowhead: 'end' | 'both' | 'none' = 'end') =>
  ({
    ...createLinear('arrow', { x: 0, y: 0 }, { x: length, y: 0 }, {
      ...defaultStyle('#123456'),
      strokeWidth,
    }),
    arrowhead,
  }) as LinearElement;

const corners = (points: string): Point[] =>
  points.split(' ').map((pair) => {
    const [x, y] = pair.split(',').map(Number);
    return { x: x!, y: y! };
  });

describe('arrow tips', () => {
  it('keeps the rounded end of the line inside the head at every width', () => {
    for (const width of [1, 2, 3, 4, 8, 16]) {
      const el = arrow(240, width);
      const head = corners(arrowheadPoints(el, 'end'));
      const end = linearShaft(el).at(-1)!;
      // The round cap reaches half a stroke past the end, in every forward direction.
      for (const angle of [-90, -60, -30, 0, 30, 60, 90]) {
        const rad = (angle * Math.PI) / 180;
        const edge = {
          x: end.x + (Math.cos(rad) * width) / 2,
          y: end.y + (Math.sin(rad) * width) / 2,
        };
        expect(pointInPolygon(edge, head), `${width}px at ${angle}°`).toBe(true);
      }
    }
  });

  it('still points at exactly the same spot', () => {
    expect(corners(arrowheadPoints(arrow(240, 8), 'end'))[0]).toEqual({ x: 240, y: 0 });
  });

  it('shrinks the head of a short arrow so that a line remains', () => {
    for (const heads of ['end', 'both'] as const) {
      const el = arrow(12, 8, heads);
      const shaft = linearShaft(el);
      expect(shaft.at(-1)!.x).toBeGreaterThan(shaft[0]!.x);
      for (const at of ['start', 'end'] as const) {
        for (const p of corners(arrowheadPoints(el, at))) {
          expect(p.x).toBeGreaterThanOrEqual(-0.01);
          expect(p.x).toBeLessThanOrEqual(12.01);
        }
      }
    }
  });

  it('leaves plain lines at full length and exports what is drawn', () => {
    expect(linearShaft(arrow(100, 4, 'none')).at(-1)).toEqual({ x: 100, y: 0 });
    const el = arrow(240, 8);
    const svg = sceneToSvg({ ...createScene('A'), elements: { [el.id]: el }, order: [el.id] });
    const drawn = corners(/<polyline points="([^"]+)"/.exec(svg)![1]!).at(-1)!;
    expect(drawn.x).toBeCloseTo(linearShaft(el).at(-1)!.x, 1);
  });
});
