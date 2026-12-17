import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Check, Plus, RotateCcw, X } from 'lucide-react';
import {
  alphaOf,
  hexToHsv,
  hsvToHex,
  toHex,
  withAlpha,
  type Hsv,
} from '../../domain/color';
import { useT } from '../../i18n/useT';
import { CURSOR_PICKER } from '../canvas/canvasCursors';

const SAVED_KEY = 'drawizz-saved-colors';
const SAVED_MAX = 24;

/** Colours the user saved, plus a way to forget them and get the defaults back. */
function readSaved(): string[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(SAVED_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((value): value is string => typeof value === 'string').slice(0, SAVED_MAX);
  } catch {
    return [];
  }
}

function writeSaved(colors: string[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(SAVED_KEY, JSON.stringify(colors.slice(0, SAVED_MAX)));
  } catch {
    /* A full quota must not break the picker. */
  }
}

interface ColorPickerProps {
  value: string;
  /** Rendered label for the trigger, e.g. "Stroke". */
  label: string;
  presets: readonly string[];
  /** Fill mode shows the transparency swatch and keeps alpha in the output. */
  allowAlpha: boolean;
  onChange: (value: string) => void;
  onReset: () => void;
}

interface HsvAreaProps {
  hsv: Hsv;
  onChange: (next: Hsv) => void;
}

/** The saturation/value square. Dragging picks both at once, like every modern picker. */
function SaturationArea({ hsv, onChange }: HsvAreaProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);

  const pick = useCallback(
    (clientX: number, clientY: number) => {
      const node = ref.current;
      if (!node) return;
      const rect = node.getBoundingClientRect();
      const x = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
      const y = Math.min(1, Math.max(0, (clientY - rect.top) / rect.height));
      onChange({ h: hsv.h, s: x, v: 1 - y });
    },
    [hsv.h, onChange],
  );

  useEffect(() => {
    if (!dragging) return;
    const move = (event: PointerEvent) => pick(event.clientX, event.clientY);
    const up = () => setDragging(false);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
  }, [dragging, pick]);

  return (
    <div
      ref={ref}
      className="cp-area"
      style={{ background: `hsl(${hsv.h} 100% 50%)`, cursor: CURSOR_PICKER }}
      onPointerDown={(event) => {
        event.preventDefault();
        setDragging(true);
        pick(event.clientX, event.clientY);
      }}
      role="slider"
      aria-label="saturation"
      aria-valuetext={`${Math.round(hsv.s * 100)}% / ${Math.round(hsv.v * 100)}%`}
      aria-valuenow={Math.round(hsv.v * 100)}
      tabIndex={0}
    >
      <span className="cp-area-white" aria-hidden="true" />
      <span className="cp-area-black" aria-hidden="true" />
      <span
        className="cp-area-knob"
        style={{ left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%` }}
        aria-hidden="true"
      />
    </div>
  );
}

export function ColorPicker({
  value,
  label,
  presets,
  allowAlpha,
  onChange,
  onReset,
}: ColorPickerProps) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState<string[]>(() => readSaved());
  const [hexDraft, setHexDraft] = useState(() => toHex(value));
  const rootRef = useRef<HTMLDivElement>(null);
  const panelId = useId();

  const transparent = value.trim() === 'transparent';
  const alpha = transparent ? 0 : alphaOf(value);
  const hex = toHex(transparent ? '#5aa9ff' : value);
  const [hsv, setHsv] = useState<Hsv>(() => hexToHsv(hex));

  // Follow the element when the selection changes, without fighting an open panel.
  useEffect(() => {
    if (open) return;
    const next = toHex(transparent ? '#5aa9ff' : value);
    setHsv(hexToHsv(next));
    setHexDraft(next);
  }, [value, transparent, open]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (rootRef.current && event.target instanceof Node && rootRef.current.contains(event.target)) {
        return;
      }
      setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [open]);

  const emit = (baseHex: string, nextAlpha: number) => {
    onChange(allowAlpha ? withAlpha(baseHex, nextAlpha) : baseHex);
  };

  const setFromHsv = (next: Hsv) => {
    setHsv(next);
    const nextHex = hsvToHex(next);
    setHexDraft(nextHex);
    emit(nextHex, allowAlpha ? alpha : 1);
  };

  const commitHex = (raw: string) => {
    const candidate = raw.trim().startsWith('#') ? raw.trim() : `#${raw.trim()}`;
    if (!/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(candidate)) {
      setHexDraft(hex);
      return;
    }
    const normalized = toHex(candidate);
    setHsv(hexToHsv(normalized));
    setHexDraft(normalized);
    emit(normalized, allowAlpha ? alpha : 1);
  };

  const saveCurrent = () => {
    // A transparent fill carries no colour of its own, so saving it would store an
    // invisible swatch. Save the hue at full strength instead — that is what the user
    // means when they press "save" while looking at a colour.
    const color = allowAlpha && !transparent ? withAlpha(hex, alpha > 0 ? alpha : 1) : hex;
    if (saved.some((entry) => entry.toLowerCase() === color.toLowerCase())) return;
    const next = [color, ...saved].slice(0, SAVED_MAX);
    setSaved(next);
    writeSaved(next);
  };

  const removeSaved = (color: string) => {
    const next = saved.filter((entry) => entry !== color);
    setSaved(next);
    writeSaved(next);
  };

  const reset = () => {
    setSaved([]);
    writeSaved([]);
    onReset();
  };

  const alphaPercent = Math.round(alpha * 100);

  return (
    <div className="cp" ref={rootRef}>
      <button
        type="button"
        className="cp-trigger"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label={label}
        title={label}
        onClick={() => setOpen((current) => !current)}
      >
        <span
          className={`cp-trigger-swatch ${transparent ? 'is-transparent' : ''}`}
          style={transparent ? undefined : { background: value }}
          aria-hidden="true"
        />
        <span className="cp-trigger-hex">{transparent ? t('color.none') : hex.toUpperCase()}</span>
      </button>

      {open ? (
        <div className="cp-panel" id={panelId} role="dialog" aria-label={label}>
          <SaturationArea hsv={hsv} onChange={setFromHsv} />

          <label className="cp-hue">
            <span className="visually-hidden">{t('color.hue')}</span>
            <input
              type="range"
              min={0}
              max={359}
              step={1}
              value={Math.round(hsv.h)}
              onChange={(event) => setFromHsv({ ...hsv, h: Number(event.target.value) })}
              aria-label={t('color.hue')}
            />
          </label>

          {allowAlpha ? (
            <label className="cp-alpha">
              <span className="visually-hidden">{t('color.opacity')}</span>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={alphaPercent}
                onChange={(event) => emit(hex, Number(event.target.value) / 100)}
                aria-label={t('color.opacity')}
              />
              <span className="cp-alpha-track" aria-hidden="true">
                <span
                  className="cp-alpha-fill"
                  style={{ background: hex, opacity: alpha }}
                />
              </span>
              <span className="cp-alpha-value">{alphaPercent}%</span>
            </label>
          ) : null}

          <div className="cp-hex-row">
            <input
              className="cp-hex"
              value={hexDraft}
              spellCheck={false}
              autoComplete="off"
              aria-label={t('color.hex')}
              onChange={(event) => setHexDraft(event.target.value)}
              onBlur={(event) => commitHex(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  commitHex((event.target as HTMLInputElement).value);
                }
              }}
            />
            <button
              type="button"
              className="cp-save"
              onClick={saveCurrent}
              title={t('color.save')}
              aria-label={t('color.save')}
            >
              <Plus size={13} aria-hidden="true" />
            </button>
          </div>

          <div className="cp-swatches">
            {presets.map((color) => {
              const isTransparent = color === 'transparent';
              return (
                <button
                  key={color}
                  type="button"
                  className={`cp-swatch ${isTransparent ? 'is-transparent' : ''} ${
                    value.toLowerCase() === color.toLowerCase() ? 'is-selected' : ''
                  }`}
                  style={isTransparent ? undefined : { background: color }}
                  aria-label={isTransparent ? t('color.none') : color}
                  aria-pressed={value.toLowerCase() === color.toLowerCase()}
                  onClick={() => {
                    onChange(color);
                    const base = isTransparent ? '#5aa9ff' : toHex(color);
                    setHsv(hexToHsv(base));
                    setHexDraft(base);
                  }}
                >
                  {value.toLowerCase() === color.toLowerCase() ? (
                    <Check size={10} aria-hidden="true" />
                  ) : null}
                </button>
              );
            })}
          </div>

          {saved.length > 0 ? (
            <div className="cp-saved-head">
              <span className="cp-section-label">{t('color.saved')}</span>
              <button
                type="button"
                className="cp-link"
                onClick={reset}
                title={t('color.reset')}
              >
                <RotateCcw size={11} aria-hidden="true" />
                {t('color.reset')}
              </button>
            </div>
          ) : null}

          {saved.length > 0 ? (
            <div className="cp-swatches cp-swatches-saved">
              {saved.map((color) => (
                <span key={color} className="cp-saved-item">
                  <button
                    type="button"
                    className="cp-swatch"
                    style={{ background: color }}
                    aria-label={color}
                    title={color}
                    onClick={() => {
                      onChange(color);
                      const base = toHex(color);
                      setHsv(hexToHsv(base));
                      setHexDraft(base);
                    }}
                  />
                  <button
                    type="button"
                    className="cp-saved-remove"
                    aria-label={t('color.remove')}
                    onClick={() => removeSaved(color)}
                  >
                    <X size={9} aria-hidden="true" />
                  </button>
                </span>
              ))}
            </div>
          ) : null}

          <div className="cp-footer">
            <span className="cp-preview" style={{ background: transparent ? 'transparent' : value }}>
              <span
                className={transparent ? 'cp-preview-none' : ''}
                style={transparent ? undefined : { background: hex, opacity: alpha }}
              />
            </span>
            <button type="button" className="cp-link" onClick={reset}>
              {t('color.resetAll')}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** Swatches rendered inline (kept for the compact rows outside the panel). */
export function Swatch({
  color,
  selected,
  label,
  onSelect,
}: {
  color: string;
  selected: boolean;
  label: string;
  onSelect: () => void;
}) {
  const transparent = color === 'transparent';
  return (
    <button
      type="button"
      className={`swatch ${transparent ? 'is-transparent' : ''} ${selected ? 'is-selected' : ''}`}
      style={transparent ? undefined : { background: color }}
      aria-label={label}
      aria-pressed={selected}
      title={label}
      onClick={onSelect}
    >
      {selected ? <Check size={11} aria-hidden="true" /> : null}
    </button>
  );
}
