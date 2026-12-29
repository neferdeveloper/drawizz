import { memo } from 'react';
import { linearPoints } from '../../domain/geometry';
import { freehandPath, shapePath } from '../../domain/render';
import { isLinear, isShape, type Element } from '../../domain/types';

/** Above this many a glow behind each element would only cost time; the frame has to do. */
const MOST = 1500;

function Glow({ el, zoom }: { el: Element; zoom: number }) {
  const turn =
    el.angle === 0
      ? undefined
      : `rotate(${(el.angle * 180) / Math.PI} ${el.x + el.w / 2} ${el.y + el.h / 2})`;
  const strokeWidth = el.style.strokeWidth + 7 / zoom;
  if (isLinear(el)) {
    const points = linearPoints(el)
      .map((p) => `${p.x},${p.y}`)
      .join(' ');
    return <polyline points={points} strokeWidth={strokeWidth} />;
  }
  if (el.type === 'freehand')
    return <path d={freehandPath(el)} transform={turn} strokeWidth={strokeWidth} />;
  if (isShape(el)) return <path d={shapePath(el)} transform={turn} strokeWidth={strokeWidth} />;
  const pad = 4 / zoom;
  return (
    <rect
      className="is-area"
      x={el.x - pad}
      y={el.y - pad}
      width={el.w + pad * 2}
      height={el.h + pad * 2}
      rx={5 / zoom}
      transform={turn}
    />
  );
}

/**
 * A glow behind everything that is selected. One frame around twenty things does not say
 * which of the things inside belong to it.
 */
export const SelectionInk = memo(function SelectionInk({
  elements,
  selection,
  zoom,
}: {
  elements: Record<string, Element>;
  selection: string[];
  zoom: number;
}) {
  if (selection.length > MOST) return null;
  return (
    <g className="selection-ink">
      {selection.map((id) => {
        const el = elements[id];
        return el && !el.hidden ? <Glow key={id} el={el} zoom={zoom} /> : null;
      })}
    </g>
  );
});
