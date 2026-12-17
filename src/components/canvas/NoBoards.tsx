import { FilePlus2, Upload } from 'lucide-react';
import { useStore } from '../../state/store';
import { Button } from '../ui/Button';
import { Logo } from '../ui/Logo';
import { useT } from '../../i18n/useT';

export function NoBoards() {
  const createBoard = useStore((s) => s.createBoard);
  const openDialog = useStore((s) => s.openDialog);
  const storageAvailable = useStore((s) => s.storageAvailable);
  const t = useT();

  return (
    <div className="stage no-boards-stage" onPointerDown={(event) => event.stopPropagation()}>
      <div className="canvas-grid" aria-hidden="true" />
      <div className="no-boards">
        <div className="no-boards-logo">
          <Logo size={40} />
        </div>
        <h1>{t('noBoards.title')}</h1>
        <p>
          {t('noBoards.copyBefore')}
          <code>.drawizz</code>
          {t('noBoards.copyAfter')}
        </p>
        <div className="no-boards-actions">
          <Button
            variant="primary"
            icon={<FilePlus2 size={16} aria-hidden="true" />}
            onClick={() => void createBoard(t('common.untitledBoard'))}
            disabled={!storageAvailable}
          >
            {t('noBoards.create')}
          </Button>
          <Button
            icon={<Upload size={16} aria-hidden="true" />}
            onClick={() => openDialog('import')}
            disabled={!storageAvailable}
          >
            {t('noBoards.import')}
          </Button>
        </div>
        {!storageAvailable ? (
          <p className="no-boards-warning" role="alert">
            {t('noBoards.warning')}
          </p>
        ) : null}
        <p className="no-boards-note">{t('noBoards.note')}</p>
      </div>
    </div>
  );
}
