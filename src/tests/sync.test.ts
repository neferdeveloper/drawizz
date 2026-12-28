import { beforeEach, describe, expect, it } from 'vitest';
import { buildSyncBundle, isSyncBundle, mergeSyncBundle } from '../state/sync';
import {
  clearAll,
  deleteScene,
  getScene,
  getTombstones,
  listScenes,
  saveScene,
} from '../state/db';
import { createScene, createShape } from '../domain/factory';
import type { SceneDoc } from '../domain/types';

function board(name: string, updatedAt = new Date().toISOString()): SceneDoc {
  const doc = createScene(name);
  const shape = createShape('rectangle', 0, 0, 100, 60);
  doc.elements = { [shape.id]: shape };
  doc.order = [shape.id];
  doc.updatedAt = updatedAt;
  return doc;
}

const emptyBundle = () => ({
  kind: 'draviz.sync' as const,
  version: 1 as const,
  exportedAt: new Date().toISOString(),
  scenes: [] as SceneDoc[],
  tombstones: {} as Record<string, string>,
});

describe('sync bundle', () => {
  beforeEach(async () => {
    await clearAll();
  });

  it('builds a bundle from local boards and tombstones', async () => {
    const a = board('Alpha');
    await saveScene(a, { backup: false });
    const removed = board('Removed');
    await saveScene(removed, { backup: false });
    await deleteScene(removed.id);

    const bundle = await buildSyncBundle();
    expect(isSyncBundle(bundle)).toBe(true);
    expect(bundle.scenes.map((scene) => scene.name)).toEqual(['Alpha']);
    expect(bundle.tombstones[removed.id]).toBeTruthy();
  });

  it('rejects foreign payloads', async () => {
    expect(isSyncBundle({ kind: 'draviz.bundle', scenes: [] })).toBe(false);
    await expect(mergeSyncBundle({ kind: 'nope' })).rejects.toThrow('invalid-bundle');
  });

  it('adds new boards from a peer', async () => {
    const remote = board('From tablet');
    const stats = await mergeSyncBundle({ ...emptyBundle(), scenes: [remote] });
    expect(stats.added).toBe(1);
    const stored = await getScene(remote.id);
    expect(stored?.name).toBe('From tablet');
    expect(stored?.order).toHaveLength(1);
  });

  it('updates a board when the peer copy is newer', async () => {
    const local = board('Shared', '2026-01-01T00:00:00.000Z');
    await saveScene(local, { backup: false });
    const remote = { ...local, name: 'Shared (edited on tablet)', updatedAt: '2026-02-01T00:00:00.000Z' };
    const stats = await mergeSyncBundle({ ...emptyBundle(), scenes: [remote] });
    expect(stats.updated).toBe(1);
    expect((await getScene(local.id))?.name).toBe('Shared (edited on tablet)');
  });

  it('keeps the local copy when it is newer', async () => {
    const local = board('Local wins', '2026-03-01T00:00:00.000Z');
    await saveScene(local, { backup: false });
    const remote = { ...local, name: 'Stale tablet copy', updatedAt: '2026-01-01T00:00:00.000Z' };
    const stats = await mergeSyncBundle({ ...emptyBundle(), scenes: [remote] });
    expect(stats.updated).toBe(0);
    expect(stats.skipped).toBe(1);
    expect((await getScene(local.id))?.name).toBe('Local wins');
  });

  it('honours a deletion tombstone from the peer', async () => {
    const local = board('Delete me', '2026-01-01T00:00:00.000Z');
    await saveScene(local, { backup: false });
    const stats = await mergeSyncBundle({
      ...emptyBundle(),
      tombstones: { [local.id]: '2026-01-02T00:00:00.000Z' },
    });
    expect(stats.removed).toBe(1);
    expect(await getScene(local.id)).toBeNull();
  });

  it('does not resurrect a board deleted after the peer snapshot', async () => {
    const local = board('Edited after delete', '2026-05-01T00:00:00.000Z');
    await saveScene(local, { backup: false });
    const stats = await mergeSyncBundle({
      ...emptyBundle(),
      scenes: [local],
      tombstones: { [local.id]: '2026-01-01T00:00:00.000Z' },
    });
    expect(stats.skipped).toBe(1);
    expect(await getScene(local.id)).not.toBeNull();
  });

  it('skips malformed boards without failing the whole sync', async () => {
    const good = board('Fine');
    const stats = await mergeSyncBundle({
      ...emptyBundle(),
      scenes: [good, { id: 'broken', nope: true } as unknown as SceneDoc],
    });
    expect(stats.added).toBe(1);
    expect(stats.rejected).toBe(1);
  });

  it('writes a tombstone when a board is deleted locally', async () => {
    const doc = board('Tombstone');
    await saveScene(doc, { backup: false });
    await deleteScene(doc.id);
    const tombstones = await getTombstones();
    expect(tombstones[doc.id]).toBeTruthy();
    expect(await listScenes()).toHaveLength(0);
  });

  it('keeps boards and tombstones in sync across two devices', async () => {
    const shared = board('Round trip');
    await saveScene(shared, { backup: false });
    const bundle = await buildSyncBundle();

    await clearAll();
    const stats = await mergeSyncBundle(JSON.parse(JSON.stringify(bundle)));
    expect(stats.added).toBe(1);
    const after = await buildSyncBundle();
    expect(after.scenes).toHaveLength(1);
    expect(after.scenes[0]!.id).toBe(shared.id);
  });
});
