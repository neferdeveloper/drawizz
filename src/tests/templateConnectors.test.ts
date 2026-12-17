import { describe, expect, it } from 'vitest';
import { TEMPLATES } from '../domain/templates';
import { setActiveLang } from '../i18n';
import type { Element, LinearElement } from '../domain/types';

/**
 * Connectors must read as links between shapes, not as strokes drawn across them.
 * A shaft that reaches deep inside a body sits on top of its label and fill, which is
 * exactly the "the lines overflow" complaint this guards against.
 */

const SHAPE_TYPES = new Set(['rectangle', 'ellipse', 'diamond', 'star', 'triangle', 'pentagon']);

function isContainer(el: Element): boolean {
  return (
    el.type === 'rectangle' &&
    el.style.fill === 'transparent' &&
    !(el as { label?: unknown }).label
  );
}

/** Inside the drawn body, not just the bounding box, with a pixel of tolerance. */
function deepInside(x: number, y: number, el: Element, pad = 3): boolean {
  const cx = el.x + el.w / 2;
  const cy = el.y + el.h / 2;
  const rx = el.w / 2 - pad;
  const ry = el.h / 2 - pad;
  if (rx <= 0 || ry <= 0) return false;
  const nx = (x - cx) / rx;
  const ny = (y - cy) / ry;
  switch (el.type) {
    case 'ellipse':
      return nx * nx + ny * ny < 1;
    case 'diamond':
      return Math.abs(nx) + Math.abs(ny) < 1;
    default:
      return Math.abs(nx) < 1 && Math.abs(ny) < 1;
  }
}

describe('templates: connectors stay outside shape bodies', () => {
  for (const lang of ['en', 'tr'] as const) {
    for (const theme of ['light', 'dark'] as const) {
      it(`no stroke crosses a shape (${lang}/${theme})`, () => {
        setActiveLang(lang);
        const offenders: string[] = [];
        for (const tpl of TEMPLATES) {
          const els = tpl.build(theme);
          const lines = els.filter(
            (e): e is LinearElement => e.type === 'arrow' || e.type === 'line',
          );
          for (const lin of lines) {
            // Only shapes painted BEFORE the stroke can be covered by it.
            const linIndex = els.indexOf(lin);
            const beneath = els.filter(
              (e, i) => i < linIndex && SHAPE_TYPES.has(e.type) && !isContainer(e),
            );
            if (beneath.length === 0) continue;
            const pts = lin.points.map((p) => ({ x: lin.x + p.x, y: lin.y + p.y }));
            for (let i = 0; i < pts.length - 1; i++) {
              const a = pts[i]!;
              const b = pts[i + 1]!;
              for (let s = 1; s < 40; s++) {
                const t = s / 40;
                const x = a.x + (b.x - a.x) * t;
                const y = a.y + (b.y - a.y) * t;
                for (const shape of beneath) {
                  if (deepInside(x, y, shape)) {
                    const label = (shape as { label?: { text?: string } }).label?.text ?? '';
                    offenders.push(
                      `${tpl.id}: ${lin.type} crosses ${shape.type}${label ? ` "${label}"` : ''}`,
                    );
                  }
                }
              }
            }
          }
        }
        expect([...new Set(offenders)]).toEqual([]);
      });
    }
  }
});

describe('templates: every card is reachable and unique', () => {
  it('has no duplicate ids and each builds a non-empty scene', () => {
    const ids = TEMPLATES.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const tpl of TEMPLATES) {
      expect(tpl.build('light').length).toBeGreaterThan(0);
    }
  });
});
