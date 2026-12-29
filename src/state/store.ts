import { create } from 'zustand';
import {
  applyAppendPayload,
  boardList,
  buildSyncBundle,
  describeChanges,
  isAppendPayload,
  mergeSyncBundle,
  placeAppend,
} from './sync';
import {
  hostSyncPoll,
  hostSyncStart,
  hostSyncStop,
  isDesktopShell,
  type PeerBoard,
} from './tauriSync';
import { setActiveLang, t, type Lang, type MessageKey } from '../i18n';
import {
  createId,
  createScene,
  INK,
  MUTED,
} from '../domain/factory';
import {
  addElements,
  alignElements,
  type Alignment,
  bringForward,
  bringToFront,
  deleteElements,
  duplicateElements,
  groupElements,
  moveElements,
  patchElement,
  patchElements,
  primaryElement,
  replaceElement,
  reorderLayer,
  rotateElements,
  rotationOf,
  sendBackward,
  sendToBack,
  selectionCenter,
  toggleLock,
  ungroupElements,
  updateShapeLabel,
  type SceneShapes,
} from '../domain/operations';
import { syncBindings } from '../domain/bindings';
import {
  emptyHistory,
  undoHistory,
  redoHistory,
  withSnapshot,
  type History,
} from '../domain/history';
import { sanitizeName, validateName } from '../domain/validate';
import { sceneMetaOf } from '../domain/serialize';
import {
  viewportForBounds,
  clamp,
  intersects,
  normalizeAngle,
  zoomAtPoint,
  boundsOfElements,
} from '../domain/geometry';
import {
  isShape,
  LIMITS,
  type Element,
  isLinear,
  type FontFamily,
  type SceneDoc,
  type SceneMeta,
  type StrokeStyle,
  type Style,
  type Tool,
  type SaveStatus,
  type Viewport,
} from '../domain/types';
import { createSampleScene } from '../samples/sample-scene';
import {
  clearBackups,
  deleteScene as deleteSceneFromDb,
  getBackup,
  getMeta,
  getScene,
  listScenes,
  saveScene,
  setMeta,
  StorageError,
} from './db';
import { selectionDoc, selectionFileName } from '../domain/selection';
import { copySceneToClipboard, inkForDocument } from '../utils/clipboard';
import { downloadBlob } from '../utils/download';
import { sceneToPngBlob, sceneToSvg } from '../domain/exporters';
import { isSafeColor } from '../domain/color';
import { growBranch } from '../domain/branch';
import { refitText } from '../domain/textLayout';
import { FONT_FAMILIES } from '../domain/render';

export type Theme = 'dark' | 'light';
export type RailMode = 'docked' | 'floating' | 'top' | 'bottom';
export type DialogName =
  | 'help'
  | 'import'
  | 'export'
  | 'limits'
  | 'backup'
  | 'sync'
  | 'cleanup'
  | 'templates'
  | 'transfer'
  | 'formula'
  | 'aiInk'
  | null;
export type ToastTone = 'info' | 'success' | 'error' | 'warning';

export interface Toast {
  id: string;
  message: string;
  tone: ToastTone;
  /** Raised while a dialog was open, so it belongs on top of that dialog. */
  overDialog: boolean;
}

/** One line of the "received" list on the device that shows the pairing code. */
export interface SyncArrival {
  id: string;
  at: string;
  text: string;
  /** Board to open, when the arrival is about a single one. */
  boardId?: string;
}

export interface ConfirmRequest {
  title: string;
  message: string;
  confirmLabel: string;
  tone: 'danger' | 'normal';
  onConfirm: () => void | Promise<void>;
}

interface ApplyOptions {
  rememberView?: boolean;
  history?: boolean;
  historyKey?: string;
  select?: string[];
  touch?: boolean;
}

export interface AppStore {
  doc: SceneDoc | null;
  scenes: SceneMeta[];
  loading: boolean;
  storageAvailable: boolean;
  saveStatus: SaveStatus;
  lastSavedAt: string | null;
  saveError: string | null;
  revision: number;
  savedRevision: number;
  history: History;
  lastHistoryKey: { key: string; at: number } | null;
  selection: string[];
  hoveredId: string | null;
  editingId: string | null;
  tool: Tool;
  theme: Theme;
  lang: Lang;
  /** True when a physical keyboard has been seen, so shortcut hints are worth showing. */
  hasKeyboard: boolean;
  uiScale: number;
  textSize: number;
  /** Typeface of the next text; the last one that was picked. */
  textFont: FontFamily;
  paletteOpen: boolean;
  /** The palette lists only text found on the open board. */
  paletteFind: boolean;
  /** Taps add to or remove from the selection; the touch counterpart of holding Shift. */
  multiSelect: boolean;
  setMultiSelect: (value: boolean) => void;
  sidebar: 'boards' | null;
  inspectorOpen: boolean;
  reducedMotion: boolean;
  toggleMotion: () => void;
  reorderLayer: (id: string, target: string, above: boolean) => void;
  revealLayers: () => void;
  focusMode: boolean;
  toggleFocus: () => void;
  penColor: string | null;
  penWidth: number;
  penFill: boolean;
  penDash: StrokeStyle;
  /** Line up with neighbouring shapes while dragging. */
  smartGuides: boolean;
  setSmartGuides: (value: boolean) => void;
  alignSelection: (mode: Alignment) => void;
  zoomToSelection: (behavior?: ScrollBehavior) => void;
  dialog: DialogName;
  /** Where the formula being typed will land, in board coordinates. */
  formulaAnchor: { x: number; y: number } | null;
  /** When set, the formula dialog edits this element instead of inserting a new one. */
  formulaEditingId: string | null;
  pendingImportFile: File | null;
  confirm: ConfirmRequest | null;
  toasts: Toast[];
  announcement: { text: string; nonce: number };
  canvasSize: { w: number; h: number };
  clipboard: Element[];
  /**
   * When the in-app clipboard was last written. A WebView can hide the plain-text marker
   * from a paste event, so a recent copy is the other signal that an incoming image is
   * really our own selection and must come back as editable elements, not a screenshot.
   */
  clipboardAt: number;
  /** Look copied from one element, waiting to be applied to others. */
  copiedStyle: Style | null;
  exportScale: number;
  penOnly: boolean;
  palmRejection: boolean;
  penDetected: boolean;
  snapOnHold: boolean;
  snapOnRelease: boolean;
  /** On a pen device a finger tap selects, or puts the drawing tool away on empty space. */
  fingerSelect: boolean;
  setFingerSelect: (value: boolean) => void;
  /** Goes back to selecting once a shape or an arrow is drawn, instead of drawing the next. */
  drawOnce: boolean;
  setDrawOnce: (value: boolean) => void;
  /** Shows the board on white, the way it will look in a document, under any theme. */
  whiteBoard: boolean;
  toggleWhiteBoard: () => void;
  /** Last picked colours, newest first, shared by every colour picker. */
  recentColors: string[];
  rememberColor: (color: string) => void;
  /** Colours the user keeps on purpose. */
  savedColors: string[];
  setSavedColors: (colors: string[]) => void;
  historyDepth: number;
  inspectorWidth: number;
  railMode: RailMode;
  /** Level of the selected pyramid the canvas last pointed at, so the inspector focuses it. */
  pyramidFocusRow: number | null;
  syncHost: { port: number; code: string; ips: string[] } | null;
  /** Name of the device that entered this one's code; empty when it did not say. */
  syncPeer: string | null;
  syncArrivals: SyncArrival[];
  /** The device this one is connected to, kept so the code is typed only once. */
  syncLink: { address: string; code: string; name: string; boards: PeerBoard[] } | null;

  boot: () => Promise<void>;
  flushSave: () => Promise<boolean>;
  saveNow: () => Promise<void>;
  reopenStorage: () => Promise<void>;

  setCanvasSize: (w: number, h: number) => void;
  setTheme: (theme: Theme) => void;
  toggleTheme: () => void;
  setLang: (lang: Lang) => void;
  toggleLang: () => void;
  setTool: (tool: Tool) => void;
  setHovered: (id: string | null) => void;
  select: (ids: string[], additive?: boolean) => void;
  selectAll: () => void;
  clearSelection: () => void;
  toggleSelected: (id: string) => void;
  setEditing: (id: string | null) => void;
  focusPyramidRow: (row: number | null) => void;

  beginHistory: () => void;
  applyShapes: (shapes: SceneShapes, options?: ApplyOptions) => void;
  addElementsCommit: (
    els: Element[],
    options?: { select?: boolean; rememberView?: boolean },
  ) => void;
  updateElement: (id: string, updater: Partial<Element> | ((el: Element) => Element)) => void;
  updateSelectedStyle: (patch: Partial<Style>) => void;
  updateSelectedFontSize: (size: number) => void;
  updateSelectedFontFamily: (family: FontFamily) => void;
  updateSelectedAlign: (align: 'left' | 'center' | 'right') => void;
  updateSelectedArrowhead: (head: 'none' | 'end' | 'both') => void;
  /** Draws the selected connectors with right angles or straight. */
  setSelectedElbow: (elbow: boolean) => void;
  /** Adds a connected box to the selected one and starts typing in it. */
  addBranch: () => void;
  setSelectionAngle: (degrees: number) => void;
  updateLabel: (id: string, text: string) => void;
  updatePyramidRows: (id: string, rows: string[]) => void;
  deleteSelection: () => void;
  duplicateSelection: () => void;
  copySelection: () => void;
  cutSelection: () => void;
  paste: () => void;
  copyStyle: () => void;
  pasteStyle: () => void;
  groupSelection: () => void;
  ungroupSelection: () => void;
  /** Copies the selection as an image so Word/LibreOffice can paste it. */
  copySelectionImage: (options?: {
    background?: string | null;
    silent?: boolean;
  }) => Promise<boolean>;
  /** Downloads just the selection as SVG or PNG. */
  exportSelection: (format: 'svg' | 'png') => Promise<boolean>;
  /** Moves/copies the selection into another board of this device. */
  transferSelectionToBoard: (boardId: string) => Promise<boolean>;
  nudge: (dx: number, dy: number) => void;
  arrangeSelection: (kind: 'front' | 'back' | 'forward' | 'backward') => void;
  toggleLockSelected: () => void;
  toggleLock: (id: string) => void;
  undo: () => void;
  redo: () => void;

  setViewport: (viewport: Viewport) => void;
  panBy: (dx: number, dy: number) => void;
  zoomAt: (factor: number, sx: number, sy: number) => void;
  zoomIn: () => void;
  zoomOut: () => void;
  fitToContent: (behavior?: ScrollBehavior) => void;
  actualSize: () => void;
  toggleGrid: () => void;
  toggleSnap: () => void;
  setPenOnly: (value: boolean) => void;
  setPalmRejection: (value: boolean) => void;
  notePenDetected: () => void;
  setSnapOnHold: (value: boolean) => void;
  setSnapOnRelease: (value: boolean) => void;
  setHistoryDepth: (depth: number) => void;
  setInspectorWidth: (width: number) => void;
  setRailMode: (mode: RailMode) => void;
  startSyncHost: (trustedNetwork: boolean) => Promise<void>;
  stopSyncHost: () => Promise<void>;
  /** Takes in what peers sent since the last call and says so. True when there was anything. */
  absorbSync: () => Promise<boolean>;
  refreshAfterSync: () => Promise<void>;
  saveViewportQuietly: () => Promise<void>;

  createBoard: (name?: string) => Promise<void>;
  switchBoard: (id: string) => Promise<boolean>;
  renameBoard: (id: string, name: string) => Promise<string | null>;
  duplicateBoard: (id: string) => Promise<void>;
  deleteBoard: (id: string) => Promise<void>;
  importScenes: (scenes: SceneDoc[], options?: { fit?: boolean }) => Promise<void>;
  restoreBackup: (key: number) => Promise<void>;
  clearUndoHistory: () => void;
  clearSnapshots: (scope: 'board' | 'all') => Promise<number>;
  deleteSampleBoards: () => Promise<number>;

  openPalette: (find?: boolean) => void;
  closePalette: () => void;
  openDialog: (dialog: DialogName) => void;
  closeDialog: () => void;
  openFormulaDialog: (anchor: { x: number; y: number }, editingId?: string | null) => void;
  openImportWithFile: (file: File) => void;
  clearPendingImportFile: () => void;
  setSidebar: (sidebar: 'boards' | null) => void;
  toggleInspector: () => void;
  setHasKeyboard: (value: boolean) => void;
  setUiScale: (value: number) => void;
  setTextSize: (value: number) => void;
  requestConfirm: (request: ConfirmRequest) => void;
  closeConfirm: () => void;
  toast: (message: string, tone?: ToastTone) => void;
  dismissToast: (id: string) => void;
  announce: (text: string) => void;
}

/** Preference keys are namespaced per app name; the legacy prefix is migrated once below. */
const PREF_KEYS = [
  'theme',
  'lang',
  'rail-mode',
  'history-depth',
  'pen-only',
  'snap-on-hold',
  'inspector-width',
] as const;

const pref = (name: string) => `drawizz-${name}`;

export function migratePreferences(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    for (const name of PREF_KEYS) {
      const next = pref(name);
      const legacy = `draviz-${name}`;
      if (localStorage.getItem(next) === null) {
        const old = localStorage.getItem(legacy);
        if (old !== null) localStorage.setItem(next, old);
      }
      localStorage.removeItem(legacy);
    }
  } catch {
    /* Preferences are optional. */
  }
}

migratePreferences();

const THEME_KEY = pref('theme');
const LANG_KEY = pref('lang');

/**
 * Shortcut hints are only useful with a real keyboard. A tablet shows none until a
 * keyboard is paired, and a paired one announces itself with a keydown.
 */
function initialKeyboard(): boolean {
  if (typeof matchMedia === 'undefined') return true;
  return matchMedia('(any-pointer: fine)').matches;
}

export const UI_SCALE_MIN = 0.85;
export const UI_SCALE_MAX = 1.4;
export const UI_SCALES = [0.9, 1, 1.15, 1.3] as const;

function initialUiScale(): number {
  if (typeof localStorage === 'undefined') return 1;
  try {
    const raw = Number(localStorage.getItem(pref('ui-scale')));
    if (Number.isFinite(raw) && raw > 0) {
      return Math.min(UI_SCALE_MAX, Math.max(UI_SCALE_MIN, raw));
    }
  } catch {
    /* Preference fallback. */
  }
  return 1;
}
function initialTheme(): Theme {
  if (typeof localStorage !== 'undefined') {
    const stored = localStorage.getItem(THEME_KEY);
    if (stored === 'light' || stored === 'dark') return stored;
  }
  if (typeof matchMedia !== 'undefined' && matchMedia('(prefers-color-scheme: light)').matches) {
    return 'light';
  }
  return 'dark';
}

function initialLang(): Lang {
  if (typeof localStorage !== 'undefined') {
    const stored = localStorage.getItem(LANG_KEY);
    if (stored === 'en' || stored === 'tr') return stored;
  }
  if (typeof navigator !== 'undefined') {
    const language = navigator.language || '';
    if (language.toLowerCase().startsWith('tr')) return 'tr';
  }
  return 'en';
}

applyTheme(initialTheme());
setActiveLang(initialLang());

export function applyTheme(theme: Theme): void {
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.theme = theme;
  }
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(THEME_KEY, theme);
  }
}

/** Marks the page for the stylesheet, which paints everything the board touches white. */
function applyBoard(white: boolean): boolean {
  if (typeof document !== 'undefined') {
    if (white) document.documentElement.dataset.board = 'white';
    else delete document.documentElement.dataset.board;
  }
  return white;
}

/** Two rows in the picker. */
const RECENT_COLORS_MAX = 12;
const SAVED_COLORS_MAX = 24;

function readColors(key: string, max: number): string[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((value): value is string => typeof value === 'string' && isSafeColor(value))
      .slice(0, max);
  } catch {
    return [];
  }
}

function readTextFont(): FontFamily {
  const saved = typeof localStorage === 'undefined' ? null : localStorage.getItem(pref('text-font'));
  return FONT_FAMILIES.find((family) => family === saved) ?? 'sans';
}

function readFlag(key: string, fallback: boolean): boolean {
  if (typeof localStorage === 'undefined') return fallback;
  try {
    const stored = localStorage.getItem(key);
    if (stored === '1') return true;
    if (stored === '0') return false;
  } catch {
    /* Preference fallback. */
  }
  return fallback;
}

function writeFlag(key: string, value: boolean): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(key, value ? '1' : '0');
  } catch {
    /* Preference persistence is best effort. */
  }
}

function writeStr(key: string, value: string): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(key, value);
  } catch {
    /* Preference persistence is best effort. */
  }
}

function initialRailMode(): RailMode {
  if (typeof localStorage === 'undefined') return 'floating';
  try {
    const stored = localStorage.getItem(pref('rail-mode'));
    if (stored === 'floating' || stored === 'top' || stored === 'bottom' || stored === 'docked') {
      return stored;
    }
    return 'floating';
  } catch {
    return 'floating';
  }
}

function readNumber(key: string, fallback: number, min: number, max: number): number {
  if (typeof localStorage === 'undefined') return fallback;
  try {
    const stored = localStorage.getItem(key);
    // A missing key must fall back to the default, not to `Number(null) === 0`,
    // which used to clamp every unset numeric preference down to its minimum.
    if (stored === null || stored.trim() === '') return fallback;
    const raw = Number(stored);
    if (Number.isFinite(raw)) return clamp(Math.round(raw), min, max);
  } catch {
    /* Preference fallback. */
  }
  return fallback;
}

function writeNumber(key: string, value: number): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(key, String(value));
  } catch {
    /* Preference persistence is best effort. */
  }
}

function initialExportScale(): number {
  const raw = Number(import.meta.env.VITE_EXPORT_SCALE);
  return Number.isFinite(raw) && raw >= 1 && raw <= 4 ? raw : 2;
}

function upsertMeta(metas: SceneMeta[], meta: SceneMeta): SceneMeta[] {
  const rest = metas.filter((m) => m.id !== meta.id);
  return [meta, ...rest].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
}

function uniqueName(existing: string[], base: string): string {
  const clean = sanitizeName(base) || 'Untitled board';
  if (!existing.includes(clean)) return clean;
  let i = 2;
  while (existing.includes(`${clean} ${i}`)) i++;
  return `${clean} ${i}`;
}

function remapInk(doc: SceneDoc, theme: Theme): SceneDoc {
  const other = theme === 'light' ? 'dark' : 'light';
  const map = new Map<string, string>([
    [INK[other].toLowerCase(), INK[theme]],
    [MUTED[other].toLowerCase(), MUTED[theme]],
  ]);
  let changed = false;
  const elements: Record<string, Element> = { ...doc.elements };
  for (const [id, el] of Object.entries(elements)) {
    const replacement = map.get(el.style.stroke.toLowerCase());
    if (replacement) {
      elements[id] = { ...el, style: { ...el.style, stroke: replacement } };
      changed = true;
    }
  }
  return changed ? { ...doc, elements } : doc;
}

/**
 * Applies the ink swap to every stored board, not just the open one. Element colours are
 * literal hex values, so a board drawn while the app was dark keeps near-white strokes
 * forever; opened later in the light theme it reads as washed out. Only the two theme
 * inks are rewritten, so a colour the user picked by hand is never touched.
 */
async function remapInkOnAllBoards(theme: Theme, skip: string | null): Promise<boolean> {
  let anyChanged = false;
  try {
    const metas = await listScenes();
    for (const meta of metas) {
      if (meta.id === skip) continue;
      const doc = await getScene(meta.id);
      if (!doc) continue;
      const next = remapInk(doc, theme);
      if (next === doc) continue;
      await saveScene(next, { backup: false });
      anyChanged = true;
    }
    if (anyChanged) {
      const metas2 = await listScenes();
      useStore.setState({ scenes: metas2 });
    }
  } catch {
    /* A theme switch must never fail because one board could not be rewritten. */
  }
  return anyChanged;
}

let bootStarted: Promise<void> | null = null;
let saveInFlight: Promise<boolean> | null = null;
let announcementNonce = 0;
let viewportTimer: number | null = null;

function scheduleViewportSave(): void {
  if (typeof window === 'undefined') return;
  if (viewportTimer !== null) window.clearTimeout(viewportTimer);
  viewportTimer = window.setTimeout(() => {
    viewportTimer = null;
    void useStore.getState().saveViewportQuietly();
  }, 900);
}

export const useStore = create<AppStore>()((set, get) => {
  let newSample: SceneDoc | null = null;
  let pasteCount = 0;
  let cancelNavigation: (() => void) | undefined;

  // Only explicit navigation commands glide. Input, loading a board and inserting
  // a template always take precedence, even halfway through the trip.
  function navigateTo(target: Viewport, behavior?: ScrollBehavior) {
    cancelNavigation?.();
    const start = get().doc?.appState.viewport;
    if (
      !start ||
      behavior !== 'smooth' ||
      get().reducedMotion ||
      typeof window === 'undefined' ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      get().setViewport(target);
      return;
    }
    const began = performance.now();
    let last = get().doc;
    const controller = new AbortController();
    let frame = 0;
    function stop() {
      window.cancelAnimationFrame(frame);
      controller.abort();
      cancelNavigation = undefined;
    }
    cancelNavigation = stop;
    for (const event of ['pointerdown', 'wheel', 'keydown'])
      window.addEventListener(event, stop, {
        capture: true,
        passive: true,
        signal: controller.signal,
      });
    const step = (now: number) => {
      if (get().doc !== last) {
        stop();
        return;
      }
      const t = clamp((now - began) / 350, 0, 1);
      const progress = 1 - (1 - t) ** 3;
      const mix = (a: number, b: number) => a + (b - a) * progress;
      get().setViewport({
        x: mix(start.x, target.x),
        y: mix(start.y, target.y),
        zoom: mix(start.zoom, target.zoom),
      });
      last = get().doc;
      if (t < 1) frame = window.requestAnimationFrame(step);
      else stop();
    };
    frame = window.requestAnimationFrame(step);
  }

  function fitBounds(
    bounds: ReturnType<typeof boundsOfElements>,
    maxZoom: number,
    behavior?: ScrollBehavior,
  ) {
    const { canvasSize } = get();
    const smallestSide = Math.min(canvasSize.w, canvasSize.h);
    const padding = Math.round(Math.min(96, Math.max(20, smallestSide * 0.07)));
    const mode = get().focusMode ? null : get().railMode;
    const left = mode === 'floating' ? (canvasSize.w < 610 ? 54 : 72) : 0;
    const top = mode === 'top' ? 72 : 0;
    const bottom = mode === 'bottom' ? 115 : 46;
    const fit = viewportForBounds(
      bounds,
      canvasSize.w - left,
      canvasSize.h - top - bottom,
      padding,
      maxZoom,
    );
    navigateTo({ ...fit, x: fit.x + left, y: fit.y + top }, behavior);
  }

  const shapesNow = (): SceneShapes | null => {
    const doc = get().doc;
    return doc ? { elements: doc.elements, order: doc.order } : null;
  };

  const pruneSelection = (ids: string[], elements: Record<string, Element>): string[] =>
    ids.filter((id) => elements[id] && !elements[id]?.hidden);

  const applyShapes = (shapes: SceneShapes, options: ApplyOptions = {}) => {
    const doc = get().doc;
    if (!doc) return;
    const now = Date.now();
    let history = get().history;
    let lastHistoryKey = get().lastHistoryKey;
    if (options.history) {
      const previous = { elements: doc.elements, order: doc.order };
      const canCoalesce =
        options.historyKey !== undefined &&
        lastHistoryKey !== null &&
        lastHistoryKey.key === options.historyKey &&
        now - lastHistoryKey.at < 700;
      if (!canCoalesce) {
        history = withSnapshot(
          history,
          options.rememberView ? { ...previous, viewport: doc.appState.viewport } : previous,
        );
      }
      lastHistoryKey = options.historyKey ? { key: options.historyKey, at: now } : null;
    }
    const selectTarget = options.select ?? get().selection;
    const nextDoc: SceneDoc = {
      ...doc,
      elements: shapes.elements,
      order: shapes.order,
      updatedAt: options.touch === false ? doc.updatedAt : new Date().toISOString(),
    };
    const editingId = get().editingId;
    set({
      doc: nextDoc,
      history,
      lastHistoryKey,
      revision: get().revision + 1,
      saveStatus: get().storageAvailable ? 'dirty' : 'unavailable',
      selection: pruneSelection(selectTarget, shapes.elements),
      editingId:
        editingId && shapes.elements[editingId] && !shapes.elements[editingId]?.hidden
          ? editingId
          : null,
    });
  };

  const commit = (shapes: SceneShapes, options: ApplyOptions = {}) => {
    applyShapes(shapes, { ...options, history: options.history !== false });
  };

  const withBindings = (shapes: SceneShapes): SceneShapes => {
    const doc = get().doc;
    if (!doc) return shapes;
    const temp: SceneDoc = { ...doc, elements: shapes.elements, order: shapes.order };
    const synced = syncBindings(temp);
    return { elements: synced, order: shapes.order };
  };

  const doFlush = async (): Promise<boolean> => {
    const { doc, revision, savedRevision, storageAvailable } = get();
    if (!doc) return true;
    if (revision <= savedRevision) return true;
    if (!storageAvailable) {
      set({ saveStatus: 'unavailable' });
      return false;
    }
    const snapshot = doc;
    const rev = revision;
    if (
      get().saveStatus === 'dirty' ||
      get().saveStatus === 'error' ||
      get().saveStatus === 'idle'
    ) {
      set({ saveStatus: 'saving' });
    }
    try {
      await saveScene(snapshot);
    } catch (error) {
      const storageError =
        error instanceof StorageError ? error : new StorageError('unknown', t('store.saveFailed'));
      set({ saveStatus: 'error', saveError: storageError.message });
      if (storageError.code === 'unavailable') {
        set({ storageAvailable: false });
      }
      return false;
    }
    const current = get();
    if (current.doc?.id === snapshot.id) {
      const meta = sceneMetaOf({ ...snapshot, updatedAt: new Date().toISOString() });
      set({
        savedRevision: rev,
        saveStatus: current.revision > rev ? 'dirty' : 'saved',
        lastSavedAt: new Date().toISOString(),
        saveError: null,
        scenes: upsertMeta(current.scenes, meta),
      });
    }
    return true;
  };

  const loadDoc = async (doc: SceneDoc) => {
    const themed = remapInk(doc, get().theme);
    set({
      doc: themed,
      selection: [],
      editingId: null,
      hoveredId: null,
      tool: 'select',
      multiSelect: false,
      history: emptyHistory(get().historyDepth),
      lastHistoryKey: null,
      revision: 0,
      savedRevision: 0,
      saveStatus: 'saved',
      lastSavedAt: doc.updatedAt,
      saveError: null,
    });
    try {
      await setMeta('lastSceneId', doc.id);
    } catch {
      /* Remembering the last board is best effort. */
    }
  };

  return {
    doc: null,
    scenes: [],
    loading: true,
    storageAvailable: true,
    saveStatus: 'idle',
    lastSavedAt: null,
    saveError: null,
    revision: 0,
    savedRevision: 0,
    history: emptyHistory(
      readNumber(pref('history-depth'), LIMITS.historyCap, LIMITS.historyMin, LIMITS.historyMax),
    ),
    lastHistoryKey: null,
    selection: [],
    hoveredId: null,
    editingId: null,
    tool: 'select',
    theme: initialTheme(),
    lang: initialLang(),
    hasKeyboard: initialKeyboard(),
    uiScale: initialUiScale(),
    textSize: readNumber(pref('text-size'), 20, 6, 200),
    textFont: readTextFont(),
    paletteOpen: false,
    paletteFind: false,
    multiSelect: false,
    setMultiSelect: (value) => set(value ? { multiSelect: true, tool: 'select' } : { multiSelect: false }),
    sidebar: null,
    inspectorOpen: true,
    reducedMotion: readFlag(pref('reduced-motion'), false),
    toggleMotion: () => {
      const reducedMotion = !get().reducedMotion;
      writeFlag(pref('reduced-motion'), reducedMotion);
      set({ reducedMotion });
    },
    reorderLayer: (id, target, above) => {
      const shapes = shapesNow();
      if (!shapes) return;
      const next = reorderLayer(shapes, id, target, above);
      if (next === shapes) return;
      commit(next);
      get().announce(t('layers.moved'));
    },
    revealLayers: () => {
      const shapes = shapesNow();
      if (!shapes) return;
      const elements = { ...shapes.elements };
      let changed = false;
      for (const el of Object.values(elements)) {
        if (el.hidden) {
          elements[el.id] = { ...el, hidden: false };
          changed = true;
        }
      }
      if (changed) commit({ ...shapes, elements });
    },
    focusMode: false,
    toggleFocus: () => set({ focusMode: !get().focusMode, sidebar: null }),
    penColor: null,
    penWidth: 2,
    penFill: false,
    penDash: 'solid',
    smartGuides: readFlag(pref('smart-guides'), true),
    setSmartGuides: (value) => {
      writeFlag(pref('smart-guides'), value);
      set({ smartGuides: value });
    },
    alignSelection: (mode) => {
      const shapes = shapesNow();
      if (!shapes) return;
      const next = alignElements(shapes, get().selection, mode);
      if (next !== shapes) commit(withBindings(next));
    },
    zoomToSelection: (behavior) => {
      const { doc, selection } = get();
      if (!doc || !selection.length) return;
      const bounds = boundsOfElements(
        selection.map((id) => doc.elements[id]).filter(Boolean) as Element[],
      );
      if (bounds) fitBounds(bounds, 2, behavior);
    },
    dialog: null,
    formulaAnchor: null,
    formulaEditingId: null,
    pendingImportFile: null,
    confirm: null,
    toasts: [],
    announcement: { text: '', nonce: 0 },
    canvasSize: { w: 0, h: 0 },
    clipboard: [],
    clipboardAt: 0,
    copiedStyle: null,
    exportScale: initialExportScale(),
    penOnly: readFlag(pref('pen-only'), false),
    palmRejection: readFlag(pref('palm-rejection'), true),
    penDetected: readFlag(pref('pen-detected'), false),
    snapOnHold: readFlag(pref('snap-on-hold'), true),
    snapOnRelease: readFlag(pref('snap-on-release'), true),
    fingerSelect: readFlag(pref('finger-select'), true),
    setFingerSelect: (value) => {
      writeFlag(pref('finger-select'), value);
      set({ fingerSelect: value });
    },
    drawOnce: readFlag(pref('draw-once'), true),
    setDrawOnce: (value) => {
      writeFlag(pref('draw-once'), value);
      set({ drawOnce: value });
    },
    whiteBoard: applyBoard(readFlag(pref('white-board'), false)),
    toggleWhiteBoard: () => {
      const whiteBoard = applyBoard(!get().whiteBoard);
      writeFlag(pref('white-board'), whiteBoard);
      set({ whiteBoard });
      get().announce(t(whiteBoard ? 'board.whiteOn' : 'board.whiteOff'));
    },
    recentColors: readColors(pref('recent-colors'), RECENT_COLORS_MAX),
    rememberColor: (color) => {
      const value = color.trim().toLowerCase();
      // The theme inks are always on offer as the automatic colour.
      const inks: string[] = [INK.dark, INK.light, 'transparent'];
      if (!isSafeColor(value) || inks.includes(value) || get().recentColors[0] === value) return;
      const recentColors = [value, ...get().recentColors.filter((c) => c !== value)].slice(
        0,
        RECENT_COLORS_MAX,
      );
      writeStr(pref('recent-colors'), JSON.stringify(recentColors));
      set({ recentColors });
    },
    savedColors: readColors(pref('saved-colors'), SAVED_COLORS_MAX),
    setSavedColors: (colors) => {
      const savedColors = colors.slice(0, SAVED_COLORS_MAX);
      writeStr(pref('saved-colors'), JSON.stringify(savedColors));
      set({ savedColors });
    },
    historyDepth: readNumber(
      pref('history-depth'),
      LIMITS.historyCap,
      LIMITS.historyMin,
      LIMITS.historyMax,
    ),
    inspectorWidth: readNumber(pref('inspector-width'), 300, 240, 560),
    railMode: initialRailMode(),
    pyramidFocusRow: null,
    syncHost: null,
    syncPeer: null,
    syncArrivals: [],
    syncLink: null,

    boot: async () => {
      if (bootStarted) return bootStarted;
      bootStarted = (async () => {
        const theme = initialTheme();
        applyTheme(theme);
        const lang = initialLang();
        setActiveLang(lang);
        set({ theme, lang });
        try {
          let metas = await listScenes();
          let doc: SceneDoc | null = null;
          const lastId = await getMeta<string>('lastSceneId');
          if (lastId) doc = await getScene(lastId);
          if (!doc && metas[0]) doc = await getScene(metas[0].id);
          if (!doc) {
            const bootstrapped = await getMeta<boolean>('bootstrapped');
            if (!bootstrapped) {
              const sample = createSampleScene(initialTheme(), initialLang());
              await saveScene(sample);
              await setMeta('bootstrapped', true);
              metas = await listScenes();
              doc = sample;
              newSample = sample;
            }
          }
          set({
            scenes: metas,
            loading: false,
            storageAvailable: true,
            saveStatus: doc ? 'saved' : 'idle',
            lastSavedAt: doc?.updatedAt ?? null,
          });
          if (doc) {
            await loadDoc(doc);
          } else {
            set({ doc: null });
          }
        } catch (error) {
          const message =
            error instanceof StorageError ? error.message : t('store.storageOpenedFailed');
          const sample = createSampleScene(initialTheme(), initialLang());
          newSample = sample;
          set({
            doc: sample,
            scenes: [sceneMetaOf(sample)],
            loading: false,
            storageAvailable: false,
            saveStatus: 'unavailable',
            saveError: message,
            savedRevision: 0,
            revision: 0,
          });
        }
      })();
      return bootStarted;
    },

    flushSave: async () => {
      if (saveInFlight) {
        const ok = await saveInFlight;
        if (ok && get().revision > get().savedRevision) return get().flushSave();
        return ok;
      }
      const task = doFlush();
      saveInFlight = task;
      try {
        return await task;
      } finally {
        if (saveInFlight === task) saveInFlight = null;
      }
    },

    saveNow: async () => {
      const ok = await get().flushSave();
      if (ok) {
        get().toast(t('store.saved'), 'success');
      } else {
        get().toast(get().saveError ?? t('store.saveFailed'), 'error');
      }
    },

    reopenStorage: async () => {
      try {
        const metas = await listScenes();
        const id = get().doc?.id;
        const stored = id ? await getScene(id) : null;
        set({ storageAvailable: true, scenes: metas });
        // Edits made while storage was away exist only in memory. Write them before
        // reporting the board as saved, and write a board that was never stored at all.
        const pending = get().revision > get().savedRevision;
        if (id && !stored && !pending) set({ revision: get().savedRevision + 1 });
        if (!(await get().flushSave())) {
          get().toast(get().saveError ?? t('store.saveFailed'), 'error');
          return;
        }
        if (get().revision <= get().savedRevision) {
          set({ saveStatus: get().doc ? 'saved' : 'idle', saveError: null });
        }
        get().toast(t('store.storageBack'), 'success');
      } catch (error) {
        const message =
          error instanceof StorageError ? error.message : t('store.storageStillUnavailable');
        set({ storageAvailable: false });
        get().toast(message, 'error');
      }
    },

    setCanvasSize: (w, h) => {
      const previous = get().canvasSize;
      set({ canvasSize: { w, h } });
      if (newSample && w > 0 && h > 0) {
        const fresh = get().doc === newSample;
        newSample = null;
        if (fresh) get().fitToContent();
      } else if (previous.w > 0 && previous.h > 0 && w > 0 && h > 0) {
        const vp = get().doc?.appState.viewport;
        if (vp)
          get().setViewport({
            ...vp,
            x: vp.x + (w - previous.w) / 2,
            y: vp.y + (h - previous.h) / 2,
          });
      }
    },

    setTheme: (theme) => {
      applyTheme(theme);
      const doc = get().doc;
      const remapped = doc ? remapInk(doc, theme) : doc;
      const changed = remapped !== doc;
      set({
        theme,
        doc: remapped,
        revision: changed ? get().revision + 1 : get().revision,
        saveStatus: changed && get().storageAvailable ? 'dirty' : get().saveStatus,
      });
      // Boards that are not open keep their baked colours; fix them in the background so
      // switching theme never leaves a washed-out board behind.
      void remapInkOnAllBoards(theme, doc?.id ?? null);
    },

    toggleTheme: () => {
      const next = get().theme === 'dark' ? 'light' : 'dark';
      get().setTheme(next);
    },

    setLang: (lang) => {
      setActiveLang(lang);
      if (typeof localStorage !== 'undefined') {
        try {
          localStorage.setItem(LANG_KEY, lang);
        } catch {
          /* Persisting the language preference is best effort. */
        }
      }
      set({ lang });
    },

    toggleLang: () => {
      get().setLang(get().lang === 'en' ? 'tr' : 'en');
    },

    setTool: (tool) => {
      set({ tool, selection: [], editingId: null, hoveredId: null, multiSelect: false });
    },

    setHovered: (id) => set({ hoveredId: id }),

    select: (ids, additive = false) => {
      const doc = get().doc;
      if (!doc) return;
      const valid = pruneSelection(ids, doc.elements);
      if (additive) {
        const merged = Array.from(new Set([...get().selection, ...valid]));
        set({ selection: merged });
      } else {
        set({ selection: valid });
      }
    },

    selectAll: () => {
      const doc = get().doc;
      if (!doc) return;
      const selection = pruneSelection(doc.order, doc.elements);
      set({ selection });
      get().announce(t('store.selectionCount', { count: selection.length.toLocaleString() }));
    },

    clearSelection: () => set({ selection: [], editingId: null }),

    toggleSelected: (id) => {
      if (get().doc?.elements[id]?.hidden) return;
      const current = get().selection;
      set({
        selection: current.includes(id) ? current.filter((x) => x !== id) : [...current, id],
      });
    },

    setEditing: (id) => {
      if (id) {
        const el = get().doc?.elements[id];
        if (!el || el.hidden || el.locked || el.type === 'freehand' || el.type === 'image') return;
        if (el.type === 'pyramid') {
          set({ inspectorOpen: true, pyramidFocusRow: 0 });
          return;
        }
        if (el.type === 'formula') {
          get().openFormulaDialog({ x: el.x, y: el.y }, el.id);
          return;
        }
      }
      set({ editingId: id });
    },

    focusPyramidRow: (row) => set({ pyramidFocusRow: row }),

    beginHistory: () => {
      const shapes = shapesNow();
      if (!shapes) return;
      set({ history: withSnapshot(get().history, shapes), lastHistoryKey: null });
    },

    applyShapes,

    addElementsCommit: (els, options) => {
      if (els.length === 0) return;
      const shapes = shapesNow();
      if (!shapes) return;
      const added = addElements(shapes, els);
      if (added.order.length === shapes.order.length && added.elements === shapes.elements) return;
      const bound = withBindings(added);
      commit(bound, {
        rememberView: options?.rememberView,
        select: options?.select
          ? els.map((el) => el.id).filter((id) => bound.elements[id])
          : undefined,
      });
      if (shapes.order.length < LIMITS.warnElements && bound.order.length >= LIMITS.warnElements) {
        get().toast(
          t('store.largeBoard', { count: bound.order.length.toLocaleString() }),
          'warning',
        );
      }
      const diff = bound.order.length - shapes.order.length;
      get().announce(
        diff > 1
          ? t('store.addedMany', { count: diff })
          : t('store.addedOne', { type: t(`type.${els[0]?.type ?? 'element'}` as MessageKey) }),
      );
    },

    updateElement: (id, updater) => {
      const shapes = shapesNow();
      if (!shapes) return;
      const next = patchElement(shapes, id, updater);
      if (next === shapes) return;
      commit(next);
    },

    updateSelectedStyle: (patch) => {
      const shapes = shapesNow();
      const selection = get().selection;
      if (!shapes || selection.length === 0) return;
      const next = patchElements(shapes, selection, patch);
      if (next === shapes) return;
      applyShapes(next, { history: true, historyKey: 'style' });
    },

    updateSelectedFontSize: (size) => {
      const shapes = shapesNow();
      const selection = get().selection;
      if (!shapes || selection.length === 0) return;
      const fontSize = clamp(Math.round(size), 6, 200);
      let changed = false;
      let next = shapes;
      for (const id of selection) {
        const el = next.elements[id];
        if (!el) continue;
        if (el.type === 'text') {
          // The box has to follow the glyphs, otherwise the selection frame no longer
          // matches the ink after a size change.
          next = replaceElement(next, refitText({ ...el, fontSize }));
          changed = true;
        } else if (isShape(el)) {
          if (el.label) {
            next = replaceElement(next, { ...el, label: { ...el.label, fontSize } });
            changed = true;
          }
        } else if (el.type === 'arrow' || el.type === 'line') {
          if (el.label) {
            next = replaceElement(next, { ...el, label: { ...el.label, fontSize } });
            changed = true;
          }
        }
      }
      if (changed) applyShapes(next, { history: true, historyKey: 'font' });
    },

    updateSelectedFontFamily: (family) => {
      // The next text continues in the same hand.
      writeStr(pref('text-font'), family);
      set({ textFont: family });
      const shapes = shapesNow();
      const selection = get().selection;
      if (!shapes || selection.length === 0) return;
      let changed = false;
      let next = shapes;
      for (const id of selection) {
        const el = next.elements[id];
        if (!el) continue;
        if (el.type === 'text') {
          if (el.fontFamily === family) continue;
          next = replaceElement(next, refitText({ ...el, fontFamily: family }));
          changed = true;
        } else if (isShape(el)) {
          if (!el.label || (el.label.fontFamily ?? 'sans') === family) continue;
          next = replaceElement(next, { ...el, label: { ...el.label, fontFamily: family } });
          changed = true;
        } else if (isLinear(el)) {
          if (!el.label || (el.label.fontFamily ?? 'sans') === family) continue;
          next = replaceElement(next, { ...el, label: { ...el.label, fontFamily: family } });
          changed = true;
        }
      }
      if (changed) applyShapes(next, { history: true, historyKey: 'fontFamily' });
    },

    updateSelectedAlign: (align) => {
      const shapes = shapesNow();
      const selection = get().selection;
      if (!shapes || selection.length === 0) return;
      let changed = false;
      let next = shapes;
      for (const id of selection) {
        const el = next.elements[id];
        if (!el) continue;
        if (el.type === 'text') {
          next = replaceElement(next, { ...el, align });
          changed = true;
        } else if (isShape(el)) {
          if (el.label) {
            next = replaceElement(next, { ...el, label: { ...el.label, align } });
            changed = true;
          }
        }
      }
      if (changed) applyShapes(next, { history: true, historyKey: 'align' });
    },

    updateSelectedArrowhead: (head) => {
      const shapes = shapesNow();
      const selection = get().selection;
      if (!shapes || selection.length === 0) return;
      let changed = false;
      let next = shapes;
      for (const id of selection) {
        const el = next.elements[id];
        if (el && (el.type === 'arrow' || el.type === 'line')) {
          next = replaceElement(next, { ...el, arrowhead: el.type === 'line' ? 'none' : head });
          changed = true;
        }
      }
      if (changed) applyShapes(next, { history: true, historyKey: 'arrowhead' });
    },

    setSelectionAngle: (degrees) => {
      const shapes = shapesNow();
      const selection = get().selection;
      if (!shapes || selection.length === 0) return;
      const radians = (degrees * Math.PI) / 180;
      const target = normalizeAngle(radians);
      const single = selection.length === 1 ? shapes.elements[selection[0]!] : null;
      let next: SceneShapes;
      if (single) {
        if (single.locked) return;
        next = replaceElement(shapes, { ...single, angle: target });
      } else {
        const center = selectionCenter(shapes, selection);
        if (!center) return;
        next = rotateElements(shapes, selection, center, target - rotationOf(shapes, selection));
      }
      const doc = get().doc;
      if (!doc) return;
      const synced = syncBindings({ ...doc, elements: next.elements, order: next.order });
      applyShapes({ elements: synced, order: next.order }, { history: true, historyKey: 'rotate' });
    },

    updateLabel: (id, text) => {
      const shapes = shapesNow();
      if (!shapes) return;
      const next = updateShapeLabel(shapes, id, text);
      applyShapes(next, { history: true, historyKey: `label:${id}`, touch: true });
    },

    setSelectedElbow: (elbow) => {
      const shapes = shapesNow();
      if (!shapes) return;
      let next = shapes;
      for (const id of get().selection) {
        const el = next.elements[id];
        if (!el || !isLinear(el) || Boolean(el.elbow) === elbow) continue;
        if (elbow) {
          next = replaceElement(next, { ...el, elbow: Math.abs(el.h) >= Math.abs(el.w) ? 'v' : 'h' });
        } else {
          const straight = { ...el };
          delete straight.elbow;
          next = replaceElement(next, straight);
        }
      }
      if (next !== shapes) commit(withBindings(next));
    },

    addBranch: () => {
      const shapes = shapesNow();
      const [id] = get().selection;
      if (!shapes || !id || get().selection.length !== 1) return;
      const grown = growBranch(shapes, id);
      if (!grown) return;
      get().addElementsCommit([grown.link, grown.child]);
      if (!get().doc?.elements[grown.child.id]) return;
      get().select([grown.child.id]);
      // A wide tree grows past the edge of the screen; the new box must not open out of sight.
      const vp = get().doc!.appState.viewport;
      const { w, h } = get().canvasSize;
      const box = grown.child;
      const near = (from: number, size: number, start: number, end: number) =>
        from < start ? start - from : from + size > end ? Math.max(start - from, end - from - size) : 0;
      const dx = near(vp.x + box.x * vp.zoom, box.w * vp.zoom, 100, w - 40);
      const dy = near(vp.y + box.y * vp.zoom, box.h * vp.zoom, 40, h - 110);
      if (w && h && (dx || dy)) get().setViewport({ ...vp, x: vp.x + dx, y: vp.y + dy });
      get().setEditing(grown.child.id);
      get().announce(t('branch.added'));
    },

    updatePyramidRows: (id, rows) => {
      const shapes = shapesNow();
      const el = shapes?.elements[id];
      if (!shapes || !el || el.type !== 'pyramid') return;
      const next = rows.slice(0, 8).map((row) => row.slice(0, 80));
      if (next.length < 2) return;
      commit(replaceElement(shapes, { ...el, rows: next }));
    },

    deleteSelection: () => {
      const shapes = shapesNow();
      const selection = get().selection;
      if (!shapes || selection.length === 0) return;
      const removable = selection.filter((id) => !shapes.elements[id]?.locked);
      if (!removable.length) {
        get().announce(t('store.locked'));
        return;
      }
      const next = withBindings(deleteElements(shapes, removable));
      commit(next, { select: [] });
      get().announce(t('store.deleted', { count: removable.length }));
      set({ editingId: null });
    },

    duplicateSelection: () => {
      const shapes = shapesNow();
      const selection = get().selection;
      if (!shapes || selection.length === 0) return;
      const { shapes: duped, newIds } = duplicateElements(shapes, selection);
      if (newIds.length === 0) {
        get().toast(
          t('store.elementLimit', { max: LIMITS.maxElements.toLocaleString() }),
          'warning',
        );
        return;
      }
      commit(duped, { select: newIds });
      get().announce(t('store.duplicated', { count: newIds.length }));
    },

    copySelection: () => {
      const shapes = shapesNow();
      const selection = get().selection;
      if (!shapes || selection.length === 0) return;
      const idSet = new Set(selection);
      const copies: Element[] = [];
      for (const id of selection) {
        const el = shapes.elements[id];
        if (!el) continue;
        const copy = structuredClone(el);
        if (copy.type === 'arrow' || copy.type === 'line') {
          if (copy.startBinding && !idSet.has(copy.startBinding.elementId))
            copy.startBinding = undefined;
          if (copy.endBinding && !idSet.has(copy.endBinding.elementId)) copy.endBinding = undefined;
        }
        copies.push(copy);
      }
      pasteCount = 0;
      set({ clipboard: copies, clipboardAt: Date.now() });
      get().announce(t('store.copied', { count: copies.length }));
    },

    cutSelection: () => {
      const shapes = shapesNow();
      if (!shapes || get().selection.length === 0) return;
      // Locked elements stay on the board, so they must not reach the clipboard either.
      const removable = get().selection.filter((id) => !shapes.elements[id]?.locked);
      if (removable.length === 0) {
        get().announce(t('store.locked'));
        return;
      }
      set({ selection: removable });
      get().copySelection();
      get().deleteSelection();
    },

    copyStyle: () => {
      const shapes = shapesNow();
      const source = shapes && primaryElement(shapes, get().selection);
      if (!source) return;
      if (source.type === 'image') {
        get().toast(t('store.styleNone'), 'info');
        return;
      }
      set({ copiedStyle: { ...source.style } });
      get().toast(t('store.styleCopied'), 'info');
    },

    pasteStyle: () => {
      const shapes = shapesNow();
      const style = get().copiedStyle;
      const selection = get().selection;
      if (!shapes || !style || selection.length === 0) return;
      const next = patchElements(shapes, selection, (el) => ({
        ...el,
        // A picture has no line or fill of its own; only its opacity can follow.
        style: el.type === 'image' ? { ...el.style, opacity: style.opacity } : { ...style },
      }));
      if (next === shapes) return;
      commit(next);
      get().announce(t('store.stylePasted', { count: selection.length }));
    },

    groupSelection: () => {
      const shapes = shapesNow();
      if (!shapes) return;
      const next = groupElements(shapes, get().selection);
      if (next === shapes) return;
      commit(next);
      get().announce(t('store.grouped', { count: get().selection.length }));
    },

    ungroupSelection: () => {
      const shapes = shapesNow();
      if (!shapes) return;
      const next = ungroupElements(shapes, get().selection);
      if (next === shapes) return;
      commit(next);
      get().announce(t('store.ungrouped'));
    },

    paste: () => {
      const shapes = shapesNow();
      const clipboard = get().clipboard;
      if (!shapes || clipboard.length === 0) return;
      const sub: SceneShapes = {
        elements: Object.fromEntries(clipboard.map((el) => [el.id, el])),
        order: clipboard.map((el) => el.id),
      };
      // Repeated pastes step away from each other instead of stacking invisibly.
      pasteCount += 1;
      const { shapes: duped, newIds } = duplicateElements(sub, sub.order, 24 * pasteCount);
      if (newIds.length === 0) return;
      let copies = newIds.map((id) => duped.elements[id]!).filter(Boolean);
      const box = boundsOfElements(copies);
      const { canvasSize } = get();
      const vp = get().doc!.appState.viewport;
      if (box && canvasSize.w > 0 && canvasSize.h > 0) {
        const view = {
          x: -vp.x / vp.zoom,
          y: -vp.y / vp.zoom,
          w: canvasSize.w / vp.zoom,
          h: canvasSize.h / vp.zoom,
        };
        // Copied elsewhere on the board, or on another one: bring the copy into view.
        if (!intersects(box, view)) {
          const dx = view.x + view.w / 2 - (box.x + box.w / 2);
          const dy = view.y + view.h / 2 - (box.y + box.h / 2);
          copies = copies.map((el) => ({ ...el, x: el.x + dx, y: el.y + dy }));
        }
      }
      const merged = addElements(shapes, copies);
      const bound = withBindings(merged);
      commit(bound, { select: newIds });
      get().announce(t('store.pasted', { count: newIds.length }));
    },

    copySelectionImage: async (options) => {
      const doc = get().doc;
      const selection = get().selection;
      if (!doc || selection.length === 0) return false;
      const subset = selectionDoc(doc, selection);
      if (!subset) return false;
      try {
        const result = await copySceneToClipboard(subset, {
          background: options?.background ?? null,
          scale: get().exportScale,
        });
        if (result === 'copied') {
          if (!options?.silent) get().toast(t('store.selectionCopied'), 'success');
          return true;
        }
        if (!options?.silent) get().toast(t('export.clipboardBlocked'), 'warning');
        return false;
      } catch {
        get().toast(t('export.copyFailed'), 'error');
        return false;
      }
    },

    exportSelection: async (format) => {
      const doc = get().doc;
      const selection = get().selection;
      if (!doc || selection.length === 0) return false;
      const subset = selectionDoc(doc, selection);
      if (!subset) return false;
      // A file lands in Illustrator, Inkscape or a slide, all of which default to a white
      // artboard — the dark-theme near-white ink would read as washed out there.
      const rendered = inkForDocument(subset);
      try {
        if (format === 'svg') {
          const svg = sceneToSvg(rendered, { background: null, title: doc.name });
          await downloadBlob(
            new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }),
            selectionFileName(doc, 'svg'),
          );
        } else {
          const blob = await sceneToPngBlob(rendered, {
            background: null,
            scale: get().exportScale,
          });
          await downloadBlob(blob, selectionFileName(doc, 'png'));
        }
        get().toast(t('store.selectionExported', { format: format.toUpperCase() }), 'success');
        return true;
      } catch {
        get().toast(t('export.failed'), 'error');
        return false;
      }
    },

    transferSelectionToBoard: async (boardId) => {
      const doc = get().doc;
      const selection = get().selection;
      if (!doc || selection.length === 0) return false;
      if (boardId === doc.id) return false;
      const ok = await get().flushSave();
      if (!ok) {
        get().toast(get().saveError ?? t('store.saveBeforeSwitch'), 'error');
        return false;
      }
      try {
        const target = await getScene(boardId);
        if (!target) {
          get().toast(t('store.boardMissing'), 'error');
          return false;
        }
        const source: SceneShapes = { elements: doc.elements, order: doc.order };
        const picked = selection.filter((id) => Boolean(source.elements[id]));
        if (picked.length === 0) return false;
        const { shapes: copied, newIds } = duplicateElements(
          {
            elements: Object.fromEntries(picked.map((id) => [id, source.elements[id]!])),
            order: picked,
          },
          picked,
          0,
        );

        // Centre the block on the target board's existing content so it lands in view.
        // Elements keep their ids unless the target already has them, as it does when the
        // same selection is sent twice; reusing the ids then would list elements twice.
        const sent = picked.some((id) => target.elements[id]) ? newIds : picked;
        const arrived = new Set(sent);
        const incoming = sent.flatMap((id): Element[] => {
          const el = copied.elements[id];
          if (!el) return [];
          if (el.type !== 'arrow' && el.type !== 'line') return [el];
          // A connector whose other shape stayed behind must not carry a dangling binding:
          // sync rejects a board that points at an element it does not have.
          const { startBinding, endBinding } = el;
          return [
            {
              ...el,
              startBinding:
                startBinding && arrived.has(startBinding.elementId) ? startBinding : undefined,
              endBinding: endBinding && arrived.has(endBinding.elementId) ? endBinding : undefined,
            },
          ];
        });
        let dx = 0;
        let dy = 0;
        if (target.order.length > 0 && incoming.length > 0) {
          const targetElements = target.order
            .map((id) => target.elements[id])
            .filter((el): el is Element => Boolean(el));
          const targetBounds = boundsOfElements(targetElements);
          const incomingBounds = boundsOfElements(incoming);
          if (targetBounds && incomingBounds) {
            dx = targetBounds.x + targetBounds.w / 2 - (incomingBounds.x + incomingBounds.w / 2);
            dy = targetBounds.y + targetBounds.h / 2 - (incomingBounds.y + incomingBounds.h / 2);
          }
        }

        const nextElements: Record<string, Element> = { ...target.elements };
        const nextOrder = [...target.order];
        for (const el of incoming) {
          const placed = { ...el, x: el.x + dx, y: el.y + dy };
          nextElements[placed.id] = placed;
          nextOrder.push(placed.id);
        }
        const nextTarget: SceneDoc = {
          ...target,
          elements: nextElements,
          order: nextOrder,
          updatedAt: new Date().toISOString(),
        };
        await saveScene(nextTarget, { backup: false });
        const metas = await listScenes();
        set({ scenes: metas });
        get().toast(
          t('store.transferred', { count: incoming.length, board: target.name }),
          'success',
        );
        return true;
      } catch (error) {
        const message = error instanceof StorageError ? error.message : t('store.openFailed');
        get().toast(message, 'error');
        return false;
      }
    },

    nudge: (dx, dy) => {
      const shapes = shapesNow();
      const selection = get().selection;
      if (!shapes || selection.length === 0) return;
      const next = withBindings(moveElements(shapes, selection, dx, dy));
      applyShapes(next, { history: true, historyKey: 'nudge' });
    },

    arrangeSelection: (kind) => {
      const shapes = shapesNow();
      const selection = get().selection;
      if (!shapes || selection.length === 0) return;
      const map = {
        front: bringToFront,
        back: sendToBack,
        forward: bringForward,
        backward: sendBackward,
      };
      const next = map[kind](shapes, selection);
      commit(next);
      get().announce(t('store.moved', { where: t(`store.where.${kind}` as MessageKey) }));
    },

    toggleLockSelected: () => {
      const shapes = shapesNow();
      const selection = get().selection;
      if (!shapes || selection.length === 0) return;
      const primary = primaryElement(shapes, selection);
      if (!primary) return;
      const lock = !primary.locked;
      let next = shapes;
      for (const id of selection)
        if (next.elements[id]?.locked !== lock) next = toggleLock(next, id);
      commit(next);
      get().announce(lock ? t('store.locked') : t('store.unlocked'));
    },

    toggleLock: (id) => {
      const shapes = shapesNow();
      if (!shapes || !shapes.elements[id]) return;
      commit(toggleLock(shapes, id));
      get().announce(t(shapes.elements[id].locked ? 'store.unlocked' : 'store.locked'));
    },

    undo: () => {
      const shapes = shapesNow();
      if (!shapes) return;
      const result = undoHistory(get().history, shapes, get().doc?.appState.viewport);
      if (!result) {
        get().announce(t('store.nothingUndo'));
        return;
      }
      const doc = get().doc!;
      set({
        doc: {
          ...doc,
          appState: result.shapes.viewport
            ? { ...doc.appState, viewport: result.shapes.viewport }
            : doc.appState,
          elements: result.shapes.elements,
          order: result.shapes.order,
          updatedAt: new Date().toISOString(),
        },
        history: result.history,
        lastHistoryKey: null,
        revision: get().revision + 1,
        saveStatus: get().storageAvailable ? 'dirty' : 'unavailable',
        selection: pruneSelection(get().selection, result.shapes.elements),
        editingId: null,
      });
      get().announce(t('store.undone'));
    },

    redo: () => {
      const shapes = shapesNow();
      if (!shapes) return;
      const result = redoHistory(get().history, shapes, get().doc?.appState.viewport);
      if (!result) {
        get().announce(t('store.nothingRedo'));
        return;
      }
      const doc = get().doc!;
      set({
        doc: {
          ...doc,
          appState: result.shapes.viewport
            ? { ...doc.appState, viewport: result.shapes.viewport }
            : doc.appState,
          elements: result.shapes.elements,
          order: result.shapes.order,
          updatedAt: new Date().toISOString(),
        },
        history: result.history,
        lastHistoryKey: null,
        revision: get().revision + 1,
        saveStatus: get().storageAvailable ? 'dirty' : 'unavailable',
        selection: pruneSelection(get().selection, result.shapes.elements),
        editingId: null,
      });
      get().announce(t('store.redone'));
    },

    setViewport: (viewport) => {
      const doc = get().doc;
      if (!doc) return;
      const next: Viewport = {
        x: viewport.x,
        y: viewport.y,
        zoom: clamp(viewport.zoom, LIMITS.minZoom, LIMITS.maxZoom),
      };
      if (
        Math.abs(next.x - doc.appState.viewport.x) < 0.01 &&
        Math.abs(next.y - doc.appState.viewport.y) < 0.01 &&
        Math.abs(next.zoom - doc.appState.viewport.zoom) < 0.0001
      ) {
        return;
      }
      set({
        doc: { ...doc, appState: { ...doc.appState, viewport: next } },
      });
      scheduleViewportSave();
    },

    saveViewportQuietly: async () => {
      const { doc, revision, savedRevision, storageAvailable } = get();
      if (!doc || !storageAvailable || revision > savedRevision) return;
      try {
        await saveScene(doc, { backup: false });
      } catch {
        /* Viewport persistence is best effort; content saves surface their own errors. */
      }
    },

    panBy: (dx, dy) => {
      const doc = get().doc;
      if (!doc) return;
      const vp = doc.appState.viewport;
      get().setViewport({ ...vp, x: vp.x + dx, y: vp.y + dy });
    },

    zoomAt: (factor, sx, sy) => {
      const doc = get().doc;
      if (!doc) return;
      const vp = doc.appState.viewport;
      get().setViewport(zoomAtPoint(vp, sx, sy, vp.zoom * factor));
    },

    zoomIn: () => {
      const { canvasSize } = get();
      get().zoomAt(1.2, canvasSize.w / 2, canvasSize.h / 2);
    },

    zoomOut: () => {
      const { canvasSize } = get();
      get().zoomAt(1 / 1.2, canvasSize.w / 2, canvasSize.h / 2);
    },

    fitToContent: (behavior) => {
      const doc = get().doc;
      const { canvasSize } = get();
      if (!doc || canvasSize.w === 0) return;
      const els = doc.order
        .map((id) => doc.elements[id])
        .filter((el) => el && !el.hidden) as Element[];
      const bounds = boundsOfElements(els);
      fitBounds(bounds, 1.5, behavior);
    },

    actualSize: () => {
      const doc = get().doc;
      const { canvasSize } = get();
      if (!doc) return;
      const vp = doc.appState.viewport;
      const wx = (canvasSize.w / 2 - vp.x) / vp.zoom;
      const wy = (canvasSize.h / 2 - vp.y) / vp.zoom;
      get().setViewport({ x: canvasSize.w / 2 - wx, y: canvasSize.h / 2 - wy, zoom: 1 });
    },

    toggleGrid: () => {
      const doc = get().doc;
      if (!doc) return;
      set({
        doc: { ...doc, appState: { ...doc.appState, grid: !doc.appState.grid } },
        revision: get().revision + 1,
        saveStatus: get().storageAvailable ? 'dirty' : 'unavailable',
      });
    },

    setInspectorWidth: (width) => {
      const capped = clamp(Math.round(width), 240, 560);
      writeNumber(pref('inspector-width'), capped);
      set({ inspectorWidth: capped });
    },

    setRailMode: (mode) => {
      writeStr(pref('rail-mode'), mode);
      set({ railMode: mode });
    },

    setPenOnly: (value) => {
      writeFlag(pref('pen-only'), value);
      set({ penOnly: value });
    },

    setPalmRejection: (value) => {
      writeFlag(pref('palm-rejection'), value);
      set({ palmRejection: value });
    },

    notePenDetected: () => {
      if (get().penDetected) return;
      writeFlag(pref('pen-detected'), true);
      set({ penDetected: true });
    },

    setSnapOnHold: (value) => {
      writeFlag(pref('snap-on-hold'), value);
      set({ snapOnHold: value });
    },

    setSnapOnRelease: (value) => {
      writeFlag(pref('snap-on-release'), value);
      set({ snapOnRelease: value });
    },

    setHistoryDepth: (depth) => {
      const capped = clamp(Math.round(depth), LIMITS.historyMin, LIMITS.historyMax);
      writeNumber(pref('history-depth'), capped);
      const history = get().history;
      const past =
        history.past.length > capped
          ? history.past.slice(history.past.length - capped)
          : history.past;
      const future = history.future.slice(0, capped);
      set({
        historyDepth: capped,
        history: { past, future, cap: capped },
      });
    },

    startSyncHost: async (trustedNetwork) => {
      if (!isDesktopShell()) {
        get().toast(t('sync.needsApp'), 'warning');
        return;
      }
      try {
        await get().flushSave();
        const bundle = await buildSyncBundle();
        const info = await hostSyncStart(JSON.stringify(bundle), boardList(await listScenes()), trustedNetwork);
        set({ syncHost: info, syncPeer: null, syncArrivals: [] });
      } catch {
        get().toast(t('sync.error.generic'), 'error');
      }
    },

    stopSyncHost: async () => {
      try {
        // The peer was already told that its last push arrived, so it must not be dropped.
        await get().absorbSync();
      } catch {
        /* Whatever went wrong, the code must stop working. */
      }
      try {
        await hostSyncStop();
      } catch {
        /* Stopping is best effort. */
      }
      set({ syncHost: null, syncPeer: null });
      get().toast(t('sync.stoppedToast'), 'info');
    },

    absorbSync: async () => {
      const news = await hostSyncPoll();
      if (news.peer !== get().syncPeer) set({ syncPeer: news.peer });
      if (news.incoming.length === 0 && news.appends.length === 0) return false;

      const arrived = (text: string, boardId?: string) => {
        const entry = { id: createId('arrival'), at: new Date().toISOString(), text, boardId };
        set({ syncArrivals: [entry, ...get().syncArrivals].slice(0, 20) });
        get().toast(text, 'success');
      };
      // Edits of the open board may only be in memory yet. Store them first, or the next
      // autosave would overwrite what just arrived.
      await get().flushSave();

      for (const raw of news.incoming) {
        try {
          const bundle: unknown = JSON.parse(raw);
          const stats = await mergeSyncBundle(bundle);
          await get().refreshAfterSync();
          const [only] = stats.boards;
          if (only && stats.boards.length === 1 && stats.removed === 0) {
            arrived(t('sync.boardArrived', { board: only.name }), only.id);
          } else {
            const changes = describeChanges(stats, t);
            arrived(changes ? t('sync.received', { changes }) : t('sync.nothingNew'));
          }
          if (stats.rejected > 0)
            get().toast(t('sync.rejected', { count: stats.rejected }), 'warning');
        } catch {
          get().toast(t('sync.error.invalid-bundle'), 'error');
        }
      }

      for (const raw of news.appends) {
        let payload: unknown = null;
        try {
          payload = JSON.parse(raw);
        } catch {
          /* Reported below together with other unusable content. */
        }
        const open = get().doc;
        let result: { applied: number; boardId: string; boardName: string } | null = null;
        if (open && isAppendPayload(payload) && payload.targetBoardId === open.id) {
          // On the open board it is an ordinary, undoable addition.
          const placed = placeAppend(payload, open);
          if (placed.length > 0) {
            // Drawn under another theme, its ink may not show on this board.
            const inked = remapInk(
              { ...open, elements: Object.fromEntries(placed.map((el) => [el.id, el])) },
              get().theme,
            ).elements;
            get().addElementsCommit(
              placed.map((el) => inked[el.id]!),
              { select: get().tool === 'select' },
            );
            const applied = (get().doc?.order.length ?? 0) - open.order.length;
            if (applied > 0) result = { applied, boardId: open.id, boardName: open.name };
          }
        } else {
          result = await applyAppendPayload(payload);
          if (result) await get().refreshAfterSync();
        }
        if (result && isAppendPayload(payload)) {
          arrived(
            t('sync.appendArrived', {
              from: payload.fromBoard,
              board: result.boardName,
              count: result.applied,
            }),
            result.boardId,
          );
        } else {
          get().toast(t('sync.error.invalid-bundle'), 'error');
        }
      }
      return true;
    },

    refreshAfterSync: async () => {
      if (!get().storageAvailable) return;
      const metas = await listScenes();
      set({ scenes: metas });
      const current = get().doc;
      if (!current) return;
      const meta = metas.find((entry) => entry.id === current.id);
      if (!meta) {
        const next = metas[0];
        if (next) {
          const doc = await getScene(next.id);
          if (doc) await loadDoc(doc);
        } else {
          set({ doc: null, selection: [], revision: 0, savedRevision: 0 });
        }
        return;
      }
      if (meta.updatedAt === current.updatedAt) return;
      if (get().revision > get().savedRevision) return;
      const doc = await getScene(current.id);
      if (doc) await loadDoc(doc);
    },

    toggleSnap: () => {
      const doc = get().doc;
      if (!doc) return;
      set({
        doc: { ...doc, appState: { ...doc.appState, snap: !doc.appState.snap } },
        revision: get().revision + 1,
        saveStatus: get().storageAvailable ? 'dirty' : 'unavailable',
      });
    },

    createBoard: async (name) => {
      const ok = await get().flushSave();
      if (!ok) {
        get().toast(get().saveError ?? t('store.saveBeforeCreate'), 'error');
        return;
      }
      const proposed = uniqueName(
        get().scenes.map((s) => s.name),
        name ?? 'Untitled board',
      );
      const doc = createScene(proposed);
      try {
        await saveScene(doc);
        const metas = await listScenes();
        set({ scenes: metas, sidebar: null });
        await loadDoc(doc);
        // The title says it as well; a message on top of the empty board was one too many.
        get().announce(t('store.boardCreated', { name: doc.name }));
      } catch (error) {
        const message = error instanceof StorageError ? error.message : t('store.createFailed');
        if (!get().storageAvailable) {
          set({
            doc,
            scenes: upsertMeta(get().scenes, sceneMetaOf(doc)),
            revision: 0,
            savedRevision: 0,
          });
          get().toast(t('store.createdMemory'), 'warning');
        } else {
          get().toast(message, 'error');
        }
      }
    },

    switchBoard: async (id) => {
      if (get().doc?.id === id) {
        set({ sidebar: null });
        return true;
      }
      if (!get().storageAvailable) {
        get().toast(t('store.switchUnavailable'), 'error');
        return false;
      }
      const ok = await get().flushSave();
      if (!ok) {
        get().toast(get().saveError ?? t('store.saveBeforeSwitch'), 'error');
        return false;
      }
      set({ loading: true, sidebar: null });
      try {
        const doc = await getScene(id);
        if (!doc) {
          set({ loading: false });
          get().toast(t('store.boardMissing'), 'error');
          return false;
        }
        await loadDoc(doc);
        set({ loading: false });
        return true;
      } catch (error) {
        const message = error instanceof StorageError ? error.message : t('store.openFailed');
        set({ loading: false });
        get().toast(message, 'error');
        return false;
      }
    },

    renameBoard: async (id, name) => {
      const error = validateName(name);
      if (error) return error;
      const cleaned = sanitizeName(name);
      const current = get().doc;
      if (current && current.id === id) {
        set({
          doc: { ...current, name: cleaned, updatedAt: new Date().toISOString() },
          revision: get().revision + 1,
          saveStatus: get().storageAvailable ? 'dirty' : 'unavailable',
          scenes: upsertMeta(
            get().scenes,
            sceneMetaOf({ ...current, name: cleaned, updatedAt: new Date().toISOString() }),
          ),
        });
      } else {
        try {
          const doc = await getScene(id);
          if (!doc) return 'That board no longer exists.';
          const updated = { ...doc, name: cleaned, updatedAt: new Date().toISOString() };
          await saveScene(updated);
          set({ scenes: await listScenes() });
        } catch {
          return t('store.renameFailed');
        }
      }
      get().announce(t('store.renamed', { name: cleaned }));
      return null;
    },

    duplicateBoard: async (id) => {
      if (!get().storageAvailable) {
        get().toast(t('store.storageUnavailable'), 'error');
        return;
      }
      // The copy is read from storage and replaces the open board, so anything autosave
      // has not written yet would be missing from the copy and lost from the original.
      if (!(await get().flushSave())) {
        get().toast(get().saveError ?? t('store.saveBeforeSwitch'), 'error');
        return;
      }
      try {
        const source = await getScene(id);
        if (!source) {
          get().toast(t('store.boardMissing'), 'error');
          return;
        }
        const names = get().scenes.map((s) => s.name);
        const copy: SceneDoc = {
          ...structuredClone(source),
          id: createId('scene'),
          name: uniqueName(names, `${source.name} copy`),
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          isSample: false,
        };
        await saveScene(copy);
        set({ scenes: await listScenes() });
        await loadDoc(copy);
        get().toast(t('store.duplicatedBoard', { name: copy.name }), 'success');
      } catch (error) {
        const message = error instanceof StorageError ? error.message : t('store.duplicateFailed');
        get().toast(message, 'error');
      }
    },

    deleteBoard: async (id) => {
      const wasCurrent = get().doc?.id === id;
      try {
        await deleteSceneFromDb(id);
        const metas = await listScenes();
        set({ scenes: metas });
        if (wasCurrent) {
          const next = metas[0];
          if (next) {
            const doc = await getScene(next.id);
            if (doc) await loadDoc(doc);
            else set({ doc: null, selection: [], revision: 0, savedRevision: 0 });
          } else {
            set({
              doc: null,
              selection: [],
              editingId: null,
              history: emptyHistory(get().historyDepth),
              revision: 0,
              savedRevision: 0,
              saveStatus: get().storageAvailable ? 'saved' : 'unavailable',
              lastSavedAt: null,
            });
            try {
              await setMeta('lastSceneId', null);
            } catch {
              /* best effort */
            }
          }
        }
        get().toast(t('store.deletedBoard'), 'success');
        get().announce(t('store.deletedBoard'));
      } catch (error) {
        const message = error instanceof StorageError ? error.message : t('store.deleteFailed');
        get().toast(message, 'error');
      }
    },

    importScenes: async (scenes, options) => {
      if (scenes.length === 0) return;
      if (!get().storageAvailable) {
        get().toast(t('store.importUnavailable'), 'error');
        return;
      }
      if (!(await get().flushSave())) {
        get().toast(get().saveError ?? t('store.saveBeforeSwitch'), 'error');
        return;
      }
      try {
        const names = get().scenes.map((s) => s.name);
        let firstId: string | null = null;
        for (const scene of scenes) {
          const name = uniqueName(names, scene.name);
          names.push(name);
          const doc: SceneDoc = {
            ...scene,
            name,
            isSample: false,
            updatedAt: new Date().toISOString(),
          };
          await saveScene(doc, { backup: false });
          if (!firstId) firstId = doc.id;
        }
        const metas = await listScenes();
        set({ scenes: metas });
        if (firstId) {
          const doc = await getScene(firstId);
          if (doc) {
            await loadDoc(doc);
            if (options?.fit) get().fitToContent();
          }
        }
        get().toast(
          scenes.length === 1
            ? t('store.importedOne')
            : t('store.importedMany', { count: scenes.length }),
          'success',
        );
        get().announce(t('store.importComplete'));
      } catch (error) {
        const message = error instanceof StorageError ? error.message : t('store.importFailed');
        get().toast(message, 'error');
      }
    },

    restoreBackup: async (key) => {
      try {
        const backup = await getBackup(key);
        if (!backup) {
          get().toast(t('store.backupMissing'), 'error');
          return;
        }
        const restored = remapInk(backup.doc, get().theme);
        const shapes = { elements: restored.elements, order: restored.order };
        commit(withBindings(shapes), { select: [] });
        const when = new Date(backup.savedAt).toLocaleString();
        get().toast(t('store.restored', { when }), 'success');
        get().announce(t('store.backupRestored'));
      } catch (error) {
        const message = error instanceof StorageError ? error.message : t('store.restoreFailed');
        get().toast(message, 'error');
      }
    },

    clearUndoHistory: () => {
      const depth = get().historyDepth;
      set({ history: emptyHistory(depth), lastHistoryKey: null });
      get().announce(t('store.historyCleared'));
    },

    clearSnapshots: async (scope) => {
      const doc = get().doc;
      try {
        const removed = await clearBackups(scope === 'board' ? doc?.id : undefined);
        get().toast(t('store.snapshotsCleared', { count: removed }), 'success');
        return removed;
      } catch (error) {
        const message =
          error instanceof StorageError ? error.message : t('store.snapshotClearFailed');
        get().toast(message, 'error');
        return 0;
      }
    },

    deleteSampleBoards: async () => {
      if (!get().storageAvailable) {
        get().toast(t('store.storageUnavailable'), 'error');
        return 0;
      }
      const sampleIds = get()
        .scenes.filter((scene) => scene.isSample)
        .map((scene) => scene.id);
      if (sampleIds.length === 0) {
        get().toast(t('store.noSampleBoards'), 'info');
        return 0;
      }
      try {
        for (const id of sampleIds) await deleteSceneFromDb(id);
        const metas = await listScenes();
        set({ scenes: metas });
        const current = get().doc;
        if (current && sampleIds.includes(current.id)) {
          const next = metas[0];
          const doc = next ? await getScene(next.id) : null;
          if (doc) await loadDoc(doc);
          else set({ doc: null, selection: [], revision: 0, savedRevision: 0 });
        }
        get().toast(t('store.samplesDeleted', { count: sampleIds.length }), 'success');
        return sampleIds.length;
      } catch (error) {
        const message = error instanceof StorageError ? error.message : t('store.deleteFailed');
        get().toast(message, 'error');
        return 0;
      }
    },

    openPalette: (find = false) => set({ paletteOpen: true, paletteFind: find }),
    closePalette: () => set({ paletteOpen: false, paletteFind: false }),
    openDialog: (dialog) => set({ dialog }),
    closeDialog: () =>
      set({ dialog: null, pendingImportFile: null, formulaAnchor: null, formulaEditingId: null }),
    openFormulaDialog: (anchor, editingId) =>
      set({ dialog: 'formula', formulaAnchor: anchor, formulaEditingId: editingId ?? null }),
    openImportWithFile: (file) => set({ dialog: 'import', pendingImportFile: file }),
    clearPendingImportFile: () => set({ pendingImportFile: null }),
    setSidebar: (sidebar) =>
      set(
        sidebar && window.matchMedia('(max-width:900px)').matches
          ? { sidebar, inspectorOpen: false }
          : { sidebar },
      ),
    toggleInspector: () => set({ inspectorOpen: !get().inspectorOpen, sidebar: null }),
    setUiScale: (value) => {
      const next = Math.min(UI_SCALE_MAX, Math.max(UI_SCALE_MIN, value));
      writeNumber(pref('ui-scale'), next);
      set({ uiScale: next });
    },

    setTextSize: (value) => {
      const next = Math.round(Math.min(200, Math.max(6, value)));
      writeNumber(pref('text-size'), next);
      set({ textSize: next });
    },

    setHasKeyboard: (value) => {
      if (get().hasKeyboard === value) return;
      set({ hasKeyboard: value });
    },

    requestConfirm: (request) => set({ confirm: request }),
    closeConfirm: () => set({ confirm: null }),

    toast: (message, tone = 'info') => {
      const id = createId('toast');
      const overDialog = get().dialog !== null;
      const toasts = [...get().toasts, { id, message, tone, overDialog }].slice(-3);
      set({ toasts });
    },

    dismissToast: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),

    announce: (text) => {
      announcementNonce += 1;
      set({ announcement: { text, nonce: announcementNonce } });
    },
  };
});
