import { useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { Dialog } from '../ui/Dialog';
import { Button } from '../ui/Button';
import { useStore } from '../../state/store';
import { useT } from '../../i18n/useT';

/**
 * Hands the current selection to another board on this device. Copying (not moving) is
 * the useful default in a whiteboard: the sketch stays where it was drawn, and a
 * cleaned-up version can be dropped into the board that documents it.
 */
export function TransferDialog() {
  const closeDialog = useStore((s) => s.closeDialog);
  const scenes = useStore((s) => s.scenes);
  const currentId = useStore((s) => s.doc?.id ?? null);
  const selection = useStore((s) => s.selection);
  const transferSelectionToBoard = useStore((s) => s.transferSelectionToBoard);
  const t = useT();

  const targets = useMemo(
    () => scenes.filter((scene) => scene.id !== currentId),
    [scenes, currentId],
  );
  const [boardId, setBoardId] = useState<string>(targets[0]?.id ?? '');
  const [busy, setBusy] = useState(false);

  const send = async () => {
    if (!boardId || busy) return;
    setBusy(true);
    const ok = await transferSelectionToBoard(boardId);
    setBusy(false);
    if (ok) closeDialog();
  };

  const footer = (
    <div className="dialog-footer-actions dialog-footer-actions-end">
      <Button variant="ghost" onClick={closeDialog}>
        {t('common.cancel')}
      </Button>
      <Button
        variant="primary"
        icon={<ArrowRight size={14} aria-hidden="true" />}
        onClick={() => void send()}
        disabled={!boardId || busy || selection.length === 0}
      >
        {t('transfer.action')}
      </Button>
    </div>
  );

  return (
    <Dialog
      title={t('transfer.title')}
      description={t('transfer.description')}
      onClose={closeDialog}
      width="sm"
      footer={footer}
    >
      {targets.length === 0 ? (
        <p className="dialog-note">{t('transfer.empty')}</p>
      ) : (
        <label className="transfer-field">
          <span className="control-label">{t('transfer.boardLabel')}</span>
          <select
            className="sync-input sync-select"
            value={boardId}
            onChange={(event) => setBoardId(event.target.value)}
            aria-label={t('transfer.boardLabel')}
          >
            {targets.map((scene) => (
              <option key={scene.id} value={scene.id}>
                {scene.name} · {scene.elementCount}
              </option>
            ))}
          </select>
        </label>
      )}
    </Dialog>
  );
}
