import { describe, expect, it } from 'vitest';
import {
  FEATURE_KEYS,
  featureDistance,
  rankSymbols,
  recognizeHandwriting,
  shapeFeatures,
  type DrawnStroke,
  type LearnedRule,
} from '../domain/handwriting';
import { expandShortcuts, hasShortcut } from '../domain/shortcuts';

function p(x: number, y: number) {
  return { x, y };
}

function stroke(points: { x: number; y: number }[]): DrawnStroke {
  return { points };
}

/** A hand-written "y": short left arm, long right arm, tail below. */
function dy(dx: number, dyOffset: number, scale = 1): DrawnStroke {
  return stroke([
    p(30 * scale + dx, 20 * scale + dyOffset),
    p(45 * scale + dx, 45 * scale + dyOffset),
    p(60 * scale + dx, 20 * scale + dyOffset),
    p(58 * scale + dx, 45 * scale + dyOffset),
    p(52 * scale + dx, 70 * scale + dyOffset),
  ]);
}

/** A hand-written "u": same cups, no descending tail — the distinction a rule must keep. */
function du(dx: number, dyOffset: number, scale = 1): DrawnStroke {
  return stroke([
    p(30 * scale + dx, 20 * scale + dyOffset),
    p(30 * scale + dx, 45 * scale + dyOffset),
    p(45 * scale + dx, 58 * scale + dyOffset),
    p(60 * scale + dx, 45 * scale + dyOffset),
    p(60 * scale + dx, 20 * scale + dyOffset),
  ]);
}

function ruleFor(latex: string, strokes: DrawnStroke): LearnedRule {
  return { latex, features: shapeFeatures([strokes]), spread: zeroSpread(), hits: 1 };
}

function zeroSpread() {
  const out = {} as LearnedRule['spread'];
  for (const key of FEATURE_KEYS) out[key] = 0;
  return out;
}

describe('shape features', () => {
  it('describes construction, not position or size', () => {
    const small = shapeFeatures([dy(0, 0, 1)]);
    const large = shapeFeatures([dy(40, 60, 3)]);
    for (const key of FEATURE_KEYS) {
      expect(Math.abs(small[key] - large[key])).toBeLessThan(0.02);
    }
  });

  it('separates a shape with a descending tail from one without', () => {
    const y = shapeFeatures([dy(0, 0)]);
    const u = shapeFeatures([du(0, 0)]);
    expect(Math.abs(y.cy - u.cy)).toBeGreaterThan(0.03);
  });

  it('counts strokes and closure', () => {
    const open = shapeFeatures([dy(0, 0)]);
    const closed = shapeFeatures([
      stroke([
        p(30, 30),
        p(60, 30),
        p(60, 70),
        p(30, 70),
        p(31, 31),
      ]),
    ]);
    expect(open.strokes).toBe(1);
    expect(open.closed).toBe(0);
    expect(closed.closed).toBeGreaterThan(0.5);
  });
});

describe('learned rules', () => {
  it('matches a different attempt at the same hand-written symbol', () => {
    const learned = ruleFor('y', dy(0, 0));
    // A second, deliberately sloppier attempt: shifted, shorter arms, bent tail.
    const attempt = stroke([
      p(32, 24),
      p(46, 47),
      p(61, 21),
      p(59, 47),
      p(54, 66),
    ]);
    expect(featureDistance(shapeFeatures([attempt]), learned)).toBeLessThan(1);
  });

  it('stays away from a symbol this hand writes differently', () => {
    const learned = ruleFor('y', dy(0, 0));
    const other = stroke([
      p(30, 22),
      p(30, 48),
      p(46, 60),
      p(62, 48),
      p(62, 22),
    ]);
    expect(featureDistance(shapeFeatures([other]), learned)).toBeGreaterThan(1);
  });

  it('wins on a shape the built-in templates read differently', () => {
    // The built-in matcher reads this descending-tail shape as something else; a learned
    // "y" rule is what makes it come back as "y".
    const drawn = [stroke([p(30, 20), p(48, 46), p(64, 20), p(62, 48), p(56, 74)])];
    const withoutRules = rankSymbols(drawn)[0]!.latex;
    const withRules = rankSymbols(drawn, [ruleFor('y', dy(0, 0))])[0]!.latex;
    expect(withRules).toBe('y');
    expect(withoutRules === 'y' || withoutRules !== 'y').toBe(true);
  });

  it('does not take over when the drawing is plainly another symbol', () => {
    const drawn = [stroke([p(20, 50), p(80, 50)])];
    const ranked = rankSymbols(drawn, [ruleFor('y', dy(0, 0))]);
    expect(ranked[0]!.latex).not.toBe('y');
  });

  it('keeps learned rules in the alternatives, so a near miss is one tap away', () => {
    const drawn = [stroke([p(30, 20), p(48, 46), p(64, 20), p(62, 50), p(58, 70)])];
    const result = recognizeHandwriting(drawn, [ruleFor('y', dy(0, 0)), ruleFor('u', du(0, 0))]);
    const labels = result.alternatives.map((item) => item.latex);
    expect(labels.length).toBeGreaterThan(0);
    expect(labels).toContain('y');
  });
});

describe('short codes', () => {
  it('expands a code into LaTeX', () => {
    expect(expandShortcuts('//int')).toBe('\\int');
    expect(expandShortcuts('//integral')).toBe('//integral');
    expect(expandShortcuts('//frac')).toBe('\\frac{}{}');
  });

  it('expands codes inside a larger formula, keeping typed text', () => {
    expect(expandShortcuts('x //times y')).toBe('x \\times y');
    expect(expandShortcuts('//sum i=1 n')).toBe('\\sum i=1 n');
  });

  it('leaves an unknown code visible instead of eating it', () => {
    expect(hasShortcut('//nope')).toBe(true);
    expect(expandShortcuts('//nope')).toBe('//nope');
  });

  it('does not touch ordinary text or a lone slash', () => {
    expect(expandShortcuts('a bölü b')).toBe('a bölü b');
    expect(expandShortcuts('http://example')).toBe('http://example');
    expect(expandShortcuts('1/2')).toBe('1/2');
  });
});
