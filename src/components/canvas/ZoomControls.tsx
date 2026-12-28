import { File, Maximize, Minus, Plus, Scan, ScanSearch, Redo2, Undo2 } from 'lucide-react';
import { useStore } from '../../state/store';
import { zoomLabel } from '../../domain/geometry';
import { IconButton } from '../ui/IconButton';
import { useT } from '../../i18n/useT';

export function ZoomControls() {
  const zoom = useStore((s) => s.doc?.appState.viewport.zoom ?? 1);
  const zoomIn = useStore((s) => s.zoomIn);
  const zoomOut = useStore((s) => s.zoomOut);
  const fitToContent = useStore((s) => s.fitToContent);
  const actualSize = useStore((s) => s.actualSize);
  const t = useT();
  const undo = useStore((s) => s.undo);
  const redo = useStore((s) => s.redo);
  const canUndo = useStore((s) => s.history.past.length > 0);
  const canRedo = useStore((s) => s.history.future.length > 0);
  const toggleFocus = useStore((s) => s.toggleFocus);
  const focus = useStore((s) => s.focusMode);
  const selection = useStore((s) => s.selection.length);
  const zoomToSelection = useStore((s) => s.zoomToSelection);
  const white = useStore((s) => s.whiteBoard);
  const toggleWhite = useStore((s) => s.toggleWhiteBoard);
  if (focus)
    return (
      <button type="button" className="studio-return" onClick={toggleFocus}>
        <Scan size={16} />
        {t('studio.return')}
        <kbd>Esc</kbd>
      </button>
    );

  return (
    <>
      <div className="studio-history" role="group" aria-label={t('topbar.history')}>
        <IconButton label={t('topbar.undo')} shortcut="Ctrl Z" onClick={undo} disabled={!canUndo}>
          <Undo2 size={18} />
        </IconButton>
        <IconButton
          label={t('topbar.redo')}
          shortcut="Ctrl Shift Z"
          onClick={redo}
          disabled={!canRedo}
        >
          <Redo2 size={18} />
        </IconButton>
      </div>
      <div
        className="zoom-pill"
        role="group"
        aria-label={t('canvas.zoomGroup')}
        onPointerDown={(event) => event.stopPropagation()}
        onDoubleClick={(event) => event.stopPropagation()}
      >
        <IconButton label={t('canvas.zoomOut')} shortcut="Ctrl -" onClick={zoomOut}>
          <Minus size={15} aria-hidden="true" />
        </IconButton>
        <button
          type="button"
          className="zoom-value"
          onClick={actualSize}
          title={t('canvas.zoomResetTitle')}
          aria-label={t('canvas.zoomValue', { zoom: zoomLabel(zoom) })}
        >
          {zoomLabel(zoom)}
        </button>
        <IconButton label={t('canvas.zoomIn')} shortcut="Ctrl +" onClick={zoomIn}>
          <Plus size={15} aria-hidden="true" />
        </IconButton>
        <span className="zoom-divider" aria-hidden="true" />
        <IconButton label={t('board.white')} shortcut="W" active={white} onClick={toggleWhite}>
          <File size={15} />
        </IconButton>
        {selection > 0 && (
          <IconButton
            label={t('studio.locate')}
            shortcut="Shift 1"
            onClick={() => zoomToSelection('smooth')}
          >
            <ScanSearch size={16} />
          </IconButton>
        )}
        <IconButton
          label={t('canvas.fit')}
          shortcut="Ctrl 0"
          onClick={() => fitToContent('smooth')}
        >
          <Maximize size={14} aria-hidden="true" />
        </IconButton>
        <IconButton label={t('studio.focus')} shortcut="F" onClick={toggleFocus}>
          <Scan size={16} />
        </IconButton>
      </div>
    </>
  );
}
