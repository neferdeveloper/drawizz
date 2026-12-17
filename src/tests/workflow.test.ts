import { describe, expect, it } from 'vitest';
import { useStore } from '../state/store';
import { closeDatabase, getScene } from '../state/db';
import { createLinear, createShape } from '../domain/factory';
import { moveElements } from '../domain/operations';
import type { LinearElement } from '../domain/types';

describe('core workflow', () => {
  it('creates a board, edits it, autosaves, and survives a reload', async () => {
    await useStore.getState().boot();
    await useStore.getState().createBoard('Workflow test');

    const state = () => useStore.getState();
    expect(state().doc?.name).toBe('Workflow test');
    expect(state().storageAvailable).toBe(true);

    const a = { ...createShape('rectangle', 0, 0, 100, 80), id: 'wf_a' };
    const b = { ...createShape('rectangle', 320, 0, 100, 80), id: 'wf_b' };
    state().addElementsCommit([a, b], { select: true });
    expect(state().doc?.order).toHaveLength(2);
    expect(state().selection).toEqual(['wf_a', 'wf_b']);

    state().select(['wf_a']);
    state().beginHistory();
    const current = state().doc!;
    const moved = moveElements(
      { elements: current.elements, order: current.order },
      ['wf_a'],
      40,
      30,
    );
    state().applyShapes(moved);
    const movedA = state().doc!.elements.wf_a!;
    expect(movedA.x).toBe(40);
    expect(movedA.y).toBe(30);

    const arrow = {
      ...createLinear('arrow', { x: 140, y: 70 }, { x: 320, y: 40 }),
      id: 'wf_arrow',
    } as LinearElement;
    arrow.startBinding = { elementId: 'wf_a', anchor: 'right', gap: 8 };
    arrow.endBinding = { elementId: 'wf_b', anchor: 'left', gap: 8 };
    state().addElementsCommit([arrow]);
    expect(state().doc!.order).toHaveLength(3);

    const bound = state().doc!.elements.wf_arrow!;
    expect(bound.type).toBe('arrow');
    if (bound.type === 'arrow') {
      expect(bound.startBinding?.elementId).toBe('wf_a');
      expect(bound.endBinding?.elementId).toBe('wf_b');
      expect(bound.x).toBeCloseTo(148);
    }

    expect(state().saveStatus).toBe('dirty');
    await state().flushSave();
    expect(state().saveStatus).toBe('saved');

    const saved = await getScene(state().doc!.id);
    expect(saved).not.toBeNull();
    expect(saved!.order).toHaveLength(3);

    closeDatabase();
    const reloaded = await getScene(saved!.id);
    expect(reloaded).not.toBeNull();
    expect(reloaded!.elements).toEqual(saved!.elements);
    expect(reloaded!.order).toEqual(saved!.order);
    expect(reloaded!.appState).toEqual(saved!.appState);

    state().undo();
    expect(state().doc!.elements.wf_arrow).toBeUndefined();
    state().redo();
    expect(state().doc!.elements.wf_arrow).toBeDefined();
  });
});
