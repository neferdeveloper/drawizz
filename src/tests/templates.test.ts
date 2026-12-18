import { describe, expect, it } from 'vitest';
import { layoutFormula } from '../domain/formula';
import { TEMPLATES } from '../domain/templates';
import { sceneToSvg } from '../domain/exporters';
import { createScene } from '../domain/factory';
import { boundsOfElements, elementCenter, hitTest } from '../domain/geometry';
import { pyramidBandTops, pyramidRowAt, pyramidRows } from '../domain/render';
import { validateScene } from '../domain/validate';
import type { Element, ShapeElement } from '../domain/types';

function docFor(elements: Element[]) {
  const base = createScene('Template');
  const map: Record<string, Element> = {};
  for (const el of elements) map[el.id] = el;
  return { ...base, elements: map, order: elements.map((el) => el.id) };
}

describe('templates', () => {
  it('builds valid, non-empty boards for every theme', () => {
    for (const theme of ['light', 'dark'] as const) {
      for (const template of TEMPLATES) {
        const elements = template.build(theme);
        expect(elements.length, template.id).toBeGreaterThan(0);
        const ids = new Set(elements.map((el) => el.id));
        expect(ids.size, `${template.id} duplicate ids`).toBe(elements.length);
        if (template.category === 'math') {
          const formulas = elements.filter((el) => el.type === 'formula');
          expect(formulas.length).toBeGreaterThan(0);
          for (const el of formulas)
            expect(layoutFormula(el.source, el.fontSize).error, el.source).toBeUndefined();
        }
        const result = validateScene(docFor(elements));
        expect(result.ok, `${template.id} should validate`).toBe(true);
        const bounds = boundsOfElements(elements);
        expect(bounds && bounds.w > 0 && bounds.h > 0).toBe(true);
      }
    }
  });

  it('can insert the same template twice without id collisions', () => {
    for (const template of TEMPLATES) {
      const first = new Set(template.build('light').map((el) => el.id));
      const second = template.build('light');
      expect(
        second.some((el) => first.has(el.id)),
        template.id,
      ).toBe(false);
    }
  });
  it('places the Venn intersection inside all three circles', () => {
    const shapes = TEMPLATES.find((t) => t.id === 'venn')!.build('light');
    const circles = shapes.filter((el) => el.type === 'ellipse');
    const label = shapes.find((el) => el.type === 'text' && el.text.includes('∩'))!;
    expect(circles).toHaveLength(3);
    for (const circle of circles) {
      const c = elementCenter(circle),
        m = elementCenter(label);
      expect(Math.hypot(c.x - m.x, c.y - m.y)).toBeLessThan(circle.w / 2);
    }
  });

  it.each(['lean', 'businessmodel'])('%s aligns all nine blocks to the same outer edges', (id) => {
    const boxes = TEMPLATES.find((t) => t.id === id)!
      .build('light')
      .filter((el) => el.type === 'rectangle');
    expect(boxes).toHaveLength(9);
    const upper = boundsOfElements(boxes.slice(0, 7))!;
    const lower = boundsOfElements(boxes.slice(7))!;
    expect(upper.x).toBe(lower.x);
    expect(upper.w).toBe(lower.w);
    expect(upper.y + upper.h).toBeLessThan(lower.y);
  });

  it.each([
    ['businessmodel', ['Strategyzer.com']],
    ['lean', ['Ash Maurya', 'Strategyzer.com']],
  ] as const)('%s displays its source credits below the boxes and exports them', (id, credits) => {
    const elements = TEMPLATES.find((t) => t.id === id)!.build('light');
    const body = boundsOfElements(elements.filter((el) => el.type === 'rectangle'))!;
    const svg = sceneToSvg(docFor(elements));
    for (const credit of credits) {
      const entry = elements.find((el) => el.type === 'text' && el.text.includes(credit));
      expect(entry?.y).toBeGreaterThan(body.y + body.h);
      expect(svg).toContain(credit);
    }
  });

  it('fits all Gantt tasks under the four week headers', () => {
    const scene = TEMPLATES.find((t) => t.id === 'gantt')!.build('light');
    const guides = scene.filter((el) => el.type === 'line');
    const bars = scene.filter((el) => el.type === 'rectangle');
    expect(guides).toHaveLength(5);
    expect(bars).toHaveLength(5);
    for (const task of bars) {
      expect(task.x).toBeGreaterThanOrEqual(guides[0]!.x);
      expect(task.x + task.w).toBeLessThanOrEqual(guides[4]!.x);
    }
  });

  it('ships the expected catalogue', () => {
    const ids = TEMPLATES.map((template) => template.id);
    expect(ids).toEqual([
      'flowchart',
      'pyramid',
      'mindmap',
      'kanban',
      'orgchart',
      'timeline',
      'matrix',
      'cycle',
      'funnel',
      'venn',
      'fishbone',
      'gantt',
      'swimlane',
      'fivewhy',
      'decisiontree',
      'table',
      'retro',
      'brainstorm',
      'journey',
      'proscons',
      'icebreaker',
      'empathy',
      'impacteffort',
      'sprint',
      'okr',
      'storymap',
      'raid',
      'businessmodel',
      'lean',
      'roadmap',
      'moscow',
      'architecture',
      'wireframe',
      'persona',
      'raci',
      'integrals',
      'derivatives',
      'quadratic',
      'unitcircle',
      'ideaflow',
      'cornell',
      'weekplan',
      'mistakes',
    ]);
  });
});

describe('pyramid element', () => {
  const pyramid = (): ShapeElement => {
    const built = TEMPLATES.find((template) => template.id === 'pyramid')!.build('dark');
    return built[0] as ShapeElement;
  };

  it('stores the level labels', () => {
    const el = pyramid();
    expect(el.type).toBe('pyramid');
    expect(el.rows).toEqual(['Vision', 'Strategy', 'Tactics', 'Operations', 'Daily work']);
  });

  it('is selectable inside the triangle but not in the empty corners', () => {
    const el = pyramid();
    const scene = { [el.id]: el };
    const order = [el.id];
    const inside = hitTest(scene, order, { x: el.x + el.w / 2, y: el.y + el.h * 0.9 });
    expect(inside?.id).toBe(el.id);
    const corner = hitTest(scene, order, { x: el.x + 2, y: el.y + el.h * 0.5 });
    expect(corner).toBeNull();
  });

  it('keeps a 2-8 level range', () => {
    const el = pyramid();
    expect(validateScene(docFor([el])).ok).toBe(true);
    const tooMany = { ...el, rows: Array.from({ length: 9 }, (_, i) => `L${i}`) };
    expect(validateScene(docFor([tooMany])).ok).toBe(false);
    const tooFew = { ...el, rows: ['only one'] };
    expect(validateScene(docFor([tooFew])).ok).toBe(false);
  });

  it('maps a click to the band that is actually drawn there', () => {
    const el = pyramid();
    const drawn = pyramidRows(el);
    const { tops, n } = pyramidBandTops(el);
    expect(drawn).toHaveLength(n);
    for (let index = 0; index < n; index += 1) {
      const yTop = tops[index]!;
      const yBottom = index === n - 1 ? el.y + el.h : tops[index + 1]!;
      // A click at the band's vertical midpoint, on the centre line, is inside both the
      // band and the triangle.
      const mid = (yTop + yBottom) / 2;
      expect(pyramidRowAt(el, { x: el.x + el.w / 2, y: mid }), `band ${index}`).toBe(index);
    }
  });

  it('rejects clicks outside the triangle', () => {
    const el = pyramid();
    expect(pyramidRowAt(el, { x: el.x + 1, y: el.y + 4 })).toBe(-1);
    expect(pyramidRowAt(el, { x: el.x + el.w / 2, y: el.y - 3 })).toBe(-1);
    expect(pyramidRowAt(el, { x: el.x + el.w / 2, y: el.y + el.h + 3 })).toBe(-1);
  });

  it('follows the shape when it is rotated', () => {
    const base = pyramid();
    const angle = Math.PI / 2;
    const rotated = { ...base, angle };
    const center = elementCenter(base);
    // Turn the unrotated sampling point by the same angle the canvas draws it with, so
    // the point still sits on the same band of the silhouette.
    const { tops, n } = pyramidBandTops(base);
    const index = 2;
    const yTop = tops[index]!;
    const yBottom = index === n - 1 ? base.y + base.h : tops[index + 1]!;
    const local = { x: base.x + base.w / 2, y: (yTop + yBottom) / 2 };
    const dx = local.x - center.x;
    const dy = local.y - center.y;
    const world = {
      x: center.x + dx * Math.cos(angle) - dy * Math.sin(angle),
      y: center.y + dx * Math.sin(angle) + dy * Math.cos(angle),
    };
    expect(pyramidRowAt(rotated, world)).toBe(index);
  });
});

describe('template categories', () => {
  it('assigns every template a known category', () => {
    const allowed = new Set(['flow', 'structure', 'analysis', 'data', 'math', 'study']);
    for (const template of TEMPLATES) {
      expect(allowed.has(template.category), template.id).toBe(true);
    }
  });

  it('partitions the catalogue across the six filters', () => {
    const counts = new Map<string, number>();
    for (const template of TEMPLATES) {
      counts.set(template.category, (counts.get(template.category) ?? 0) + 1);
    }
    const sum = [...counts.values()].reduce((total, value) => total + value, 0);
    expect(sum).toBe(TEMPLATES.length);
    expect(counts.size).toBe(6);
  });
});
