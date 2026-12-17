import { useT } from '../../i18n/useT';
import { useStore } from '../../state/store';

/**
 * Wordmark file names describe the lettering colour, not the theme: the white
 * cut-out is `wordmark-light` and belongs on dark chrome. Both variants are
 * generated from brand/wordmark.png by scripts/generate-brand-assets.mjs.
 */
export function LoadingShell() {
  const t = useT();
  const theme = useStore((s) => s.theme);
  const wordmark = theme === 'light' ? '/brand/wordmark-dark.png' : '/brand/wordmark-light.png';
  return (
    <div className="app-shell loading-shell" role="status" aria-live="polite">
      <div className="loading-topbar">
        <span className="loading-wordmark">
          <img src={wordmark} alt="Drawizz" />
        </span>
        <span className="loading-pill" />
      </div>
      <div className="loading-body">
        <div className="loading-rail">
          {Array.from({ length: 7 }).map((_, index) => (
            <span key={index} className="loading-tool" />
          ))}
        </div>
        <div className="loading-stage">
          <div className="loading-dots" aria-hidden="true" />
          <div className="loading-card">
            <span className="spinner" aria-hidden="true" />
            <strong>{t('loading.title')}</strong>
            <span>{t('loading.copy')}</span>
          </div>
        </div>
        <div className="loading-inspector">
          <span className="loading-line w-60" />
          <span className="loading-line w-80" />
          <span className="loading-block" />
          <span className="loading-line w-40" />
          <span className="loading-block" />
        </div>
      </div>
    </div>
  );
}
