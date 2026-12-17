import { AlertTriangle, Check, HardDrive, Loader2, Pencil } from 'lucide-react';
import { useStore } from '../../state/store';
import { useLang, useT } from '../../i18n/useT';
import { localeFor } from '../../utils/format';

function formatTime(iso: string | null, locale: string): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
}

export function SaveStatus() {
  const status = useStore((s) => s.saveStatus);
  const lastSavedAt = useStore((s) => s.lastSavedAt);
  const saveError = useStore((s) => s.saveError);
  const saveNow = useStore((s) => s.saveNow);
  const lang = useLang();
  const t = useT();

  const time = formatTime(lastSavedAt, localeFor(lang));
  const config = {
    idle: { icon: <Pencil size={12} aria-hidden="true" />, label: t('save.idle'), tone: 'muted' },
    dirty: { icon: <Pencil size={12} aria-hidden="true" />, label: t('save.dirty'), tone: 'muted' },
    saving: {
      icon: <Loader2 size={12} className="spin" aria-hidden="true" />,
      label: t('save.saving'),
      tone: 'muted',
    },
    saved: {
      icon: <Check size={12} aria-hidden="true" />,
      label: time ? t('save.savedAt', { time }) : t('save.saved'),
      tone: 'success',
    },
    error: {
      icon: <AlertTriangle size={12} aria-hidden="true" />,
      label: t('save.error'),
      tone: 'danger',
    },
    unavailable: {
      icon: <HardDrive size={12} aria-hidden="true" />,
      label: t('save.unavailable'),
      tone: 'warning',
    },
  }[status];

  const title =
    status === 'error'
      ? (saveError ?? t('save.errorTitle'))
      : status === 'unavailable'
        ? t('save.unavailableTitle')
        : status === 'saved' && time
          ? t('save.lastSavedAt', { time })
          : undefined;

  const content = (
    <>
      <span key={status} className="save-signal">
        {config.icon}
      </span>
      <span>{config.label}</span>
    </>
  );

  if (status === 'error') {
    return (
      <button
        type="button"
        className={`save-chip save-${config.tone} is-clickable`}
        title={title}
        onClick={() => void saveNow()}
      >
        {content}
        <span className="save-chip-hint">{t('save.retry')}</span>
      </button>
    );
  }

  return (
    <span
      className={`save-chip save-${config.tone}`}
      title={title}
      role="status"
      aria-live="polite"
      aria-label={config.label}
    >
      {content}
    </span>
  );
}
