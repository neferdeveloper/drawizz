import { describe, expect, it } from 'vitest';
import { createLinear, createScene, createShape } from '../domain/factory';
import { resolveBindingPoint, syncBindings, findBoundConnectors } from '../domain/bindings';
import { linearPoints, elementBounds } from '../domain/geometry';
import type { SceneDoc } from '../domain/types';

function buildDoc(): SceneDoc {
  const doc = createScene('Bindings');
  const a = { ...createShape('rectangle', 0, 0, 100, 100), id: 'a' };
  const b = { ...createShape('rectangle', 300, 0, 100, 100), id: 'b' };
  const arrow = {
    ...createLinear('arrow', { x: 100, y: 50 }, { x: 300, y: 50 }),
    id: 'arrow',
    startBinding: { elementId: 'a', anchor: 'right' as const, gap: 0 },
    endBinding: { elementId: 'b', anchor: 'left' as const, gap: 0 },
  };
  doc.elements = { a, b, arrow };
  doc.order = ['a', 'b', 'arrow'];
  return doc;
}

describe('arrow bindings', () => {
  it('resolves explicit anchors to the shape edge', () => {
    const doc = buildDoc();
    const point = resolveBindingPoint(doc, { elementId: 'a', anchor: 'right', gap: 8 }, { x: 300, y: 50 });
    expect(point).toEqual({ x: 108, y: 50 });
  });

  it('resolves auto anchors on the ray toward the other end', () => {
    const doc = buildDoc();
    const point = resolveBindingPoint(doc, { elementId: 'b', anchor: 'auto', gap: 0 }, { x: 100, y: 50 });
    expect(point?.x).toBeCloseTo(300);
    expect(point?.y).toBeCloseTo(50);
  });

  it('owns geometry for bound connectors', () => {
    const doc = buildDoc();
    const elements = syncBindings(doc);
    const arrow = elements.arrow!;
    expect(arrow.type).toBe('arrow');
    expect(linearPoints(arrow as never)).toEqual([
      { x: 100, y: 50 },
      { x: 300, y: 50 },
    ]);
  });

  it('follows a moved target shape', () => {
    const doc = buildDoc();
    doc.elements.a = { ...doc.elements.a!, y: 150 };
    const elements = syncBindings(doc);
    const arrow = elements.arrow!;
    expect(linearPoints(arrow as never)[0]).toEqual({ x: 100, y: 200 });
  });

  it('follows a resized target shape', () => {
    const doc = buildDoc();
    doc.elements.a = { ...doc.elements.a!, w: 200 };
    const elements = syncBindings(doc);
    expect(linearPoints(elements.arrow! as never)[0]).toEqual({ x: 200, y: 50 });
  });

  it('drops a binding when the target disappears but keeps geometry', () => {
    const doc = buildDoc();
    delete doc.elements.b;
    doc.order = ['a', 'arrow'];
    const elements = syncBindings(doc);
    const arrow = elements.arrow!;
    expect(arrow.type).toBe('arrow');
    if (arrow.type !== 'arrow') throw new Error('expected arrow');
    expect(arrow.endBinding).toBeUndefined();
    expect(linearPoints(arrow)[1]).toEqual({ x: 300, y: 50 });
  });

  it('finds connectors bound to an element', () => {
    const doc = buildDoc();
    expect(findBoundConnectors(doc, 'a').map((el) => el.id)).toEqual(['arrow']);
    expect(findBoundConnectors(doc, 'b').map((el) => el.id)).toEqual(['arrow']);
    expect(findBoundConnectors(doc, 'missing')).toEqual([]);
  });

  it('uses the visual edge for ellipses and diamonds', () => {
    const doc = createScene('Anchors');
    const ellipse = { ...createShape('ellipse', 0, 0, 100, 100), id: 'e' };
    doc.elements = { e: ellipse };
    doc.order = ['e'];
    const edge = resolveBindingPoint(doc, { elementId: 'e', anchor: 'auto', gap: 0 }, { x: 100, y: 100 });
    const b = elementBounds(ellipse);
    const center = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
    const dist = Math.hypot(edge!.x - center.x, edge!.y - center.y);
    expect(dist).toBeCloseTo(50, 0);
  });
});
