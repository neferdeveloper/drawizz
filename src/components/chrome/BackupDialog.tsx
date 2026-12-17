import { useEffect, useState } from 'react';
import { AlertTriangle, History, RotateCcw } from 'lucide-react';
import { Dialog } from '../ui/Dialog';
import { Button } from '../ui/Button';
import { useStore } from '../../state/store';
import { listBackups } from '../../state/db';
import type { SceneBackup } from '../../domain/types';
import { localeFor } from '../../utils/format';
import { useLang, useT } from '../../i18n/useT';

type Phase = 'loading' | 'ready' | 'error' | 'empty';

export function BackupDialog() {
  const doc = useStore((s) => s.doc);
  const closeDialog = useStore((s) => s.closeDialog);
  const restoreBackup = useStore((s) => s.restoreBackup);
  const storageAvailable = useStore((s) => s.storageAvailable);
  const lang = useLang();
  const t = useT();
  const [phase, setPhase] = useState<Phase>(storageAvailable ? 'loading' : 'error');
  const [backups, setBackups] = useState<SceneBackup[]>([]);
  const [restoring, setRestoring] = useState<number | null>(null);
  const [error, setError] = useState(t('backup.unavailableShort'));

  useEffect(() => {
    let cancelled = false;
    if (!doc || !storageAvailable) {
      if (!storageAvailable) {
        setPhase('error');
        setError(t('backup.unavailableCopy'));
      }
      return;
    }
    setPhase('loading');
    listBackups(doc.id)
      .then((items) => {
        if (cancelled) return;
        setBackups(items);
        setPhase(items.length === 0 ? 'empty' : 'ready');
      })
      .catch(() => {
        if (cancelled) return;
        setError(t('backup.readError'));
        setPhase('error');
      });
    return () => {
      cancelled = true;
    };
  }, [doc, storageAvailable, t]);

  if (!doc) return null;

  const restore = async (key: number) => {
    setRestoring(key);
    await restoreBackup(key);
    setRestoring(null);
    closeDialog();
  };

  return (
    <Dialog
      title={t('backup.title')}
      description={t('backup.description')}
      onClose={closeDialog}
      width="md"
      footer={
        <>
          <span className="dialog-footer-note">{t('backup.footerNote')}</span>
          <div className="dialog-footer-actions">
            <Button variant="ghost" onClick={closeDialog}>
              {t('common.close')}
            </Button>
          </div>
        </>
      }
    >
      {phase === 'loading' ? (
        <div className="import-loading" role="status">
          <span className="spinner" aria-hidden="true" />
          {t('backup.reading')}
        </div>
      ) : null}

      {phase === 'error' ? (
        <div className="dialog-error" role="alert">
          <AlertTriangle size={15} aria-hidden="true" />
          <div>
            <strong>{t('backup.unavailable')}</strong>
            <p>{error}</p>
          </div>
        </div>
      ) : null}

      {phase === 'empty' ? (
        <div className="snapshot-empty">
          <History size={22} aria-hidden="true" />
          <h3>{t('backup.emptyTitle')}</h3>
          <p>{t('backup.emptyCopy')}</p>
        </div>
      ) : null}

      {phase === 'ready' ? (
        <ul className="snapshot-list">
          {backups.map((backup, index) => (
            <li key={backup.key ?? index} className="snapshot-row">
              <div>
                <span className="snapshot-time">
                  {new Date(backup.savedAt).toLocaleString(localeFor(lang), {
                    month: 'short',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
                <span className="snapshot-meta">
                  {t.count('element', backup.doc.order.length)}
                  {index === 0 ? ` · ${t('backup.newest')}` : ''}
                </span>
              </div>
              <Button
                size="sm"
                icon={<RotateCcw size={13} aria-hidden="true" />}
                onClick={() => backup.key !== undefined && void restore(backup.key)}
                disabled={restoring !== null}
              >
                {restoring === backup.key ? t('backup.restoring') : t('common.restore')}
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
    </Dialog>
  );
}
