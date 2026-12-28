import { useEffect } from 'react';
import { useStore } from '../state/store';
import { boardList, buildSyncBundle } from '../state/sync';
import { hostSyncSetBoards, hostSyncSetPayload } from '../state/tauriSync';

/** How soon something a peer sent shows up here. */
const LOOK_MS = 1000;
/** Packing every board is heavy, so ongoing edits are published at most this often. */
const PUBLISH_MS = 3000;
/** With very large boards the pause grows, so publishing never slows down drawing. */
const PAUSE_PER_WORK = 10;

/**
 * While this device shows a pairing code it takes in what peers push and keeps the boards
 * it offers them up to date. It runs for as long as hosting does, dialog open or not.
 */
export function useSyncHost(): void {
  const hosting = useStore((s) => s.syncHost !== null);

  useEffect(() => {
    if (!hosting) return;
    let busy = false;
    let published = useStore.getState().scenes;
    let listed = published;
    let nextPublish = Date.now() + PUBLISH_MS;

    const look = async () => {
      // A large collection can take longer than one interval; rounds must not overlap.
      if (busy) return;
      busy = true;
      try {
        const arrived = await useStore.getState().absorbSync();
        // An addition to the open board is stored first, so that it is part of what goes out.
        if (arrived) await useStore.getState().flushSave();
        // The list is replaced whenever a board is saved, renamed, added or removed.
        const { scenes } = useStore.getState();
        if (scenes !== listed) {
          // Names and dates cost next to nothing, so a peer sees a new board right away.
          await hostSyncSetBoards(boardList(scenes));
          listed = scenes;
        }
        const started = Date.now();
        // After an arrival the peer is right there and may ask for everything any moment.
        if (scenes !== published && (arrived || started >= nextPublish)) {
          nextPublish = started + PUBLISH_MS;
          const bundle = await buildSyncBundle();
          await hostSyncSetPayload(JSON.stringify(bundle));
          published = scenes;
          const took = Date.now() - started;
          nextPublish = Date.now() + Math.max(PUBLISH_MS, took * PAUSE_PER_WORK);
        }
      } catch {
        /* Hosting keeps running; the next round tries again. */
      } finally {
        busy = false;
      }
    };

    void look();
    const timer = window.setInterval(() => void look(), LOOK_MS);
    return () => window.clearInterval(timer);
  }, [hosting]);
}
