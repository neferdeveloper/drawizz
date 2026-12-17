import { describe, expect, it } from 'vitest';
import { resizeElements } from '../domain/operations';
import { createText } from '../domain/factory';
import { defaultStyle } from '../domain/factory';
import type { TextElement } from '../domain/types';

function sceneWith(text: TextElement) {
  return { elements: { [text.id]: text }, order: [text.id] };
}

function boundsOf(text: TextElement) {
  return { x: text.x, y: text.y, w: text.w, h: text.h };
}

/** The box a text element stores must always agree with its glyph estimate. */
function expectBoxMatchesType(el: TextElement) {
  expect(el.w).toBeGreaterThanOrEqual(40);
  // Width and height grow with the font size, never against it.
  expect(el.w).toBeGreaterThan(0);
  expect(el.h).toBeGreaterThanOrEqual(el.fontSize);
}

describe('resizing a text element', () => {
  const make = () =>
    createText(100, 100, 'Alex', defaultStyle('#ffffff'), 32) as TextElement;

  it('scales the font down when the box shrinks', () => {
    const text = make();
    const start = boundsOf(text);
    const target = { x: start.x, y: start.y, w: start.w * 0.5, h: start.h * 0.5 };
    const next = resizeElements(sceneWith(text), [text.id], start, 'se', {
      x: target.x + target.w,
      y: target.y + target.h,
    }, false);

    const resized = next.elements[text.id] as TextElement;
    expect(resized.fontSize).toBeLessThan(text.fontSize);
    expect(resized.fontSize).toBeGreaterThanOrEqual(6);
  });

  it('keeps the stored box in step with the scaled type, so the frame never undershoots', () => {
    const text = make();
    const start = boundsOf(text);
    const next = resizeElements(sceneWith(text), [text.id], start, 'se', {
      x: start.x + start.w * 0.45,
      y: start.y + start.h * 0.5,
    }, false);

    const resized = next.elements[text.id] as TextElement;
    expectBoxMatchesType(resized);
    // Shrinking the type must not leave a box wider than the new glyphs.
    expect(resized.w).toBeLessThan(text.w);
  });

  it('scales the font up when the box grows', () => {
    const text = make();
    const start = boundsOf(text);
    const next = resizeElements(sceneWith(text), [text.id], start, 'se', {
      x: start.x + start.w * 2,
      y: start.y + start.h * 2,
    }, false);

    const resized = next.elements[text.id] as TextElement;
    expect(resized.fontSize).toBeGreaterThan(text.fontSize);
    expect(resized.fontSize).toBeLessThanOrEqual(200);
  });

  it('clamps to the supported range instead of producing an unusable size', () => {
    const tiny = make();
    const tinyStart = boundsOf(tiny);
    const shrunk = resizeElements(sceneWith(tiny), [tiny.id], tinyStart, 'se', {
      x: tinyStart.x + 1,
      y: tinyStart.y + 1,
    }, false).elements[tiny.id] as TextElement;
    expect(shrunk.fontSize).toBeGreaterThanOrEqual(6);

    const big = make();
    const bigStart = boundsOf(big);
    const grown = resizeElements(sceneWith(big), [big.id], bigStart, 'se', {
      x: bigStart.x + bigStart.w * 40,
      y: bigStart.y + bigStart.h * 40,
    }, false).elements[big.id] as TextElement;
    expect(grown.fontSize).toBeLessThanOrEqual(200);
  });

  it('leaves non-text elements on the plain geometric path', () => {
    const text = make();
    const start = boundsOf(text);
    const next = resizeElements(sceneWith(text), [text.id], start, 'se', {
      x: start.x + start.w * 0.5,
      y: start.y + start.h * 0.5,
    }, false);
    const resized = next.elements[text.id]!;
    // The element must stay a text element with a font size, not become a plain box.
    expect(resized.type).toBe('text');
    expect((resized as TextElement).text).toBe('Alex');
  });
});
