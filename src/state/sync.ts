import { getScene, getTombstones, listScenes, setTombstones, saveScene, deleteScene } from './db';
import { validateSyncScene } from '../domain/validate';
import { createId, createScene } from '../domain/factory';
import { LIMITS, type Element, type SceneDoc, type SceneMeta } from '../domain/types';
import type { MessageKey } from '../i18n';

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
  /** The user picked this board to send, so an earlier deletion over there does not stop it. */
  sent?: true;
}

export interface SyncMergeResult {
  added: number;
  updated: number;
  removed: number;
  skipped: number;
  /** Boards that did not pass the check, so the user can be told that something is missing. */
  rejected: number;
  /** Boards that were added or changed here, so the user can be told by name. */
  boards: Array<{ id: string; name: string }>;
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
  boardId: string;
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

/** The list a peer picks a destination from. */
export function boardList(scenes: SceneMeta[]): string {
  return JSON.stringify({
    boards: scenes.map(({ id, name, updatedAt, elementCount }) => ({
      id,
      name,
      updatedAt,
      elementCount,
    })),
  });
}

/** Whether a bundle holds every board the way the list, which is always current, has it. */
export function isUpToDate(
  bundle: unknown,
  list: Array<{ id: string; updatedAt: string }>,
): boolean {
  if (!isSyncBundle(bundle)) return true;
  const packed = new Map(bundle.scenes.map((scene) => [scene.id, scene.updatedAt]));
  return list.every((board) => (packed.get(board.id) ?? '') >= board.updatedAt);
}

/** What happens to a board sent on its own, depending on what the other device has. */
export type Delivery = 'new' | 'update' | 'same' | 'copy';

export function deliveryFor(
  board: { id: string; updatedAt: string },
  there: Array<{ id: string; updatedAt: string }>,
): Delivery {
  const twin = there.find((entry) => entry.id === board.id);
  if (!twin) return 'new';
  if (twin.updatedAt === board.updatedAt) return 'same';
  return twin.updatedAt < board.updatedAt ? 'update' : 'copy';
}

/**
 * Packs one board for the other device. Everything else there stays as it is: no deletions
 * travel along, and a board that is newer over there gets a copy next to it, not over it.
 */
export function buildBoardBundle(doc: SceneDoc, delivery: Delivery, copyName: string): SyncBundle {
  const now = new Date().toISOString();
  const scene =
    delivery === 'copy'
      ? { ...doc, id: createId('scene'), name: copyName, createdAt: now, updatedAt: now }
      : doc;
  return {
    kind: SYNC_KIND,
    version: SYNC_VERSION,
    exportedAt: now,
    scenes: [scene],
    tombstones: {},
    sent: true,
  };
}

/**
 * Whether the other device will take this board, in one piece or into a board that already
 * holds something. It applies the same check on arrival and would drop what fails it.
 */
export function canSend(doc: SceneDoc, alreadyThere = 0): boolean {
  return doc.order.length + alreadyThere <= LIMITS.maxElements && validateSyncScene(doc) !== null;
}

/** "2 new, 1 updated": only what really happened, or an empty string when nothing did. */
export function describeChanges(
  stats: Pick<SyncMergeResult, 'added' | 'updated' | 'removed'>,
  t: (key: MessageKey, params?: Record<string, string | number>) => string,
): string {
  return (['added', 'updated', 'removed'] as const)
    .filter((kind) => stats[kind] > 0)
    .map((kind) => t(`sync.count.${kind}`, { count: stats[kind] }))
    .join(', ');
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
 * Fits a peer's elements into a board, without touching anything already there. They land
 * in the middle of the board's current content and get fresh ids, so the merge is additive
 * and never rewrites the host's work.
 */
export function placeAppend(payload: AppendPayload, doc: SceneDoc): Element[] {
  // All or nothing: half a drawing would look like a finished one.
  if (doc.order.length + payload.elements.length > LIMITS.maxElements) return [];
  const incoming = reidElements(payload.elements);
  // The same check a whole board goes through: nothing malformed gets onto a board.
  const checked = validateSyncScene({
    ...createScene('Incoming'),
    elements: Object.fromEntries(incoming.map((el) => [el.id, el])),
    order: incoming.map((el) => el.id),
  });
  if (!checked || checked.order.length === 0) return [];
  const elements = checked.order.map((id) => checked.elements[id]!);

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

  return elements.map((el) => ({ ...el, x: el.x + dx, y: el.y + dy }) as Element);
}

/** Adds a peer's elements to the stored board the payload names. */
export async function applyAppendPayload(raw: unknown): Promise<AppendResult | null> {
  if (!isAppendPayload(raw)) return null;
  const doc = await getScene(raw.targetBoardId);
  if (!doc) return null;
  const placed = placeAppend(raw, doc);
  if (placed.length === 0) return null;

  const next: SceneDoc = {
    ...doc,
    elements: { ...doc.elements, ...Object.fromEntries(placed.map((el) => [el.id, el])) },
    order: [...doc.order, ...placed.map((el) => el.id)],
    updatedAt: new Date().toISOString(),
  };
  await saveScene(next, { backup: false });
  return { applied: placed.length, boardId: doc.id, boardName: doc.name };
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
  const result: SyncMergeResult = {
    added: 0,
    updated: 0,
    removed: 0,
    skipped: 0,
    rejected: 0,
    boards: [],
  };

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
      result.rejected++;
      continue;
    }
    if (raw.sent === true) delete mergedTombstones[doc.id];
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
      result.boards.push({ id: doc.id, name: doc.name });
    } else if (doc.updatedAt > local.updatedAt) {
      await saveScene(doc, { backup: false });
      localById.set(doc.id, { ...local, name: doc.name, updatedAt: doc.updatedAt, elementCount: doc.order.length });
      result.updated++;
      result.boards.push({ id: doc.id, name: doc.name });
    } else {
      result.skipped++;
    }
  }

  await setTombstones(pruneTombstones(mergedTombstones));
  return result;
}
