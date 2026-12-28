import { describe, expect, it } from 'vitest';
import { inkForDocument } from '../utils/clipboard';
import { alphaOf, documentFill, parseRgba } from '../domain/color';
import { createScene, createShape, createText, INK, MUTED } from '../domain/factory';
import type { Element, SceneDoc } from '../domain/types';

/**
 * A board drawn in the dark theme carries near-white strokes. Pasted onto the white page
 * of LibreOffice or Word that reads as washed out, which is exactly the complaint this
 * guards: the picture leaving the app must be re-inked for a document.
 */

function board(elements: Element[]): SceneDoc {
  const doc = createScene('Doc');
  doc.elements = {};
  doc.order = [];
  for (const el of elements) {
    doc.elements[el.id] = el;
    doc.order.push(el.id);
  }
  return doc;
}

describe('ink for documents', () => {
  it('turns the dark-theme ink into something readable on white', () => {
    const shape = { ...createShape('rectangle', 0, 0, 100, 60), id: 'a' };
    expect(shape.style.stroke).toBe(INK.dark);

    const out = inkForDocument(board([shape]));
    expect(out.elements.a!.style.stroke).toBe(INK.light);
  });

  it('also fixes muted captions and text elements', () => {
    const caption = {
      ...createShape('rectangle', 0, 0, 100, 60),
      id: 'cap',
      style: { ...createShape('rectangle', 0, 0, 100, 60).style, stroke: MUTED.dark },
    };
    const text = { ...createText(0, 0, 'Not'), id: 'txt' };
    const out = inkForDocument(board([caption, text]));
    expect(out.elements.cap!.style.stroke).toBe(MUTED.light);
    expect(out.elements.txt!.style.stroke).toBe(INK.light);
  });

  it('leaves colours the user picked by hand alone', () => {
    const custom = {
      ...createShape('rectangle', 0, 0, 100, 60),
      id: 'c',
      style: { ...createShape('rectangle', 0, 0, 100, 60).style, stroke: '#ff6b6b' },
    };
    const out = inkForDocument(board([custom]));
    expect(out.elements.c!.style.stroke).toBe('#ff6b6b');
  });

  it('is a no-op on a board that is already document-safe', () => {
    const base = createShape('rectangle', 0, 0, 100, 60);
    const shape = { ...base, id: 'light', style: { ...base.style, stroke: INK.light } };
    const doc = board([shape]);
    expect(inkForDocument(doc)).toBe(doc);
  });
});

/**
 * Template fills are low-alpha washes tuned for the dark canvas. Composited on white they
 * land within a few points of #fff, so a pasted board looks colourless even though the
 * fills are present.
 */
describe('document fills', () => {
  it('strengthens a faint wash so it survives a white page', () => {
    const boosted = documentFill('rgba(90, 169, 255, 0.16)');
    const parsed = parseRgba(boosted);
    expect(parsed).not.toBeNull();
    expect(parsed!.a).toBeGreaterThanOrEqual(0.3);
    // The hue is preserved: same channels, only the alpha moved.
    expect(parsed!.r).toBe(90);
    expect(parsed!.g).toBe(169);
    expect(parsed!.b).toBe(255);
  });

  it('leaves an already-visible fill alone', () => {
    expect(documentFill('rgba(90, 169, 255, 0.7)')).toBe('rgba(90, 169, 255, 0.7)');
  });

  it('never makes a stronger fill paler than a weaker one', () => {
    let previous = 0;
    for (let alpha = 0.02; alpha <= 1; alpha += 0.02) {
      const shown = alphaOf(documentFill(`rgba(90, 169, 255, ${alpha.toFixed(2)})`));
      expect(shown).toBeGreaterThanOrEqual(previous);
      previous = shown;
    }
  });

  it('ignores opaque, transparent and unparseable values', () => {
    expect(documentFill('#ff0000')).toBe('#ff0000');
    expect(documentFill('transparent')).toBe('transparent');
    expect(documentFill('rgba(0,0,0,0)')).toBe('rgba(0,0,0,0)');
  });

  it('applies the boost through inkForDocument', () => {
    const base = createShape('rectangle', 0, 0, 100, 60);
    const shape = { ...base, id: 'f', style: { ...base.style, fill: 'rgba(255, 180, 84, 0.22)' } };
    const out = inkForDocument(board([shape]));
    expect(parseRgba(out.elements.f!.style.fill)!.a).toBeGreaterThan(0.3);
  });
});
