import { describe, expect, it } from 'vitest';
import { classifySymbol, groupStrokes, recognizeHandwriting } from '../domain/handwriting';
import { compileSpoken } from '../domain/spokenMath';
import { layoutFormula } from '../domain/formula';
import type { Point } from '../domain/types';

const p = (x: number, y: number): Point => ({ x, y });

const line = (x1: number, y1: number, x2: number, y2: number, steps = 10): Point[] => {
  const out: Point[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    out.push(p(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t));
  }
  return out;
};

const arcPts = (
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  from: number,
  to: number,
  steps = 22,
): Point[] => {
  const out: Point[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = from + ((to - from) * i) / steps;
    out.push(p(cx + Math.cos(t * Math.PI * 2) * rx, cy + Math.sin(t * Math.PI * 2) * ry));
  }
  return out;
};

/** Slight jitter, as a real hand never draws twice the same. */
const jitter = (pts: Point[], amount = 1.2): Point[] =>
  pts.map((pt, i) => p(pt.x + Math.sin(i * 1.7) * amount, pt.y + Math.cos(i * 2.3) * amount));

const minus = (x: number, y: number, w = 34) => jitter(line(x, y, x + w, y));
const plus = (x: number, y: number, s = 30) => [jitter(line(x, y - s / 2, x, y + s / 2)), jitter(line(x - s / 2, y, x + s / 2, y))];
const equals = (x: number, y: number, w = 34) => [jitter(line(x, y - 5, x + w, y - 5)), jitter(line(x, y + 5, x + w, y + 5))];

describe('handwriting recognition', () => {
  it('reads a single minus sign', () => {
    const result = classifySymbol([{ points: minus(0, 0) }]);
    expect(result.latex).toBe('-');
    expect(result.confidence).toBeGreaterThan(0.5);
  });

  it('reads a plus sign as two strokes', () => {
    const strokes = plus(0, 0).map((points) => ({ points }));
    const result = classifySymbol(strokes);
    expect(result.latex).toBe('+');
  });

  it('reads an equals sign as two strokes', () => {
    const strokes = equals(0, 0).map((points) => ({ points }));
    const result = classifySymbol(strokes);
    expect(result.latex).toBe('=');
  });

  it('reads an x', () => {
    const strokes = [
      { points: jitter(line(0, 0, 30, 30)) },
      { points: jitter(line(30, 0, 0, 30)) },
    ];
    expect(classifySymbol(strokes).latex).toBe('x');
  });

  it('groups the two bars of "=" into one symbol', () => {
    const strokes = equals(100, 100).map((points) => ({ points }));
    const groups = groupStrokes(strokes);
    expect(groups).toHaveLength(1);
  });

  it('keeps separate letters on one line apart', () => {
    const strokes = [
      { points: jitter(arcPts(10, 50, 9, 13, 0.6, 1.4)) },
      { points: jitter(arcPts(60, 50, 9, 13, 0.6, 1.4)) },
    ];
    expect(groupStrokes(strokes)).toHaveLength(2);
  });

  it('builds a simple sum from drawn symbols', () => {
    const strokes = [
      { points: arcPts(20, 50, 9, 13, 0.6, 1.4) }, // c
      { points: plus(60, 50)[0]! },
      { points: plus(60, 50)[1]! },
      { points: arcPts(110, 50, 9, 13, 0.6, 1.4) }, // c
    ];
    const result = recognizeHandwriting(strokes);
    expect(result.latex.replace(/\s/g, '')).toBe('c+c');
    expect(result.confidence).toBeGreaterThan(0);
  });

  it('turns a drawn bar with things above and below into a fraction', () => {
    const one = (x: number, top: number) => [
      { points: jitter(line(x - 6, top + 6, x, top, 6)) },
      { points: jitter(line(x, top, x, top + 26, 10)) },
    ];
    const strokes = [
      ...one(24, 4), // a "1" above the bar
      { points: minus(10, 44, 46) }, // the fraction bar
      ...one(24, 60), // a "1" below the bar
    ];
    const result = recognizeHandwriting(strokes);
    expect(result.latex).toContain('\\frac');
  });

  it('gives every recognised formula a layout that does not throw', () => {
    const result = recognizeHandwriting([
      { points: jitter(line(0, 10, 30, 10)) },
      { points: plus(60, 20)[0]! },
      { points: plus(60, 20)[1]! },
      { points: jitter(line(100, 20, 100, 40)) },
    ]);
    expect(() => layoutFormula(result.latex, 30)).not.toThrow();
  });

  it('reports empty input instead of inventing a formula', () => {
    expect(recognizeHandwriting([]).empty).toBe(true);
    expect(recognizeHandwriting([{ points: [p(0, 0)] }]).empty).toBe(true);
  });

  it('drops single-point noise that a palm touch would leave', () => {
    const groups = groupStrokes([{ points: [p(5, 5)] }, { points: minus(40, 40) }]);
    expect(groups).toHaveLength(1);
  });

  it('recognised output is valid formula source the engine can lay out', () => {
    for (const phrase of ['a bölü b', 'integralin üst sınırı 5, alt sınırı 2']) {
      const built = compileSpoken(phrase).source;
      expect(layoutFormula(built, 32).w).toBeGreaterThan(0);
    }
  });
});
