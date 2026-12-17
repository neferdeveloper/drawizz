import { describe, expect, it } from 'vitest';
import {
  classifySymbol,
  curvatureChanges,
  groupStrokes,
  recognizeHandwriting,
  type DrawnStroke,
} from '../domain/handwriting';

function p(x: number, y: number) {
  return { x, y };
}

function stroke(points: { x: number; y: number }[]): DrawnStroke {
  return { points };
}

/** A hand-drawn integral sign: tall, narrow, S-shaped, drawn top to bottom. */
function integralSign(dx = 0, dyOffset = 0): DrawnStroke {
  return stroke(
    [
      [82, 12],
      [74, 18],
      [66, 32],
      [62, 52],
      [62, 72],
      [58, 95],
      [52, 118],
      [48, 142],
      [42, 166],
      [34, 180],
      [24, 184],
    ].map(([x, y]) => p(x! + dx, y! + dyOffset)),
  );
}

describe('the integral sign is recognised by its construction', () => {
  it('counts the two bellies of an S', () => {
    expect(curvatureChanges(integralSign().points)).toBeGreaterThanOrEqual(2);
  });

  it('reads a drawn integral as \\int, not as the letter I', () => {
    // A tall straight stroke is the "I" temptation: same width, same height.
    expect(classifySymbol([integralSign()]).latex).toBe('\\int');
    expect(classifySymbol([integralSign()]).role).toBe('integral');
  });

  it('does not turn a plain tall stroke into an integral', () => {
    const straight = stroke([p(50, 10), p(50, 40), p(50, 80), p(50, 120)]);
    expect(classifySymbol([straight]).latex).not.toBe('\\int');
  });

  it('does not turn a closed tall oval into an integral', () => {
    const oval = stroke([
      p(40, 12),
      p(58, 30),
      p(56, 70),
      p(40, 116),
      p(24, 80),
      p(26, 34),
      p(40, 12),
    ]);
    expect(classifySymbol([oval]).latex).not.toBe('\\int');
  });

  it('keeps an upper limit beside the sign as its own symbol', () => {
    const upper = stroke([p(78, 8), p(96, 6), p(94, 22), p(84, 20), p(80, 28), p(88, 36)]);
    const groups = groupStrokes([integralSign(), upper]);
    expect(groups.length).toBe(2);
  });

  it('reads a limit as the upper bound of the integral', () => {
    const upper = stroke([p(78, 8), p(96, 6), p(94, 22), p(84, 20), p(80, 28), p(88, 36)]);
    const result = recognizeHandwriting([integralSign(), upper]);
    expect(result.latex).toContain('\\int');
    expect(result.latex).toContain('^');
    // A stray mark must not become an empty bound.
    expect(result.latex).not.toContain('^{}');
  });
});

describe('a fraction is recognised by what sits above and below the bar', () => {
  const one = stroke([p(34, 24), p(44, 18), p(44, 66)]);
  const bar = stroke([p(16, 88), p(84, 90)]);
  const two = stroke([p(24, 110), p(38, 100), p(54, 104), p(56, 118), p(24, 148), p(58, 150)]);

  it('keeps the bar as its own symbol instead of gluing it to the numerator', () => {
    // A wide dash is never the dot of an "i"; merging it destroyed the structure.
    expect(groupStrokes([one, bar, two]).length).toBe(3);
  });

  it('builds a fraction when there is ink both above and below', () => {
    const result = recognizeHandwriting([one, bar, two]);
    expect(result.latex.startsWith('\\frac{')).toBe(true);
  });

  it('does not build a fraction from a dash with ink on one side only', () => {
    const minus = stroke([p(50, 74), p(92, 76)]);
    const result = recognizeHandwriting([one, minus]);
    expect(result.latex).not.toContain('\\frac');
  });
});
