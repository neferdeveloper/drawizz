import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { t } from '../i18n';
import { LIMITS, type SceneBackup, type SceneDoc, type SceneMeta } from '../domain/types';
import { sceneMetaOf } from '../domain/serialize';

export const DB_NAME = 'drawizz';
/** Boards saved by the build that still shipped as Draviz live here; migrated once on boot. */
const LEGACY_DB_NAME = 'draviz';
const DB_VERSION = 1;

interface DrawizzSchema extends DBSchema {
  scenes: {
    key: string;
    value: SceneDoc;
    indexes: { 'by-updated': string };
  };
  backups: {
    key: number;
    value: SceneBackup;
    indexes: { 'by-scene': string };
  };
  meta: {
    key: string;
    value: unknown;
  };
}

export type StorageErrorCode = 'unavailable' | 'quota' | 'unknown';

export class StorageError extends Error {
  code: StorageErrorCode;

  constructor(code: StorageErrorCode, message: string) {
    super(message);
    this.name = 'StorageError';
    this.code = code;
  }
}

let dbPromise: Promise<IDBPDatabase<DrawizzSchema>> | null = null;

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined';
}

export function openDatabase(): Promise<IDBPDatabase<DrawizzSchema>> {
  if (!hasIndexedDb()) {
    return Promise.reject(
      new StorageError('unavailable', t('db.unavailable')),
    );
  }
  if (!dbPromise) {
    dbPromise = migrateLegacyDatabase()
      .catch(() => undefined)
      .then(() =>
        openDB<DrawizzSchema>(DB_NAME, DB_VERSION, {
          upgrade(db) {
            if (!db.objectStoreNames.contains('scenes')) {
              const scenes = db.createObjectStore('scenes', { keyPath: 'id' });
              scenes.createIndex('by-updated', 'updatedAt');
            }
            if (!db.objectStoreNames.contains('backups')) {
              const backups = db.createObjectStore('backups', {
                keyPath: 'key',
                autoIncrement: true,
              });
              backups.createIndex('by-scene', 'sceneId');
            }
            if (!db.objectStoreNames.contains('meta')) {
              db.createObjectStore('meta');
            }
          },
          terminated() {
            dbPromise = null;
          },
        }),
      )
      .catch((error: unknown) => {
        dbPromise = null;
        throw toStorageError(error);
      });
  }
  return dbPromise;
}

/**
 * Copies the boards of an older install into the new database name.
 *
 * Renaming the database means an upgrading user would otherwise open the app to an empty
 * board list. The target database can already exist yet hold no scenes — an earlier
 * release created it on boot, or the user deleted their boards here — so "target exists"
 * is not proof the copy already happened. The copy runs whenever the target has no scenes
 * and the legacy database still has some, and boards the user deleted here (recorded as
 * tombstones) are not resurrected.
 */
async function migrateLegacyDatabase(): Promise<void> {
  if (typeof indexedDB.databases !== 'function') return;
  let names: IDBDatabaseInfo[] = [];
  try {
    names = await indexedDB.databases();
  } catch {
    return;
  }
  const known = new Set(names.map((entry) => entry.name));
  if (!known.has(LEGACY_DB_NAME)) return;

  // Nothing to merge over once this database already holds boards of its own.
  if (known.has(DB_NAME)) {
    const existing = await openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('scenes')) {
          const scenes = db.createObjectStore('scenes', { keyPath: 'id' });
          scenes.createIndex('by-updated', 'updatedAt');
        }
        if (!db.objectStoreNames.contains('backups')) {
          const backups = db.createObjectStore('backups', { keyPath: 'key', autoIncrement: true });
          backups.createIndex('by-scene', 'sceneId');
        }
        if (!db.objectStoreNames.contains('meta')) {
          db.createObjectStore('meta');
        }
      },
    });
    const localCount = await existing.count('scenes');
    existing.close();
    if (localCount > 0) return;
  }

  const legacy = await openDB(LEGACY_DB_NAME);
  const target = await openDB(DB_NAME, DB_VERSION, {
    upgrade(db) {
      if (!db.objectStoreNames.contains('scenes')) {
        const scenes = db.createObjectStore('scenes', { keyPath: 'id' });
        scenes.createIndex('by-updated', 'updatedAt');
      }
      if (!db.objectStoreNames.contains('backups')) {
        const backups = db.createObjectStore('backups', { keyPath: 'key', autoIncrement: true });
        backups.createIndex('by-scene', 'sceneId');
      }
      if (!db.objectStoreNames.contains('meta')) {
        db.createObjectStore('meta');
      }
    },
  });
  try {
    // Boards deleted here stay deleted: a tombstone newer than the legacy copy must not be
    // resurrected by the merge.
    const localTombstones =
      ((await target.get('meta', 'tombstones')) as Record<string, string> | undefined) ?? {};

    for (const store of ['scenes', 'backups', 'meta']) {
      if (!legacy.objectStoreNames.contains(store)) continue;
      if (store === 'meta') {
        const keys = (await legacy.getAllKeys('meta')) as IDBValidKey[];
        for (const key of keys) {
          const value = await legacy.get('meta', key);
          if (key === 'tombstones') {
            // A deletion made in the newer app must outrank the legacy copy, but a board
            // the old app had already deleted stays deleted too. Union them, keeping the
            // newer timestamp per board.
            const legacyTombs = (value as Record<string, string> | undefined) ?? {};
            const mergedTombs: Record<string, string> = { ...localTombstones };
            for (const [id, at] of Object.entries(legacyTombs)) {
              const existing = mergedTombs[id];
              if (!existing || existing < at) mergedTombs[id] = at;
            }
            await target.put('meta', mergedTombs, 'tombstones');
            continue;
          }
          // The target's own last-board pointer describes what the user just used.
          if (key === 'lastSceneId') {
            const localLast = await target.get('meta', 'lastSceneId');
            if (localLast) continue;
          }
          await target.put('meta', value, key);
        }
        continue;
      }
      if (store === 'scenes') {
        const rows = (await legacy.getAll('scenes')) as SceneDoc[];
        for (const row of rows) {
          const deletedAt = localTombstones[row.id];
          if (deletedAt && deletedAt >= row.updatedAt) continue;
          await target.put('scenes', row);
        }
        continue;
      }
      const rows = (await legacy.getAll('backups')) as SceneBackup[];
      for (const row of rows) {
        const copy = { ...row } as Partial<SceneBackup>;
        delete copy.key;
        await target.add('backups', copy as SceneBackup);
      }
    }
  } finally {
    legacy.close();
    target.close();
  }
}

export function closeDatabase(): void {
  if (dbPromise) {
    void dbPromise.then((db) => db.close()).catch(() => undefined);
    dbPromise = null;
  }
}

function toStorageError(error: unknown): StorageError {
  if (error instanceof StorageError) return error;
  const name = (error as { name?: string } | null)?.name;
  if (name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED') {
    return new StorageError(
      'quota',
      t('db.quota'),
    );
  }
  if (name === 'SecurityError' || name === 'InvalidStateError') {
    return new StorageError('unavailable', t('db.blocked'));
  }
  return new StorageError('unknown', t('db.failed'));
}

async function guard<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    throw toStorageError(error);
  }
}

export async function listScenes(): Promise<SceneMeta[]> {
  return guard(async () => {
    const db = await openDatabase();
    const docs = await db.getAll('scenes');
    return docs
      .map(sceneMetaOf)
      .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0));
  });
}

export async function getScene(id: string): Promise<SceneDoc | null> {
  return guard(async () => {
    const db = await openDatabase();
    const doc = await db.get('scenes', id);
    return doc ?? null;
  });
}

export async function saveScene(doc: SceneDoc, options: { backup?: boolean } = {}): Promise<void> {
  return guard(async () => {
    const db = await openDatabase();
    const tx = db.transaction(['scenes', 'backups'], 'readwrite');
    const sceneStore = tx.objectStore('scenes');
    const backupStore = tx.objectStore('backups');
    await sceneStore.put(doc);

    if (options.backup !== false) {
      await backupStore.add({ sceneId: doc.id, savedAt: new Date().toISOString(), doc });
      const keys = await backupStore.index('by-scene').getAllKeys(doc.id);
      const excess = keys.length - LIMITS.backupsPerScene;
      for (let i = 0; i < excess; i++) {
        const key = keys[i];
        if (typeof key === 'number') await backupStore.delete(key);
      }
    }
    await tx.done;
  });
}

export async function deleteScene(id: string): Promise<void> {
  return guard(async () => {
    const db = await openDatabase();
    const tx = db.transaction(['scenes', 'backups', 'meta'], 'readwrite');
    await tx.objectStore('scenes').delete(id);
    const backupStore = tx.objectStore('backups');
    const keys = await backupStore.index('by-scene').getAllKeys(id);
    for (const key of keys) {
      if (typeof key === 'number') await backupStore.delete(key);
    }
    const metaStore = tx.objectStore('meta');
    const existing = ((await metaStore.get('tombstones')) as Record<string, string> | undefined) ?? {};
    existing[id] = new Date().toISOString();
    await metaStore.put(existing, 'tombstones');
    await tx.done;
  });
}

export async function getTombstones(): Promise<Record<string, string>> {
  return guard(async () => {
    const db = await openDatabase();
    const value = (await db.get('meta', 'tombstones')) as Record<string, string> | undefined;
    return value ?? {};
  });
}

export async function setTombstones(tombstones: Record<string, string>): Promise<void> {
  return guard(async () => {
    const db = await openDatabase();
    await db.put('meta', tombstones, 'tombstones');
  });
}

export async function listBackups(sceneId: string): Promise<SceneBackup[]> {
  return guard(async () => {
    const db = await openDatabase();
    const backups = await db.getAllFromIndex('backups', 'by-scene', sceneId);
    return backups.sort((a, b) => (a.savedAt < b.savedAt ? 1 : -1));
  });
}

export async function getBackup(key: number): Promise<SceneBackup | null> {
  return guard(async () => {
    const db = await openDatabase();
    return (await db.get('backups', key)) ?? null;
  });
}

/** Deletes saved snapshots: every backup when no scene is given, otherwise just that board's. */
export async function clearBackups(sceneId?: string): Promise<number> {
  return guard(async () => {
    const db = await openDatabase();
    const tx = db.transaction('backups', 'readwrite');
    const store = tx.objectStore('backups');
    const keys = sceneId
      ? await store.index('by-scene').getAllKeys(sceneId)
      : await store.getAllKeys();
    let removed = 0;
    for (const key of keys) {
      if (typeof key === 'number') {
        await store.delete(key);
        removed += 1;
      }
    }
    await tx.done;
    return removed;
  });
}

export interface StorageUsage {
  usage: number;
  quota: number;
}

/** Browser-reported origin storage usage; null when the platform does not expose it. */
export async function storageUsage(): Promise<StorageUsage | null> {
  if (typeof navigator === 'undefined' || !navigator.storage?.estimate) return null;
  try {
    const { usage, quota } = await navigator.storage.estimate();
    return { usage: usage ?? 0, quota: quota ?? 0 };
  } catch {
    return null;
  }
}

export async function getMeta<T>(key: string): Promise<T | null> {
  return guard(async () => {
    const db = await openDatabase();
    const value = await db.get('meta', key);
    return (value as T | undefined) ?? null;
  });
}

export async function setMeta(key: string, value: unknown): Promise<void> {
  return guard(async () => {
    const db = await openDatabase();
    await db.put('meta', value, key);
  });
}

export async function clearAll(): Promise<void> {
  return guard(async () => {
    const db = await openDatabase();
    const tx = db.transaction(['scenes', 'backups', 'meta'], 'readwrite');
    await tx.objectStore('scenes').clear();
    await tx.objectStore('backups').clear();
    await tx.objectStore('meta').clear();
    await tx.done;
  });
}
