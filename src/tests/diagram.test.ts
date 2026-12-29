import { describe, expect, it } from 'vitest';
import { syncBindings } from '../domain/bindings';
import { growBranch } from '../domain/branch';
import { createLinear, createScene, createShape, createText } from '../domain/factory';
import { elementBounds, intersects, linearPoints } from '../domain/geometry';
import {
  groupElements,
  listGroups,
  moveElements,
  resizeElements,
  resizeHandles,
} from '../domain/operations';
import { sceneToSvg } from '../domain/exporters';
import { TEMPLATES } from '../domain/templates';
import { textLines } from '../domain/textLayout';
import { validateSyncScene } from '../domain/validate';
import { isLinear, type Element, type LinearElement, type TextElement } from '../domain/types';

const sceneOf = (...els: Element[]) => ({
  elements: Object.fromEntries(els.map((el) => [el.id, el])),
  order: els.map((el) => el.id),
});
const docOf = (els: Element[]) => ({ ...createScene('Test'), ...sceneOf(...els) });

describe('resizing one text', () => {
  const text = () => createText(100, 100, 'one two three four', undefined, 20) as TextElement;
  const pull = (el: TextElement, handle: 'w' | 'e' | 'nw' | 'se', x: number, y: number) =>
    resizeElements(sceneOf(el), [el.id], elementBounds(el), handle, { x, y }, false).elements[
      el.id
    ] as TextElement;

  it('breaks the lines at a side and leaves the letters alone', () => {
    const el = text();
    const right = el.x + el.w;
    const next = pull(el, 'w', right - el.w / 2, 100);
    expect(next.fontSize).toBe(20);
    expect(next.x + next.w).toBeCloseTo(right);
    expect(textLines(next).length).toBeGreaterThan(1);
    expect(textLines(next).join(' ')).toBe(el.text);
    expect(next.h).toBeGreaterThan(el.h);
  });

  it('scales from a corner and keeps the opposite one in place', () => {
    const el = text();
    const next = pull(el, 'nw', el.x - el.w, el.y - el.h);
    expect(next.fontSize).toBeCloseTo(40, 0);
    expect(next.wrap).toBeUndefined();
    expect(next.x + next.w).toBeCloseTo(el.x + el.w, 0);
    expect(Math.abs(next.y + next.h - el.y - el.h)).toBeLessThan(2);
  });

  it('offers no handle that would mean nothing', () => {
    const el = text();
    expect(resizeHandles(sceneOf(el), [el.id])).not.toContain('n');
    const turned = { ...el, angle: 1 };
    expect(resizeHandles(sceneOf(turned), [el.id])).toEqual(['nw', 'ne', 'se', 'sw']);
    const box = createShape('rectangle', 0, 0, 10, 10);
    expect(resizeHandles(sceneOf(box), [box.id])).toHaveLength(8);
  });

  it('exports the same lines, turned the same way, and survives a sync', () => {
    const el = { ...pull(text(), 'e', 200, 100), angle: Math.PI / 2 };
    const svg = sceneToSvg(docOf([el]), { background: null });
    expect(svg.match(/<text /g)).toHaveLength(textLines(el).length);
    expect(svg).toContain('rotate(90.00');
    const back = validateSyncScene(docOf([el]))!.elements[el.id] as TextElement;
    expect(back.wrap).toBe(true);
  });
});

describe('groups', () => {
  it('lie together, right where their topmost member was', () => {
    const [a, b, c, d] = [0, 1, 2, 3].map((i) => createShape('ellipse', i * 50, 0, 20, 20));
    const next = groupElements(sceneOf(a!, b!, c!, d!), [c!.id, a!.id]);
    expect(next.order).toEqual([b!.id, a!.id, c!.id, d!.id]);
    const [group] = [...listGroups(next).values()];
    expect(group).toEqual({ number: 1, ids: [a!.id, c!.id] });
  });
});

describe('connectors with right angles', () => {
  const top = createShape('rectangle', 0, 0, 100, 40);
  const low = createShape('rectangle', 200, 200, 100, 40);
  const link = {
    ...createLinear('arrow', { x: 0, y: 0 }, { x: 1, y: 1 }),
    elbow: 'v',
    startBinding: { elementId: top.id, anchor: 'auto', gap: 0 },
    endBinding: { elementId: low.id, anchor: 'auto', gap: 0 },
  } as LinearElement;

  it('leave and arrive in the middle of a side', () => {
    const synced = syncBindings(docOf([top, low, link]))[link.id] as LinearElement;
    expect(linearPoints(synced)).toEqual([
      { x: 50, y: 40 },
      { x: 50, y: 120 },
      { x: 250, y: 120 },
      { x: 250, y: 200 },
    ]);
  });

  it('choose the other sides once the shape is moved next to it', () => {
    const doc = docOf([top, low, link]);
    const moved = moveElements(doc, [low.id], 200, -190);
    const synced = syncBindings({ ...doc, ...moved })[link.id] as LinearElement;
    expect(synced.elbow).toBe('h');
    expect(linearPoints(synced)[0]).toEqual({ x: 100, y: 20 });
  });
});

describe('growing a tree', () => {
  const tree = () => docOf(TEMPLATES.find((t) => t.id === 'decisiontree')!.build('dark'));
  const labelled = (doc: ReturnType<typeof tree>, text: string) =>
    Object.values(doc.elements).find((el) => 'label' in el && el.label?.text === text)!;

  it('starts below a leaf and goes on next to the first branch, touching nothing', () => {
    let doc = tree();
    const leaf = labelled(doc, 'Outcome 8');
    const boxes: Element[] = [];
    for (let i = 0; i < 3; i += 1) {
      const grown = growBranch(doc, leaf.id)!;
      const others = Object.values(doc.elements).filter((el) => !isLinear(el));
      expect(others.some((el) => intersects(elementBounds(el), elementBounds(grown.child)))).toBe(
        false,
      );
      boxes.push(grown.child);
      doc = {
        ...doc,
        elements: { ...doc.elements, [grown.child.id]: grown.child, [grown.link.id]: grown.link },
        order: [...doc.order, grown.child.id, grown.link.id],
      };
    }
    expect(boxes.every((box) => box.y === boxes[0]!.y && box.y > leaf.y + leaf.h)).toBe(true);
    expect(boxes[1]!.x).toBeGreaterThan(boxes[0]!.x);
    expect(boxes[2]!.x).toBeGreaterThan(boxes[1]!.x);
  });

  it('continues sideways in a mind map', () => {
    const doc = docOf(TEMPLATES.find((t) => t.id === 'mindmap')!.build('dark'));
    const left = Object.values(doc.elements).find((el) => 'label' in el && el.label?.text === 'Branch 1')!;
    expect(growBranch(doc, left.id)!.child.x).toBeLessThan(left.x);
  });

  it('does not grow out of texts, lines or locked shapes', () => {
    const text = createText(0, 0, 'x');
    const locked = { ...createShape('rectangle', 0, 0, 9, 9), locked: true };
    expect(growBranch(sceneOf(text), text.id)).toBeNull();
    expect(growBranch(sceneOf(locked), locked.id)).toBeNull();
  });
});

describe('templates people rearrange', () => {
  it('has a decision tree with eight outcomes and an answer on every arrow', () => {
    const els = TEMPLATES.find((t) => t.id === 'decisiontree')!.build('dark');
    const texts = els.flatMap((el) => ('label' in el && el.label ? [el.label.text] : []));
    expect(texts.filter((text) => text.startsWith('Outcome'))).toHaveLength(8);
    expect(texts.filter((text) => text === 'Yes' || text === 'No')).toHaveLength(14);
  });

  it('keeps every arrow attached at both ends, exactly where it was drawn', () => {
    for (const { id, category, build } of TEMPLATES) {
      // Formula sheets are drawings, and the sample's hand-drawn loop has loose ends.
      if (category === 'math' || id === 'ideaflow') continue;
      const doc = docOf(build('light'));
      const arrows = Object.values(doc.elements).filter((el) => el.type === 'arrow') as LinearElement[];
      for (const arrow of arrows) {
        // The spine of the fishbone starts in the open.
        expect(Boolean(arrow.startBinding) || id === 'fishbone', id).toBe(true);
        expect(arrow.endBinding, id).toBeDefined();
      }
      expect(syncBindings(doc), id).toEqual(doc.elements);
    }
  });
});
