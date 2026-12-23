import { describe, expect, it } from 'vitest';
import {
  duplicateElements,
  expandGroups,
  groupElements,
  groupStateOf,
  moveElements,
  ungroupElements,
  type SceneShapes,
} from '../domain/operations';
import { syncBindings } from '../domain/bindings';
import { createLinear, createScene, createShape, createText } from '../domain/factory';
import { sceneToSvg } from '../domain/exporters';
import { boardTexts } from '../domain/find';
import { validateScene } from '../domain/validate';
import type { Element, LinearElement, SceneDoc } from '../domain/types';

function shapesWith(...els: Element[]): SceneShapes {
  return { elements: Object.fromEntries(els.map((el) => [el.id, el])), order: els.map((e) => e.id) };
}
const box = (id: string, x: number): Element => ({
  ...createShape('rectangle', x, 0, 100, 60),
  id,
});
function arrowBetween(start: string, end: string): LinearElement {
  return {
    ...(createLinear('arrow', { x: 100, y: 30 }, { x: 300, y: 30 }) as LinearElement),
    id: 'arrow',
    startBinding: { elementId: start, anchor: 'auto', gap: 8 },
    endBinding: { elementId: end, anchor: 'auto', gap: 8 },
  };
}
const docOf = (shapes: SceneShapes): SceneDoc => ({ ...createScene('Test'), ...shapes });

describe('moving a diagram', () => {
  it('keeps connectors attached when their shapes move with them', () => {
    const shapes = shapesWith(box('a', 0), box('b', 300), arrowBetween('a', 'b'));
    const moved = moveElements(shapes, ['a', 'b', 'arrow'], 40, 20);
    const arrow = moved.elements.arrow as LinearElement;
    expect(arrow.startBinding?.elementId).toBe('a');
    expect(arrow.endBinding?.elementId).toBe('b');
    // Moving only one of the shapes afterwards still drags the connector along.
    const later = moveElements(moved, ['b'], 0, 200);
    const synced = syncBindings(docOf(later)).arrow as LinearElement;
    expect(synced.h).toBeGreaterThan(50);
  });

  it('still detaches a connector dragged without its shapes, or held by a locked one', () => {
    const shapes = shapesWith(box('a', 0), box('b', 300), arrowBetween('a', 'b'));
    const alone = moveElements(shapes, ['arrow'], 5, 5).elements.arrow as LinearElement;
    expect(alone.startBinding).toBeUndefined();
    expect(alone.endBinding).toBeUndefined();
    shapes.elements.a = { ...shapes.elements.a!, locked: true };
    const held = moveElements(shapes, ['a', 'arrow'], 5, 5).elements.arrow as LinearElement;
    expect(held.startBinding).toBeUndefined();
  });
});

describe('groups', () => {
  it('selects the whole group from any member and leaves other elements alone', () => {
    const grouped = groupElements(shapesWith(box('a', 0), box('b', 200), box('c', 400)), ['a', 'b']);
    expect(expandGroups(grouped, ['b'])).toEqual(['b', 'a']);
    expect(expandGroups(grouped, ['c'])).toEqual(['c']);
    expect(groupStateOf(grouped.elements, ['a', 'b'])).toBe('group');
    expect(groupStateOf(grouped.elements, ['a', 'c'])).toBe('mixed');
    expect(groupStateOf(grouped.elements, ['a'])).toBe('none');
  });

  it('ungroups every member even when only one is selected', () => {
    const grouped = groupElements(shapesWith(box('a', 0), box('b', 200)), ['a', 'b']);
    const free = ungroupElements(grouped, ['a']);
    expect('groupId' in free.elements.a!).toBe(false);
    expect('groupId' in free.elements.b!).toBe(false);
    expect(ungroupElements(free, ['a'])).toBe(free);
  });

  it('gives a copied group its own identity', () => {
    const grouped = groupElements(shapesWith(box('a', 0), box('b', 200)), ['a', 'b']);
    const { shapes, newIds } = duplicateElements(grouped, ['a', 'b']);
    const [first, second] = newIds.map((id) => shapes.elements[id]!.groupId);
    expect(first).toBeTruthy();
    expect(first).toBe(second);
    expect(first).not.toBe(grouped.elements.a!.groupId);
  });

  it('survives saving to a file and importing it again', () => {
    const grouped = groupElements(shapesWith(box('a', 0), box('b', 200)), ['a', 'b']);
    grouped.elements.a!.style.strokeStyle = 'dotted';
    const result = validateScene(JSON.parse(JSON.stringify(docOf(grouped))));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.doc.elements.a!.groupId).toBe(grouped.elements.a!.groupId);
    expect(result.doc.elements.a!.style.strokeStyle).toBe('dotted');
  });
});

describe('dashed lines in exports', () => {
  it('writes valid SVG for every kind of outlined element', () => {
    const dashed = (el: Element, roughness: 'clean' | 'sketch' = 'clean'): Element => ({
      ...el,
      style: { ...el.style, strokeStyle: 'dashed', roughness },
    });
    const pyramid = { ...createShape('pyramid', 0, 300, 200, 150), rows: ['x', 'y'] } as Element;
    const els = [
      dashed(box('a', 0)),
      dashed(box('b', 200), 'sketch'),
      dashed(arrowBetween('a', 'b')),
      dashed(pyramid),
    ];
    const svg = sceneToSvg(docOf(shapesWith(...els)));
    const parsed = new DOMParser().parseFromString(svg, 'image/svg+xml');
    expect(parsed.querySelector('parsererror')).toBeNull();
    // One per outline, two pyramid bands, and no second sketch pass filling the gaps.
    expect(parsed.querySelectorAll('[stroke-dasharray]')).toHaveLength(5);
    expect(sceneToSvg(docOf(shapesWith(box('a', 0))))).not.toContain('stroke-dasharray');
  });
});

describe('finding text on a board', () => {
  it('lists text, labels and pyramid levels but not hidden or empty elements', () => {
    const labelled = {
      ...box('a', 0),
      label: { text: 'Giriş\nadımı', fontSize: 16, align: 'center' },
    } as Element;
    const hidden = { ...createText(0, 0, 'gizli'), id: 'hidden', hidden: true };
    const pyramid = {
      ...createShape('pyramid', 0, 0, 90, 90),
      id: 'p',
      rows: ['Üst', ''],
    } as Element;
    const doc = docOf(shapesWith(labelled, box('b', 200), hidden, pyramid));
    expect(boardTexts(doc)).toEqual([
      { id: 'p', text: 'Üst', formula: false },
      { id: 'a', text: 'Giriş adımı', formula: false },
    ]);
  });
});
