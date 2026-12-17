import { useMemo } from 'react';
import { layoutFormula } from '../../domain/formula';
import { FormulaView } from '../canvas/FormulaView';

/**
 * Preview of a formula at its natural size, shown in the dialog before it is inserted.
 *
 * It renders the very component the canvas uses, so a preview that looks right cannot
 * insert something different.
 */
export function FormulaPreview({ source, fontSize }: { source: string; fontSize: number }) {
  const layout = useMemo(() => layoutFormula(source, fontSize), [source, fontSize]);

  // The preview SVG is sized to the ink box with a small margin, and capped in width so a
  // long formula scales down instead of overflowing the dialog.
  const width = Math.max(layout.w, 1);
  const height = Math.max(layout.h + layout.d, 1);
  const scale = Math.min(1, 600 / width, 168 / height);

  const el = {
    id: 'preview',
    type: 'formula' as const,
    x: 8,
    y: 8,
    w: width * scale,
    h: height * scale,
    angle: 0,
    style: {
      stroke: 'currentColor',
      fill: 'transparent',
      strokeWidth: 2,
      roughness: 'clean' as const,
      opacity: 1,
    },
    locked: false,
    source,
    fontSize,
  };

  return (
    <svg
      className="formula-preview-svg"
      width={Math.ceil(width * scale) + 16}
      height={Math.ceil(height * scale) + 16}
      viewBox={`0 0 ${Math.ceil(width * scale) + 16} ${Math.ceil(height * scale) + 16}`}

    >
      <FormulaView el={el} opacity={1} />
    </svg>
  );
}
