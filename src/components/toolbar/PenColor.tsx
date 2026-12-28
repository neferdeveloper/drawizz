import type { CSSProperties, ReactNode } from 'react';
import { useInk } from '../../hooks/useInk';
import { useStore } from '../../state/store';
import { useT } from '../../i18n/useT';
import { ColorPicker, type PickerSide } from '../ui/ColorPicker';

/** Picks the colour of the next stroke, or of whatever is selected right now. */
export function PenColor({
  className,
  side,
  penOnly = false,
  children,
}: {
  className: string;
  side: PickerSide;
  penOnly?: boolean;
  children: ReactNode;
}) {
  const t = useT();
  const { shownInk, shown, stored, presets } = useInk();
  const penColor = useStore((s) => s.penColor);
  const selected = useStore((s) => {
    if (penOnly || s.tool !== 'select') return null;
    const el = s.doc?.elements[s.selection[0] ?? ''];
    return el && el.type !== 'image' ? el.style.stroke : null;
  });
  const setPen = (color: string) =>
    useStore.setState({
      penColor: color.toLowerCase() === shownInk.toLowerCase() ? null : color,
    });
  const value = selected === null ? (penColor ?? shownInk) : shown(selected);

  return (
    <ColorPicker
      className={className}
      side={side}
      label={t(selected === null ? 'color.pen' : 'color.selection')}
      value={value}
      presets={presets}
      onChange={(color) => {
        if (selected === null) setPen(color);
        else useStore.getState().updateSelectedStyle({ stroke: stored(color) });
      }}
      onReset={() => {
        if (selected === null) setPen(shownInk);
        else useStore.getState().updateSelectedStyle({ stroke: stored(shownInk) });
      }}
    >
      <span className="pen-dot" style={{ '--swatch': value } as CSSProperties}>
        {children}
      </span>
    </ColorPicker>
  );
}
