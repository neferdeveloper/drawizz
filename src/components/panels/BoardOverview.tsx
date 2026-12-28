import { useMemo } from 'react';
import {
  AlignStartVertical,
  AlignCenterVertical,
  AlignEndVertical,
  AlignStartHorizontal,
  AlignCenterHorizontal,
  AlignEndHorizontal,
  AlignHorizontalDistributeCenter,
  AlignVerticalDistributeCenter,
  Check,
  File,
  Grid3x3,
  Magnet,
  Maximize,
  PaintBucket,
  Plus,
} from 'lucide-react';
import { hexLuminance, toHex } from '../../domain/color';
import { boundsOfElements } from '../../domain/geometry';
import { canAlign } from '../../domain/operations';
import { useInk } from '../../hooks/useInk';
import { useStore } from '../../state/store';
import { useT } from '../../i18n/useT';
import { IconButton } from '../ui/IconButton';
import { ColorSwatch } from '../ui/ColorPicker';
import { PenColor } from '../toolbar/PenColor';
import { DashPicker } from './DashPicker';

const modes = [
  ['left', AlignStartVertical],
  ['centerX', AlignCenterVertical],
  ['right', AlignEndVertical],
  ['spaceX', AlignHorizontalDistributeCenter],
  ['top', AlignStartHorizontal],
  ['centerY', AlignCenterHorizontal],
  ['bottom', AlignEndHorizontal],
  ['spaceY', AlignVerticalDistributeCenter],
] as const;

export function AlignmentControls() {
  const count = useStore(
    (s) =>
      s.selection.filter((id) => {
        const el = s.doc?.elements[id];
        return el && canAlign(el);
      }).length,
  );
  const align = useStore((s) => s.alignSelection);
  const t = useT();
  if (count < 2) return null;
  return (
    <section className="inspector-section">
      <div className="section-heading">
        <h3>{t('studio.arrange')}</h3>
      </div>
      <div className="studio-align">
        {modes.map(([key, Icon]) => (
          <IconButton
            key={key}
            label={t(`studio.${key}`)}
            onClick={() => align(key)}
            disabled={count < 3 && key.startsWith('space')}
          >
            <Icon size={17} />
          </IconButton>
        ))}
      </div>
    </section>
  );
}

const colors = [null, '#4265ea', '#9156de', '#e34b78', '#ed8630', '#119fa4', '#29a764'];
export function Brush() {
  const t = useT();
  const { shownInk } = useInk();
  const recent = useStore((s) => s.recentColors);
  const penColor = useStore((s) => s.penColor);
  const width = useStore((s) => s.penWidth);
  const filled = useStore((s) => s.penFill);
  const dash = useStore((s) => s.penDash);
  return (
    <section className="inspector-section studio-brush">
      <div className="section-heading">
        <h3>{t('studio.brush')}</h3>
        <IconButton
          active={filled}
          label={t('studio.filled')}
          onClick={() => useStore.setState({ penFill: !filled })}
        >
          <PaintBucket size={16} />
        </IconButton>
      </div>
      <div className="studio-colors">
        {colors.map((color) => (
          <button
            type="button"
            key={color ?? 'ink'}
            aria-label={color ?? t('studio.auto')}
            title={color ?? t('studio.auto')}
            aria-pressed={color === penColor}
            style={{
              backgroundColor: color ?? shownInk,
              color: (hexLuminance(color ?? shownInk) ?? 0) > 0.6 ? '#12141a' : 'white',
            }}
            onClick={() => {
              useStore.setState({ penColor: color });
              if (color) useStore.getState().rememberColor(color);
            }}
          >
            {color === penColor && <Check size={14} strokeWidth={3} />}
          </button>
        ))}
        <PenColor
          penOnly
          side="left"
          className={penColor && !colors.includes(penColor) ? 'studio-mix chosen' : 'studio-mix'}
        >
          <Plus size={14} strokeWidth={3} aria-hidden="true" />
        </PenColor>
      </div>
      {recent.length > 0 && (
        <div className="studio-recent">
          <h4 className="cp-heading">{t('color.recent')}</h4>
          <div className="studio-recent-row">
            {[...new Set(recent.map((color) => toHex(color)))].slice(0, 8).map((color) => (
              <ColorSwatch
                key={color}
                color={color}
                selected={color === penColor?.toLowerCase()}
                onClick={() => {
                  useStore.setState({ penColor: color });
                  useStore.getState().rememberColor(color);
                }}
              />
            ))}
          </div>
        </div>
      )}
      <div className="studio-weights" role="group" aria-label={t('studio.thickness')}>
        {[1, 2, 4, 8].map((w) => (
          <button
            type="button"
            key={w}
            title={w + ' px'}
            aria-label={w + ' px'}
            aria-pressed={width === w}
            onClick={() => useStore.setState({ penWidth: w })}
          >
            <i style={{ height: w }} />
          </button>
        ))}
      </div>
      <div className="studio-dash">
        <DashPicker value={dash} onChange={(penDash) => useStore.setState({ penDash })} />
      </div>
    </section>
  );
}

export function BoardOverview() {
  const doc = useStore((s) => s.doc);
  const canvas = useStore((s) => s.canvasSize);
  const fit = useStore((s) => s.fitToContent);
  const grid = useStore((s) => s.toggleGrid);
  const snap = useStore((s) => s.toggleSnap);
  const white = useStore((s) => s.whiteBoard);
  const toggleWhite = useStore((s) => s.toggleWhiteBoard);
  const t = useT();
  const elements = doc?.elements;
  const box = useMemo(
    () => elements && boundsOfElements(Object.values(elements).filter((el) => !el.hidden)),
    [elements],
  );
  if (!doc) return null;
  const vp = doc.appState.viewport;
  const scale = box ? Math.min(206 / Math.max(90, box.w), 90 / Math.max(50, box.h)) : 1;
  const tx = 120 - ((box?.x ?? 0) + (box?.w ?? 0) / 2) * scale;
  const ty = 61 - ((box?.y ?? 0) + (box?.h ?? 0) / 2) * scale;

  function navigate(e: React.PointerEvent<SVGSVGElement>) {
    const svg = e.currentTarget;
    const matrix = svg.getScreenCTM();
    if (!matrix) return;
    const point = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse());
    useStore.getState().setViewport({
      x: canvas.w / 2 - ((point.x - tx) / scale) * vp.zoom,
      y: canvas.h / 2 - ((point.y - ty) / scale) * vp.zoom,
      zoom: vp.zoom,
    });
  }
  return (
    <>
      <Brush />
      <section className="inspector-section studio-overview">
        <div className="section-heading">
          <h3>{t('studio.map')}</h3>
          <IconButton label={t('canvas.fit')} disabled={!box} onClick={() => fit('smooth')}>
            <Maximize size={14} />
          </IconButton>
        </div>
        {box && (
          <svg
            viewBox="0 0 240 122"
            className="studio-map"
            aria-label={t('studio.mapPan')}
            tabIndex={0}
            onPointerDown={(e) => {
              if (e.button === 0) {
                e.currentTarget.setPointerCapture(e.pointerId);
                navigate(e);
              }
            }}
            onPointerMove={(e) => {
              if (e.currentTarget.hasPointerCapture(e.pointerId)) navigate(e);
            }}
            onKeyDown={(e) => {
              const dx = Number(e.key === 'ArrowLeft') - Number(e.key === 'ArrowRight');
              const dy = Number(e.key === 'ArrowUp') - Number(e.key === 'ArrowDown');
              if (dx || dy) {
                e.stopPropagation();
                e.preventDefault();
                useStore.getState().panBy(dx * 80, dy * 80);
              }
            }}
          >
            <title>{t('studio.mapPan')}</title>
            <g transform={`translate(${tx} ${ty}) scale(${scale})`}>
              <use href="#board-ink" />
            </g>
            <rect
              x={tx - (vp.x * scale) / vp.zoom}
              y={ty - (vp.y * scale) / vp.zoom}
              width={(canvas.w * scale) / vp.zoom}
              height={(canvas.h * scale) / vp.zoom}
              rx="3"
              fill="var(--accent)"
              fillOpacity=".045"
              stroke="var(--accent)"
              strokeOpacity=".65"
            />
          </svg>
        )}
        <div className="studio-switches">
          <button
            type="button"
            className="studio-white"
            aria-pressed={white}
            onClick={toggleWhite}
          >
            <File size={15} />
            {t('board.white')}
          </button>
          <button type="button" aria-pressed={doc.appState.grid} onClick={grid}>
            <Grid3x3 size={15} />
            {t('inspector.dotGrid')}
          </button>
          <button type="button" aria-pressed={doc.appState.snap} onClick={snap}>
            <Magnet size={15} />
            {t('inspector.snap')}
          </button>
        </div>
      </section>
    </>
  );
}
