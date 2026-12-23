import { getScene, getTombstones, listScenes, setTombstones, saveScene, deleteScene } from './db';
import { validateSyncScene } from '../domain/validate';
import { createId } from '../domain/factory';
import type { Element, SceneDoc } from '../domain/types';

/** Wire format identifier; a peer on an older build sends `draviz.sync`, so both are read. */
export const SYNC_KIND = 'drawizz.sync';
export const LEGACY_SYNC_KIND = 'draviz.sync';
export const SYNC_VERSION = 1;
const TOMBSTONE_MAX_AGE_MS = 120 * 24 * 60 * 60 * 1000;

export interface SyncBundle {
  kind: typeof SYNC_KIND;
  version: typeof SYNC_VERSION;
  exportedAt: string;
  scenes: SceneDoc[];
  tombstones: Record<string, string>;
}

export interface SyncMergeResult {
  added: number;
  updated: number;
  removed: number;
  skipped: number;
}

/** One board's content travelling to a named board elsewhere, instead of a full bundle. */
export interface AppendPayload {
  kind: 'drawizz.append';
  version: 1;
  /** Board on the receiving device that should absorb these elements. */
  targetBoardId: string;
  /** The source board's name, so the receiving side can describe what arrived. */
  fromBoard: string;
  elements: Element[];
}

export interface AppendResult {
  applied: number;
  boardName: string;
}

export function isSyncBundle(value: unknown): value is SyncBundle {
  if (!value || typeof value !== 'object') return false;
  const bundle = value as Partial<SyncBundle>;
  return (
    (bundle.kind === SYNC_KIND || bundle.kind === LEGACY_SYNC_KIND) &&
    bundle.version === SYNC_VERSION &&
    Array.isArray(bundle.scenes) &&
    typeof bundle.tombstones === 'object' &&
    bundle.tombstones !== null
  );
}

export async function buildSyncBundle(): Promise<SyncBundle> {
  const metas = await listScenes();
  const scenes: SceneDoc[] = [];
  for (const meta of metas) {
    const doc = await getScene(meta.id);
    if (doc) scenes.push(doc);
  }
  return {
    kind: SYNC_KIND,
    version: SYNC_VERSION,
    exportedAt: new Date().toISOString(),
    scenes,
    tombstones: await getTombstones(),
  };
}

/**
 * Remaps element ids so a board arriving from another device can never collide with
 * local ids, then fixes connector bindings that pointed at the old ids.
 */
function reidElements(elements: Element[]): Element[] {
  const map = new Map<string, string>();
  const groups = new Map<string, string>();
  for (const el of elements) {
    map.set(el.id, createId(el.type[0] ?? 'el'));
    if (el.groupId && !groups.has(el.groupId)) groups.set(el.groupId, createId('group'));
  }
  return elements.map((el) => {
    const next = { ...el, id: map.get(el.id) ?? el.id } as Element;
    if (next.groupId) next.groupId = groups.get(next.groupId);
    if (next.type === 'arrow' || next.type === 'line') {
      const linear = next as typeof next & {
        startBinding?: { elementId: string };
        endBinding?: { elementId: string };
      };
      if (linear.startBinding) {
        const target = map.get(linear.startBinding.elementId);
        linear.startBinding = target
          ? { ...linear.startBinding, elementId: target }
          : undefined;
      }
      if (linear.endBinding) {
        const target = map.get(linear.endBinding.elementId);
        linear.endBinding = target ? { ...linear.endBinding, elementId: target } : undefined;
      }
    }
    return next;
  });
}

/** Builds the payload that carries one local board to a peer's chosen board. */
export async function buildAppendPayload(
  boardId: string,
  targetBoardId: string,
): Promise<AppendPayload | null> {
  const doc = await getScene(boardId);
  if (!doc) return null;
  const ordered = doc.order
    .map((id) => doc.elements[id])
    .filter((el): el is Element => Boolean(el));
  return {
    kind: 'drawizz.append',
    version: 1,
    targetBoardId,
    fromBoard: doc.name,
    elements: ordered,
  };
}

export function isAppendPayload(value: unknown): value is AppendPayload {
  if (!value || typeof value !== 'object') return false;
  const payload = value as Partial<AppendPayload>;
  return (
    payload.kind === 'drawizz.append' &&
    payload.version === 1 &&
    Array.isArray(payload.elements) &&
    typeof payload.targetBoardId === 'string' &&
    typeof payload.fromBoard === 'string'
  );
}

/**
 * Drops a peer's elements into the board the payload names, without touching anything
 * already there. Elements land in the middle of that board's current content and get
 * fresh ids, so the merge is additive and never rewrites the host's work.
 */
export async function applyAppendPayload(raw: unknown): Promise<AppendResult | null> {
  if (!isAppendPayload(raw)) return null;
  const doc = await getScene(raw.targetBoardId);
  if (!doc) return null;

  const incoming = raw.elements.slice(0, 4000);
  if (incoming.length === 0) return null;
  const elements = reidElements(incoming);

  // Centre the incoming block on the existing content so it is visible, not off-screen.
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const el of elements) {
    minX = Math.min(minX, el.x);
    minY = Math.min(minY, el.y);
    maxX = Math.max(maxX, el.x + el.w);
    maxY = Math.max(maxY, el.y + el.h);
  }
  let targetCX = 0;
  let targetCY = 0;
  if (doc.order.length > 0) {
    let lMinX = Infinity;
    let lMinY = Infinity;
    let lMaxX = -Infinity;
    let lMaxY = -Infinity;
    for (const id of doc.order) {
      const el = doc.elements[id];
      if (!el) continue;
      lMinX = Math.min(lMinX, el.x);
      lMinY = Math.min(lMinY, el.y);
      lMaxX = Math.max(lMaxX, el.x + el.w);
      lMaxY = Math.max(lMaxY, el.y + el.h);
    }
    targetCX = (lMinX + lMaxX) / 2;
    targetCY = (lMinY + lMaxY) / 2;
  }
  const dx = Number.isFinite(targetCX) ? targetCX - (minX + maxX) / 2 : -minX;
  const dy = Number.isFinite(targetCY) ? targetCY - (minY + maxY) / 2 : -minY;

  const elementsNext: Record<string, Element> = { ...doc.elements };
  const orderNext = [...doc.order];
  for (const el of elements) {
    const placed = { ...el, x: el.x + dx, y: el.y + dy } as Element;
    elementsNext[placed.id] = placed;
    orderNext.push(placed.id);
  }

  const next: SceneDoc = {
    ...doc,
    elements: elementsNext,
    order: orderNext,
    updatedAt: new Date().toISOString(),
  };
  await saveScene(next, { backup: false });
  return { applied: elements.length, boardName: doc.name };
}

function pruneTombstones(tombstones: Record<string, string>): Record<string, string> {
  const cutoff = Date.now() - TOMBSTONE_MAX_AGE_MS;
  const pruned: Record<string, string> = {};
  for (const [id, at] of Object.entries(tombstones)) {
    const time = new Date(at).getTime();
    if (Number.isFinite(time) && time >= cutoff) pruned[id] = at;
  }
  return pruned;
}

function sanitizeTombstones(input: unknown): Record<string, string> {
  if (!input || typeof input !== 'object') return {};
  const out: Record<string, string> = {};
  for (const [id, at] of Object.entries(input as Record<string, unknown>)) {
    if (typeof at !== 'string' || id.length === 0 || id.length > 120) continue;
    if (!Number.isFinite(new Date(at).getTime())) continue;
    out[id] = at;
  }
  return out;
}

/**
 * Merges a peer bundle into local storage using per-board last-write-wins and
 * deletion tombstones. Returns counts so the UI can report what changed.
 */
export async function mergeSyncBundle(raw: unknown): Promise<SyncMergeResult> {
  if (!isSyncBundle(raw)) throw new Error('invalid-bundle');
  const result: SyncMergeResult = { added: 0, updated: 0, removed: 0, skipped: 0 };

  const mergedTombstones: Record<string, string> = {
    ...(await getTombstones()),
    ...sanitizeTombstones(raw.tombstones),
  };
  for (const [id, at] of Object.entries(await getTombstones())) {
    if (!mergedTombstones[id] || mergedTombstones[id]! < at) mergedTombstones[id] = at;
  }

  const localMetas = await listScenes();
  const localById = new Map(localMetas.map((meta) => [meta.id, meta]));

  for (const [id, at] of Object.entries(mergedTombstones)) {
    const meta = localById.get(id);
    if (!meta) continue;
    if (at >= meta.updatedAt) {
      await deleteScene(id);
      localById.delete(id);
      result.removed++;
    }
  }

  for (const candidate of raw.scenes.slice(0, 500)) {
    const doc = validateSyncScene(candidate);
    if (!doc) {
      result.skipped++;
      continue;
    }
    const tombstone = mergedTombstones[doc.id];
    if (tombstone && tombstone >= doc.updatedAt) {
      result.skipped++;
      continue;
    }
    const local = localById.get(doc.id);
    if (!local) {
      await saveScene(doc, { backup: false });
      localById.set(doc.id, {
        id: doc.id,
        name: doc.name,
        updatedAt: doc.updatedAt,
        elementCount: doc.order.length,
        isSample: doc.isSample,
      });
      result.added++;
    } else if (doc.updatedAt > local.updatedAt) {
      await saveScene(doc, { backup: false });
      localById.set(doc.id, { ...local, name: doc.name, updatedAt: doc.updatedAt, elementCount: doc.order.length });
      result.updated++;
    } else {
      result.skipped++;
    }
  }

  await setTombstones(pruneTombstones(mergedTombstones));
  return result;
}
