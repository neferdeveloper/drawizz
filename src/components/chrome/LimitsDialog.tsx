import { Check, Minus, ShieldOff } from 'lucide-react';
import { Dialog } from '../ui/Dialog';
import { Button } from '../ui/Button';
import { useStore } from '../../state/store';
import { useT } from '../../i18n/useT';
import type { MessageKey } from '../../i18n';

const LOST: MessageKey[] = [
  'limits.lost1',
  'limits.lost2',
  'limits.lost3',
  'limits.lost4',
  'limits.lost5',
  'limits.lost6',
];

const KEPT: MessageKey[] = [
  'limits.kept1',
  'limits.kept2',
  'limits.kept3',
  'limits.kept4',
  'limits.kept5',
];

const LIMITS: MessageKey[] = [
  'limits.hard1',
  'limits.hard2',
  'limits.hard3',
  'limits.hard4',
  'limits.hard5',
  'limits.hard6',
];

export function LimitsDialog() {
  const closeDialog = useStore((s) => s.closeDialog);
  const t = useT();

  return (
    <Dialog
      title={t('limits.title')}
      description={t('limits.description')}
      onClose={closeDialog}
      width="lg"
      footer={
        <div className="dialog-footer-actions">
          <Button variant="primary" onClick={closeDialog}>
            {t('common.close')}
          </Button>
        </div>
      }
    >
      <div className="limits-grid">
        <section className="limits-column">
          <h3>
            <ShieldOff size={15} aria-hidden="true" /> {t('limits.notIncluded')}
          </h3>
          <ul>
            {LOST.map((key) => (
              <li key={key}>
                <Minus size={13} aria-hidden="true" />
                <span>{t(key)}</span>
              </li>
            ))}
          </ul>
        </section>
        <section className="limits-column is-good">
          <h3>
            <Check size={15} aria-hidden="true" /> {t('limits.included')}
          </h3>
          <ul>
            {KEPT.map((key) => (
              <li key={key}>
                <Check size={13} aria-hidden="true" />
                <span>{t(key)}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section className="limits-column limits-hard">
        <h3>{t('limits.hard')}</h3>
        <ul>
          {LIMITS.map((key) => (
            <li key={key}>
              <span>{t(key)}</span>
            </li>
          ))}
        </ul>
      </section>

      <p className="dialog-fineprint">{t('limits.fineprint')}</p>
    </Dialog>
  );
}
