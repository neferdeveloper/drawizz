import { describe, expect, it } from 'vitest';
import { rankSymbols, recognizeHandwriting } from '../domain/handwriting';
import type { Point } from '../domain/types';

const p = (x: number, y: number): Point => ({ x, y });

/**
 * The shape from a real user drawing: a "u" bowl with a tail dropping down to the left.
 * It was read as "c" before single-stroke y/u/v templates existed, because only the top
 * curve matched anything.
 */
const drawnY: Point[] = [
  p(150, 60), p(148, 90), p(150, 120), p(158, 145), p(175, 160),
  p(196, 162), p(212, 150), p(220, 128), p(222, 100), p(222, 70),
  p(220, 95), p(214, 125), p(202, 150), p(185, 170), p(163, 182),
  p(140, 186), p(120, 184),
];

/** A plain single-stroke "u", which is the same bowl without the descender. */
const drawnU: Point[] = [
  p(150, 60), p(149, 95), p(151, 125), p(157, 146), p(170, 156),
  p(186, 158), p(202, 152), p(212, 138), p(217, 116), p(219, 60),
];

const drawnV: Point[] = [p(140, 60), p(160, 130), p(180, 168), p(200, 130), p(220, 60)];

describe('handwritten letters with descenders', () => {
  it('reads a one-stroke "y" as y, not as c', () => {
    const ranked = rankSymbols([{ points: drawnY }]);
    expect(ranked[0]!.latex).toBe('y');
  });

  it('reads a one-stroke "u"', () => {
    expect(rankSymbols([{ points: drawnU }])[0]!.latex).toBe('u');
  });

  it('reads a one-stroke "v"', () => {
    expect(rankSymbols([{ points: drawnV }])[0]!.latex).toBe('v');
  });

  it('offers alternatives for a single symbol, so a misread is one tap to fix', () => {
    const result = recognizeHandwriting([{ points: drawnY }]);
    expect(result.alternatives.length).toBeGreaterThan(1);
    // The winner is first, and no reading is repeated.
    const labels = result.alternatives.map((item) => item.latex);
    expect(labels[0]).toBe(result.latex);
    expect(new Set(labels).size).toBe(labels.length);
  });

  it('does not offer alternatives for a whole multi-symbol formula', () => {
    const strokes = [
      { points: drawnV },
      { points: [p(300, 70), p(340, 70)] },
      { points: [p(320, 50), p(320, 90)] },
    ];
    const result = recognizeHandwriting(strokes);
    expect(result.alternatives).toEqual([]);
  });
});
