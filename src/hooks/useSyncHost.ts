import { useEffect } from 'react';
import { useStore } from '../state/store';
import { applyAppendPayload, buildSyncBundle, mergeSyncBundle } from '../state/sync';
import {
  hostSyncSetBoards,
  hostSyncSetPayload,
  hostSyncTakeAppends,
  hostSyncTakeIncoming,
} from '../state/tauriSync';
import { listScenes } from '../state/db';
import { t } from '../i18n';

/**
 * While this device hosts a sync session it keeps the served bundle fresh, publishes
 * the board list a peer can pick from, and absorbs bundles and single-board appends
 * pushed by peers. Runs every few seconds only while hosting.
 */
export function useSyncHost(): void {
  const syncHost = useStore((s) => s.syncHost);

  useEffect(() => {
    if (!syncHost) return;
    let cancelled = false;

    const tick = async () => {
      if (cancelled) return;
      try {
        const bundle = await buildSyncBundle();
        await hostSyncSetPayload(JSON.stringify(bundle));
        const metas = await listScenes();
        await hostSyncSetBoards(
          JSON.stringify({
            boards: metas.map((meta) => ({
              id: meta.id,
              name: meta.name,
              updatedAt: meta.updatedAt,
              elementCount: meta.elementCount,
            })),
          }),
        );

        const incoming = await hostSyncTakeIncoming();
        for (const raw of incoming) {
          const stats = await mergeSyncBundle(JSON.parse(raw));
          const changed = stats.added + stats.updated + stats.removed;
          if (changed > 0) {
            await useStore.getState().refreshAfterSync();
            useStore.getState().toast(
              t('sync.received', {
                added: stats.added,
                updated: stats.updated,
                removed: stats.removed,
              }),
              'success',
            );
          }
        }

        const appends = await hostSyncTakeAppends();
        for (const raw of appends) {
          let parsed: unknown;
          try {
            parsed = JSON.parse(raw);
          } catch {
            continue;
          }
          const result = await applyAppendPayload(parsed);
          if (!result) continue;
          await useStore.getState().refreshAfterSync();
          useStore.getState().toast(
            t('sync.appendReceived', {
              count: result.applied,
              board: result.boardName,
            }),
            'success',
          );
        }
      } catch {
        /* Hosting keeps running; content errors surface through the boards panel. */
      }
    };

    void tick();
    const timer = window.setInterval(() => void tick(), 3000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [syncHost]);
}
