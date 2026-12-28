import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { useStore, type Toast } from '../../state/store';
import { useT } from '../../i18n/useT';

const ICONS = {
  info: <Info size={15} aria-hidden="true" />,
  success: <CheckCircle2 size={15} aria-hidden="true" />,
  error: <XCircle size={15} aria-hidden="true" />,
  warning: <AlertTriangle size={15} aria-hidden="true" />,
};

function ToastItem({ toast }: { toast: Toast }) {
  const dismissToast = useStore((s) => s.dismissToast);
  const t = useT();
  const [closing, setClosing] = useState(false);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (closing) {
      const fast =
        useStore.getState().reducedMotion ||
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const timeout = window.setTimeout(() => dismissToast(toast.id), fast ? 0 : 210);
      return () => window.clearTimeout(timeout);
    }
    if (paused) return;
    const timer = window.setTimeout(() => setClosing(true), toast.tone === 'error' ? 6500 : 3200);
    return () => window.clearTimeout(timer);
  }, [closing, paused, toast.id, toast.tone, dismissToast]);

  return (
    <div
      className={`toast toast-${toast.tone}`}
      data-closing={closing}
      data-over-dialog={toast.overDialog || undefined}
      role={toast.tone === 'error' ? 'alert' : 'status'}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <span className="toast-icon">{ICONS[toast.tone]}</span>
      <span className="toast-message">{toast.message}</span>
      <button
        type="button"
        className="toast-close"
        onClick={() => setClosing(true)}
        aria-label={t('common.close')}
      >
        <X size={13} aria-hidden="true" />
      </button>
    </div>
  );
}

export function Toasts() {
  const toasts = useStore((s) => s.toasts);
  const t = useT();
  if (toasts.length === 0) return null;
  return (
    <div className="toasts" aria-label={t('toasts.aria')}>
      {toasts.map((toast) => (
        <ToastItem key={toast.id} toast={toast} />
      ))}
    </div>
  );
}
