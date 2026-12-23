import type { StrokeStyle } from '../../domain/types';
import { useT } from '../../i18n/useT';

const PATTERNS: StrokeStyle[] = ['solid', 'dashed', 'dotted'];

export function DashPicker({
  value,
  onChange,
}: {
  value: StrokeStyle;
  onChange: (value: StrokeStyle) => void;
}) {
  const t = useT();
  return (
    <div className="segmented" role="group" aria-label={t('inspector.dash')}>
      {PATTERNS.map((pattern) => (
        <button
          key={pattern}
          type="button"
          className={`seg-btn ${value === pattern ? 'is-active' : ''}`}
          aria-pressed={value === pattern}
          aria-label={t(`inspector.dash.${pattern}`)}
          title={t(`inspector.dash.${pattern}`)}
          onClick={() => onChange(pattern)}
        >
          <span className={`dash-preview is-${pattern}`} aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}
