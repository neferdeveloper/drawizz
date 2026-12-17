import { FilePlus2, HardDrive, Upload } from 'lucide-react';
import { useStore } from '../../state/store';
import { Button } from '../ui/Button';
import { useT } from '../../i18n/useT';

export function StorageBanner() {
  const storageAvailable = useStore((s) => s.storageAvailable);
  const saveStatus = useStore((s) => s.saveStatus);
  const saveError = useStore((s) => s.saveError);
  const reopenStorage = useStore((s) => s.reopenStorage);
  const openDialog = useStore((s) => s.openDialog);
  const saveNow = useStore((s) => s.saveNow);
  const t = useT();

  if (storageAvailable && saveStatus !== 'error') return null;

  const unavailable = !storageAvailable;

  return (
    <div
      className={`storage-banner ${unavailable ? 'is-bad' : 'is-warning'}`}
      role="alert"
      onPointerDown={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
    >
      <HardDrive size={17} aria-hidden="true" className="storage-banner-icon" />
      <div className="storage-banner-text">
        <strong>
          {unavailable ? t('canvas.storageUnavailableTitle') : t('canvas.storageSaveFailTitle')}
        </strong>
        <span>
          {unavailable
            ? t('canvas.storageUnavailableCopy')
            : (saveError ?? t('canvas.storageSaveFailCopy'))}
        </span>
      </div>
      <div className="storage-banner-actions">
        {unavailable ? (
          <Button
            size="sm"
            icon={<FilePlus2 size={14} aria-hidden="true" />}
            onClick={() => void reopenStorage()}
          >
            {t('canvas.retryStorage')}
          </Button>
        ) : (
          <Button size="sm" onClick={() => void saveNow()}>
            {t('canvas.retrySave')}
          </Button>
        )}
        <Button
          size="sm"
          variant="primary"
          icon={<Upload size={14} aria-hidden="true" />}
          onClick={() => openDialog('export')}
        >
          {t('common.export')}
        </Button>
      </div>
    </div>
  );
}
