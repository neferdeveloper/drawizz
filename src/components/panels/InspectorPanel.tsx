import { BoardOverview, AlignmentControls } from './BoardOverview';
import {
  Layers,
  Settings2,
  SlidersHorizontal,
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowDownToLine,
  ArrowUp,
  ArrowUpToLine,
  Copy,
  Download,
  Eraser,
  Grid3x3,
  Group,
  History,
  Info,
  Lock,
  LockOpen,
  Magnet,
  Moon,
  Paintbrush,
  PaintbrushVertical,
  Sigma,
  Sun,
  Trash2,
  Ungroup,
  Upload,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { UI_SCALES, useStore } from '../../state/store';
import { FILL_PRESETS } from '../../domain/factory';
import { FONT_FAMILIES, fontForFamily } from '../../domain/render';
import { elementTypeLabel } from '../../utils/format';
import { IconButton } from '../ui/IconButton';
import { ColorPicker } from '../ui/ColorPicker';
import { useInk } from '../../hooks/useInk';
import { alphaOf, withAlpha } from '../../domain/color';
import { groupStateOf } from '../../domain/operations';
import { DashPicker } from './DashPicker';
import { LayersPanel } from './LayersPanel';
import { HISTORY_DEPTHS } from '../../domain/types';
import type { Element, FontFamily, Style } from '../../domain/types';
import { isLinear, isShape } from '../../domain/types';
import { useLang, useT } from '../../i18n/useT';
import type { MessageKey } from '../../i18n';

const STROKE_WIDTHS = [1, 2, 3, 4];

function Switch({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: () => void;
}) {
  return (
    <button
      type="button"
      className="switch-row"
      role="switch"
      aria-checked={checked}
      onClick={onChange}
    >
      <span>{label}</span>
      <span className={`switch ${checked ? 'is-on' : ''}`} aria-hidden="true">
        <span className="switch-knob" />
      </span>
    </button>
  );
}

function estimateHistorySize(elements: number, depth: number): string {
  const mb = (elements * 320 * depth) / (1024 * 1024);
  if (mb < 1) return '<1 MB';
  if (mb < 10) return mb.toFixed(1) + ' MB';
  return Math.round(mb) + ' MB';
}

function fontSizeOf(el: Element): number {
  if (el.type === 'text') return el.fontSize;
  if ('label' in el && el.label) return el.label.fontSize;
  return 16;
}

function fontFamilyOf(el: Element): FontFamily {
  if (el.type === 'text') return el.fontFamily;
  if ('label' in el && el.label) return el.label.fontFamily ?? 'sans';
  return 'sans';
}

const TEXT_SIZE_PRESETS: Array<[number, MessageKey]> = [
  [14, 'inspector.fontPresetSmall'],
  [20, 'inspector.fontPresetMedium'],
  [32, 'inspector.fontPresetLarge'],
  [56, 'inspector.fontPresetHuge'],
];

function hasFont(el: Element): boolean {
  return el.type === 'text' || ('label' in el && Boolean(el.label));
}

function fillOf(el: Element): string {
  return el.style.fill;
}

/** Degrees input plus a straighten button, shown for everything that can spin. */ function AngleBlock({
  primary,
}: {
  primary: Element;
}) {
  const setSelectionAngle = useStore((s) => s.setSelectionAngle);
  const t = useT();
  const degrees = Math.round((primary.angle * 180) / Math.PI);
  const [draft, setDraft] = useState(String(degrees));

  useEffect(() => {
    setDraft(String(degrees));
  }, [degrees, primary.id]);

  if (isLinear(primary)) return null;

  const commit = (raw: string) => {
    const value = Number(raw);
    if (!Number.isFinite(value)) {
      setDraft(String(degrees));
      return;
    }
    setSelectionAngle(value);
  };

  return (
    <div className="control-block">
      <div className="control-label-row">
        <span className="control-label">{t('inspector.angle')}</span>
        {degrees !== 0 ? (
          <button
            type="button"
            className="link-btn"
            onClick={() => {
              setDraft('0');
              setSelectionAngle(0);
            }}
          >
            {t('inspector.resetAngle')}
          </button>
        ) : (
          <span className="control-value">{t('inspector.angleZero')}</span>
        )}
      </div>
      <div className="number-row">
        <label className="number-field">
          <input
            type="number"
            inputMode="numeric"
            step={1}
            min={-180}
            max={180}
            value={draft}
            aria-label={t('inspector.angle')}
            onChange={(event) => setDraft(event.target.value)}
            onBlur={(event) => commit(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                commit(draft);
                event.currentTarget.blur();
              }
              if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
                event.preventDefault();
                const step = event.shiftKey ? 15 : 1;
                const next = degrees + (event.key === 'ArrowUp' ? step : -step);
                setDraft(String(next));
                setSelectionAngle(next);
              }
            }}
          />
          <span aria-hidden="true">°</span>
        </label>
        <button
          type="button"
          className="action-btn action-btn-inline"
          onClick={() => setSelectionAngle(degrees + 90)}
        >
          {t('inspector.rotate90')}
        </button>
      </div>
    </div>
  );
}

/** Font size field: free typing, clamped once on commit rather than per keystroke. */
function FontSizeField({
  value,
  onCommit,
  label,
}: {
  value: number;
  onCommit: (size: number) => void;
  label: string;
}) {
  const [draft, setDraft] = useState(String(value));

  useEffect(() => {
    setDraft(String(value));
  }, [value]);

  const commit = (raw: string) => {
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) {
      setDraft(String(value));
      return;
    }
    const clamped = Math.min(200, Math.max(6, Math.round(parsed)));
    setDraft(String(clamped));
    if (clamped !== value) onCommit(clamped);
  };

  const step = (delta: number) => {
    const next = Math.min(200, Math.max(6, Math.round(value + delta)));
    setDraft(String(next));
    onCommit(next);
  };

  return (
    <input
      className="number-input"
      type="number"
      inputMode="numeric"
      min={6}
      max={200}
      step={1}
      value={draft}
      aria-label={label}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={(event) => commit(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          commit(draft);
          event.currentTarget.blur();
          return;
        }
        if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
          event.preventDefault();
          step((event.key === 'ArrowUp' ? 1 : -1) * (event.shiftKey ? 10 : 1));
        }
      }}
    />
  );
}

/** Typeface and size, for the selected text as well as for the next one. */
function TypeControls({
  family,
  size,
  onFamily,
  onSize,
  children,
}: {
  family: FontFamily;
  size: number;
  onFamily: (family: FontFamily) => void;
  onSize: (size: number) => void;
  children?: React.ReactNode;
}) {
  const t = useT();
  const shown = Math.round(size);
  return (
    <div data-styles-text>
      <div className="control-block">
        <span className="control-label">{t('inspector.fontFamily')}</span>
        <div
          className="segmented font-family-row"
          role="group"
          aria-label={t('inspector.fontFamily')}
        >
          {FONT_FAMILIES.map((name) => (
            <button
              key={name}
              type="button"
              className={`seg-btn seg-font ${family === name ? 'is-active' : ''}`}
              style={{ fontFamily: fontForFamily(name) }}
              aria-pressed={family === name}
              aria-label={t(`inspector.font.${name}` as MessageKey)}
              title={t(`inspector.font.${name}` as MessageKey)}
              onClick={() => onFamily(name)}
            >
              {t(`inspector.font.${name}` as MessageKey)}
            </button>
          ))}
        </div>
      </div>
      <div className="control-block">
        <div className="control-label-row">
          <span className="control-label">{t('inspector.fontSize')}</span>
          <FontSizeField value={shown} onCommit={onSize} label={t('inspector.fontSize')} />
        </div>
        <div
          className="segmented toolbar-position"
          role="group"
          aria-label={t('inspector.fontSize')}
        >
          {TEXT_SIZE_PRESETS.map(([value, key]) => (
            <button
              key={value}
              type="button"
              className={`seg-btn seg-text ${shown === value ? 'is-active' : ''}`}
              aria-pressed={shown === value}
              aria-label={`${t(key)} ${value}`}
              title={`${t(key)} ${value}`}
              onClick={() => onSize(value)}
            >
              {t(key)}
            </button>
          ))}
        </div>
        {children}
      </div>
    </div>
  );
}

/** With the text tool in hand and nothing written yet: how the next text will look. */
function NextText() {
  const family = useStore((s) => s.textFont);
  const size = useStore((s) => s.textSize);
  const t = useT();
  return (
    <section className="inspector-section" aria-label={t('inspector.nextText')}>
      <div className="section-heading">
        <h3>{t('inspector.nextText')}</h3>
      </div>
      <TypeControls
        family={family}
        size={size}
        onFamily={(next) => useStore.getState().updateSelectedFontFamily(next)}
        onSize={(next) => useStore.getState().setTextSize(next)}
      />
    </section>
  );
}

function InspectorSelection({ elementCount }: { elementCount: number }) {
  const selection = useStore((s) => s.selection);
  const doc = useStore((s) => s.doc);
  const openFormulaDialog = useStore((s) => s.openFormulaDialog);
  const updateSelectedStyle = useStore((s) => s.updateSelectedStyle);
  const updateSelectedFontSize = useStore((s) => s.updateSelectedFontSize);
  const updateSelectedFontFamily = useStore((s) => s.updateSelectedFontFamily);
  const updateSelectedAlign = useStore((s) => s.updateSelectedAlign);
  const updateSelectedArrowhead = useStore((s) => s.updateSelectedArrowhead);
  const editing = useStore((s) => s.editingId);
  const everything = useStore(
    (s) => s.selection.length > 1 && s.selection.length === s.doc?.order.length,
  );
  const updatePyramidRows = useStore((s) => s.updatePyramidRows);
  const pyramidFocusRow = useStore((s) => s.pyramidFocusRow);
  const focusPyramidRow = useStore((s) => s.focusPyramidRow);
  const arrangeSelection = useStore((s) => s.arrangeSelection);
  const toggleLockSelected = useStore((s) => s.toggleLockSelected);
  const duplicateSelection = useStore((s) => s.duplicateSelection);
  const groupSelection = useStore((s) => s.groupSelection);
  const ungroupSelection = useStore((s) => s.ungroupSelection);
  const copyStyle = useStore((s) => s.copyStyle);
  const pasteStyle = useStore((s) => s.pasteStyle);
  const hasStyle = useStore((s) => s.copiedStyle !== null);
  const deleteSelection = useStore((s) => s.deleteSelection);
  const ink = useInk();
  const t = useT();
  const rowInputs = useRef<Array<HTMLInputElement | null>>([]);

  // A double-click on a pyramid level carries the level index over, so focus and select
  // its input here. Selecting the text means the user can retype the label right away.
  useEffect(() => {
    if (pyramidFocusRow === null) return;
    const input = rowInputs.current[pyramidFocusRow];
    if (!input) return;
    input.focus();
    input.select();
    focusPyramidRow(null);
  }, [pyramidFocusRow, focusPyramidRow]);

  if (!doc || selection.length === 0) return null;
  const primary = doc.elements[selection[0]!];
  if (!primary) return null;

  const style: Style = primary.style;
  const grouped = groupStateOf(doc.elements, selection);
  const imageSelected = primary.type === 'image';
  const formulaSelected = primary.type === 'formula' && elementCount === 1;
  const pyramid = primary.type === 'pyramid' ? primary : null;
  const pyramidRowsValue = pyramid?.rows ?? ['', '', ''];
  const setPyramidRows = (rows: string[]) => {
    if (pyramid) updatePyramidRows(pyramid.id, rows);
  };
  const showFill = isShape(primary) && primary.type !== 'pyramid';
  const linearEl = isLinear(primary) ? primary : null;
  // While a label is being typed the shape may not have one yet.
  const fontAvailable = hasFont(primary) || (editing === primary.id && 'style' in primary);
  const alignOf =
    primary.type === 'text'
      ? primary.align
      : isShape(primary)
        ? (primary.label?.align ?? 'center')
        : 'center';

  return (
    <section className="inspector-section" aria-label={t('inspector.selection')}>
      <div className="selection-heading">
        <div>
          <h2 className="selection-title">
            {elementCount === 1
              ? elementTypeLabel(primary.type, t)
              : grouped === 'group'
                ? t('group.count', { count: elementCount })
                : everything
                  ? t('multi.everything', { count: elementCount })
                  : t('multi.count', { count: elementCount })}
          </h2>
          <p className="selection-subtitle">
            {primary.locked
              ? t('inspector.lockedHint')
              : grouped === 'group'
                ? t('group.hint')
                : primary.groupId && elementCount === 1
                  ? t('group.memberHint')
                  : grouped === 'mixed'
                    ? t('group.offer')
                    : t('inspector.dragHint')}
          </p>
        </div>
      </div>

      {formulaSelected && (
        <div className="control-block">
          <button
            type="button"
            className="action-btn"
            disabled={primary.locked}
            onClick={() => openFormulaDialog({ x: primary.x, y: primary.y }, primary.id)}
          >
            <Sigma size={14} aria-hidden="true" />
            {t('formula.editTitle')}
          </button>
        </div>
      )}

      {pyramid ? (
        <div className="control-block">
          <div className="control-label-row">
            <span className="control-label">{t('pyramid.levelsLabel')}</span>
            <span className="control-value">{pyramidRowsValue.length}</span>
          </div>
          <div className="pyramid-rows">
            {pyramidRowsValue.map((row, index) => (
              <input
                key={index}
                ref={(node) => {
                  rowInputs.current[index] = node;
                }}
                className="pyramid-row-input"
                value={row}
                maxLength={80}
                spellCheck={false}
                aria-label={t('pyramid.levelN', { n: String(index + 1) })}
                placeholder={t('pyramid.levelPlaceholder', { n: String(index + 1) })}
                onChange={(event) => {
                  const next = [...pyramidRowsValue];
                  next[index] = event.target.value;
                  setPyramidRows(next);
                }}
              />
            ))}
          </div>
          <div className="pair-row">
            <button
              type="button"
              className="action-btn"
              disabled={pyramidRowsValue.length <= 2}
              onClick={() => setPyramidRows(pyramidRowsValue.slice(0, -1))}
            >
              {t('pyramid.removeLevel')}
            </button>
            <button
              type="button"
              className="action-btn"
              disabled={pyramidRowsValue.length >= 8}
              onClick={() => setPyramidRows([...pyramidRowsValue, ''])}
            >
              {t('pyramid.addLevel')}
            </button>
          </div>
          <p className="section-empty">{t('pyramid.hint')}</p>
        </div>
      ) : null}

      {!imageSelected ? (
        <div className="control-block" data-styles-text>
          <span className="control-label">{t('inspector.stroke')}</span>
          <div className="swatch-row">
            <ColorPicker
              side="left"
              value={ink.shown(style.stroke)}
              label={t('inspector.stroke')}
              presets={ink.presets}
              onChange={(next) => updateSelectedStyle({ stroke: ink.stored(next) })}
              onReset={() => updateSelectedStyle({ stroke: ink.stored(ink.shownInk) })}
            />
          </div>
        </div>
      ) : null}

      {showFill ? (
        <div className="control-block">
          <span className="control-label">{t('inspector.fill')}</span>
          <div className="swatch-row">
            <ColorPicker
              side="left"
              value={fillOf(primary)}
              label={t('inspector.fill')}
              presets={FILL_PRESETS}
              allowAlpha
              onChange={(next) => updateSelectedStyle({ fill: next })}
              onReset={() => updateSelectedStyle({ fill: 'transparent' })}
            />
          </div>
          {fillOf(primary) !== 'transparent' ? (
            <div className="fill-opacity-row">
              <span className="control-label">{t('inspector.fillOpacity')}</span>
              <input
                className="range"
                type="range"
                min={0}
                max={100}
                step={1}
                value={Math.round(alphaOf(fillOf(primary)) * 100)}
                aria-label={t('inspector.fillOpacity')}
                onChange={(event) =>
                  updateSelectedStyle({
                    fill: withAlpha(fillOf(primary), Number(event.target.value) / 100),
                  })
                }
              />
              <span className="control-value">{Math.round(alphaOf(fillOf(primary)) * 100)}%</span>
            </div>
          ) : null}
        </div>
      ) : null}

      {formulaSelected ? null : imageSelected ? (
        <div className="control-block">
          <div className="control-label-row">
            <span className="control-label">{t('inspector.imageSize')}</span>
            <span className="control-value">
              {Math.round(primary.w)} × {Math.round(primary.h)}
            </span>
          </div>
        </div>
      ) : (
        <div className="control-block">
          <span className="control-label">{t('inspector.strokeWidth')}</span>
          <div className="segmented" role="group" aria-label={t('inspector.strokeWidth')}>
            {STROKE_WIDTHS.map((width) => (
              <button
                key={width}
                type="button"
                className={`seg-btn ${style.strokeWidth === width ? 'is-active' : ''}`}
                aria-pressed={style.strokeWidth === width}
                aria-label={t('inspector.pixelStroke', { width })}
                onClick={() => updateSelectedStyle({ strokeWidth: width })}
              >
                <span className="stroke-preview" style={{ height: width }} />
              </button>
            ))}
          </div>
        </div>
      )}

      {!imageSelected && primary.type !== 'text' && primary.type !== 'formula' ? (
        <div className="control-block">
          <span className="control-label">{t('inspector.dash')}</span>
          <DashPicker
            value={style.strokeStyle ?? 'solid'}
            onChange={(strokeStyle) => updateSelectedStyle({ strokeStyle })}
          />
        </div>
      ) : null}

      <AngleBlock primary={primary} />

      <div className="control-block">
        <div className="control-label-row">
          <span className="control-label">{t('inspector.opacity')}</span>
          <span className="control-value">{Math.round(style.opacity * 100)}%</span>
        </div>
        <input
          className="range"
          type="range"
          min={10}
          max={100}
          step={5}
          value={Math.round(style.opacity * 100)}
          aria-label={t('inspector.opacity')}
          onChange={(event) => updateSelectedStyle({ opacity: Number(event.target.value) / 100 })}
        />
      </div>

      {!imageSelected && !formulaSelected ? (
        <div className="control-block">
          <span className="control-label">{t('inspector.lineStyle')}</span>
          <div className="segmented" role="group" aria-label={t('inspector.lineStyle')}>
            <button
              type="button"
              className={`seg-btn seg-text ${style.roughness === 'clean' ? 'is-active' : ''}`}
              aria-pressed={style.roughness === 'clean'}
              onClick={() => updateSelectedStyle({ roughness: 'clean' })}
            >
              {t('common.clean')}
            </button>
            <button
              type="button"
              className={`seg-btn seg-text ${style.roughness === 'sketch' ? 'is-active' : ''}`}
              aria-pressed={style.roughness === 'sketch'}
              onClick={() => updateSelectedStyle({ roughness: 'sketch' })}
            >
              {t('common.sketch')}
            </button>
          </div>
        </div>
      ) : null}

      {fontAvailable ? (
        <TypeControls
          family={fontFamilyOf(primary)}
          size={fontSizeOf(primary)}
          onFamily={updateSelectedFontFamily}
          onSize={updateSelectedFontSize}
        >
          <div className="segmented" role="group" aria-label={t('inspector.textAlignment')}>
            <button
              type="button"
              className={`seg-btn ${alignOf === 'left' ? 'is-active' : ''}`}
              aria-pressed={alignOf === 'left'}
              aria-label={t('inspector.alignLeft')}
              onClick={() => updateSelectedAlign('left')}
            >
              <AlignLeft size={14} aria-hidden="true" />
            </button>
            <button
              type="button"
              className={`seg-btn ${alignOf === 'center' ? 'is-active' : ''}`}
              aria-pressed={alignOf === 'center'}
              aria-label={t('inspector.alignCenter')}
              onClick={() => updateSelectedAlign('center')}
            >
              <AlignCenter size={14} aria-hidden="true" />
            </button>
            <button
              type="button"
              className={`seg-btn ${alignOf === 'right' ? 'is-active' : ''}`}
              aria-pressed={alignOf === 'right'}
              aria-label={t('inspector.alignRight')}
              onClick={() => updateSelectedAlign('right')}
            >
              <AlignRight size={14} aria-hidden="true" />
            </button>
          </div>
        </TypeControls>
      ) : null}

      {linearEl ? (
        <div className="control-block">
          <span className="control-label">{t('inspector.path')}</span>
          <div className="segmented" role="group" aria-label={t('inspector.path')}>
            {([false, true] as const).map((elbow) => (
              <button
                key={String(elbow)}
                type="button"
                className={`seg-btn seg-text ${Boolean(linearEl.elbow) === elbow ? 'is-active' : ''}`}
                aria-pressed={Boolean(linearEl.elbow) === elbow}
                onClick={() => useStore.getState().setSelectedElbow(elbow)}
              >
                {t(elbow ? 'inspector.pathElbow' : 'inspector.pathStraight')}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {linearEl ? (
        <div className="control-block">
          <span className="control-label">{t('inspector.arrowheads')}</span>
          <div className="segmented" role="group" aria-label={t('inspector.arrowheads')}>
            {(
              [
                ['none', t('common.none')],
                ['end', t('common.end')],
                ['both', t('common.both')],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                className={`seg-btn seg-text ${linearEl.arrowhead === value ? 'is-active' : ''}`}
                aria-pressed={linearEl.arrowhead === value}
                disabled={linearEl.type === 'line' && value !== 'none'}
                onClick={() => updateSelectedArrowhead(value)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      <div className="control-block">
        <span className="control-label">{t('inspector.arrange')}</span>
        <div className="arrange-row">
          <IconButton label={t('inspector.toFront')} onClick={() => arrangeSelection('front')}>
            <ArrowUpToLine size={15} aria-hidden="true" />
          </IconButton>
          <IconButton label={t('inspector.forward')} onClick={() => arrangeSelection('forward')}>
            <ArrowUp size={15} aria-hidden="true" />
          </IconButton>
          <IconButton label={t('inspector.backward')} onClick={() => arrangeSelection('backward')}>
            <ArrowDown size={15} aria-hidden="true" />
          </IconButton>
          <IconButton label={t('inspector.toBack')} onClick={() => arrangeSelection('back')}>
            <ArrowDownToLine size={15} aria-hidden="true" />
          </IconButton>
        </div>
      </div>

      <div className="selection-actions">
        <button
          type="button"
          className="action-btn"
          onClick={toggleLockSelected}
          aria-pressed={primary.locked}
        >
          {primary.locked ? (
            <Lock size={14} aria-hidden="true" />
          ) : (
            <LockOpen size={14} aria-hidden="true" />
          )}
          {primary.locked ? t('common.unlock') : t('common.lock')}
        </button>
        <button type="button" className="action-btn" onClick={duplicateSelection}>
          <Copy size={14} aria-hidden="true" />
          {t('common.duplicate')}
        </button>
        {grouped !== 'none' ? (
          <button
            type="button"
            className="action-btn"
            onClick={grouped === 'group' ? ungroupSelection : groupSelection}
          >
            {grouped === 'group' ? (
              <Ungroup size={14} aria-hidden="true" />
            ) : (
              <Group size={14} aria-hidden="true" />
            )}
            {t(grouped === 'group' ? 'group.ungroup' : 'group.group')}
          </button>
        ) : null}
        <button type="button" className="action-btn" disabled={imageSelected} onClick={copyStyle}>
          <Paintbrush size={14} aria-hidden="true" />
          {t('menu.copyStyle')}
        </button>
        <button type="button" className="action-btn" disabled={!hasStyle} onClick={pasteStyle}>
          <PaintbrushVertical size={14} aria-hidden="true" />
          {t('menu.pasteStyle')}
        </button>
        <button
          type="button"
          className="action-btn action-danger"
          disabled={primary.locked && elementCount === 1}
          onClick={deleteSelection}
        >
          <Trash2 size={14} aria-hidden="true" />
          {t('common.delete')}
        </button>
      </div>
    </section>
  );
}

function InspectorBoard() {
  const doc = useStore((s) => s.doc);
  const theme = useStore((s) => s.theme);
  const lang = useLang();
  const setTheme = useStore((s) => s.setTheme);
  const setLang = useStore((s) => s.setLang);
  const toggleGrid = useStore((s) => s.toggleGrid);
  const toggleSnap = useStore((s) => s.toggleSnap);
  const whiteBoard = useStore((s) => s.whiteBoard);
  const toggleWhiteBoard = useStore((s) => s.toggleWhiteBoard);
  const smartGuides = useStore((s) => s.smartGuides);
  const setSmartGuides = useStore((s) => s.setSmartGuides);
  const reduced = useStore((s) => s.reducedMotion);
  const toggleMotion = useStore((s) => s.toggleMotion);
  const penOnly = useStore((s) => s.penOnly);
  const palmRejection = useStore((s) => s.palmRejection);
  const penDetected = useStore((s) => s.penDetected);
  const snapOnHold = useStore((s) => s.snapOnHold);
  const snapOnRelease = useStore((s) => s.snapOnRelease);
  const drawOnce = useStore((s) => s.drawOnce);
  const setDrawOnce = useStore((s) => s.setDrawOnce);
  const fingerSelect = useStore((s) => s.fingerSelect);
  const setFingerSelect = useStore((s) => s.setFingerSelect);
  const setPenOnly = useStore((s) => s.setPenOnly);
  const setPalmRejection = useStore((s) => s.setPalmRejection);
  const setSnapOnHold = useStore((s) => s.setSnapOnHold);
  const setSnapOnRelease = useStore((s) => s.setSnapOnRelease);
  const historyDepth = useStore((s) => s.historyDepth);
  const setHistoryDepth = useStore((s) => s.setHistoryDepth);
  const uiScale = useStore((s) => s.uiScale);
  const setUiScale = useStore((s) => s.setUiScale);
  const textSize = useStore((s) => s.textSize);
  const setTextSize = useStore((s) => s.setTextSize);
  const railMode = useStore((s) => s.railMode);
  const setRailMode = useStore((s) => s.setRailMode);
  const historyEstimate = doc ? estimateHistorySize(doc.order.length, historyDepth) : '<1 MB';
  const fitToContent = useStore((s) => s.fitToContent);
  const actualSize = useStore((s) => s.actualSize);
  const openDialog = useStore((s) => s.openDialog);
  const storageAvailable = useStore((s) => s.storageAvailable);
  const t = useT();

  if (!doc) return null;

  return (
    <section className="inspector-section" aria-label={t('inspector.boardSection')}>
      <div className="section-heading">
        <h2 className="selection-title">{t('inspector.board')}</h2>
        <span className="section-count">{t.count('element', doc.order.length)}</span>
      </div>

      <div className="switch-group">
        <Switch label={t('motion.less')} checked={reduced} onChange={toggleMotion} />
        <Switch label={t('board.white')} checked={whiteBoard} onChange={toggleWhiteBoard} />
        <Switch label={t('store.drawOnce')} checked={drawOnce} onChange={() => setDrawOnce(!drawOnce)} />
        <Switch label={t('inspector.dotGrid')} checked={doc.appState.grid} onChange={toggleGrid} />
        <Switch label={t('inspector.snap')} checked={doc.appState.snap} onChange={toggleSnap} />
        <Switch
          label={t('inspector.smartGuides')}
          checked={smartGuides}
          onChange={() => setSmartGuides(!smartGuides)}
        />
      </div>

      <div className="control-block">
        <span className="control-label">{t('store.penSettings')}</span>
        <div className="switch-group">
          <Switch
            label={t('store.palmRejection')}
            checked={palmRejection}
            onChange={() => setPalmRejection(!palmRejection)}
          />
          <Switch
            label={t('store.penOnly')}
            checked={penOnly}
            onChange={() => setPenOnly(!penOnly)}
          />
          <Switch
            label={t('store.fingerSelect')}
            checked={fingerSelect}
            onChange={() => setFingerSelect(!fingerSelect)}
          />
          <Switch
            label={t('store.snapOnRelease')}
            checked={snapOnRelease}
            onChange={() => setSnapOnRelease(!snapOnRelease)}
          />
          <Switch
            label={t('store.snapOnHold')}
            checked={snapOnHold}
            onChange={() => setSnapOnHold(!snapOnHold)}
          />
        </div>
        <p className="section-empty">{t('store.snapHint')}</p>
        {penDetected ? <p className="section-empty">{t('store.penDetected')}</p> : null}
      </div>

      <div className="control-block">
        <div className="control-label-row">
          <span className="control-label">{t('inspector.historyDepth')}</span>
          <span className="control-value">{historyDepth}</span>
        </div>
        <div className="segmented" role="group" aria-label={t('inspector.historyDepth')}>
          {HISTORY_DEPTHS.map((depth) => (
            <button
              key={depth}
              type="button"
              className={`seg-btn seg-text ${historyDepth === depth ? 'is-active' : ''}`}
              aria-pressed={historyDepth === depth}
              onClick={() => setHistoryDepth(depth)}
            >
              {depth}
            </button>
          ))}
        </div>
        <p className="section-empty">
          {t('inspector.historyDepthHint', { steps: historyDepth, size: historyEstimate })}
        </p>
      </div>

      <div className="section-heading section-heading-spaced">
        <h2 className="selection-title">{t('inspector.workspace')}</h2>
      </div>

      <div className="control-block">
        <span className="control-label">{t('inspector.theme')}</span>
        <div className="segmented" role="group" aria-label={t('inspector.theme')}>
          <button
            type="button"
            className={`seg-btn seg-text ${theme === 'dark' ? 'is-active' : ''}`}
            aria-pressed={theme === 'dark'}
            onClick={() => setTheme('dark')}
          >
            <Moon size={13} aria-hidden="true" /> {t('common.dark')}
          </button>
          <button
            type="button"
            className={`seg-btn seg-text ${theme === 'light' ? 'is-active' : ''}`}
            aria-pressed={theme === 'light'}
            onClick={() => setTheme('light')}
          >
            <Sun size={13} aria-hidden="true" /> {t('common.light')}
          </button>
        </div>
      </div>

      <div className="control-block">
        <span className="control-label">{t('topbar.language')}</span>
        <div className="segmented" role="group" aria-label={t('topbar.language')}>
          <button
            type="button"
            className={`seg-btn seg-text ${lang === 'tr' ? 'is-active' : ''}`}
            aria-pressed={lang === 'tr'}
            lang="tr"
            onClick={() => setLang('tr')}
          >
            Türkçe
          </button>
          <button
            type="button"
            className={`seg-btn seg-text ${lang === 'en' ? 'is-active' : ''}`}
            aria-pressed={lang === 'en'}
            lang="en"
            onClick={() => setLang('en')}
          >
            English
          </button>
        </div>
      </div>
      <div className="control-block">
        <div className="control-label-row">
          <span className="control-label">{t('inspector.newTextSize')}</span>
          <input
            className="number-input"
            type="number"
            min={6}
            max={200}
            value={textSize}
            aria-label={t('inspector.newTextSize')}
            onChange={(event) => {
              const value = Number(event.target.value);
              if (Number.isFinite(value)) setTextSize(value);
            }}
          />
        </div>
        <div
          className="segmented toolbar-position"
          role="group"
          aria-label={t('inspector.newTextSize')}
        >
          {TEXT_SIZE_PRESETS.map(([value, key]) => (
            <button
              key={value}
              type="button"
              className={`seg-btn seg-text ${textSize === value ? 'is-active' : ''}`}
              aria-pressed={textSize === value}
              onClick={() => setTextSize(value)}
            >
              {t(key)}
            </button>
          ))}
        </div>
      </div>

      <div className="control-block">
        <div className="control-label-row">
          <span className="control-label">{t('inspector.uiScale')}</span>
          <span className="control-value">{Math.round(uiScale * 100)}%</span>
        </div>
        <div
          className="segmented toolbar-position"
          role="group"
          aria-label={t('inspector.uiScale')}
        >
          {UI_SCALES.map((value) => (
            <button
              key={value}
              type="button"
              className={`seg-btn seg-text ${Math.abs(uiScale - value) < 0.001 ? 'is-active' : ''}`}
              aria-pressed={Math.abs(uiScale - value) < 0.001}
              aria-label={`${Math.round(value * 100)}%`}
              title={`${Math.round(value * 100)}%`}
              onClick={() => setUiScale(value)}
            >
              {Math.round(value * 100)}%
            </button>
          ))}
        </div>
      </div>

      <div className="control-block">
        <span className="control-label">{t('inspector.toolbarMode')}</span>
        <div
          className="segmented toolbar-position"
          role="group"
          aria-label={t('inspector.toolbarMode')}
        >
          {(
            [
              ['docked', t('inspector.toolbarDocked')],
              ['floating', t('inspector.toolbarFloating')],
              ['top', t('inspector.toolbarTop')],
              ['bottom', t('inspector.toolbarBottom')],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              className={`seg-btn seg-text ${railMode === value ? 'is-active' : ''}`}
              aria-pressed={railMode === value}
              onClick={() => setRailMode(value)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="control-block">
        <span className="control-label">{t('inspector.view')}</span>
        <div className="pair-row">
          <button type="button" className="action-btn" onClick={() => fitToContent('smooth')}>
            <Grid3x3 size={14} aria-hidden="true" />
            {t('common.fit')}
          </button>
          <button type="button" className="action-btn" onClick={actualSize}>
            <Magnet size={14} aria-hidden="true" />
            {t('inspector.actual')}
          </button>
        </div>
      </div>

      <div className="control-block">
        <span className="control-label">{t('inspector.data')}</span>
        <div className="data-grid">
          <button type="button" className="data-btn" onClick={() => openDialog('export')}>
            <Download size={15} aria-hidden="true" />
            {t('common.export')}
          </button>
          <button type="button" className="data-btn" onClick={() => openDialog('import')}>
            <Upload size={15} aria-hidden="true" />
            {t('common.import')}
          </button>
          <button
            type="button"
            className="data-btn"
            onClick={() => openDialog('backup')}
            disabled={!storageAvailable}
          >
            <History size={15} aria-hidden="true" />
            {t('inspector.snapshots')}
          </button>
          <button type="button" className="data-btn" onClick={() => openDialog('limits')}>
            <Info size={15} aria-hidden="true" />
            {t('inspector.limits')}
          </button>
          <button type="button" className="data-btn" onClick={() => openDialog('cleanup')}>
            <Eraser size={15} aria-hidden="true" />
            {t('inspector.cleanup')}
          </button>
        </div>
      </div>
    </section>
  );
}

export function InspectorPanel() {
  const doc = useStore((s) => s.doc);
  const width = useStore((s) => s.inspectorWidth);
  const setInspectorWidth = useStore((s) => s.setInspectorWidth);
  const [resizing, setResizing] = useState(false);
  const dragRef = useRef<{ startX: number; startWidth: number } | null>(null);
  const selection = useStore((s) => s.selection);
  const inspectorOpen = useStore((s) => s.inspectorOpen);
  const toggleInspector = useStore((s) => s.toggleInspector);
  const t = useT();

  const [tab, setTab] = useState<'design' | 'layers' | 'settings'>('design');
  const tool = useStore((s) => s.tool);
  const pyramidRow = useStore((s) => s.pyramidFocusRow);
  useEffect(() => {
    if (pyramidRow !== null || selection.length)
      setTab((prev) => (pyramidRow !== null || prev === 'settings' ? 'design' : prev));
  }, [selection, pyramidRow]);
  useEffect(() => {
    if (tool !== 'select' && tool !== 'pan') setTab('design');
  }, [tool]);
  const scroll = useRef<HTMLDivElement | null>(null);
  const [settingsVisited, setSettingsVisited] = useState(false);
  const isFocused = useStore((s) => s.focusMode);
  const open = inspectorOpen && !isFocused;
  const showingSelection = selection.length > 0 && (tool !== 'freehand' || selection.length > 1);
  useEffect(() => {
    if (tab === 'design' && scroll.current) scroll.current.scrollTop = 0;
  }, [showingSelection, tab]);
  const switchTab = (next: typeof tab) => {
    if (next === 'settings') setSettingsVisited(true);
    if (next !== tab && next !== 'settings' && tab !== 'settings' && scroll.current)
      scroll.current.scrollTop = 0;
    setTab(next);
  };
  if (!doc) return null;

  const startResize = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    dragRef.current = { startX: event.clientX, startWidth: width };
    setResizing(true);
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onResizeMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    setInspectorWidth(drag.startWidth - (event.clientX - drag.startX));
  };

  const endResize = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    dragRef.current = null;
    setResizing(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const onResizeKey = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      setInspectorWidth(width + 24);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      setInspectorWidth(width - 24);
    }
  };

  return (
    <>
      <button
        type="button"
        aria-label={t('inspector.close')}
        aria-hidden="true"
        tabIndex={-1}
        className="inspector-shade"
        data-open={open}
        onClick={toggleInspector}
      />
      <div
        className="inspector-space"
        data-open={open}
        data-resizing={resizing}
        style={{ '--side-width': width + 'px' } as React.CSSProperties}
      >
        <aside
          ref={(node) => {
            if (node) node.inert = !open;
          }}
          data-tab={tab}
          id="inspector-panel"
          aria-hidden={!open}
          className={`inspector ${resizing ? 'is-resizing' : ''}`}
          aria-label={t('inspector.title')}
        >
          <div
            className="inspector-resizer"
            role="separator"
            aria-orientation="vertical"
            aria-label={t('inspector.resizeAria')}
            aria-valuenow={Math.round(width)}
            aria-valuemin={240}
            aria-valuemax={560}
            tabIndex={0}
            onPointerDown={startResize}
            onPointerMove={onResizeMove}
            onPointerUp={endResize}
            onPointerCancel={endResize}
            onDoubleClick={() => setInspectorWidth(300)}
            onKeyDown={onResizeKey}
            title={t('inspector.resizeHint')}
          >
            <span aria-hidden="true" />
          </div>
          <header className="inspector-header">
            <div className="studio-tabs">
              {(
                [
                  ['design', SlidersHorizontal],
                  ['layers', Layers],
                  ['settings', Settings2],
                ] as const
              ).map(([name, Icon]) => (
                <button
                  type="button"
                  key={name}
                  aria-pressed={name === tab}
                  title={t(`studio.${name}`)}
                  aria-label={t(`studio.${name}`)}
                  onClick={() => switchTab(name)}
                >
                  <Icon size={16} />
                  <span>{t(`studio.${name}`)}</span>
                </button>
              ))}
            </div>
            <IconButton label={t('inspector.close')} onClick={toggleInspector}>
              <X size={15} aria-hidden="true" />
            </IconButton>
          </header>
          <div className="panel-pages">
            <div
              ref={(node) => {
                if (node) node.inert = tab === 'settings';
                scroll.current = node;
              }}
              className="inspector-scroll panel-main"
              aria-hidden={tab === 'settings'}
            >
              <div
                className="panel-design"
                ref={(node) => {
                  if (node) node.inert = tab !== 'design';
                }}
                aria-hidden={tab !== 'design'}
              >
                <div className="panel-design-inner">
                  <div className="design-state" key={showingSelection ? 'selection' : 'overview'}>
                    {showingSelection ? (
                      <>
                        <AlignmentControls />
                        <InspectorSelection elementCount={selection.length} />
                      </>
                    ) : (
                      <>
                        {tool === 'text' ? <NextText /> : null}
                        <BoardOverview />
                      </>
                    )}
                  </div>
                </div>
              </div>
              <LayersPanel
                key={doc.id}
                expanded={tab === 'layers'}
                expand={() => switchTab('layers')}
              />
            </div>
            <div
              ref={(node) => {
                if (node) node.inert = tab !== 'settings';
              }}
              className="inspector-scroll panel-settings"
              aria-hidden={tab !== 'settings'}
            >
              {settingsVisited && <InspectorBoard />}
            </div>
          </div>
        </aside>
      </div>
    </>
  );
}
