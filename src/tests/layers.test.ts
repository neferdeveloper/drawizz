import { describe, expect, it } from 'vitest';
import { createScene, createText } from '../domain/factory';
import { reorderLayer } from '../domain/operations';
import { sceneToSvg, contentBounds } from '../domain/exporters';
import { hitDistance } from '../domain/geometry';
import { validateScene } from '../domain/validate';

function board() {
  const doc = createScene();
  for (const [i, id] of ['a', 'b', 'c', 'd'].entries()) {
    doc.order.push(id);
    doc.elements[id] = { ...createText(i * 200, 20, 'note-' + id), id };
  }
  return doc;
}

describe('Layer management', () => {
  it('drops above or below without disturbing unrelated layers or cloning ink', () => {
    const doc = board();
    const above = reorderLayer(doc, 'a', 'c', true);
    expect(above.order).toEqual(['b', 'c', 'a', 'd']);
    expect(above.elements).toBe(doc.elements);
    expect(reorderLayer(above, 'd', 'c', false).order).toEqual(['b', 'd', 'c', 'a']);
    expect(doc.order).toEqual(['a', 'b', 'c', 'd']);
  });
  it('ignores stale and redundant drops without adding undo entries', () => {
    const doc = board();
    expect(reorderLayer(doc, 'c', 'b', true)).toBe(doc);
    expect(reorderLayer(doc, 'a', 'a', false)).toBe(doc);
    expect(reorderLayer(doc, 'd', 'missing', true)).toBe(doc);
  });
  it('keeps names and hidden ink in board files but skips them on the canvas and in image exports', () => {
    const doc = board();
    const before = contentBounds(doc)!;
    const el = doc.elements.d!;
    expect(hitDistance(el, { x: 605, y: 25 })).toBe(0);
    el.layerName = 'Planning';
    el.hidden = true;
    const restored = validateScene(JSON.parse(JSON.stringify(doc)));
    if (!restored.ok) throw Error('Could not read saved layers');
    const saved = restored.doc.elements.d!;
    expect(saved).toMatchObject({ hidden: true, layerName: 'Planning', text: 'note-d' });
    expect(hitDistance(saved, { x: 605, y: 25 })).toBe(Infinity);
    expect(contentBounds(restored.doc)!.w).toBeLessThan(before.w);
    expect(sceneToSvg(restored.doc)).not.toContain('note-d');
    saved.hidden = false;
    expect(sceneToSvg(restored.doc)).toContain('note-d');
    expect(sceneToSvg(restored.doc)).not.toContain('Planning');
  });
});
