import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { getScene } from '../state/db';
import { useStore } from '../state/store';
import { createLinear, createScene, createShape } from '../domain/factory';
import { validateSyncScene } from '../domain/validate';
import type { Element, LinearElement } from '../domain/types';

const state = () => useStore.getState();
const box = (id: string, x = 0): Element => ({
  ...createShape('rectangle', x, 0, 100, 60),
  id,
});

beforeEach(async () => {
  await state().boot();
  useStore.setState({ storageAvailable: true });
  await state().createBoard('Work');
  state().setCanvasSize(1000, 700);
});

describe('edits that autosave has not written yet', () => {
  it('are kept in both boards when the board is duplicated', async () => {
    const original = state().doc!.id;
    state().addElementsCommit([box('fresh')]);
    await state().duplicateBoard(original);
    expect(state().doc!.id).not.toBe(original);
    expect(state().doc!.elements.fresh).toBeDefined();
    expect((await getScene(original))!.elements.fresh).toBeDefined();
  });

  it('are kept when an import opens another board', async () => {
    const original = state().doc!.id;
    state().addElementsCommit([box('fresh')]);
    await state().importScenes([createScene('Imported')]);
    expect(state().doc!.id).not.toBe(original);
    expect((await getScene(original))!.elements.fresh).toBeDefined();
  });

  it('are written when storage comes back', async () => {
    const id = state().doc!.id;
    useStore.setState({ storageAvailable: false, saveStatus: 'unavailable' });
    state().addElementsCommit([box('offline')]);
    expect((await getScene(id))!.elements.offline).toBeUndefined();
    await state().reopenStorage();
    expect((await getScene(id))!.elements.offline).toBeDefined();
    expect(state().saveStatus).toBe('saved');
  });
});

describe('clipboard and transfer', () => {
  it('cuts unlocked elements only and undoes in one step', () => {
    state().addElementsCommit([box('a'), { ...box('b', 200), locked: true }]);
    state().select(['a', 'b']);
    state().cutSelection();
    expect(state().doc!.order).toEqual(['b']);
    expect(state().clipboard.map((el) => el.id)).toEqual(['a']);
    state().undo();
    expect(state().doc!.elements.a).toBeDefined();
  });

  it('spreads repeated pastes and brings far-away copies into view', () => {
    state().addElementsCommit([box('a')]);
    state().select(['a']);
    state().copySelection();
    state().paste();
    const first = state().doc!.elements[state().selection[0]!]!;
    state().paste();
    const second = state().doc!.elements[state().selection[0]!]!;
    expect(second.x).toBeGreaterThan(first.x);
    state().setViewport({ x: -50_000, y: 0, zoom: 1 });
    state().paste();
    const third = state().doc!.elements[state().selection[0]!]!;
    expect(third.x + third.w / 2).toBeCloseTo(50_500);
  });

  it('applies a copied look without touching geometry', () => {
    const styled = box('a');
    styled.style = { ...styled.style, stroke: '#ff6b6b', strokeStyle: 'dashed' };
    state().addElementsCommit([styled, box('b', 200)]);
    state().select(['a']);
    state().copyStyle();
    state().select(['b']);
    state().pasteStyle();
    const target = state().doc!.elements.b!;
    expect(target.style).toEqual(styled.style);
    expect(target.x).toBe(200);
  });

  it('can send the same selection twice and leaves a board sync accepts', async () => {
    const target = state().doc!.id;
    await state().createBoard('Source');
    const arrow = {
      ...(createLinear('arrow', { x: 100, y: 30 }, { x: 300, y: 30 }) as LinearElement),
      id: 'arrow',
      startBinding: { elementId: 'a', anchor: 'auto' as const, gap: 8 },
      endBinding: { elementId: 'b', anchor: 'auto' as const, gap: 8 },
    };
    state().addElementsCommit([box('a'), box('b', 300), arrow]);
    state().select(['a', 'arrow']);
    expect(await state().transferSelectionToBoard(target)).toBe(true);
    expect(await state().transferSelectionToBoard(target)).toBe(true);
    const received = (await getScene(target))!;
    expect(received.order).toHaveLength(4);
    expect(new Set(received.order).size).toBe(4);
    expect(validateSyncScene(received)).not.toBeNull();
    const copy = Object.values(received.elements).find((el) => el.type === 'arrow');
    expect((copy as LinearElement).startBinding).toBeDefined();
    expect((copy as LinearElement).endBinding).toBeUndefined();
  });
});
