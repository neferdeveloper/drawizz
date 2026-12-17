import { beforeEach, describe, expect, it } from 'vitest';
import { useStore } from '../state/store';
import { closeDatabase, getScene } from '../state/db';
import { createScene, createShape, createText } from '../domain/factory';
import { selectionDoc, selectionFileName } from '../domain/selection';
import { CLIPBOARD_MARKER } from '../utils/clipboard';
import type { Element, SceneDoc } from '../domain/types';

/**
 * "Take what I selected and put it somewhere else" is the workflow this guards: export
 * only the picked elements, and hand them to another board without disturbing either side.
 */

function boardWith(name: string, elements: Element[]): SceneDoc {
  const doc = createScene(name);
  doc.elements = {};
  doc.order = [];
  for (const el of elements) {
    doc.elements[el.id] = el;
    doc.order.push(el.id);
  }
  return doc;
}

describe('selection export', () => {
  it('narrows a board to the picked elements and keeps their order', () => {
    const a = { ...createShape('rectangle', 0, 0, 100, 60), id: 'sel_a' };
    const b = { ...createShape('ellipse', 200, 0, 100, 60), id: 'sel_b' };
    const c = { ...createText(0, 100, 'untouched'), id: 'sel_c' };
    const doc = boardWith('Plan', [a, b, c]);

    const subset = selectionDoc(doc, ['sel_a', 'sel_c']);
    expect(subset).not.toBeNull();
    expect(subset!.order).toEqual(['sel_a', 'sel_c']);
    expect(Object.keys(subset!.elements).sort()).toEqual(['sel_a', 'sel_c']);
    // The source board is not mutated.
    expect(doc.order).toHaveLength(3);
  });

  it('returns null when nothing valid is selected', () => {
    const doc = boardWith('Plan', [{ ...createShape('rectangle', 0, 0, 10, 10), id: 'x' }]);
    expect(selectionDoc(doc, [])).toBeNull();
    expect(selectionDoc(doc, ['missing'])).toBeNull();
  });

  it('drops bindings that pointed outside the selection', () => {
    const kept = { ...createShape('rectangle', 0, 0, 100, 60), id: 'kept' };
    const outside = { ...createShape('rectangle', 300, 0, 100, 60), id: 'outside' };
    const arrow = {
      ...createShape('rectangle', 0, 0, 10, 10),
      id: 'arrow',
      type: 'arrow' as const,
      points: [
        { x: 0, y: 0 },
        { x: 200, y: 0 },
      ],
      arrowhead: 'end' as const,
      startBinding: { elementId: 'kept', anchor: 'auto' as const, gap: 8 },
      endBinding: { elementId: 'outside', anchor: 'auto' as const, gap: 8 },
    } as Element;
    const doc = boardWith('Plan', [kept, outside, arrow]);

    const subset = selectionDoc(doc, ['kept', 'arrow']);
    const arrowOut = subset!.elements.arrow as typeof arrow & {
      startBinding?: { elementId: string };
      endBinding?: { elementId: string };
    };
    expect(arrowOut.startBinding?.elementId).toBe('kept');
    expect(arrowOut.endBinding).toBeUndefined();
  });

  it('names the file after the board', () => {
    const doc = boardWith('Q3 / Plan', []);
    expect(selectionFileName(doc, 'svg')).toBe('Q3 - Plan-selection.svg');
  });

  it('marks its own clipboard copies so they stay editable', () => {
    expect(CLIPBOARD_MARKER).toBe('drawizz-selection:');
  });
});

describe('sending the selection to another board', () => {
  beforeEach(async () => {
    await useStore.getState().boot();
    await closeDatabase();
    await useStore.getState().boot();
  });

  it('copies the picked elements into the target board and leaves the source intact', async () => {
    const state = () => useStore.getState();
    await state().createBoard('Source board');
    const sourceId = state().doc!.id;

    const a = { ...createShape('rectangle', 0, 0, 100, 60), id: 'tr_a' };
    const b = { ...createShape('ellipse', 40, 90, 100, 60), id: 'tr_b' };
    state().addElementsCommit([a, b], { select: true });
    await state().flushSave();

    await state().createBoard('Target board');
    const targetId = state().doc!.id;
    const keeper = { ...createShape('rectangle', 500, 500, 80, 80), id: 'tr_keep' };
    state().addElementsCommit([keeper]);
    await state().flushSave();

    // Back to the source board, select one element, hand it over.
    const ok = await state().switchBoard(sourceId);
    expect(ok).toBe(true);
    state().select(['tr_a']);
    const sent = await state().transferSelectionToBoard(targetId);
    expect(sent).toBe(true);

    const target = await getScene(targetId);
    expect(target).not.toBeNull();
    expect(target!.elements.tr_keep).toBeDefined();
    // The copied element keeps its identity but is centred over the target's content.
    expect(target!.elements.tr_a).toBeDefined();
    expect(target!.order).toContain('tr_a');
    expect(target!.elements.tr_b).toBeUndefined();

    const source = await getScene(sourceId);
    expect(source!.order).toHaveLength(2);
  });

  it('refuses to send a board to itself', async () => {
    const state = () => useStore.getState();
    await state().createBoard('Only board');
    const only = state().doc!.id;
    const shape = { ...createShape('rectangle', 0, 0, 10, 10), id: 'self_a' };
    state().addElementsCommit([shape], { select: true });
    expect(await state().transferSelectionToBoard(only)).toBe(false);
  });
});
