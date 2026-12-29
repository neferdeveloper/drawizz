import { useState } from 'react';
import { shortcutLabel } from '../../utils/platform';
import { Dialog } from '../ui/Dialog';
import { Button } from '../ui/Button';
import { DataLocation } from './DataLocation';
import { useStore } from '../../state/store';
import { useT } from '../../i18n/useT';
import type { MessageKey } from '../../i18n';

interface ShortcutRow {
  keys: string;
  labelKey: MessageKey;
}

const TOOL_ROWS: ShortcutRow[] = [
  { keys: 'V', labelKey: 'tool.select' },
  { keys: 'H', labelKey: 'help.sc.panHand' },
  { keys: 'R', labelKey: 'tool.rectangle' },
  { keys: 'O', labelKey: 'tool.ellipse' },
  { keys: 'D', labelKey: 'tool.diamond' },
  { keys: 'S', labelKey: 'tool.star' },
  { keys: 'A', labelKey: 'tool.arrow' },
  { keys: 'L', labelKey: 'tool.line' },
  { keys: 'M', labelKey: 'tool.formula' },
  { keys: 'T', labelKey: 'tool.text' },
  { keys: 'P', labelKey: 'tool.freehand' },
  { keys: 'E', labelKey: 'tool.eraser' },
];

const EDIT_ROWS: ShortcutRow[] = [
  { keys: 'Ctrl Z', labelKey: 'topbar.undo' },
  { keys: 'Ctrl Shift Z / Ctrl Y', labelKey: 'topbar.redo' },
  { keys: 'Ctrl C / Ctrl V', labelKey: 'help.sc.copyPaste' },
  { keys: 'Ctrl X', labelKey: 'help.sc.cut' },
  { keys: 'Ctrl D', labelKey: 'help.sc.duplicate' },
  { keys: 'Ctrl G / Ctrl Shift G', labelKey: 'help.sc.group' },
  { keys: 'Ctrl Alt C / Ctrl Alt V', labelKey: 'help.sc.style' },
  { keys: 'Ctrl ↑ / Ctrl ↓', labelKey: 'help.sc.order' },
  { keys: 'Delete / Backspace', labelKey: 'help.sc.delete' },
  { keys: 'Ctrl A', labelKey: 'help.sc.selectAll' },
  { keys: 'Enter', labelKey: 'help.sc.editSelected' },
  { keys: 'Arrows', labelKey: 'help.sc.nudge' },
];

const VIEW_ROWS: ShortcutRow[] = [
  { keys: 'Space + drag', labelKey: 'help.sc.panCanvas' },
  { keys: 'Wheel', labelKey: 'help.sc.pan' },
  { keys: 'Ctrl + wheel', labelKey: 'help.sc.zoomPointer' },
  { keys: 'Ctrl F', labelKey: 'help.sc.find' },
  { keys: 'Alt + drag', labelKey: 'help.sc.noSnap' },
  { keys: 'F', labelKey: 'studio.focus' },
  { keys: 'W', labelKey: 'board.white' },
  { keys: 'Shift 1', labelKey: 'studio.locate' },
  { keys: 'Ctrl 0', labelKey: 'help.sc.fit' },
  { keys: 'Ctrl 1', labelKey: 'help.sc.actual' },
  { keys: 'Ctrl S', labelKey: 'help.sc.save' },
  { keys: 'Ctrl Shift E', labelKey: 'help.sc.export' },
  { keys: 'Ctrl Shift C', labelKey: 'help.sc.copyImage' },
  { keys: '?', labelKey: 'help.sc.help' },
  { keys: 'Esc', labelKey: 'help.sc.escape' },
];

/** Pen and fingers share the glass, so each has its own job. */
const TOUCH_ROWS: Array<[MessageKey, MessageKey]> = [
  ['touch.pen', 'touch.penDoes'],
  ['touch.tap', 'touch.tapDoes'],
  ['touch.drag', 'touch.dragDoes'],
  ['touch.pinch', 'touch.pinchDoes'],
  ['touch.hold', 'touch.holdDoes'],
];

function ShortcutTable({ rows }: { rows: ShortcutRow[] }) {
  const t = useT();
  return (
    <dl className="shortcut-table">
      {rows.map((row) => (
        <div className="shortcut-row" key={row.keys}>
          <dt>
            <kbd>{shortcutLabel(row.keys)}</kbd>
          </dt>
          <dd>{t(row.labelKey)}</dd>
        </div>
      ))}
    </dl>
  );
}

export function HelpDialog() {
  const [licenses, setLicenses] = useState('');
  const hasKeyboard = useStore((s) => s.hasKeyboard);
  const penDetected = useStore((s) => s.penDetected);
  const closeDialog = useStore((s) => s.closeDialog);
  const openDialog = useStore((s) => s.openDialog);
  const t = useT();

  return (
    <Dialog
      title={t('help.title')}
      description={t('help.description')}
      onClose={closeDialog}
      width="lg"
      footer={
        <>
          <button type="button" className="link-btn" onClick={() => openDialog('aiInk')}>
            {t('ai.title')}
          </button>
          <button type="button" className="link-btn" onClick={() => openDialog('limits')}>
            {t('help.readLimits')}
          </button>
          <div className="dialog-footer-actions">
            <Button variant="primary" onClick={closeDialog}>
              {t('help.gotIt')}
            </Button>
          </div>
        </>
      }
    >
      <div className="help-intro">
        <div className="help-step">
          <span className="help-step-number">1</span>
          <div>
            <strong>{t('help.step1Title')}</strong>
            <p>{t('help.step1Copy')}</p>
          </div>
        </div>
        <div className="help-step">
          <span className="help-step-number">2</span>
          <div>
            <strong>{t('help.step2Title')}</strong>
            <p>{t('help.step2Copy')}</p>
          </div>
        </div>
        <div className="help-step">
          <span className="help-step-number">3</span>
          <div>
            <strong>{t('help.step3Title')}</strong>
            <p>{t('help.step3Copy')}</p>
          </div>
        </div>
      </div>

      {penDetected ? (
        <section className="help-touch">
          <h3>{t('touch.title')}</h3>
          <dl className="shortcut-table">
            {TOUCH_ROWS.map(([what, does]) => (
              <div className="shortcut-row" key={what}>
                <dt>{t(what)}</dt>
                <dd>{t(does)}</dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}

      {hasKeyboard ? (
        <div className="shortcut-columns">
          <section>
            <h3>{t('help.tools')}</h3>
            <ShortcutTable rows={TOOL_ROWS} />
          </section>
          <section>
            <h3>{t('help.edit')}</h3>
            <ShortcutTable rows={EDIT_ROWS} />
          </section>
          <section>
            <h3>{t('help.view')}</h3>
            <ShortcutTable rows={VIEW_ROWS} />
          </section>
        </div>
      ) : (
        <p className="help-note help-note-touch">{t('help.keyboardHint')}</p>
      )}

      <div className="help-note">
        <strong>{t('help.noteTitle')}</strong>
        {t('help.noteBody')}
      </div>

      <DataLocation />
      <details
        className="help-note"
        onToggle={async (event) => {
          if (!event.currentTarget.open || licenses) return;
          try {
            const response = await fetch('/licenses/third-party.txt');
            if (response.ok) setLicenses(await response.text());
          } catch {
            // A plain link remains available if the embedded webview blocks fetch.
          }
        }}
      >
        <summary>{t('help.licenses')}</summary>
        {licenses ? (
          <pre
            style={{
              whiteSpace: 'pre-wrap',
              overflowWrap: 'anywhere',
              maxHeight: '40vh',
              overflow: 'auto',
            }}
          >
            {licenses}
          </pre>
        ) : (
          <a href="/licenses/third-party.txt" download>
            third-party.txt
          </a>
        )}
      </details>
    </Dialog>
  );
}
