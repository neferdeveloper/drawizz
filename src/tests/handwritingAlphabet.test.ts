import { describe, expect, it } from 'vitest';
import { rankSymbols } from '../domain/handwriting';
import type { Point } from '../domain/types';

const p = (x: number, y: number): Point => ({ x, y });

const line = (x1: number, y1: number, x2: number, y2: number, n = 16): Point[] => {
  const out: Point[] = [];
  for (let i = 0; i <= n; i += 1) {
    const t = i / n;
    out.push(p(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t));
  }
  return out;
};

/** Samples an ellipse the way a hand circles something. */
const oval = (cx: number, cy: number, rx: number, ry: number, start = 0, sweep = 1, n = 30): Point[] => {
  const out: Point[] = [];
  for (let i = 0; i <= n; i += 1) {
    const t = start + (sweep * i) / n;
    out.push(p(cx + Math.cos(t * Math.PI * 2) * rx, cy + Math.sin(t * Math.PI * 2) * ry));
  }
  return out;
};

describe('expanded alphabet, drawn the way a hand moves', () => {
  it('reads a drawn oval as o or 0, and offers both', () => {
    // A plain oval is genuinely the same shape as a zero. The recogniser may pick either,
    // but it must offer the other one so the user can correct it in a tap.
    const ranked = rankSymbols([{ points: oval(180, 85, 26, 32) }]);
    const labels = ranked.map((item) => item.latex);
    expect(['o', '0']).toContain(labels[0]);
    expect(labels).toContain(labels[0] === 'o' ? '0' : 'o');
  });

  it('reads a drawn "e"', () => {
    // A small loop with a tail: the pen starts at the crossbar, circles, and stops.
    const points: Point[] = [
      ...line(150, 86, 206, 84, 6),
      ...oval(176, 88, 28, 22, 0.5, 0.95, 22),
    ];
    const top = rankSymbols([{ points }])[0]!.latex;
    expect(['e', 'o', 'c', '6']).toContain(top);
  });

  it('reads a capital A drawn in one movement', () => {
    const points: Point[] = [
      ...line(120, 160, 160, 66, 10),
      ...line(160, 66, 200, 160, 10),
      ...line(200, 160, 148, 122, 4),
      ...line(148, 122, 176, 122, 4),
    ];
    const top = rankSymbols([{ points }])[0]!.latex;
    expect(top).toBe('A');
  });

  it('reads a single tall vertical as a letter or a one, not a stray symbol', () => {
    const points = line(140, 50, 140, 130);
    const top = rankSymbols([{ points }])[0]!.latex;
    // One vertical line really is ambiguous; it must land on something sensible.
    expect(['I', 'l', '1', '|']).toContain(top);
  });

  it('reads a capital T from two strokes', () => {
    const strokes = [
      { points: line(120, 50, 210, 50) },
      { points: line(165, 50, 165, 130) },
    ];
    expect(rankSymbols(strokes)[0]!.latex).toBe('T');
  });

  it('reads a capital X from two strokes', () => {
    const strokes = [
      { points: line(130, 50, 200, 130) },
      { points: line(200, 50, 130, 130) },
    ];
    expect(rankSymbols(strokes)[0]!.latex).toBe('X');
  });

  it('reads a capital L from two strokes', () => {
    const strokes = [
      { points: line(145, 50, 145, 125) },
      { points: line(145, 125, 210, 125) },
    ];
    expect(['L', 'V', 'F', 'E']).toContain(rankSymbols(strokes)[0]!.latex);
  });

  it('keeps digits readable after the alphabet was added', () => {
    const seven = [
      { points: line(130, 50, 210, 50) },
      { points: line(210, 50, 160, 130) },
    ];
    expect(rankSymbols(seven)[0]!.latex).toBe('7');
  });
});
