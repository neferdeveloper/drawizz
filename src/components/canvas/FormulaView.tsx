import { formulaFrame, itemTransform, layoutFormula } from '../../domain/formula';
import { FORMULA_STACK } from '../../domain/render';
import type { FormulaElement } from '../../domain/types';

export function FormulaView({ el, opacity }: { el: FormulaElement; opacity: number }) {
  const layout = layoutFormula(el.source, el.fontSize);
  const frame = formulaFrame(el, layout);
  const rotate =
    el.angle === 0
      ? undefined
      : `rotate(${(el.angle * 180) / Math.PI} ${el.x + el.w / 2} ${el.y + el.h / 2})`;

  return (
    <g opacity={opacity} transform={rotate} role="img" aria-label={el.source}>
      <g
        transform={`translate(${frame.x} ${frame.y}) scale(${frame.scale})`}
        fill={el.style.stroke}
      >
        {layout.items.map((item, index) =>
          item.kind === 'text' ? (
            <text
              key={index}
              transform={itemTransform(item)}
              fontFamily={FORMULA_STACK}
              fontSize={item.size}
            >
              {item.text}
            </text>
          ) : (
            <path
              key={index}
              transform={itemTransform(item)}
              d={item.d}
              fill={item.stroke ? 'none' : el.style.stroke}
              stroke={item.stroke ? el.style.stroke : 'none'}
              strokeWidth={item.stroke}
            />
          ),
        )}
      </g>
    </g>
  );
}
