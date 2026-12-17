import { beforeEach, describe, expect, it } from 'vitest';
import { useStore } from '../state/store';
import { clearAll, getScene, listBackups, listScenes, saveScene } from '../state/db';
import { createSampleScene } from '../samples/sample-scene';
import { createShape } from '../domain/factory';

async function makeBoard(name: string, withBackups = true) {
  const doc = createSampleScene('dark', 'en');
  doc.id = `cleanup_${name}`;
  doc.name = name;
  doc.isSample = false;
  await saveScene(doc, { backup: withBackups });
  return doc;
}

describe('clean up actions', () => {
  beforeEach(async () => {
    await clearAll();
    await useStore.getState().boot();
  });

  it('clears the undo history without touching the board', async () => {
    const state = () => useStore.getState();
    await state().createBoard('Undo cleanup');
    const shape = { ...createShape('rectangle', 0, 0, 40, 40), id: 'u1' };
    state().addElementsCommit([shape]);
    state().addElementsCommit([{ ...createShape('rectangle', 40, 0, 40, 40), id: 'u2' }]);

    expect(state().history.past.length).toBeGreaterThan(0);
    state().clearUndoHistory();

    expect(state().history.past.length).toBe(0);
    expect(state().history.future.length).toBe(0);
    expect(state().history.cap).toBe(state().historyDepth);
    expect(state().doc!.elements.u1).toBeDefined();
    expect(state().doc!.elements.u2).toBeDefined();
  });

  it('deletes snapshots for the current board only', async () => {
    const a = await makeBoard('snap-a');
    const b = await makeBoard('snap-b');
    expect((await listBackups(a.id)).length).toBeGreaterThan(0);

    const state = () => useStore.getState();
    await state().switchBoard(a.id);
    const removed = await state().clearSnapshots('board');

    expect(removed).toBeGreaterThan(0);
    expect(await listBackups(a.id)).toHaveLength(0);
    expect((await listBackups(b.id)).length).toBeGreaterThan(0);
    expect(await getScene(a.id)).not.toBeNull();
  });

  it('deletes every snapshot but keeps boards', async () => {
    const a = await makeBoard('all-a');
    const b = await makeBoard('all-b');
    const state = () => useStore.getState();
    await state().clearSnapshots('all');

    expect(await listBackups(a.id)).toHaveLength(0);
    expect(await listBackups(b.id)).toHaveLength(0);
    expect(await getScene(a.id)).not.toBeNull();
    expect(await getScene(b.id)).not.toBeNull();
  });

  it('removes sample boards and keeps real ones', async () => {
    const sample = createSampleScene('dark', 'en');
    await saveScene(sample, { backup: false });
    const real = await makeBoard('real-board');
    const state = () => useStore.getState();
    await state().refreshAfterSync();

    const before = await listScenes();
    expect(before.some((scene) => scene.isSample)).toBe(true);

    const removed = await state().deleteSampleBoards();
    expect(removed).toBeGreaterThan(0);

    const after = await listScenes();
    expect(after.some((scene) => scene.isSample)).toBe(false);
    expect(after.some((scene) => scene.id === real.id)).toBe(true);
  });

  it('switches to a remaining board after the open sample is deleted', async () => {
    const sample = createSampleScene('dark', 'en');
    await saveScene(sample, { backup: false });
    const real = await makeBoard('remaining-board');
    const state = () => useStore.getState();
    await state().refreshAfterSync();
    await state().switchBoard(sample.id);
    expect(state().doc?.isSample).toBe(true);

    await state().deleteSampleBoards();

    expect(state().doc).not.toBeNull();
    expect(state().doc!.id).toBe(real.id);
    expect(state().doc!.isSample).toBe(false);
  });
});
