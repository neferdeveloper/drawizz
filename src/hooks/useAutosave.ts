import { useEffect } from 'react';
import { useStore } from '../state/store';
import { AUTOSAVE_DELAY_MS } from '../domain/serialize';

export function useAutosave(): void {
  const revision = useStore((s) => s.revision);
  const docId = useStore((s) => s.doc?.id ?? null);
  const loading = useStore((s) => s.loading);
  const saveStatus = useStore((s) => s.saveStatus);
  const storageAvailable = useStore((s) => s.storageAvailable);

  useEffect(() => {
    if (loading || !docId || !storageAvailable) return;
    const timer = window.setTimeout(() => {
      void useStore.getState().flushSave();
    }, AUTOSAVE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [revision, docId, loading, storageAvailable]);

  useEffect(() => {
    if (saveStatus !== 'error') return;
    const timers = [1500, 4000, 10000].map((delay) =>
      window.setTimeout(() => {
        if (useStore.getState().saveStatus === 'error') {
          void useStore.getState().flushSave();
        }
      }, delay),
    );
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [saveStatus, revision]);

  useEffect(() => {
    const flush = () => {
      void useStore.getState().flushSave();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    window.addEventListener('blur', flush);
    window.addEventListener('pagehide', flush);
    window.addEventListener('beforeunload', flush);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('blur', flush);
      window.removeEventListener('pagehide', flush);
      window.removeEventListener('beforeunload', flush);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);
}
