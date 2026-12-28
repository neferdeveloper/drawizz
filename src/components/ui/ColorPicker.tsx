import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import { Check, Plus, RotateCcw, X } from 'lucide-react';
import {
  alphaOf,
  hexLuminance,
  hexToHsv,
  hsvToHex,
  toHex,
  withAlpha,
  type Hsv,
} from '../../domain/color';
import { useStore } from '../../state/store';
import { useT } from '../../i18n/useT';
import { CURSOR_PICKER } from '../canvas/canvasCursors';

/** Where the panel opens. Beside a side panel or toolbar it leaves the drawing in view. */
export type PickerSide = 'left' | 'right' | 'above' | 'below';

interface ColorPickerProps {
  value: string;
  /** Accessible name of the trigger, e.g. "Stroke". */
  label: string;
  presets: readonly string[];
  /** Fill mode offers transparency and keeps alpha in the output. */
  allowAlpha?: boolean;
  side?: PickerSide;
  onChange: (value: string) => void;
  onReset?: () => void;
  /** Replaces the default swatch-and-hex trigger. */
  children?: ReactNode;
  className?: string;
}

const EDGE = 10;
const GAP = 10;

/** Keeps the panel next to its trigger and always fully on screen. */
function usePlacement(
  open: boolean,
  side: PickerSide,
  trigger: RefObject<HTMLElement | null>,
  panel: RefObject<HTMLElement | null>,
): CSSProperties {
  const [place, setPlace] = useState<CSSProperties>({ visibility: 'hidden' });
  useLayoutEffect(() => {
    if (!open) return;
    const update = () => {
      const at = trigger.current?.getBoundingClientRect();
      const node = panel.current;
      if (!at || !node) return;
      const { offsetWidth: w, offsetHeight: h } = node;
      const maxX = document.documentElement.clientWidth - w - EDGE;
      const maxY = window.innerHeight - h - EDGE;
      // Beside means beside the whole bar the trigger sits in, not on top of its neighbours.
      const bar = trigger.current!.closest('.inspector, .rail')?.getBoundingClientRect() ?? at;
      let x = at.left;
      let y = at.bottom + GAP;
      if (side === 'left' && bar.left - GAP - w >= EDGE) {
        x = bar.left - GAP - w;
        y = at.top - 40;
      } else if (side === 'right' && bar.right + GAP <= maxX) {
        x = bar.right + GAP;
        y = at.top + at.height / 2 - h / 2;
      } else if (side === 'above' || y > maxY) {
        const above = (side === 'above' ? bar.top : at.top) - GAP - h;
        if (above >= EDGE) y = above;
      } else if (side === 'below') {
        y = bar.bottom + GAP;
      }
      setPlace({
        left: Math.max(EDGE, Math.min(maxX, x)),
        top: Math.max(EDGE, Math.min(maxY, y)),
      });
    };
    update();
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update);
    if (panel.current) observer?.observe(panel.current);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
      observer?.disconnect();
    };
  }, [open, side, trigger, panel]);
  return place;
}

/** Follows a finger, pen or mouse from the first touch until it lifts, wherever it goes. */
function dragHandlers(pick: (event: React.PointerEvent<HTMLElement>) => void) {
  return {
    onPointerDown: (event: React.PointerEvent<HTMLElement>) => {
      if (event.button !== 0) return;
      event.preventDefault();
      event.currentTarget.focus({ preventScroll: true });
      event.currentTarget.setPointerCapture?.(event.pointerId);
      pick(event);
    },
    onPointerMove: (event: React.PointerEvent<HTMLElement>) => {
      if (event.currentTarget.hasPointerCapture?.(event.pointerId)) pick(event);
    },
  };
}

const ratio = (at: number, start: number, size: number) =>
  Math.min(1, Math.max(0, (at - start) / Math.max(size, 1)));

/** The saturation/value square. Dragging picks both at once, like every modern picker. */
function ShadeArea({ hsv, onChange }: { hsv: Hsv; onChange: (next: Hsv) => void }) {
  const t = useT();
  return (
    <div
      className="cp-area"
      style={{ background: `hsl(${hsv.h} 100% 50%)`, cursor: CURSOR_PICKER }}
      role="slider"
      tabIndex={0}
      aria-label={t('color.shade')}
      aria-valuetext={`${Math.round(hsv.s * 100)}% / ${Math.round(hsv.v * 100)}%`}
      aria-valuenow={Math.round(hsv.v * 100)}
      {...dragHandlers((event) => {
        const box = event.currentTarget.getBoundingClientRect();
        onChange({
          h: hsv.h,
          s: ratio(event.clientX, box.left, box.width),
          v: 1 - ratio(event.clientY, box.top, box.height),
        });
      })}
      onKeyDown={(event) => {
        const step = event.shiftKey ? 0.1 : 0.02;
        const s = Number(event.key === 'ArrowRight') - Number(event.key === 'ArrowLeft');
        const v = Number(event.key === 'ArrowUp') - Number(event.key === 'ArrowDown');
        if (!s && !v) return;
        event.preventDefault();
        event.stopPropagation();
        onChange({ h: hsv.h, s: ratio(hsv.s + s * step, 0, 1), v: ratio(hsv.v + v * step, 0, 1) });
      }}
    >
      <span className="cp-area-white" aria-hidden="true" />
      <span className="cp-area-black" aria-hidden="true" />
      <span
        className="cp-thumb"
        style={{ left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%`, background: hsvToHex(hsv) }}
        aria-hidden="true"
      />
    </div>
  );
}

function Slider({
  label,
  value,
  max,
  className,
  track,
  thumb,
  text,
  onChange,
}: {
  label: string;
  value: number;
  max: number;
  className: string;
  track?: string;
  thumb: string;
  text?: string;
  onChange: (value: number) => void;
}) {
  return (
    <div
      className={`cp-slider ${className}`}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={Math.round(value)}
      aria-valuetext={text}
      {...dragHandlers((event) => {
        const box = event.currentTarget.getBoundingClientRect();
        // The thumb stays inside the track, so its centre travels the width minus itself.
        const inset = box.height / 2;
        onChange(ratio(event.clientX, box.left + inset, box.width - inset * 2) * max);
      })}
      onKeyDown={(event) => {
        const step =
          Number(event.key === 'ArrowRight' || event.key === 'ArrowUp') -
          Number(event.key === 'ArrowLeft' || event.key === 'ArrowDown');
        if (!step) return;
        event.preventDefault();
        event.stopPropagation();
        onChange(Math.min(max, Math.max(0, value + step * (event.shiftKey ? 10 : 1))));
      }}
    >
      <span className="cp-track" style={track ? { background: track } : undefined} />
      <span
        className="cp-thumb"
        style={{ '--at': value / max, background: thumb } as CSSProperties}
        aria-hidden="true"
      />
    </div>
  );
}

/** A wash shows its full colour on one half, or a dozen pale fills would look alike. */
const swatchStyle = (color: string): CSSProperties | undefined =>
  color.trim() === 'transparent'
    ? undefined
    : ({ '--swatch': color, '--solid': toHex(color) } as CSSProperties);

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** One colour to tap. Pale colours get a dark tick, the rest a white one. */
export function ColorSwatch({
  color,
  selected,
  label,
  onClick,
  children,
}: {
  color: string;
  selected: boolean;
  label?: string;
  onClick: () => void;
  children?: ReactNode;
}) {
  const t = useT();
  const none = color === 'transparent';
  const pale = (hexLuminance(toHex(color)) ?? 0) > 0.6;
  return (
    <button
      type="button"
      className={`cp-swatch ${none ? 'is-transparent' : ''} ${selected ? 'is-selected' : ''}`}
      style={swatchStyle(color)}
      data-pale={pale || undefined}
      aria-label={label ?? (none ? t('color.none') : color)}
      aria-pressed={selected}
      title={label ?? (none ? t('color.none') : color)}
      onClick={onClick}
    >
      {children ??
        (selected && !none ? <Check size={16} strokeWidth={3} aria-hidden="true" /> : null)}
    </button>
  );
}

function Panel({
  value,
  presets,
  allowAlpha = false,
  onChange,
  onReset,
}: Pick<ColorPickerProps, 'value' | 'presets' | 'allowAlpha' | 'onChange' | 'onReset'>) {
  const t = useT();
  const recent = useStore((s) => s.recentColors);
  const saved = useStore((s) => s.savedColors);
  const setSaved = useStore((s) => s.setSavedColors);
  const [editing, setEditing] = useState(false);

  const none = value.trim() === 'transparent';
  const alpha = none ? 0 : alphaOf(value);
  // Without a colour yet, the custom controls start from a plain blue at full strength.
  const hex = toHex(none ? '#5aa9ff' : value);
  const [hsv, setHsv] = useState<Hsv>(() => hexToHsv(hex));
  const [hexDraft, setHexDraft] = useState(hex);

  const show = (color: string) => {
    setHsv(hexToHsv(color));
    setHexDraft(color);
  };
  const pickSwatch = (color: string) => {
    onChange(allowAlpha ? color : toHex(color));
    if (color !== 'transparent') show(toHex(color));
  };
  // A colour picked for an empty fill has to be visible, so it starts out opaque.
  const emit = (base: string) => onChange(allowAlpha ? withAlpha(base, alpha || 1) : base);
  const pickHsv = (next: Hsv) => {
    const color = hsvToHex(next);
    setHsv(next);
    setHexDraft(color);
    emit(color);
  };
  const commitHex = (raw: string) => {
    const candidate = `#${raw.trim().replace(/^#/, '')}`;
    if (!/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(candidate)) {
      setHexDraft(hex);
      return;
    }
    const color = toHex(candidate);
    if (same(color, hex) && !none) return;
    show(color);
    emit(color);
  };

  // An outline cannot be see-through, so there a washed fill counts as its plain colour.
  const shown = (colors: readonly string[]) =>
    allowAlpha ? colors : [...new Set(colors.map((color) => toHex(color)))];
  const current = none ? hex : allowAlpha ? value : hex;
  const canSave = !saved.some((color) => same(color, current));

  return (
    <>
      {recent.length > 0 ? (
        <section>
          <h4 className="cp-heading">{t('color.recent')}</h4>
          <div className="cp-swatches">
            {shown(recent).map((color) => (
              <ColorSwatch
                key={color}
                color={color}
                selected={same(color, value)}
                onClick={() => pickSwatch(color)}
              />
            ))}
          </div>
        </section>
      ) : null}

      <section>
        <h4 className="cp-heading">{t('color.presets')}</h4>
        <div className="cp-swatches">
          {presets.map((color) => (
            <ColorSwatch
              key={color}
              color={color}
              selected={same(color, value)}
              onClick={() => pickSwatch(color)}
            />
          ))}
        </div>
      </section>

      {saved.length > 0 ? (
        <section>
          <h4 className="cp-heading">
            {t('color.saved')}
            <button type="button" className="cp-link" onClick={() => setEditing(!editing)}>
              {t(editing ? 'multi.done' : 'color.edit')}
            </button>
          </h4>
          <div className="cp-swatches">
            {saved.map((color) => (
              <ColorSwatch
                key={color}
                color={color}
                selected={!editing && same(allowAlpha ? color : toHex(color), value)}
                label={editing ? t('color.remove', { color }) : undefined}
                onClick={() =>
                  editing ? setSaved(saved.filter((entry) => entry !== color)) : pickSwatch(color)
                }
              >
                {editing ? <X size={16} strokeWidth={3} aria-hidden="true" /> : undefined}
              </ColorSwatch>
            ))}
          </div>
        </section>
      ) : null}

      <section className="cp-custom" aria-label={t('color.custom')}>
        <ShadeArea hsv={hsv} onChange={pickHsv} />
        <Slider
          label={t('color.hue')}
          className="cp-hue"
          value={hsv.h}
          max={359}
          thumb={`hsl(${hsv.h} 100% 50%)`}
          onChange={(h) => pickHsv({ ...hsv, h })}
        />
        {allowAlpha ? (
          <Slider
            label={t('color.opacity')}
            className="cp-alpha"
            value={alpha * 100}
            max={100}
            track={`linear-gradient(to right, transparent, ${hex})`}
            thumb={hex}
            text={`${Math.round(alpha * 100)}%`}
            onChange={(next) => onChange(withAlpha(hex, next / 100))}
          />
        ) : null}
        <div className="cp-hex-row">
          <span
            className={`cp-now ${none ? 'is-transparent' : ''}`}
            style={swatchStyle(value)}
            aria-hidden="true"
          />
          <input
            className="cp-hex"
            value={hexDraft}
            spellCheck={false}
            autoComplete="off"
            maxLength={7}
            aria-label={t('color.hex')}
            onChange={(event) => setHexDraft(event.target.value)}
            onBlur={(event) => commitHex(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return;
              event.preventDefault();
              commitHex(event.currentTarget.value);
            }}
          />
          <button
            type="button"
            className="cp-save"
            disabled={!canSave}
            onClick={() => setSaved([current, ...saved])}
            title={t('color.save')}
            aria-label={t('color.save')}
          >
            <Plus size={17} aria-hidden="true" />
          </button>
        </div>
      </section>

      {onReset ? (
        <button
          type="button"
          className="cp-link cp-reset"
          onClick={onReset}
        >
          <RotateCcw size={13} aria-hidden="true" />
          {t('color.reset')}
        </button>
      ) : null}
    </>
  );
}

export function ColorPicker({
  side = 'below',
  children,
  className,
  ...panelProps
}: ColorPickerProps) {
  const { value, label } = panelProps;
  const t = useT();
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const place = usePlacement(open, side, triggerRef, panelRef);

  const latest = useRef(value);
  latest.current = value;

  // Only the colour the user settles on is worth remembering, not every shade on the way.
  useEffect(() => {
    if (!open) return;
    const before = latest.current;
    return () => {
      if (!same(before, latest.current)) useStore.getState().rememberColor(latest.current);
    };
  }, [open]);

  const close = useCallback(() => {
    setOpen(false);
    triggerRef.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    if (!open) return;
    panelRef.current?.focus({ preventScroll: true });
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (panelRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      close();
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [open, close]);

  const none = value.trim() === 'transparent';

  return (
    <>
      <button
        type="button"
        ref={triggerRef}
        className={className ?? 'cp-trigger'}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label={label}
        title={label}
        onClick={() => setOpen((current) => !current)}
      >
        {children ?? (
          <>
            <span
              className={`cp-now ${none ? 'is-transparent' : ''}`}
              style={swatchStyle(value)}
              aria-hidden="true"
            />
            <span className="cp-trigger-hex">
              {none ? t('color.none') : toHex(value).toUpperCase()}
            </span>
          </>
        )}
      </button>
      {open
        ? createPortal(
            <div
              className="cp-panel"
              id={panelId}
              ref={panelRef}
              role="dialog"
              aria-label={label}
              tabIndex={-1}
              style={place}
            >
              <Panel {...panelProps} />
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
