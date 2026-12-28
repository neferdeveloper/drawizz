import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SyncNews } from '../state/tauriSync';

const news: SyncNews = { incoming: [], appends: [], peer: null };
const stopped = vi.fn();

vi.mock('../state/tauriSync', async (original) => ({
  ...(await original<typeof import('../state/tauriSync')>()),
  isDesktopShell: () => true,
  hostSyncStart: async (_payload: string, boards: string) => {
    offered = boards;
    return { port: 1, code: '123456', ips: ['10.0.0.2'] };
  },
  hostSyncPoll: async () => ({
    incoming: news.incoming.splice(0),
    appends: news.appends.splice(0),
    peer: news.peer,
  }),
  hostSyncStop: async () => stopped(),
}));
let offered = '';

const { useStore } = await import('../state/store');
const sync = await import('../state/sync');
const { clearAll, deleteScene, getScene, saveScene } = await import('../state/db');
const { createScene, createShape, INK } = await import('../domain/factory');
const { LIMITS } = await import('../domain/types');

const state = () => useStore.getState();
const board = (name: string, updatedAt = '2026-01-01T00:00:00.000Z') => {
  const shape = createShape('rectangle', 0, 0, 100, 60);
  return { ...createScene(name), updatedAt, elements: { [shape.id]: shape }, order: [shape.id] };
};
const texts = () => state().syncArrivals.map((entry) => entry.text);

beforeEach(async () => {
  await state().boot();
  await clearAll();
  await state().createBoard('Open here');
  useStore.setState({ toasts: [], syncArrivals: [], syncHost: null, syncPeer: null });
  Object.assign(news, { incoming: [], appends: [], peer: null });
});

describe('the device that shows the code', () => {
  it('offers its boards from the very first moment', async () => {
    await state().startSyncHost(true);
    expect(state().syncHost?.code).toBe('123456');
    expect(JSON.parse(offered).boards.map((b: { name: string }) => b.name)).toEqual(['Open here']);
  });

  it('says by name what arrived, on top of the open pairing window', async () => {
    state().openDialog('sync');
    const sent = board('Physics notes');
    news.peer = 'Tablet';
    news.incoming.push(JSON.stringify(sync.buildBoardBundle(sent, 'new', '')));
    await state().absorbSync();
    expect(state().syncPeer).toBe('Tablet');
    expect(texts()).toEqual(['“Physics notes” arrived.']);
    expect(state().syncArrivals[0]!.boardId).toBe(sent.id);
    expect(state().toasts.at(-1)).toMatchObject({ tone: 'success', overDialog: true });
    expect(state().scenes.some((meta) => meta.id === sent.id)).toBe(true);
    state().closeDialog();
  });

  it('adds a drawing to the open board without losing edits that are not saved yet', async () => {
    const mine = createShape('ellipse', 0, 0, 80, 80);
    state().addElementsCommit([mine]);
    const open = state().doc!;
    const theirs = createShape('rectangle', 900, 900, 50, 50);
    const drawn = { ...theirs, style: { ...theirs.style, stroke: INK.light } };
    news.appends.push(
      JSON.stringify({
        kind: 'drawizz.append',
        version: 1,
        targetBoardId: open.id,
        fromBoard: 'Tablet sketch',
        elements: [drawn],
      }),
    );
    await state().absorbSync();
    expect(state().doc!.order).toHaveLength(2);
    expect(state().doc!.elements[mine.id]).toBeDefined();
    const added = state().doc!.elements[state().doc!.order[1]!]!;
    // Dark ink from a light tablet would be invisible on this dark board.
    expect(added.style.stroke).toBe(INK.dark);
    expect(texts()).toEqual(['“Tablet sketch” was added to “Open here”. Elements: 1.']);
    state().undo();
    expect(state().doc!.order).toEqual([mine.id]);
  });

  it('takes in what was already delivered before pairing is switched off', async () => {
    await state().startSyncHost(true);
    news.incoming.push(JSON.stringify(sync.buildBoardBundle(board('Last second'), 'new', '')));
    await state().stopSyncHost();
    expect(texts()).toEqual(['“Last second” arrived.']);
    expect(stopped).toHaveBeenCalled();
    expect(state().syncHost).toBeNull();
  });

  it('ends pairing even when the last look fails', async () => {
    await state().startSyncHost(true);
    stopped.mockClear();
    Object.defineProperty(news, 'incoming', {
      configurable: true,
      get: () => {
        throw new Error('sync-busy');
      },
    });
    await state().stopSyncHost();
    Object.defineProperty(news, 'incoming', { configurable: true, writable: true, value: [] });
    expect(stopped).toHaveBeenCalledOnce();
    expect(state().syncHost).toBeNull();
  });

  it('says when a board had to be left out', async () => {
    const bundle = sync.buildBoardBundle(board('Damaged'), 'new', '');
    news.incoming.push(JSON.stringify({ ...bundle, scenes: [{ id: 'broken' }] }));
    await state().absorbSync();
    expect(state().toasts.at(-1)).toMatchObject({
      tone: 'warning',
      message: 'Boards that could not be read and were left out: 1.',
    });
  });

  it('reports unreadable data instead of staying silent', async () => {
    news.incoming.push('{broken');
    news.appends.push('{"kind":"drawizz.append"}');
    await state().absorbSync();
    expect(state().toasts.map((toast) => toast.tone)).toEqual(['error', 'error']);
    expect(texts()).toEqual([]);
  });
});

describe('syncing everything', () => {
  it('notices a bundle that was packed before the latest change over there', async () => {
    const old = board('Notes', '2026-01-01T00:00:00.000Z');
    await saveScene(old, { backup: false });
    const bundle = await sync.buildSyncBundle();
    const list = bundle.scenes.map(({ id, updatedAt }) => ({ id, updatedAt }));
    expect(sync.isUpToDate(bundle, list)).toBe(true);
    expect(sync.isUpToDate(bundle, [...list, { id: 'new', updatedAt: old.updatedAt }])).toBe(false);
    const edited = { id: old.id, updatedAt: '2026-01-02T00:00:00.000Z' };
    expect(sync.isUpToDate(bundle, [edited])).toBe(false);
  });
});

describe('sending one board', () => {
  it('knows whether it is new, an update, the same, or older than the one over there', () => {
    const mine = { id: 'a', updatedAt: '2026-02-01T00:00:00.000Z' };
    const there = (updatedAt: string) => [{ id: 'a', updatedAt }];
    expect(sync.deliveryFor(mine, [])).toBe('new');
    expect(sync.deliveryFor(mine, there('2026-01-01T00:00:00.000Z'))).toBe('update');
    expect(sync.deliveryFor(mine, there(mine.updatedAt))).toBe('same');
    expect(sync.deliveryFor(mine, there('2026-03-01T00:00:00.000Z'))).toBe('copy');
  });

  it('puts a copy next to a newer board instead of replacing it', async () => {
    const theirs = board('Plan', '2026-03-01T00:00:00.000Z');
    await saveScene(theirs, { backup: false });
    const mine = { ...theirs, updatedAt: '2026-01-01T00:00:00.000Z' };
    const stats = await sync.mergeSyncBundle(sync.buildBoardBundle(mine, 'copy', 'Plan (copy)'));
    expect(stats.boards.map((entry) => entry.name)).toEqual(['Plan (copy)']);
    expect((await getScene(theirs.id))!.updatedAt).toBe(theirs.updatedAt);
  });

  it('reaches a device where that board had been deleted, which a full sync respects', async () => {
    const mine = board('Back again');
    await saveScene(mine, { backup: false });
    await deleteScene(mine.id);
    const full = { ...sync.buildBoardBundle(mine, 'new', ''), sent: undefined };
    expect((await sync.mergeSyncBundle(full)).added).toBe(0);
    expect((await sync.mergeSyncBundle(sync.buildBoardBundle(mine, 'new', ''))).added).toBe(1);
    expect(await getScene(mine.id)).not.toBeNull();
  });

  it('notices beforehand what the other device would refuse', () => {
    const doc = board('Notes');
    expect(sync.canSend(doc)).toBe(true);
    expect(sync.canSend(doc, LIMITS.maxElements - 1)).toBe(true);
    expect(sync.canSend(doc, LIMITS.maxElements)).toBe(false);
    const [id] = doc.order as [string];
    const broken = { ...doc, elements: { [id]: { ...doc.elements[id]!, x: Number.NaN } } };
    expect(sync.canSend(broken)).toBe(false);
  });

  it('adds a whole drawing or nothing when the board has no room left', () => {
    const source = Array.from({ length: LIMITS.maxElements }, () => createShape('ellipse', 0, 0, 9, 9));
    const payload = {
      kind: 'drawizz.append',
      version: 1,
      targetBoardId: 'x',
      fromBoard: 'Large',
      elements: source,
    } as const;
    expect(sync.placeAppend(payload, createScene('Empty'))).toHaveLength(LIMITS.maxElements);
    expect(sync.placeAppend(payload, board('One shape'))).toEqual([]);
  });

  it('does not let malformed elements onto a board', async () => {
    const target = board('Target');
    await saveScene(target, { backup: false });
    const bad = { ...createShape('rectangle', 0, 0, 10, 10), w: 'wide' };
    const payload = {
      kind: 'drawizz.append',
      version: 1,
      targetBoardId: target.id,
      fromBoard: 'X',
      elements: [bad],
    };
    expect(await sync.applyAppendPayload(payload)).toBeNull();
    expect((await getScene(target.id))!.order).toHaveLength(1);
  });
});
