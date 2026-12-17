import { describe, expect, it } from 'vitest';
import {
  directionReversals,
  groupStrokes,
  looksLikeIntegralStroke,
  rankSymbols,
  recognizeHandwriting,
  type DrawnStroke,
} from '../domain/handwriting';

function p(x: number, y: number) {
  return { x, y };
}

function stroke(points: { x: number; y: number }[]): DrawnStroke {
  return { points };
}

/** Hand-drawn digits as a tablet actually records them: a handful of points. */
const DIGITS: Record<string, { x: number; y: number }[]> = {
  '2': [p(26, 28), p(34, 16), p(52, 12), p(68, 22), p(70, 40), p(56, 58), p(24, 86), p(78, 88)],
  '3': [p(28, 20), p(44, 12), p(62, 18), p(58, 36), p(44, 44), p(62, 52), p(66, 70), p(52, 82), p(32, 78)],
  '5': [p(66, 14), p(34, 14), p(32, 42), p(48, 38), p(62, 46), p(64, 64), p(50, 76), p(34, 72)],
  '6': [p(58, 14), p(42, 22), p(32, 40), p(32, 64), p(44, 80), p(58, 74), p(60, 56), p(46, 48), p(34, 56)],
  '9': [p(54, 16), p(68, 26), p(66, 44), p(52, 52), p(38, 46), p(36, 30), p(50, 20)],
};

describe('hand-written digits', () => {
  for (const [digit, points] of Object.entries(DIGITS)) {
    it(`reads a drawn "${digit}"`, () => {
      // These are quick, few-point drawings. Before the straight-segment variants and the
      // corrected proportions, 2 read as F, 3 as 1, 5 as I, 6 as j and 9 as o.
      expect(rankSymbols([stroke(points)])[0]!.latex).toBe(digit);
    });
  }
});

describe('an integral drawn quickly still reads as an integral', () => {
  const sparse = stroke([p(74, 10), p(58, 60), p(54, 120), p(66, 155), p(30, 182)]);

  it('sees the sideways reversals that curvature cannot resolve', () => {
    // Five points are too few for the turning-angle test; the S still crosses back.
    expect(directionReversals(sparse.points)).toBeGreaterThanOrEqual(2);
    expect(looksLikeIntegralStroke(sparse.points)).toBe(true);
  });

  it('reads the sparse sign as \\int rather than as a "1"', () => {
    const result = recognizeHandwriting([sparse]);
    expect(result.latex).toBe('\\int');
  });

  it('does not claim a wide digit as an integral just because it reverses', () => {
    // A written "2" also crosses back sideways; its proportions rule it out.
    const two = stroke(DIGITS['2']!);
    expect(looksLikeIntegralStroke(two.points)).toBe(true);
    expect(recognizeHandwriting([two]).latex).not.toBe('\\int');
  });
});

describe('a short bar still makes a fraction', () => {
  it('builds 1/2 from a short dash between the digits', () => {
    const one = stroke([p(30, 20), p(40, 14), p(40, 58)]);
    const shortBar = stroke([p(20, 70), p(52, 72)]);
    const two = stroke([p(18, 88), p(30, 80), p(44, 84), p(46, 96), p(18, 124), p(48, 126)]);

    expect(groupStrokes([one, shortBar, two]).length).toBe(3);
    expect(recognizeHandwriting([one, shortBar, two]).latex).toBe('\\frac{1}{2}');
  });
});
