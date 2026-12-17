import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { useStore } from '../../state/store';
import { useT } from '../../i18n/useT';

const KEY = 'drawizz-hints-dismissed';

export function CoachHints() {
  const elementCount = useStore((s) => s.doc?.order.length ?? 0);
  const t = useT();
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem(KEY) === '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (!dismissed) return;
    try {
      localStorage.setItem(KEY, '1');
    } catch {
      /* Preference is best effort. */
    }
  }, [dismissed]);

  if (dismissed || elementCount === 0 || elementCount > 2) return null;

  return (
    <aside
      className="coach-hints"
      aria-label={t('canvas.hintsAria')}
      onPointerDown={(event) => event.stopPropagation()}
    >
      <ul>
        <li>
          <span className="hint-dot" aria-hidden="true" />
          {t('canvas.hintConnect')}
        </li>
        <li>
          <span className="hint-dot" aria-hidden="true" />
          {t('canvas.hintEdit')}
        </li>
        <li>
          <span className="hint-dot" aria-hidden="true" />
          {t('canvas.hintSaved')}
        </li>
      </ul>
      <button
        type="button"
        className="coach-dismiss"
        onClick={() => setDismissed(true)}
        aria-label={t('canvas.dismissHints')}
      >
        <X size={13} aria-hidden="true" />
      </button>
    </aside>
  );
}
