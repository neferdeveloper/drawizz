import {
  arrowheadPoints,
  fontForFamily,
  freehandPath,
  linearLabelPosition,
  polylinePoints,
  pyramidRows,
  SANS_STACK,
  shapeLabelLayout,
  shapePath,
  strokeDash,
  textAnchorFor,
  textX,
} from '../../domain/render';
import { isLinear, isShape, type Element } from '../../domain/types';
import { sketchOutline } from '../../domain/sketch';
import { textLines } from '../../domain/textLayout';
import { FormulaView } from './FormulaView';

function LabelLines({
  lines,
  x,
  baseline,
  lineHeight,
  fontSize,
  anchor,
  color,
  family,
  opacity = 1,
}: {
  lines: string[];
  x: number;
  baseline: number;
  lineHeight: number;
  fontSize: number;
  anchor: 'start' | 'middle' | 'end';
  color: string;
  family?: string;
  opacity?: number;
}) {
  return (
    <text
      x={x}
      y={baseline}
      fill={color}
      fontFamily={family}
      fontSize={fontSize}
      textAnchor={anchor}
      opacity={opacity}
      style={{ userSelect: 'none' }}
    >
      {lines.map((line, index) => (
        <tspan key={index} x={x} dy={index === 0 ? 0 : lineHeight}>
          {line}
        </tspan>
      ))}
    </text>
  );
}

export function ElementView({ el, preview = false }: { el: Element; preview?: boolean }) {
  const opacity = preview ? 0.72 : el.style.opacity;
  const dash = strokeDash(el.style)?.join(' ');
  const cap = dash ? 'round' : undefined;

  if (el.type === 'pyramid') {
    const rows = pyramidRows(el);
    const rotate =
      el.angle === 0
        ? undefined
        : `rotate(${(el.angle * 180) / Math.PI} ${el.x + el.w / 2} ${el.y + el.h / 2})`;
    return (
      <g opacity={opacity} transform={rotate}>
        {rows.map((row) => (
          <path
            key={row.index}
            d={row.d}
            fill={row.color}
            fillOpacity={0.24}
            stroke={el.style.stroke}
            strokeWidth={el.style.strokeWidth}
            strokeLinejoin="round"
            strokeDasharray={dash}
            strokeLinecap={cap}
          />
        ))}
        {rows.map((row) =>
          row.text ? (
            <text
              key={`t${row.index}`}
              x={row.cx}
              y={row.labelY}
              fill={el.style.stroke}
              fontFamily={SANS_STACK}
              fontSize={row.fontSize}
              textAnchor="middle"
              style={{ userSelect: 'none' }}
            >
              {row.text}
            </text>
          ) : null,
        )}
      </g>
    );
  }

  if (isShape(el)) {
    const fill = el.style.fill === 'transparent' ? 'none' : el.style.fill;
    const rotate =
      el.angle === 0
        ? undefined
        : `rotate(${(el.angle * 180) / Math.PI} ${el.x + el.w / 2} ${el.y + el.h / 2})`;
    const label = el.label;
    const layout = label ? shapeLabelLayout(el) : null;
    const sketch = el.style.roughness === 'sketch';
    const outline = sketch ? sketchOutline(el) : null;
    const strokeW = el.style.strokeWidth;
    return (
      <g opacity={opacity} transform={rotate}>
        {/* Filled shapes in sketch mode: the wash sits under the two pen passes. */}
        {sketch ? (
          <path
            d={outline![0]!}
            fill={fill}
            stroke="none"
            opacity={0.92}
          />
        ) : null}
        {sketch ? (
          <>
            <path
              d={outline![0]!}
              fill="none"
              stroke={el.style.stroke}
              strokeWidth={strokeW}
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray={dash}
            />
            {/* A second, offset pass would fill the gaps of a dashed outline. */}
            <path
              d={dash ? '' : outline![1]!}
              fill="none"
              stroke={el.style.stroke}
              strokeWidth={Math.max(0.6, strokeW * 0.6)}
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity={0.55}
            />
          </>
        ) : (
          <path
            d={shapePath(el)}
            fill={fill}
            stroke={el.style.stroke}
            strokeWidth={strokeW}
            strokeLinejoin="round"
            strokeDasharray={dash}
            strokeLinecap={cap}
          />
        )}
        {layout ? (
          <LabelLines
            lines={layout.lines}
            x={layout.x}
            baseline={layout.y}
            lineHeight={layout.lineHeight}
            fontSize={layout.fontSize}
            anchor={layout.anchor}
            color={el.style.stroke}
            family={layout.family}
          />
        ) : null}
      </g>
    );
  }

  if (el.type === 'image') {
    const rotate =
      el.angle === 0
        ? undefined
        : `rotate(${(el.angle * 180) / Math.PI} ${el.x + el.w / 2} ${el.y + el.h / 2})`;
    return (
      <g opacity={opacity} transform={rotate}>
        {el.crop ? (
          <svg
            x={el.x}
            y={el.y}
            width={el.w}
            height={el.h}
            viewBox={`${el.crop.x} ${el.crop.y} ${el.crop.w} ${el.crop.h}`}
            preserveAspectRatio="none"
            overflow="hidden"
          >
            <image
              href={el.src}
              x={0}
              y={0}
              width={el.crop.naturalW}
              height={el.crop.naturalH}
              preserveAspectRatio="none"
            />
          </svg>
        ) : (
          <image
            href={el.src}
            x={el.x}
            y={el.y}
            width={el.w}
            height={el.h}
            preserveAspectRatio="none"
          />
        )}
      </g>
    );
  }

  if (el.type === 'formula') {
    return <FormulaView el={el} opacity={opacity} />;
  }

  if (el.type === 'text') {
    const anchor = textAnchorFor(el.align);
    const lines = textLines(el);
    return (
      <g opacity={opacity} transform={el.angle === 0 ? undefined : `rotate(${(el.angle * 180) / Math.PI} ${el.x + el.w / 2} ${el.y + el.h / 2})`}>
        <LabelLines
          lines={lines}
          x={textX(el)}
          baseline={el.y + el.fontSize}
          lineHeight={el.fontSize * 1.25}
          fontSize={el.fontSize}
          anchor={anchor}
          color={el.style.stroke}
          family={fontForFamily(el.fontFamily)}
        />
      </g>
    );
  }

  if (el.type === 'freehand') {
    return (
      <path
        d={freehandPath(el)}
        transform={
          el.angle === 0
            ? undefined
            : `rotate(${(el.angle * 180) / Math.PI} ${el.x + el.w / 2} ${el.y + el.h / 2})`
        }
        fill="none"
        stroke={el.style.stroke}
        strokeWidth={el.style.strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray={dash}
        opacity={opacity}
      />
    );
  }

  if (isLinear(el)) {
    const label = el.label;
    const labelPos = label ? linearLabelPosition(el) : null;
    return (
      <g opacity={opacity}>
        <polyline
          points={polylinePoints(el)}
          fill="none"
          stroke={el.style.stroke}
          strokeWidth={el.style.strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray={dash}
        />
        {el.arrowhead === 'end' || el.arrowhead === 'both' ? (
          <polygon points={arrowheadPoints(el, 'end')} fill={el.style.stroke} />
        ) : null}
        {el.arrowhead === 'both' ? (
          <polygon points={arrowheadPoints(el, 'start')} fill={el.style.stroke} />
        ) : null}
        {label && labelPos ? (
          <LabelLines
            lines={label.text.split('\n')}
            x={labelPos.x}
            baseline={labelPos.y - 8}
            lineHeight={label.fontSize * 1.25}
            fontSize={label.fontSize}
            anchor="middle"
            color={el.style.stroke}
            family={fontForFamily(label.fontFamily ?? 'sans')}
          />
        ) : null}
      </g>
    );
  }

  return null;
}
