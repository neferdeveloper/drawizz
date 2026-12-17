import { useState } from 'react';
import { useStore } from '../../state/store';
import { Dialog } from '../ui/Dialog';
import { Button } from '../ui/Button';
import { useT } from '../../i18n/useT';

export function ConfirmDialog() {
  const confirm = useStore((s) => s.confirm);
  const closeConfirm = useStore((s) => s.closeConfirm);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const t = useT();

  if (!confirm) return null;

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      await confirm.onConfirm();
      closeConfirm();
    } catch {
      setError(t('confirm.error'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      title={confirm.title}
      onClose={() => {
        if (!busy) closeConfirm();
      }}
      width="sm"
      footer={
        <div className="dialog-footer-actions">
          <Button variant="ghost" onClick={closeConfirm} disabled={busy}>
            {t('common.cancel')}
          </Button>
          <Button
            variant={confirm.tone === 'danger' ? 'danger' : 'primary'}
            onClick={() => void run()}
            disabled={busy}
          >
            {busy ? t('common.working') : confirm.confirmLabel}
          </Button>
        </div>
      }
    >
      <p className="confirm-copy">{confirm.message}</p>
      {error ? (
        <p className="field-error" role="alert">
          {error}
        </p>
      ) : null}
    </Dialog>
  );
}
