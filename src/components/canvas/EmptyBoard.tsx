import { insertShape } from '../toolbar/insertShape';
import { LayoutTemplate, StickyNote, Type } from 'lucide-react';
import { createText, defaultStyle, inkForTheme } from '../../domain/factory';
import { screenToWorld } from '../../domain/geometry';
import { useStore } from '../../state/store';
import { Button } from '../ui/Button';
import { useT } from '../../i18n/useT';

export function EmptyBoard() {
  const doc = useStore((s) => s.doc);
  const canvasSize = useStore((s) => s.canvasSize);
  const theme = useStore((s) => s.theme);
  const penColor = useStore((s) => s.penColor);
  const addElementsCommit = useStore((s) => s.addElementsCommit);
  const setEditing = useStore((s) => s.setEditing);
  const t = useT();

  const tool = useStore((s) => s.tool);
  if (tool !== 'select' || !doc || doc.order.length > 0) return null;

  const ink = penColor ?? inkForTheme(theme);
  const center = screenToWorld(
    doc.appState.viewport,
    canvasSize.w / 2 || 400,
    canvasSize.h / 2 || 300,
  );

  const addText = () => {
    const text = createText(
      center.x - 120,
      center.y - 14,
      '',
      defaultStyle(ink),
      useStore.getState().textSize,
    );
    addElementsCommit([text], { select: true });
    setEditing(text.id);
  };

  return (
    <div
      className="canvas-empty"
      onPointerDown={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
    >
      <div className="canvas-empty-mark" aria-hidden="true">
        <svg
          viewBox="0 0 190 110"
          width="184"
          height="106"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        >
          <path
            d="M10 68C37 94 42 27 66 40S125 84 179 44"
            stroke="var(--text-faint)"
            strokeDasharray="4 7"
          />
          <rect
            x="43"
            y="23"
            width="66"
            height="60"
            rx="10"
            fill="#dee1ff"
            stroke="#565ed3"
            transform="rotate(-12 76 53)"
          />
          <path d="M56 48L89 41M58 57L80 52" stroke="#565ed3" />
          <circle cx="120" cy="62" r="26" fill="#ffe69a" stroke="#b67b24" />
          <path d="M118 65L155 81L139 85L132 100Z" stroke="#fff" fill="#515edd" />
          <path d="M136 26L142 15M147 34L160 30M128 17L127 9" stroke="var(--accent)" />
        </svg>
      </div>
      <h2 className="canvas-empty-title">{t('studio.start')}</h2>
      <p className="canvas-empty-copy">{t('studio.startHint')}</p>
      <div className="canvas-empty-actions">
        <Button
          variant="primary"
          size="sm"
          icon={<LayoutTemplate size={16} />}
          onClick={() => useStore.getState().openDialog('templates')}
        >
          {t('studio.template')}
        </Button>
        <Button size="sm" icon={<StickyNote size={16} />} onClick={() => insertShape('note')}>
          {t('studio.note')}
        </Button>
        <Button size="sm" icon={<Type size={15} aria-hidden="true" />} onClick={addText}>
          {t('canvas.addText')} <kbd className="btn-kbd">T</kbd>
        </Button>
      </div>
    </div>
  );
}
