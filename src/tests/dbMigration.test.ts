import { beforeEach, describe, expect, it } from 'vitest';
import { openDB } from 'idb';
import { DB_NAME, closeDatabase, listScenes, openDatabase } from '../state/db';
import { createScene } from '../domain/factory';


async function seedLegacyDatabase(name: string, boardName: string): Promise<void> {
  const legacy = await openDB(name, 1, {
    upgrade(db) {
      const scenes = db.createObjectStore('scenes', { keyPath: 'id' });
      scenes.createIndex('by-updated', 'updatedAt');
      const backups = db.createObjectStore('backups', { keyPath: 'key', autoIncrement: true });
      backups.createIndex('by-scene', 'sceneId');
      db.createObjectStore('meta');
    },
  });
  const doc = { ...createScene(boardName), id: 'legacy-board' };
  await legacy.put('scenes', doc);
  await legacy.put('meta', { old: new Date().toISOString() }, 'tombstones');
  legacy.close();
}

async function databaseNames(): Promise<string[]> {
  const names = await indexedDB.databases();
  return names.map((entry) => entry.name ?? '');
}

describe('legacy database migration', () => {
  beforeEach(async () => {
    closeDatabase();
    for (const name of await databaseNames()) indexedDB.deleteDatabase(name);
  });

  it('moves boards from the draviz database into drawizz', async () => {
    await seedLegacyDatabase('draviz', 'Eski pano');
    const db = await openDatabase();
    const metas = await listScenes();
    expect(metas.map((m) => m.name)).toContain('Eski pano');
    const stored = await db.get('meta', 'tombstones');
    expect(stored).toEqual(expect.objectContaining({ old: expect.any(String) }));
    expect(DB_NAME).toBe('drawizz');
    expect(await databaseNames()).toContain('draviz');
  });

  it('does not touch the legacy database when drawizz already exists', async () => {
    const current = await openDB(DB_NAME, 1, {
      upgrade(db) {
        db.createObjectStore('scenes', { keyPath: 'id' }).createIndex('by-updated', 'updatedAt');
        db.createObjectStore('backups', { keyPath: 'key', autoIncrement: true }).createIndex(
          'by-scene',
          'sceneId',
        );
        db.createObjectStore('meta');
      },
    });
    await current.put('scenes', { ...createScene('Yeni pano'), id: 'new-board' });
    current.close();
    await seedLegacyDatabase('draviz', 'Eski pano');

    await openDatabase();
    const names = (await listScenes()).map((m) => m.name);
    expect(names).toContain('Yeni pano');
    expect(names).not.toContain('Eski pano');
  });

  /**
   * The regression that lost a user's board list: an earlier build had already created the
   * empty `drawizz` database, so "target exists" made the migration skip and the app opened
   * to "no boards yet" while the old database still held everything.
   */
  it('still migrates when the new database exists but holds no boards', async () => {
    const empty = await openDB(DB_NAME, 1, {
      upgrade(db) {
        db.createObjectStore('scenes', { keyPath: 'id' }).createIndex('by-updated', 'updatedAt');
        db.createObjectStore('backups', { keyPath: 'key', autoIncrement: true }).createIndex(
          'by-scene',
          'sceneId',
        );
        db.createObjectStore('meta');
      },
    });
    await empty.put('meta', true, 'bootstrapped');
    empty.close();
    await seedLegacyDatabase('draviz', 'Kurtarılan pano');

    await openDatabase();
    const names = (await listScenes()).map((m) => m.name);
    expect(names).toContain('Kurtarılan pano');
  });

  it('does not resurrect a board the user deleted in the new app', async () => {
    const current = await openDB(DB_NAME, 1, {
      upgrade(db) {
        db.createObjectStore('scenes', { keyPath: 'id' }).createIndex('by-updated', 'updatedAt');
        db.createObjectStore('backups', { keyPath: 'key', autoIncrement: true }).createIndex(
          'by-scene',
          'sceneId',
        );
        db.createObjectStore('meta');
      },
    });
    await current.put(
      'meta',
      { 'legacy-board': new Date(Date.now() + 60_000).toISOString() },
      'tombstones',
    );
    current.close();
    await seedLegacyDatabase('draviz', 'Silinmiş pano');

    await openDatabase();
    const names = (await listScenes()).map((m) => m.name);
    expect(names).not.toContain('Silinmiş pano');
  });
});
