import { memo, useEffect, useRef, useState } from 'react';
import { withAlpha } from '../../domain/color';
import { useStore } from '../../state/store';
import { useT } from '../../i18n/useT';
import {
  createFreehand,
  createLinear,
  createShape,
  createText,
  defaultStyle,
  inkForTheme,
} from '../../domain/factory';
import {
  containsPoint,
  elementBounds,
  elementsInBox,
  handlePoint,
  hitTest,
  linearPoints,
  normalizeAngle,
  screenToWorld,
  snapTo,
  worldToScreen,
  type Handle,
} from '../../domain/geometry';
import {
  deleteElements,
  expandGroups,
  moveElements,
  replaceElement,
  resizeHandles,
  resizeElements,
  rotateElements,
  selectionBounds,
  selectionCenter,
  setLinearEndpoint,
  type SceneShapes,
} from '../../domain/operations';
import { guideLines, guideTargets, matchGuides, type GuideLine } from '../../domain/guides';
import { recognizeStroke } from '../../domain/recognize';
import { pyramidRowAt } from '../../domain/render';
import { onPaper } from '../../domain/paper';
import { makeBinding, syncBindings } from '../../domain/bindings';
import type { Bounds, Element, Point, Tool, LinearElement, Viewport } from '../../domain/types';
import type { MessageKey } from '../../i18n';
import { isBindable, isLinear, isShape } from '../../domain/types';
import { ElementView } from './ElementView';
import { SelectionOverlay, ROTATE_HANDLE_OFFSET } from './SelectionOverlay';
import { InlineTextEditor } from './InlineTextEditor';
import { GroupFrames } from './GroupFrames';
import { SelectionInk } from './SelectionInk';
import { ZoomControls } from './ZoomControls';
import { EmptyBoard } from './EmptyBoard';
import { CanvasFeedback, SelectionActions } from './CanvasFeedback';
import { StorageBanner } from '../chrome/StorageBanner';
import { NoBoards } from './NoBoards';
import { CanvasContextMenu, type ContextMenuState } from './CanvasContextMenu';
import { connectDots, type Side } from './connect';
import { CURSOR_CONNECT, CURSOR_PRECISE, stageCursor, type StageMode } from './canvasCursors';

type Interaction =
  | { kind: 'none' }
  | { kind: 'pan'; clientStart: Point; vpStart: Viewport }
  | { kind: 'marquee'; start: Point; clientStart: Point; base: string[]; started: boolean }
  | {
      kind: 'move';
      start: Point;
      ids: string[];
      originals: SceneShapes;
      started: boolean;
      /** The selection when the press turns out to be a tap, where it differs. */
      onTap: string[] | null;
      /** Box of the selection at drag start, and what it may line up with. */
      box: Bounds | null;
      targets: Bounds[];
    }
  | {
      kind: 'resize';
      handle: Handle;
      ids: string[];
      originals: SceneShapes;
      bounds: Bounds;
      start: Point;
      started: boolean;
    }
  | {
      kind: 'rotate';
      ids: string[];
      originals: SceneShapes;
      center: Point;
      startAngle: number;
      started: boolean;
    }
  | {
      kind: 'endpoint';
      id: string;
      which: 'start' | 'end';
      start: Point;
      originals: SceneShapes;
      started: boolean;
    }
  | { kind: 'draw'; tool: Tool; start: Point; points: Point[] }
  | { kind: 'erase'; removed: string[] }
  | { kind: 'connect'; sourceId: string; start: Point; clientStart: Point; started: boolean };

const CURSOR_FOR_HANDLE: Record<Handle, string> = {
  nw: 'nwse-resize',
  se: 'nwse-resize',
  ne: 'nesw-resize',
  sw: 'nesw-resize',
  n: 'ns-resize',
  s: 'ns-resize',
  e: 'ew-resize',
  w: 'ew-resize',
};

const isEditableTarget = (target: EventTarget | null): boolean => {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  return ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
};

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** How far a press may wander, in screen pixels, and still count as a tap. */
const TAP_SLOP = 10;
const TAP_MS = 350;
/** A new arrow needs a real pull. A click, or a double click with a slip, only selects. */
const CONNECT_PULL = 16;
/** The hand often brushes the glass as the pen lifts, so taps right after it are ignored. */
const TAP_AFTER_PEN_MS = 250;
/** A second tap within this time belongs to the first one. */
const DOUBLE_TAP_MS = 500;
/** Contacts wider than this are the side of a hand, not a fingertip. */
const PALM_WIDTH = 90;

const constrainAngle = (start: Point, end: Point): Point => {
  const angle = Math.atan2(end.y - start.y, end.x - start.x);
  const step = Math.PI / 4;
  const snapped = Math.round(angle / step) * step;
  const length = Math.hypot(end.x - start.x, end.y - start.y);
  return { x: start.x + Math.cos(snapped) * length, y: start.y + Math.sin(snapped) * length };
};

function withoutText(el: Element): Element {
  if (el.type === 'text') return { ...el, text: '', wrap: false };
  return 'label' in el ? ({ ...el, label: undefined } as Element) : el;
}

// Viewport changes and hover feedback must not rerender every stroke.
const BoardInk = memo(function BoardInk({
  elements,
  order,
  white,
  editing,
}: SceneShapes & { white: boolean; editing: string | null }) {
  return (
    <g id="board-ink">
      {order.map((id) => {
        const el = elements[id];
        if (!el || el.hidden) return null;
        // The editor shows the text that is being typed; a second copy underneath blurs it.
        const shown = id === editing ? withoutText(el) : el;
        return <ElementView key={id} el={white ? onPaper(shown) : shown} />;
      })}
    </g>
  );
});

export function CanvasStage() {
  const doc = useStore((s) => s.doc);
  const loading = useStore((s) => s.loading);
  const selection = useStore((s) => s.selection);
  const tool = useStore((s) => s.tool);
  const hoveredId = useStore((s) => s.hoveredId);
  const editingId = useStore((s) => s.editingId);
  const theme = useStore((s) => s.theme);
  const white = useStore((s) => s.whiteBoard);
  const ink = useStore((s) => s.penColor) ?? inkForTheme(theme);
  const width = useStore((s) => s.penWidth);
  const filled = useStore((s) => s.penFill);
  const penDash = useStore((s) => s.penDash);
  const penStyle = (shape = false) => ({
    ...defaultStyle(ink),
    strokeWidth: width,
    ...(penDash === 'solid' ? {} : { strokeStyle: penDash }),
    fill: shape && filled ? withAlpha(ink, 0.18) : 'transparent',
  });
  const t = useT();

  const stageRef = useRef<HTMLDivElement>(null);
  const interaction = useRef<Interaction>({ kind: 'none' });
  const draftRef = useRef<Element | null>(null);
  const [spaceHeld, setSpaceHeld] = useState(false);
  // Compared with other events' own time stamps: on a busy board the handlers run late, and
  // a quick tap must not look like a long press because of that.
  const lastPenAt = useRef(-Infinity);
  const activePenId = useRef<number | null>(null);
  const touchPoints = useRef(new Map<number, Point>());
  /** A finger that may turn out to be a tap, on a device where fingers otherwise pan. */
  const fingerTap = useRef<{ id: number; at: number; client: Point } | null>(null);
  /** When a finger tap put a drawing tool away. */
  const putAwayAt = useRef(-Infinity);
  /** The press before this one, to tell a double click from two separate presses. */
  const lastPress = useRef({ at: -Infinity, client: { x: 0, y: 0 } });
  const pinchRef = useRef<{
    startDist: number;
    startZoom: number;
    anchor: Point;
  } | null>(null);
  const snapWatch = useRef<number | null>(null);
  const [menu, setMenu] = useState<ContextMenuState | null>(null);
  const lastStrokeMoveAt = useRef(0);
  const snappedRef = useRef(false);
  const [draft, setDraft] = useState<Element | null>(null);
  const [marquee, setMarquee] = useState<Bounds | null>(null);
  const [guides, setGuides] = useState<GuideLine[]>([]);
  const [mode, setMode] = useState<StageMode>('idle');
  const [selectionCursor, setSelectionCursor] = useState('default');
  const cursor = stageCursor(tool, mode, selectionCursor, spaceHeld);

  // Switching tools also clears the selection and its handles in the store.
  useEffect(() => {
    if (tool !== 'select') setSelectionCursor('default');
  }, [tool]);

  const vp = doc?.appState.viewport ?? { x: 0, y: 0, zoom: 1 };
  // Drop every second line of dots at low zoom, keeping the grid on world coordinates.
  const gridStep = 24 * vp.zoom * 2 ** Math.max(0, Math.ceil(Math.log2(16 / (24 * vp.zoom))));
  const docPresent = Boolean(doc);
  const shapes: SceneShapes | null = doc ? { elements: doc.elements, order: doc.order } : null;
  const box = shapes ? selectionBounds(shapes, selection) : null;
  const selectedSingle =
    selection.length === 1 && doc ? (doc.elements[selection[0]!] ?? null) : null;
  // A text has no outline of its own, so its frame keeps some distance from the letters.
  const air = selectedSingle?.type === 'text' ? 6 / vp.zoom : 0;
  const frame = box && {
    x: box.x - air,
    y: box.y - air,
    w: box.w + air * 2,
    h: box.h + air * 2,
  };
  const handles = shapes ? resizeHandles(shapes, selection) : [];
  const selectedLinear = selectedSingle && isLinear(selectedSingle) ? selectedSingle : null;
  const endpoints =
    selectedLinear && !selectedLinear.locked
      ? (() => {
          const pts = linearPoints(selectedLinear);
          return {
            start: pts[0] ?? { x: selectedLinear.x, y: selectedLinear.y },
            end: pts[pts.length - 1] ?? { x: selectedLinear.x, y: selectedLinear.y },
          };
        })()
      : null;
  const showHandles =
    Boolean(box) &&
    selection.length > 0 &&
    !selectedLinear &&
    !selectedSingle?.locked &&
    (mode === 'idle' || mode === 'endpoint');
  const selectedPyramid =
    selectedSingle?.type === 'pyramid' && !selectedSingle.locked ? selectedSingle : null;
  const pyramidStepper =
    selectedPyramid && box && mode === 'idle'
      ? worldToScreen(vp, box.x + box.w / 2, box.y + box.h)
      : null;
  const pyramidLevels = selectedPyramid?.rows?.length ?? 3;
  const setPyramidLevels = (count: number) => {
    if (!selectedPyramid) return;
    const rows = selectedPyramid.rows?.length ? [...selectedPyramid.rows] : ['', '', ''];
    while (rows.length > count) rows.pop();
    while (rows.length < count) rows.push('');
    useStore.getState().updatePyramidRows(selectedPyramid.id, rows);
    useStore.getState().announce(t('pyramid.levels', { count: String(count) }));
  };
  const hovered =
    tool === 'select' && mode === 'idle' && hoveredId && !selection.includes(hoveredId)
      ? (doc?.elements[hoveredId] ?? null)
      : null;
  const connectBounds =
    hovered && !hovered.hidden && isBindable(hovered) && !hovered.locked
      ? elementBounds(hovered)
      : null;

  const updateDraft = (next: Element | null) => {
    draftRef.current = next;
    setDraft(next);
  };

  const clearSnapWatch = () => {
    if (snapWatch.current !== null) {
      window.clearInterval(snapWatch.current);
      snapWatch.current = null;
    }
  };

  const strokeToElement = (points: Point[]): Element | null => {
    const recognized = recognizeStroke(points);
    if (!recognized) return null;
    if (
      recognized.kind === 'rectangle' ||
      recognized.kind === 'ellipse' ||
      recognized.kind === 'diamond' ||
      recognized.kind === 'star' ||
      recognized.kind === 'polygon'
    ) {
      return createShape(
        recognized.kind,
        recognized.bounds.x,
        recognized.bounds.y,
        Math.max(recognized.bounds.w, 12),
        Math.max(recognized.bounds.h, 12),
        penStyle(true),
        recognized.sides,
      );
    }
    return createLinear(recognized.kind, recognized.start, recognized.end, penStyle());
  };

  /**
   * Snap a finished freehand stroke into a shape. `closedOnly` is used on lift so that
   * writing (letters, small marks) stays as ink while a drawn circle or star becomes clean.
   */
  const snapStrokePoints = (points: Point[], closedOnly: boolean): Element | null => {
    const recognized = recognizeStroke(points);
    if (!recognized) return null;
    const isClosed =
      recognized.kind === 'rectangle' ||
      recognized.kind === 'ellipse' ||
      recognized.kind === 'diamond' ||
      recognized.kind === 'star' ||
      recognized.kind === 'polygon';
    if (closedOnly) {
      if (!isClosed) return null;
      if (Math.hypot(recognized.bounds.w, recognized.bounds.h) < 90) return null;
      if (recognized.confidence < 0.62) return null;
    }
    return strokeToElement(points);
  };

  const trySnapStroke = (): boolean => {
    const state = useStore.getState();
    const current = interaction.current;
    if (current.kind !== 'draw' || current.tool !== 'freehand') return false;
    if (current.points.length < 8) return false;
    const element = strokeToElement(current.points);
    if (!element) return false;
    state.addElementsCommit([element], { select: true });
    state.announce(t('store.snapped', { type: t(`type.${element.type}` as MessageKey) }));
    snappedRef.current = true;
    interaction.current = { kind: 'none' };
    updateDraft(null);
    setMode('idle');
    clearSnapWatch();
    return true;
  };

  const armSnapWatch = () => {
    if (!useStore.getState().snapOnHold) return;
    if (snapWatch.current !== null) return;
    snapWatch.current = window.setInterval(() => {
      const current = interaction.current;
      if (current.kind !== 'draw' || current.tool !== 'freehand') {
        clearSnapWatch();
        return;
      }
      if (Date.now() - lastStrokeMoveAt.current < 620) return;
      trySnapStroke();
    }, 200);
  };

  const beginPinch = (viewport: Viewport) => {
    const stage = stageRef.current;
    const points = [...touchPoints.current.values()];
    if (!stage || points.length < 2) return;
    const [a, b] = points as [Point, Point];
    const rect = stage.getBoundingClientRect();
    const mid = { x: (a.x + b.x) / 2 - rect.left, y: (a.y + b.y) / 2 - rect.top };
    pinchRef.current = {
      startDist: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
      startZoom: viewport.zoom,
      anchor: screenToWorld(viewport, mid.x, mid.y),
    };
  };

  const localPoint = (event: { clientX: number; clientY: number }): Point => {
    const rect = stageRef.current?.getBoundingClientRect();
    return { x: event.clientX - (rect?.left ?? 0), y: event.clientY - (rect?.top ?? 0) };
  };

  const worldFromEvent = (event: { clientX: number; clientY: number }): Point => {
    const state = useStore.getState();
    const viewport = state.doc?.appState.viewport ?? vp;
    const local = localPoint(event);
    return screenToWorld(viewport, local.x, local.y);
  };

  const snapPoint = (point: Point, disabled = false): Point => {
    const state = useStore.getState();
    if (!state.doc?.appState.snap || disabled) return point;
    return { x: snapTo(point.x, 8), y: snapTo(point.y, 8) };
  };

  const worldTolerance = (screenPx = 8) => screenPx / Math.max(vp.zoom, 0.05);

  const hitBindableAt = (point: Point, excludeIds: string[] = []): Element | null => {
    const state = useStore.getState();
    if (!state.doc) return null;
    const hit = hitTest(state.doc.elements, state.doc.order, point, worldTolerance(6));
    if (!hit || excludeIds.includes(hit.id)) return null;
    return isBindable(hit) ? hit : null;
  };

  const applyInteraction = (next: SceneShapes) => {
    const state = useStore.getState();
    if (!state.doc) return;
    const temp = { ...state.doc, elements: next.elements, order: next.order };
    const synced = syncBindings(temp);
    state.applyShapes({ elements: synced, order: next.order }, { history: false });
  };

  const hitSelectionHandle = (point: Point): Handle | null => {
    if (!frame || selection.length === 0 || selectedLinear || selectedSingle?.locked) return null;
    const screen = worldToScreen(vp, point.x, point.y);
    let nearest: { handle: Handle; far: number } | null = null;
    for (const handle of handles) {
      const at = handlePoint(frame, handle);
      const far = distance(screen, worldToScreen(vp, at.x, at.y));
      if (far <= 10 && (!nearest || far < nearest.far)) nearest = { handle, far };
    }
    return nearest?.handle ?? null;
  };

  /** The rotate knob floats a fixed number of screen pixels above the frame. */
  const rotateHandlePoint = (): Point | null => {
    if (!frame) return null;
    const top = worldToScreen(vp, frame.x + frame.w / 2, frame.y);
    return { x: top.x, y: top.y - ROTATE_HANDLE_OFFSET };
  };

  const hitRotateHandle = (point: Point): boolean => {
    if (!box || selectedLinear || selectedSingle?.locked || selection.length === 0) return false;
    const knob = rotateHandlePoint();
    if (!knob) return false;
    return distance(worldToScreen(vp, point.x, point.y), knob) <= 12;
  };

  const angleTo = (center: Point, point: Point) =>
    Math.atan2(point.y - center.y, point.x - center.x);

  const hitEndpointHandle = (point: Point): 'start' | 'end' | null => {
    if (!endpoints) return null;
    const screen = worldToScreen(vp, point.x, point.y);
    if (distance(screen, worldToScreen(vp, endpoints.start.x, endpoints.start.y)) <= 12)
      return 'start';
    if (distance(screen, worldToScreen(vp, endpoints.end.x, endpoints.end.y)) <= 12) return 'end';
    return null;
  };

  const bindableNearDot = (point: Point): Element | null => {
    const state = useStore.getState();
    if (!state.doc) return null;
    const screen = worldToScreen(vp, point.x, point.y);
    for (let i = state.doc.order.length - 1; i >= 0; i--) {
      const el = state.doc.elements[state.doc.order[i]!];
      if (!el || el.hidden || el.locked || !isBindable(el)) continue;
      for (const dot of connectDots(elementBounds(el), vp)) {
        if (distance(screen, dot.screen) <= 11) return el;
      }
    }
    return null;
  };

  const hitConnectDot = (
    point: Point,
    from: Element | null = hovered,
  ): { elementId: string; side: Side; start: Point } | null => {
    const state = useStore.getState();
    if (!state.doc || state.tool !== 'select') return null;
    // Only dots that are on screen: a selected shape shows handles instead, and an arrow must
    // never start from something invisible.
    const candidate = from && isBindable(from) ? from : null;
    if (!candidate || candidate.hidden || candidate.locked) return null;
    const bounds = elementBounds(candidate);
    const screen = worldToScreen(vp, point.x, point.y);
    for (const dot of connectDots(bounds, vp)) {
      if (distance(screen, dot.screen) <= 10) {
        return {
          elementId: candidate.id,
          side: dot.side,
          start: { x: dot.world.x, y: dot.world.y },
        };
      }
    }
    return null;
  };

  /**
   * The selection after pressing an element. Pressing one that is already selected keeps
   * all of them, since a drag may follow and move them together. If it stays a tap, it
   * takes that element out while picking several, and otherwise singles it out.
   */
  const pressSelection = (hit: Element, additive: boolean) => {
    const { doc: board, selection: selected } = useStore.getState();
    const own = expandGroups({ elements: board!.elements, order: board!.order }, [hit.id]);
    if (!selected.includes(hit.id)) {
      return { ids: additive ? [...new Set([...selected, ...own])] : own, onTap: null };
    }
    const others = selected.filter((id) => !own.includes(id));
    if (additive) return { ids: selected, onTap: others };
    // A group member picked on its own (double-click, layer list) can be dragged on its own;
    // tapping it once more takes the whole group again.
    const alone = own.some((id) => !selected.includes(id));
    return { ids: selected, onTap: others.length > 0 || alone ? own : null };
  };

  const placeText = (world: Point) => {
    const state = useStore.getState();
    const text = createText(
      world.x,
      world.y - state.textSize * 0.65,
      '',
      penStyle(),
      state.textSize,
      state.textFont,
    );
    state.setTool('select');
    state.addElementsCommit([text], { select: true });
    state.setEditing(text.id);
  };

  /** A formula is typed into a dialog first, then placed where the user clicked. */
  const placeFormula = (world: Point) => {
    const state = useStore.getState();
    state.setTool('select');
    state.openFormulaDialog({ x: world.x, y: world.y });
  };

  /**
   * On a pen device fingers pan, so a finger tap is free to mean "select": it picks what it
   * lands on, and on empty space it puts the drawing tool away or clears the selection.
   */
  const tapWithFinger = (world: Point, at: number) => {
    const state = useStore.getState();
    if (!state.doc) return;
    if (state.tool === 'text') return placeText(world);
    if (state.tool === 'formula') return placeFormula(world);
    const hit = hitTest(state.doc.elements, state.doc.order, world, worldTolerance(14));
    if (state.tool !== 'select') {
      putAwayAt.current = at;
      state.setTool('select');
      if (!hit) state.announce(t('store.fingerToSelect'));
    }
    if (!hit) {
      state.clearSelection();
      state.setMultiSelect(false);
      return;
    }
    const { ids, onTap } = pressSelection(hit, state.multiSelect);
    state.select(onTap ?? ids);
  };

  const eraseAt = (world: Point) => {
    const state = useStore.getState();
    const current = interaction.current;
    if (!state.doc || current.kind !== 'erase') return;
    const hit = hitTest(state.doc.elements, state.doc.order, world, worldTolerance(14));
    if (!hit || hit.locked || current.removed.includes(hit.id)) return;
    // Only a pass that removes something is worth an undo step.
    if (current.removed.length === 0) state.beginHistory();
    current.removed.push(hit.id);
    const shapes = { elements: state.doc.elements, order: state.doc.order };
    applyInteraction(deleteElements(shapes, [hit.id]));
  };

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    const state = useStore.getState();
    if (!state.doc) return;
    const stage = stageRef.current;
    if (!stage) return;
    stage.focus({ preventScroll: true });

    const isPen = event.pointerType === 'pen';
    const isTouch = event.pointerType === 'touch';
    if (isPen) {
      fingerTap.current = null;
      lastPenAt.current = event.timeStamp;
      activePenId.current = event.pointerId;
      if (!state.penDetected) {
        state.notePenDetected();
        state.announce(t('store.penDetected'));
      }
    }

    if (isTouch) {
      // A resting palm must never interrupt an in-progress pen stroke.
      if (activePenId.current !== null) return;
      touchPoints.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (touchPoints.current.size >= 2) {
        event.preventDefault();
        fingerTap.current = null;
        clearSnapWatch();
        snappedRef.current = false;
        updateDraft(null);
        setMarquee(null);
        setGuides([]);
        interaction.current = { kind: 'none' };
        beginPinch(state.doc.appState.viewport);
        setMode('pan');
        return;
      }
      // Once a pen has been used on this device, fingers stop drawing and pan instead.
      const penTakesOver = state.penOnly || (state.palmRejection && state.penDetected);
      const sincePen = event.timeStamp - lastPenAt.current;
      if (
        penTakesOver &&
        state.fingerSelect &&
        !state.editingId &&
        sincePen > TAP_AFTER_PEN_MS &&
        Math.max(event.width, event.height) < PALM_WIDTH
      ) {
        fingerTap.current = {
          id: event.pointerId,
          at: event.timeStamp,
          client: { x: event.clientX, y: event.clientY },
        };
      }
      const penRecent = sincePen < 900;
      if (penRecent) return;
      if (penTakesOver) {
        event.preventDefault();
        stage.setPointerCapture(event.pointerId);
        interaction.current = {
          kind: 'pan',
          clientStart: { x: event.clientX, y: event.clientY },
          vpStart: state.doc.appState.viewport,
        };
        setMode('pan');
        return;
      }
    }

    if (event.button === 2) return;

    if (event.button === 1 || spaceHeld || state.tool === 'pan') {
      event.preventDefault();
      stage.setPointerCapture(event.pointerId);
      interaction.current = {
        kind: 'pan',
        clientStart: { x: event.clientX, y: event.clientY },
        vpStart: state.doc.appState.viewport,
      };
      setMode('pan');
      return;
    }
    if (event.button !== 0) return;

    if (state.editingId) return;

    const world = worldFromEvent(event);
    stage.setPointerCapture(event.pointerId);
    const client = { x: event.clientX, y: event.clientY };
    const again =
      event.timeStamp - lastPress.current.at < DOUBLE_TAP_MS &&
      distance(lastPress.current.client, client) < TAP_SLOP;
    lastPress.current = { at: event.timeStamp, client };

    if (state.tool === 'select') {
      if (hitRotateHandle(world)) {
        const center = selectionCenter(
          { elements: state.doc.elements, order: state.doc.order },
          state.selection,
        );
        if (center) {
          interaction.current = {
            kind: 'rotate',
            ids: [...state.selection],
            originals: { elements: state.doc.elements, order: state.doc.order },
            center,
            startAngle: angleTo(center, world),
            started: false,
          };
          setMode('rotate');
          return;
        }
      }

      const handle = hitSelectionHandle(world);
      if (handle) {
        interaction.current = {
          kind: 'resize',
          handle,
          ids: [...state.selection],
          originals: { elements: state.doc.elements, order: state.doc.order },
          bounds: box!,
          start: world,
          started: false,
        };
        setMode('resize');
        setSelectionCursor(CURSOR_FOR_HANDLE[handle]);
        return;
      }

      const endpoint = hitEndpointHandle(world);
      if (endpoint && selectedLinear) {
        interaction.current = {
          kind: 'endpoint',
          id: selectedLinear.id,
          which: endpoint,
          start: world,
          originals: { elements: state.doc.elements, order: state.doc.order },
          started: false,
        };
        setMode('endpoint');
        return;
      }

      // The second half of a double click never pulls out an arrow, however far it slips.
      const dot = again ? null : hitConnectDot(world);
      if (dot) {
        interaction.current = {
          kind: 'connect',
          sourceId: dot.elementId,
          start: dot.start,
          clientStart: client,
          started: false,
        };
        setMode('connect');
        return;
      }

      const additive = event.shiftKey || state.multiSelect;
      const hit = hitTest(state.doc.elements, state.doc.order, world, worldTolerance(6));
      if (hit) {
        const originals = { elements: state.doc.elements, order: state.doc.order };
        const { ids: picked, onTap } = pressSelection(hit, additive);
        state.select(picked);
        interaction.current = {
          kind: 'move',
          start: world,
          ids: picked,
          originals,
          started: false,
          onTap,
          box: null,
          targets: [],
        };
        setMode('move');
        return;
      }

      interaction.current = {
        kind: 'marquee',
        start: world,
        clientStart: { x: event.clientX, y: event.clientY },
        base: additive ? [...state.selection] : [],
        started: false,
      };
      setMode('marquee');
      setMarquee({ x: world.x, y: world.y, w: 0, h: 0 });
      if (!additive) state.clearSelection();
      return;
    }

    if (state.tool === 'eraser') {
      interaction.current = { kind: 'erase', removed: [] };
      setMode('draw');
      eraseAt(world);
      return;
    }

    if (state.tool === 'formula') {
      event.preventDefault();
      placeFormula(world);
      return;
    }

    if (state.tool === 'text') {
      // Keep the browser from focusing the stage on this same mousedown, which
      // would blur the inline editor the moment it mounts.
      event.preventDefault();
      placeText(world);
      return;
    }

    const drawStart =
      state.tool === 'rectangle' ||
      state.tool === 'ellipse' ||
      state.tool === 'diamond' ||
      state.tool === 'star'
        ? snapPoint(world)
        : world;
    interaction.current = {
      kind: 'draw',
      tool: state.tool,
      start: drawStart,
      points: [drawStart],
    };
    setMode('draw');
    if (state.tool === 'freehand') {
      updateDraft(createFreehand(0, 0, [drawStart, drawStart], penStyle()));
      lastStrokeMoveAt.current = Date.now();
      snappedRef.current = false;
      armSnapWatch();
    } else if (state.tool === 'arrow' || state.tool === 'line') {
      updateDraft(createLinear(state.tool, drawStart, drawStart, penStyle()));
    } else {
      updateDraft(createShape(state.tool, drawStart.x, drawStart.y, 0, 0, penStyle(true)));
    }
  };

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const state = useStore.getState();
    if (!state.doc) return;
    const interactionState = interaction.current;
    const world = worldFromEvent(event);
    // A pen that hovers (Bluetooth stylus held above the glass) is enough to switch
    // palm rejection on, so the hand is ignored before the first stroke.
    if (event.pointerType === 'pen') {
      fingerTap.current = null;
      lastPenAt.current = event.timeStamp;
      if (!state.penDetected && state.palmRejection) {
        state.notePenDetected();
        state.announce(t('store.penDetected'));
      }
    }

    if (event.pointerType === 'touch') {
      if (activePenId.current !== null) return;
      touchPoints.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (
        fingerTap.current &&
        distance(fingerTap.current.client, { x: event.clientX, y: event.clientY }) > TAP_SLOP
      ) {
        fingerTap.current = null;
      }
      if (pinchRef.current && touchPoints.current.size >= 2) {
        const stage = stageRef.current;
        const points = [...touchPoints.current.values()];
        const [a, b] = points as [Point, Point];
        if (stage) {
          const rect = stage.getBoundingClientRect();
          const mid = { x: (a.x + b.x) / 2 - rect.left, y: (a.y + b.y) / 2 - rect.top };
          const pinch = pinchRef.current;
          const dist = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
          const zoom = pinch.startZoom * (dist / pinch.startDist);
          state.setViewport({
            zoom,
            x: mid.x - pinch.anchor.x * zoom,
            y: mid.y - pinch.anchor.y * zoom,
          });
        }
        return;
      }
    }

    if (interactionState.kind === 'erase') {
      eraseAt(world);
      return;
    }

    if (interactionState.kind === 'pan') {
      state.setViewport({
        ...interactionState.vpStart,
        x: interactionState.vpStart.x + (event.clientX - interactionState.clientStart.x),
        y: interactionState.vpStart.y + (event.clientY - interactionState.clientStart.y),
      });
      return;
    }

    if (interactionState.kind === 'marquee') {
      const client = { x: event.clientX, y: event.clientY };
      if (!interactionState.started && distance(interactionState.clientStart, client) < 4) return;
      interactionState.started = true;
      const rect = {
        x: Math.min(interactionState.start.x, world.x),
        y: Math.min(interactionState.start.y, world.y),
        w: Math.abs(world.x - interactionState.start.x),
        h: Math.abs(world.y - interactionState.start.y),
      };
      setMarquee(rect);
      const hits = elementsInBox(state.doc.elements, state.doc.order, rect);
      const shapesNow = { elements: state.doc.elements, order: state.doc.order };
      state.select(expandGroups(shapesNow, [...new Set([...interactionState.base, ...hits])]));
      return;
    }

    if (interactionState.kind === 'move') {
      if (!interactionState.started) {
        if (distance(interactionState.start, world) <= 1) return;
        state.beginHistory();
        interactionState.started = true;
        if (state.smartGuides) {
          const { viewport } = state.doc.appState;
          interactionState.box = selectionBounds(interactionState.originals, interactionState.ids);
          interactionState.targets = guideTargets(
            interactionState.originals,
            interactionState.ids,
            {
              x: -viewport.x / viewport.zoom,
              y: -viewport.y / viewport.zoom,
              w: state.canvasSize.w / viewport.zoom,
              h: state.canvasSize.h / viewport.zoom,
            },
          );
        }
      }
      let dx = world.x - interactionState.start.x;
      let dy = world.y - interactionState.start.y;
      const lock = !event.shiftKey ? null : Math.abs(dx) > Math.abs(dy) ? 'y' : 'x';
      if (lock === 'y') dy = 0;
      if (lock === 'x') dx = 0;
      // A neighbour's edge or centre wins over the grid, separately on each axis.
      const { box: startBox, targets } = interactionState;
      const match =
        startBox && targets.length > 0 && !event.altKey
          ? matchGuides(
              { ...startBox, x: startBox.x + dx, y: startBox.y + dy },
              targets,
              6 / state.doc.appState.viewport.zoom,
            )
          : { dx: null, dy: null };
      const guideX = lock === 'x' ? null : match.dx;
      const guideY = lock === 'y' ? null : match.dy;
      const firstId = interactionState.ids[0];
      const firstEl = firstId ? interactionState.originals.elements[firstId] : null;
      if (state.doc.appState.snap && firstEl && !event.altKey) {
        if (guideX === null && lock !== 'x') dx = snapTo(firstEl.x + dx, 8) - firstEl.x;
        if (guideY === null && lock !== 'y') dy = snapTo(firstEl.y + dy, 8) - firstEl.y;
      }
      dx += guideX ?? 0;
      dy += guideY ?? 0;
      const lines =
        startBox && (guideX !== null || guideY !== null)
          ? guideLines({ ...startBox, x: startBox.x + dx, y: startBox.y + dy }, targets, {
              x: guideX !== null,
              y: guideY !== null,
            })
          : [];
      setGuides((previous) => (previous.length || lines.length ? lines : previous));
      const moved = moveElements(interactionState.originals, interactionState.ids, dx, dy);
      applyInteraction(moved);
      return;
    }

    if (interactionState.kind === 'resize') {
      if (!interactionState.started) {
        if (distance(interactionState.start, world) <= 1) return;
        state.beginHistory();
        interactionState.started = true;
      }
      // Counted from where the handle was grabbed, so nothing jumps on the first movement.
      const grip = handlePoint(interactionState.bounds, interactionState.handle);
      const reached = {
        x: grip.x + world.x - interactionState.start.x,
        y: grip.y + world.y - interactionState.start.y,
      };
      // Letters have no business on the grid; it would make their size jump.
      const pointer = snapPoint(reached, event.altKey || selectedSingle?.type === 'text');
      const resized = resizeElements(
        interactionState.originals,
        interactionState.ids,
        interactionState.bounds,
        interactionState.handle,
        pointer,
        event.shiftKey,
      );
      applyInteraction(resized);
      return;
    }

    if (interactionState.kind === 'rotate') {
      if (!interactionState.started) {
        if (
          Math.abs(angleTo(interactionState.center, world) - interactionState.startAngle) < 0.004
        ) {
          return;
        }
        state.beginHistory();
        interactionState.started = true;
      }
      let delta = normalizeAngle(
        angleTo(interactionState.center, world) - interactionState.startAngle,
      );
      if (event.shiftKey) {
        const step = Math.PI / 12; // 15° increments
        delta = Math.round(delta / step) * step;
      }
      applyInteraction(
        rotateElements(
          interactionState.originals,
          interactionState.ids,
          interactionState.center,
          delta,
        ),
      );
      return;
    }

    if (interactionState.kind === 'endpoint') {
      if (!interactionState.started) {
        if (distance(interactionState.start, world) <= 1) return;
        state.beginHistory();
        interactionState.started = true;
      }
      const snapped = snapPoint(world, event.altKey);
      let next = setLinearEndpoint(
        interactionState.originals,
        interactionState.id,
        interactionState.which,
        snapped,
      );
      const target = hitBindableAt(world, [interactionState.id]);
      const el = next.elements[interactionState.id];
      if (el && isLinear(el)) {
        const binding = target ? makeBinding(target.id) : undefined;
        const updated: LinearElement =
          interactionState.which === 'start'
            ? { ...el, startBinding: binding }
            : { ...el, endBinding: binding };
        next = replaceElement(next, updated);
      }
      applyInteraction(next);
      return;
    }

    if (interactionState.kind === 'draw') {
      const start = interactionState.start;
      if (interactionState.tool === 'freehand') {
        interactionState.points.push(world);
        lastStrokeMoveAt.current = Date.now();
        updateDraft(createFreehand(0, 0, interactionState.points, penStyle()));
        return;
      }
      if (interactionState.tool === 'arrow' || interactionState.tool === 'line') {
        const snapped = snapPoint(world);
        const end = event.shiftKey ? constrainAngle(start, snapped) : snapped;
        updateDraft(createLinear(interactionState.tool, start, end, penStyle()));
        return;
      }
      const snapped = snapPoint(world);
      let dx = snapped.x - start.x;
      let dy = snapped.y - start.y;
      if (event.shiftKey) {
        const size = Math.max(Math.abs(dx), Math.abs(dy));
        dx = Math.sign(dx || 1) * size;
        dy = Math.sign(dy || 1) * size;
      }
      let x = start.x;
      let y = start.y;
      let w = dx;
      let h = dy;
      if (event.altKey) {
        x = start.x - dx;
        y = start.y - dy;
        w = dx * 2;
        h = dy * 2;
      }
      const rect = {
        x: Math.min(x, x + w),
        y: Math.min(y, y + h),
        w: Math.abs(w),
        h: Math.abs(h),
      };
      updateDraft(
        createShape(
          interactionState.tool as 'rectangle' | 'ellipse' | 'diamond' | 'star',
          rect.x,
          rect.y,
          rect.w,
          rect.h,
          penStyle(true),
        ),
      );
      return;
    }

    if (interactionState.kind === 'connect') {
      const pulled = distance(interactionState.clientStart, { x: event.clientX, y: event.clientY });
      if (!interactionState.started && pulled < CONNECT_PULL) return;
      interactionState.started = true;
      const snapped = snapPoint(world);
      updateDraft(createLinear('arrow', interactionState.start, snapped, penStyle()));
      return;
    }

    if (mode === 'idle' && state.tool === 'select') {
      const handle = hitSelectionHandle(world);
      const endpoint = hitEndpointHandle(world);
      const near = bindableNearDot(world);
      const beside = near && !selection.includes(near.id) ? near : null;
      const dot = hitConnectDot(world, hovered ?? beside);
      const hit = hitTest(state.doc.elements, state.doc.order, world, worldTolerance(6));
      if (hitRotateHandle(world)) setSelectionCursor('grab');
      else if (handle) setSelectionCursor(CURSOR_FOR_HANDLE[handle]);
      else if (endpoint) setSelectionCursor(CURSOR_PRECISE);
      else if (dot) setSelectionCursor(CURSOR_CONNECT);
      else if (hit) setSelectionCursor('move');
      else setSelectionCursor('default');

      const nextHovered = dot
        ? dot.elementId
        : near && !near.locked
          ? near.id
          : hit && !hit.locked && isBindable(hit)
            ? hit.id
            : null;
      if (nextHovered !== state.hoveredId) state.setHovered(nextHovered);
    }
  };

  const finishDraw = (world: Point) => {
    const interactionState = interaction.current;
    if (interactionState.kind !== 'draw') return;
    const state = useStore.getState();
    if (!state.doc) return;
    const el = draftRef.current;
    if (!el) return;

    if (interactionState.tool === 'freehand') {
      if (el.type !== 'freehand' || el.points.length < 2) {
        updateDraft(null);
        return;
      }
      if (state.snapOnRelease) {
        const points = el.points.map((p) => ({ x: el.x + p.x, y: el.y + p.y }));
        const snapped = snapStrokePoints(points, true);
        if (snapped) {
          state.addElementsCommit([snapped], { select: true });
          state.announce(t('store.snapped', { type: t(`type.${snapped.type}` as MessageKey) }));
          updateDraft(null);
          return;
        }
      }
      state.addElementsCommit([el], { select: true });
      updateDraft(null);
      return;
    }

    if (interactionState.tool === 'arrow' || interactionState.tool === 'line') {
      if (el.type !== 'arrow' && el.type !== 'line') return;
      const pts = linearPoints(el);
      // A click draws nothing: the hint on screen says to drag, and the tool stays ready.
      if (pts.length < 2 || distance(pts[0]!, pts[1]!) < 6) {
        updateDraft(null);
        return;
      }
      const startHit = hitBindableAt(pts[0]!);
      const end = pts[1] ?? world;
      const endHit = hitBindableAt(end, startHit ? [startHit.id] : []);
      const updated: LinearElement = {
        ...el,
        startBinding: startHit ? makeBinding(startHit.id) : undefined,
        endBinding: endHit ? makeBinding(endHit.id) : undefined,
      };
      state.addElementsCommit([updated], { select: true });
      if (state.drawOnce) useStore.setState({ tool: 'select' });
      updateDraft(null);
      return;
    }

    if (!isShape(el)) return;
    let candidate = el;
    if (el.w < 6 || el.h < 6) {
      const snapped = snapPoint(interactionState.start);
      candidate = createShape(
        el.type,
        snapped.x - 70,
        snapped.y - 45,
        140,
        90,
        el.style,
      ) as typeof el;
    }
    state.addElementsCommit([candidate], { select: true });
    if (state.drawOnce) useStore.setState({ tool: 'select' });
    updateDraft(null);
  };

  const onPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    const state = useStore.getState();
    const interactionState = interaction.current;
    const world = worldFromEvent(event);

    if (event.pointerType === 'pen' && activePenId.current === event.pointerId) {
      activePenId.current = null;
    }

    const tap = fingerTap.current;
    const lifted = tap !== null && tap.id === event.pointerId;
    const tapped =
      lifted &&
      event.type === 'pointerup' &&
      event.timeStamp - tap.at < TAP_MS &&
      activePenId.current === null;
    if (lifted) fingerTap.current = null;

    clearSnapWatch();
    if (event.pointerType === 'touch') {
      if (activePenId.current !== null) return;
      touchPoints.current.delete(event.pointerId);
      if (touchPoints.current.size < 2) pinchRef.current = null;
    }

    if (snappedRef.current) {
      snappedRef.current = false;
    } else if (interactionState.kind === 'draw') {
      finishDraw(world);
    } else if (interactionState.kind === 'erase') {
      if (interactionState.removed.length > 0) {
        state.announce(t('store.erased', { count: interactionState.removed.length }));
      }
    } else if (interactionState.kind === 'connect') {
      const target = hitBindableAt(world, [interactionState.sourceId]);
      const source = state.doc?.elements[interactionState.sourceId];
      const cameBack = !target && source && containsPoint(elementBounds(source), world);
      if (!interactionState.started || cameBack) {
        // A click near an edge lands on a connect dot. Without a drag it means "select
        // this shape", not "leave an arrow here". Dragging back in takes the arrow back.
        const shapes = state.doc && { elements: state.doc.elements, order: state.doc.order };
        if (shapes) state.select(expandGroups(shapes, [interactionState.sourceId]));
      } else {
        const end = snapPoint(world);
        const arrow = createLinear(
          'arrow',
          interactionState.start,
          end,
          penStyle(),
        ) as LinearElement;
        arrow.startBinding = makeBinding(interactionState.sourceId);
        arrow.endBinding = target ? makeBinding(target.id) : undefined;
        state.addElementsCommit([arrow], { select: true });
      }
      updateDraft(null);
    }

    interaction.current = { kind: 'none' };
    setMode('idle');
    setMarquee(null);
    setGuides([]);
    updateDraft(null);
    setSelectionCursor('default');
    if (stageRef.current?.hasPointerCapture(event.pointerId)) {
      stageRef.current.releasePointerCapture(event.pointerId);
    }
    if (tapped) {
      // Undo the pixel or two the board slid while the finger was down.
      if (interactionState.kind === 'pan') state.setViewport(interactionState.vpStart);
      tapWithFinger(world, event.timeStamp);
    }
    if (interactionState.kind === 'move' && interactionState.started) {
      state.announce(t('store.movedElements'));
    } else if (interactionState.kind === 'move' && interactionState.onTap) {
      state.select(interactionState.onTap);
    }
    if (interactionState.kind === 'marquee' && !interactionState.started && state.multiSelect) {
      state.clearSelection();
      state.setMultiSelect(false);
    }
    if (interactionState.kind === 'resize' && interactionState.started) {
      state.announce(t('store.resizedElements'));
    }
  };

  const onDoubleClick = (event: React.MouseEvent<HTMLDivElement>) => {
    const state = useStore.getState();
    // Two quick taps on neighbouring lines while picking several are not a double-click.
    if (!state.doc || state.tool !== 'select' || state.multiSelect) return;
    // The first tap only put the pen away; the second must not open a text box right after it.
    if (event.timeStamp - putAwayAt.current < DOUBLE_TAP_MS) return;
    const world = worldFromEvent(event);
    // Just outside an edge still means that shape, not a new text next to it.
    const hit =
      hitTest(state.doc.elements, state.doc.order, world, worldTolerance(8)) ??
      bindableNearDot(world);
    if (hit) {
      state.select([hit.id]);
      // A pyramid edits its levels from the inspector, not as a single label — but the
      // level the pointer landed on is worth carrying over, so the inspector can focus
      // exactly that input instead of making the user hunt for it.
      if (hit.type === 'pyramid') {
        const row = pyramidRowAt(hit, world);
        state.focusPyramidRow(row >= 0 ? row : null);
      } else {
        state.focusPyramidRow(null);
      }
      if (hit.type !== 'image' && hit.type !== 'pyramid') state.setEditing(hit.id);
      // A formula is not inline text: its source lives in the dialog, so double-click has
      // to reopen that dialog with the existing formula loaded. Without this branch the
      // formula became read-only the moment it was placed on the board.
      if (hit.type === 'formula') {
        state.setEditing(null);
        state.openFormulaDialog({ x: hit.x, y: hit.y }, hit.id);
      }
      return;
    }
    placeText(world);
  };

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      useStore.getState().setCanvasSize(entry.contentRect.width, entry.contentRect.height);
    });
    observer.observe(stage);
    return () => observer.disconnect();
  }, [loading, docPresent]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const state = useStore.getState();
      if (!state.doc) return;
      const rect = stage.getBoundingClientRect();
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? rect.height : 1;
      const dx = event.deltaX * unit;
      const dy = event.deltaY * unit;
      // Ctrl/Cmd zooms like every design tool; Alt and trackpad pinch also zoom here.
      if (event.ctrlKey || event.metaKey || event.altKey) {
        const factor = Math.exp(-dy * 0.0012);
        state.zoomAt(factor, event.clientX - rect.left, event.clientY - rect.top);
      } else if (event.shiftKey && Math.abs(dx) < 1) {
        state.panBy(-dy, 0);
      } else {
        state.panBy(-dx, -dy);
      }
    };
    stage.addEventListener('wheel', onWheel, { passive: false });
    return () => stage.removeEventListener('wheel', onWheel);
  }, [loading, docPresent]);

  // Safari's engine, used by the Mac app, reports a trackpad pinch as gesture events with a
  // running scale instead of the Ctrl+wheel that Chromium sends.
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || !('GestureEvent' in window) || navigator.maxTouchPoints > 0) return;
    let last = 1;
    const onGesture = (raw: Event) => {
      raw.preventDefault();
      const event = raw as Event & { scale: number; clientX: number; clientY: number };
      const scale = event.type === 'gesturestart' ? 1 : event.scale;
      if (event.type === 'gesturechange' && scale > 0) {
        const rect = stage.getBoundingClientRect();
        const state = useStore.getState();
        if (state.doc) {
          state.zoomAt(scale / last, event.clientX - rect.left, event.clientY - rect.top);
        }
      }
      last = scale > 0 ? scale : last;
    };
    const events = ['gesturestart', 'gesturechange', 'gestureend'];
    for (const name of events) stage.addEventListener(name, onGesture, { passive: false });
    return () => {
      for (const name of events) stage.removeEventListener(name, onGesture);
    };
  }, [loading, docPresent]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code !== 'Space' || event.repeat) return;
      if (isEditableTarget(event.target)) return;
      if (
        event.target instanceof HTMLElement &&
        event.target.closest('button, a, [role="button"]')
      ) {
        return;
      }
      if (event.target instanceof HTMLElement && event.target.closest('button,[role="menu"]'))
        return;
      if (useStore.getState().dialog) return;
      setSpaceHeld(true);
      event.preventDefault();
    };
    const releaseSpace = () => setSpaceHeld(false);
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code === 'Space') releaseSpace();
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', releaseSpace);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', releaseSpace);
    };
  }, []);

  if (loading) return null;

  if (!doc) {
    return (
      <div className="stage-wrap">
        <NoBoards />
      </div>
    );
  }

  return (
    <div className="stage-wrap">
      <div
        ref={stageRef}
        className="stage"
        style={{ cursor }}
        role="application"
        tabIndex={0}
        aria-label={t('canvas.label')}
        aria-describedby="canvas-instructions"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onPointerLeave={() => {
          if (interaction.current.kind === 'none') {
            setSelectionCursor('default');
            useStore.getState().setHovered(null);
          }
        }}
        onDoubleClick={onDoubleClick}
        onContextMenu={(event) => {
          event.preventDefault();
          if (useStore.getState().dialog) return;
          const rect = event.currentTarget.getBoundingClientRect();
          const x = event.clientX - rect.left;
          const y = event.clientY - rect.top;
          const world = screenToWorld(useStore.getState().doc?.appState.viewport ?? vp, x, y);
          const hit = hitTest(doc.elements, doc.order, world, 6 / vp.zoom);
          const state = useStore.getState();
          if (hit) {
            if (!state.selection.includes(hit.id))
              state.select(expandGroups({ elements: doc.elements, order: doc.order }, [hit.id]));
          } else {
            state.clearSelection();
          }
          setMenu({ x, y, hasTarget: Boolean(hit) });
        }}
      >
        <p id="canvas-instructions" className="visually-hidden">
          {t('canvas.instructions')}
        </p>

        {doc.appState.grid ? (
          <div
            className="canvas-grid"
            aria-hidden="true"
            style={{
              backgroundSize: `${gridStep}px ${gridStep}px`,
              backgroundPosition: `${vp.x}px ${vp.y}px`,
            }}
          />
        ) : null}

        <svg className="world-layer" aria-hidden="true">
          <g transform={`translate(${vp.x} ${vp.y}) scale(${vp.zoom})`}>
            {selection.length > 1 || selectedLinear ? (
              <SelectionInk elements={doc.elements} selection={selection} zoom={vp.zoom} />
            ) : null}
            <BoardInk
              elements={doc.elements}
              order={doc.order}
              white={white}
              editing={editingId}
            />
            {draft ? <ElementView el={white ? onPaper(draft) : draft} preview /> : null}
          </g>
        </svg>

        {hovered && !hovered.hidden && <HoverOutline el={hovered} vp={vp} />}
        {mode === 'idle' || mode === 'marquee' ? (
          <GroupFrames
            elements={doc.elements}
            order={doc.order}
            ids={hovered ? [...selection, hovered.id] : selection}
            vp={vp}
          />
        ) : null}
        <SelectionOverlay
          viewport={vp}
          bounds={editingId ? null : frame}
          handles={handles}
          showHandles={showHandles}
          endpoints={endpoints}
          connectBounds={connectBounds}
          marquee={marquee}
          guides={guides}
        />

        {pyramidStepper ? (
          <div
            className="pyramid-stepper"
            style={{ left: pyramidStepper.x, top: pyramidStepper.y + 18 }}
            onPointerDown={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              className="pyramid-step-btn"
              aria-label={t('pyramid.removeLevel')}
              title={t('pyramid.removeLevel')}
              disabled={pyramidLevels <= 2}
              onClick={() => setPyramidLevels(pyramidLevels - 1)}
            >
              −
            </button>
            <span className="pyramid-step-count" aria-hidden="true">
              {pyramidLevels}
            </span>
            <button
              type="button"
              className="pyramid-step-btn"
              aria-label={t('pyramid.addLevel')}
              title={t('pyramid.addLevel')}
              disabled={pyramidLevels >= 8}
              onClick={() => setPyramidLevels(pyramidLevels + 1)}
            >
              +
            </button>
          </div>
        ) : null}

        <StorageBanner />
        <EmptyBoard />

        {menu ? (
          <CanvasContextMenu
            key={`${menu.x}-${menu.y}`}
            x={menu.x}
            y={menu.y}
            hasTarget={menu.hasTarget}
            onClose={() => setMenu(null)}
          />
        ) : null}
        {editingId ? <InlineTextEditor key={editingId} /> : null}
      </div>
      <CanvasFeedback />
      {frame && tool === 'select' && mode === 'idle' && !menu && !editingId && (
        <SelectionActions bounds={frame} vp={vp} />
      )}
      <ZoomControls />
    </div>
  );
}

function HoverOutline({ el, vp }: { el: Element; vp: Viewport }) {
  const b = elementBounds(el);
  return (
    <div
      aria-hidden="true"
      className="layer-outline"
      style={{
        left: b.x * vp.zoom + vp.x - 4,
        top: b.y * vp.zoom + vp.y - 4,
        width: b.w * vp.zoom + 8,
        height: b.h * vp.zoom + 8,
      }}
    />
  );
}
