import { useCallback, useRef, useState } from 'react';
import { Bot, Eraser, Maximize2, Minimize2, ScanLine, Undo2 } from 'lucide-react';
import { Button } from '../ui/Button';
import { TOOL_CURSOR } from '../canvas/canvasCursors';
import { IconButton } from '../ui/IconButton';
import { useT } from '../../i18n/useT';
import { recognizeHandwriting, type DrawnStroke } from '../../domain/handwriting';
import { learnedRules } from '../../domain/learnedInk';
import { aiConfigured, recognizeInkWithAi } from '../../domain/aiInk';
import type { Point } from '../../domain/types';

interface InkStroke {
  points: Point[];
}

/**
 * A drawing pad for handwriting, so a formula can be written with a pen or a mouse.
 *
 * On a tablet the inline pad is too small to write a whole formula comfortably, so it can
 * expand to fill the screen. The strokes are kept in one list either way: expanding never
 * loses what was already drawn, which is exactly when a user notices such a bug.
 */
export function FormulaCanvas({
  onRecognized,
  onError,
  onOpenSettings,
  expanded,
  onToggleExpanded,
}: {
  onRecognized: (latex: string, confidence: number, alternatives: string[], strokes: DrawnStroke[]) => void;
  onError?: (message: string) => void;
  onOpenSettings?: () => void;
  expanded: boolean;
  onToggleExpanded: () => void;
}) {
  const t = useT();
  const svgRef = useRef<SVGSVGElement>(null);
  const [strokes, setStrokes] = useState<InkStroke[]>([]);
  const [active, setActive] = useState<InkStroke | null>(null);
  const [busy, setBusy] = useState(false);
  const drawing = useRef(false);
  // A stroke stack rather than an undo history: the only thing to undo here is the last
  // stroke. Popping it is exactly what a hand expects when a line comes out wrong.
  const undoStroke = () => {
    setStrokes((all) => (all.length > 0 ? all.slice(0, -1) : all));
    setActive(null);
  };
  const [hasModel, setHasModel] = useState(() => aiConfigured());

  const toLocal = useCallback((event: React.PointerEvent<SVGSVGElement>): Point => {
    const rect = event.currentTarget.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return { x: 0, y: 0 };
    // Points are stored in a 0..1 box, not in pixels: the pad changes size when it expands
    // and when the window is resized, and a stroke recorded in pixels would be stretched
    // with it. Stretching is not cosmetic here — a squashed "A" reads as a "3", which is
    // exactly the bug this fixes.
    return {
      x: (event.clientX - rect.left) / rect.width,
      y: (event.clientY - rect.top) / rect.height,
    };
  }, []);

  const start = (event: React.PointerEvent<SVGSVGElement>) => {
    event.preventDefault();
    // Taking focus on the first stroke is what makes Ctrl+Z work without a click first.
    event.currentTarget.focus?.();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    drawing.current = true;
    setActive({ points: [toLocal(event)] });
  };

  const move = (event: React.PointerEvent<SVGSVGElement>) => {
    if (!drawing.current) return;
    event.preventDefault();
    const point = toLocal(event);
    setActive((current) => {
      if (!current) return current;
      const last = current.points[current.points.length - 1];
      if (last && Math.hypot(point.x - last.x, point.y - last.y) < 0.002) return current;
      return { points: [...current.points, point] };
    });
  };

  const end = () => {
    if (!drawing.current) return;
    drawing.current = false;
    setActive((current) => {
      if (current && current.points.length > 1) setStrokes((all) => [...all, current]);
      return null;
    });
  };

  const clear = () => {
    setStrokes([]);
    setActive(null);
  };

  /** Strokes in real pixels, which is the frame both recognisers expect. */
  const pixelStrokes = (): DrawnStroke[] => {
    const all = active ? [...strokes, active] : strokes;
    const rect = svgRef.current?.getBoundingClientRect();
    const scaleX = rect && rect.width > 0 ? rect.width : 1;
    const scaleY = rect && rect.height > 0 ? rect.height : 1;
    return all.map((stroke) => ({
      points: stroke.points.map((point) => ({ x: point.x * scaleX, y: point.y * scaleY })),
    }));
  };

  const read = () => {
    if (strokes.length === 0 && !active) return;
    // Hand the recogniser real pixel proportions: normalized 0..1 points would turn a
    // wide "A" into a tall one and vice versa, because the pad is not square.
    const ink = pixelStrokes();
    const result = recognizeHandwriting(ink, learnedRules());
    const alternatives =
      result.confidence < 0.9 ? result.alternatives.slice(1, 4).map((item) => item.latex) : [];
    onRecognized(result.latex, result.confidence, alternatives, ink);
  };

  /**
   * Recognition through the vision model.
   *
   * This is the route that actually works on real handwriting, so it is the prominent
   * action once a model is configured. Local recognition stays available beside it as the
   * offline fallback rather than being removed.
   */
  const readWithAi = async () => {
    if (strokes.length === 0 && !active) return;
    if (!aiConfigured()) {
      onOpenSettings?.();
      return;
    }
    setBusy(true);
    try {
      const ink = pixelStrokes();
      const result = await recognizeInkWithAi(ink);
      // The model's answer is not scored the way local matching is; it is a transcription,
      // so the field shows it as-is and the confidence note is left to the local pass.
      onRecognized(result.latex, 0.95, [], ink);
    } catch (error) {
      onError?.((error as Error).message);
    } finally {
      setBusy(false);
      setHasModel(aiConfigured());
    }
  };

  const pathOf = (stroke: InkStroke) =>
    stroke.points
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(5)} ${p.y.toFixed(5)}`)
      .join(' ');

  const empty = strokes.length === 0 && !active;

  return (
    <div
      className={`formula-canvas${expanded ? ' is-expanded' : ''}`}
      // Ctrl+Z/Cmd+Z while the dialog owns focus: the pad is a canvas, not a text field, so
      // the browser's own undo has nothing to do here and the stroke would be lost.
      onKeyDown={(event) => {
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z' && !event.shiftKey) {
          event.preventDefault();
          event.stopPropagation();
          undoStroke();
        }
      }}
    >
      <svg
        ref={svgRef}
        className="formula-canvas-pad"
        style={{ cursor: TOOL_CURSOR.freehand }}
        // Focusable so the shortcut reaches this handler the moment the user draws or taps
        // the pad, without stealing focus from the formula text field on open.
        tabIndex={0}
        // A unit square keeps the stored points resolution independent; the pad's real
        // aspect ratio is restored when the drawing is read.
        viewBox="0 0 1 1"
        preserveAspectRatio="none"
        onPointerDown={start}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
        onPointerLeave={end}
        role="img"
        aria-label={t('formula.drawPad')}
      >
        <rect x={0} y={0} width={1} height={1} fill="transparent" />
        {strokes.map((stroke, index) => (
          <path
            key={index}
            d={pathOf(stroke)}
            fill="none"
            stroke="currentColor"
            strokeWidth={2.2}
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        ))}
        {active ? (
          <path
            d={pathOf(active)}
            fill="none"
            stroke="currentColor"
            strokeWidth={2.2}
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        ) : null}
      </svg>
      {empty ? <span className="formula-canvas-hint">{t('formula.drawHint')}</span> : null}
      <div className="formula-canvas-actions">
        <Button
          size="sm"
          variant="ghost"
          icon={expanded ? <Minimize2 size={13} aria-hidden="true" /> : <Maximize2 size={13} aria-hidden="true" />}
          onClick={onToggleExpanded}
        >
          {expanded ? t('formula.drawMinimize') : t('formula.drawExpand')}
        </Button>
        <IconButton label={t('formula.drawUndo')} onClick={undoStroke} disabled={empty}>
          <Undo2 size={14} aria-hidden="true" />
        </IconButton>
        <IconButton label={t('formula.drawClear')} onClick={clear} disabled={empty}>
          <Eraser size={14} aria-hidden="true" />
        </IconButton>
        <Button
          size="sm"
          variant={hasModel ? 'primary' : 'ghost'}
          icon={<Bot size={13} aria-hidden="true" />}
          onClick={readWithAi}
          disabled={empty || busy}
        >
          {busy ? t('formula.aiReading') : hasModel ? t('formula.aiRead') : t('formula.aiNotSet')}
        </Button>
        <Button
          size="sm"
          variant={hasModel ? 'ghost' : 'primary'}
          icon={<ScanLine size={13} aria-hidden="true" />}
          onClick={read}
          disabled={empty || busy}
        >
          {t('formula.drawRead')}
        </Button>
      </div>
    </div>
  );
}
