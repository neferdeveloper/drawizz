import { useCallback, useEffect, useState } from 'react';
import { Clock, Database, Eraser, Package, RefreshCcw, Sparkles } from 'lucide-react';
import { Dialog } from '../ui/Dialog';
import { Button } from '../ui/Button';
import { useStore } from '../../state/store';
import { listScenes, storageUsage, type StorageUsage } from '../../state/db';
import { useLang, useT } from '../../i18n/useT';
import { localeFor } from '../../utils/format';
import { isDesktopShell } from '../../state/tauriSync';
import { appCacheInfo, clearAppCache, type CacheInfo } from '../../state/tauriSync';

function formatBytes(bytes: number, locale: string): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) {
    return `${mb.toLocaleString(locale, { maximumFractionDigits: mb < 10 ? 1 : 0 })} MB`;
  }
  const gb = mb / 1024;
  return `${gb.toLocaleString(locale, { maximumFractionDigits: 1 })} GB`;
}

export function CleanupDialog() {
  const closeDialog = useStore((s) => s.closeDialog);
  const clearUndoHistory = useStore((s) => s.clearUndoHistory);
  const clearSnapshots = useStore((s) => s.clearSnapshots);
  const deleteSampleBoards = useStore((s) => s.deleteSampleBoards);
  const requestConfirm = useStore((s) => s.requestConfirm);
  const closeConfirm = useStore((s) => s.closeConfirm);
  const storageAvailable = useStore((s) => s.storageAvailable);
  const historyPast = useStore((s) => s.history.past.length);
  const historyDepth = useStore((s) => s.historyDepth);
  const t = useT();
  const lang = useLang();
  const locale = localeFor(lang);

  const [usage, setUsage] = useState<StorageUsage | null>(null);
  const [sampleCount, setSampleCount] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [cache, setCache] = useState<CacheInfo | null>(null);
  const [cacheUnknown, setCacheUnknown] = useState(false);
  const [cacheFreed, setCacheFreed] = useState<number | null>(null);
  const [cleared, setCleared] = useState<{ undo: number; snapshots: number; samples: number }>({
    undo: 0,
    snapshots: 0,
    samples: 0,
  });

  const canClearCache = isDesktopShell();

  const refresh = useCallback(async () => {
    setUsage(await storageUsage());
    if (canClearCache) {
      const info = await appCacheInfo();
      // A failed read must not leave the row saying "Measuring…" forever.
      setCacheUnknown(info === null);
      setCache(info);
    }
    if (!storageAvailable) return;
    try {
      const metas = await listScenes();
      setSampleCount(metas.filter((scene) => scene.isSample).length);
    } catch {
      setSampleCount(0);
    }
  }, [canClearCache, storageAvailable]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const runClearCache = async () => {
    setBusy('cache');
    setCacheFreed(null);
    const freed = await clearAppCache();
    const info = await appCacheInfo();
    setBusy(null);
    if (freed === null) return;
    setCacheFreed(freed);
    setCache(info);
  };

  const runClearHistory = () => {
    const removed = historyPast;
    clearUndoHistory();
    setCleared((prev) => ({ ...prev, undo: removed }));
  };

  const runClearSnapshots = async (scope: 'board' | 'all') => {
    setBusy(scope);
    const removed = await clearSnapshots(scope);
    setBusy(null);
    setCleared((prev) => ({ ...prev, snapshots: prev.snapshots + removed }));
    await refresh();
  };

  const askClearAllSnapshots = () => {
    requestConfirm({
      title: t('cleanup.confirmAllSnapshotsTitle'),
      message: t('cleanup.confirmAllSnapshotsBody'),
      confirmLabel: t('cleanup.confirmAllSnapshotsAction'),
      tone: 'danger',
      onConfirm: async () => {
        await runClearSnapshots('all');
        closeConfirm();
      },
    });
  };

  const runDeleteSamples = async () => {
    setBusy('samples');
    const removed = await deleteSampleBoards();
    setBusy(null);
    if (removed > 0) setCleared((prev) => ({ ...prev, samples: prev.samples + removed }));
    await refresh();
  };

  const usageLabel =
    usage && usage.quota > 0
      ? t('cleanup.usage', {
          used: formatBytes(usage.usage, locale),
          quota: formatBytes(usage.quota, locale),
        })
      : t('cleanup.usageUnknown');

  const percent = usage && usage.quota > 0 ? Math.min(100, (usage.usage / usage.quota) * 100) : null;

  return (
    <Dialog
      title={t('cleanup.title')}
      description={t('cleanup.description')}
      onClose={closeDialog}
      width="lg"
      footer={
        <>
          <span className="dialog-footer-note">{t('cleanup.footerNote')}</span>
          <div className="dialog-footer-actions">
            <Button variant="ghost" onClick={closeDialog}>
              {t('common.close')}
            </Button>
          </div>
        </>
      }
    >
      <div className="cleanup-usage">
        <div className="cleanup-usage-head">
          <span className="control-label">{t('cleanup.storage')}</span>
          <span className="control-value">{usageLabel}</span>
        </div>
        {percent !== null ? (
          <div
            className="cleanup-bar"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(percent)}
            aria-label={t('cleanup.storage')}
          >
            <span className="cleanup-bar-fill" style={{ width: `${Math.max(percent, 1)}%` }} />
          </div>
        ) : null}
        <p className="section-empty">{t('cleanup.usageHint')}</p>
      </div>

      <ul className="cleanup-list">
        <li className="cleanup-row">
          <span className="cleanup-icon" aria-hidden="true">
            <Clock size={16} />
          </span>
          <div className="cleanup-text">
            <strong>{t('cleanup.historyTitle')}</strong>
            <span>{t('cleanup.historyBody', { count: historyPast, max: historyDepth })}</span>
            {cleared.undo > 0 ? (
              <em>{t('cleanup.historyDone', { count: cleared.undo })}</em>
            ) : null}
          </div>
          <Button size="sm" onClick={runClearHistory} disabled={historyPast === 0}>
            {t('cleanup.clear')}
          </Button>
        </li>

        <li className="cleanup-row">
          <span className="cleanup-icon" aria-hidden="true">
            <Database size={16} />
          </span>
          <div className="cleanup-text">
            <strong>{t('cleanup.snapshotsTitle')}</strong>
            <span>{t('cleanup.snapshotsBody')}</span>
            {cleared.snapshots > 0 ? (
              <em>{t('cleanup.snapshotsDone', { count: cleared.snapshots })}</em>
            ) : null}
          </div>
          <div className="cleanup-actions">
            <Button
              size="sm"
              onClick={() => void runClearSnapshots('board')}
              disabled={!storageAvailable || busy !== null}
            >
              {busy === 'board' ? t('common.working') : t('cleanup.thisBoard')}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={askClearAllSnapshots}
              disabled={!storageAvailable || busy !== null}
            >
              {busy === 'all' ? t('common.working') : t('cleanup.allBoards')}
            </Button>
          </div>
        </li>

        <li className="cleanup-row">
          <span className="cleanup-icon" aria-hidden="true">
            <Package size={16} />
          </span>
          <div className="cleanup-text">
            <strong>{t('cleanup.samplesTitle')}</strong>
            <span>
              {sampleCount > 0
                ? t('cleanup.samplesBody', { count: sampleCount })
                : t('store.noSampleBoards')}
            </span>
            {cleared.samples > 0 ? (
              <em>{t('cleanup.samplesDone', { count: cleared.samples })}</em>
            ) : null}
          </div>
          <Button
            size="sm"
            onClick={() => void runDeleteSamples()}
            disabled={!storageAvailable || sampleCount === 0 || busy !== null}
          >
            {busy === 'samples' ? t('common.working') : t('cleanup.deleteSamples')}
          </Button>
        </li>

        {canClearCache ? (
          <li className="cleanup-row">
            <span className="cleanup-icon" aria-hidden="true">
              <RefreshCcw size={16} />
            </span>
            <div className="cleanup-text">
              <strong>{t('cleanup.cacheTitle')}</strong>
              <span>
                {cache
                  ? t('cleanup.cacheBody', {
                      cache: formatBytes(cache.cacheBytes, locale),
                      total: formatBytes(cache.totalBytes, locale),
                    })
                  : cacheUnknown
                    ? t('cleanup.cacheUnknown')
                    : t('cleanup.cacheReading')}
              </span>
              {cacheFreed !== null ? (
                <em>
                  {cacheFreed > 0
                    ? t('cleanup.cacheDone', { size: formatBytes(cacheFreed, locale) })
                    : t('cleanup.cacheEmpty')}
                </em>
              ) : null}
            </div>
            <Button
              size="sm"
              onClick={() => void runClearCache()}
              disabled={busy !== null || !cache || cache.cacheBytes === 0}
            >
              {busy === 'cache' ? t('common.working') : t('cleanup.clearCache')}
            </Button>
          </li>
        ) : null}
      </ul>

      <div className="cleanup-note">
        <Sparkles size={14} aria-hidden="true" />
        <p>{t('cleanup.note')}</p>
      </div>

      <p className="dialog-fineprint">
        <Eraser size={12} aria-hidden="true" /> {t('cleanup.fineprint')}
      </p>
    </Dialog>
  );
}
