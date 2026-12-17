import { describe, expect, it } from 'vitest';
import { sceneToSvg, escapeXml, contentBounds } from '../domain/exporters';
import { createScene, createShape, createText } from '../domain/factory';
import { syncBindings } from '../domain/bindings';
import { createFormula, createLinear } from '../domain/factory';

function docWithText(text: string) {
  const doc = createScene('Export test');
  const el = createText(120, 80, text);
  doc.elements = { [el.id]: el };
  doc.order = [el.id];
  return { doc, id: el.id };
}

describe('escapeXml', () => {
  it('escapes all markup-sensitive characters', () => {
    expect(escapeXml('<a href="x">&</a>')).toBe('&lt;a href=&quot;x&quot;&gt;&amp;&lt;/a&gt;');
  });
});

describe('sceneToSvg', () => {
  it('produces a valid svg with a viewBox and no script content', () => {
    const { doc } = docWithText('<script>alert(1)</script>');
    const svg = sceneToSvg(doc, { background: '#0e1013', padding: 20 });
    expect(svg).toContain('<svg xmlns="http://www.w3.org/2000/svg"');
    expect(svg).toContain('viewBox=');
    expect(svg).toContain('<title>Export test</title>');
    expect(svg).toContain('fill="#0e1013"');
    expect(svg).not.toContain('<script>');
    expect(svg).toContain('&lt;script&gt;');
  });

  it('exports standalone outlines for math and escapes the editable source', () => {
    const doc = createScene('Formula');
    const el = createFormula(10, 20, '\\int_{0}^{1} x^2\\,dx < 1');
    doc.elements = { [el.id]: el };
    doc.order = [el.id];
    const svg = sceneToSvg(doc);
    expect(svg).toContain('\\,dx &lt; 1</title>');
    expect(svg).not.toContain('<text');
    expect(svg).not.toContain('<use');
    expect(svg.match(/<path /g)!.length).toBeGreaterThan(7);
    expect(svg).not.toMatch(/NaN|Infinity/);
  });

  it('supports transparent backgrounds', () => {
    const { doc } = docWithText('Hello');
    const svg = sceneToSvg(doc);
    expect(svg).not.toContain('<rect');
  });

  it('includes every element in order', () => {
    const doc = createScene('Two elements');
    const a = createShape('rectangle', 0, 0, 100, 100);
    const b = createShape('ellipse', 200, 0, 80, 80);
    doc.elements = { [a.id]: a, [b.id]: b };
    doc.order = [a.id, b.id];
    const svg = sceneToSvg(doc);
    expect((svg.match(/<path/g) ?? []).length).toBeGreaterThanOrEqual(2);
  });

  it('uses resolved arrow geometry after a bound shape moves', () => {
    const doc = createScene('Bindings');
    const shape = { ...createShape('rectangle', 0, 0, 100, 100), id: 'shape' };
    const arrow = {
      ...createLinear('arrow', { x: 100, y: 50 }, { x: 300, y: 50 }),
      id: 'arrow',
      startBinding: { elementId: 'shape', anchor: 'right' as const, gap: 0 },
    };
    doc.elements = { shape, arrow };
    doc.order = ['shape', 'arrow'];
    doc.elements.shape = { ...shape, x: 400 };
    const moved = syncBindings(doc);
    doc.elements = moved;
    const svg = sceneToSvg(doc);
    expect(svg).toContain('500.00,50.00');
  });

  it('embeds image pixels and honours their crop rectangle', () => {
    const doc = createScene('Pictures');
    const src = 'data:image/png;base64,AAAA';
    const plain = {
      ...createShape('rectangle', 0, 0, 120, 80),
      id: 'plain',
      type: 'image' as const,
      src,
    };
    const cropped = {
      ...createShape('rectangle', 200, 0, 60, 50),
      id: 'cropped',
      type: 'image' as const,
      src,
      crop: { x: 10, y: 10, w: 20, h: 20, naturalW: 40, naturalH: 40 },
    };
    doc.elements = { plain, cropped };
    doc.order = ['plain', 'cropped'];
    const svg = sceneToSvg(doc);
    expect(svg).toContain('<image href="data:image/png;base64,AAAA"');
    expect(svg).toContain('viewBox="10 10 20 20"');
    expect(svg).toContain('width="40"');
  });

  it('computes content bounds', () => {
    const doc = createScene('Bounds');
    const a = createShape('rectangle', 10, 10, 100, 50);
    doc.elements = { [a.id]: a };
    doc.order = [a.id];
    const bounds = contentBounds(doc);
    expect(bounds).toEqual({ x: 10, y: 10, w: 100, h: 50 });
  });
});
