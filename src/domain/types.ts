export const SCHEMA_VERSION = 1 as const;

export const LIMITS = {
  maxElements: 5000,
  warnElements: 2000,
  maxTextLength: 2000,
  maxNameLength: 120,
  maxImportBytes: 32 * 1024 * 1024,
  maxImageSrc: 24 * 1024 * 1024,
  maxImageFileBytes: 14 * 1024 * 1024,
  minZoom: 0.1,
  maxZoom: 8,
  historyCap: 100,
  historyMin: 10,
  historyMax: 1000,
  backupsPerScene: 10,
} as const;

/** Undo depths offered in the inspector. Snapshots are full copies, so depth costs memory. */
export const HISTORY_DEPTHS = [25, 50, 100, 200, 500] as const;

export type ElementId = string;

export type ShapeKind = 'rectangle' | 'ellipse' | 'diamond' | 'star' | 'polygon' | 'pyramid';
export type Roughness = 'clean' | 'sketch';
export type StrokeStyle = 'solid' | 'dashed' | 'dotted';
export type TextAlign = 'left' | 'center' | 'right';
export type FontFamily = 'sans' | 'serif' | 'hand' | 'mono';
export type Anchor = 'auto' | 'top' | 'right' | 'bottom' | 'left';
export type Arrowhead = 'none' | 'end' | 'both';

export interface Style {
  stroke: string;
  fill: string;
  strokeWidth: number;
  roughness: Roughness;
  opacity: number;
  /** Optional so older boards keep solid lines. */
  strokeStyle?: StrokeStyle;
}

export interface LabelStyle {
  text: string;
  fontSize: number;
  align: TextAlign;
  /** Optional so older boards keep the sans default. */
  fontFamily?: FontFamily;
}

export interface BaseElement {
  id: ElementId;
  x: number;
  y: number;
  w: number;
  h: number;
  angle: number;
  style: Style;
  locked: boolean;
  hidden?: boolean;
  layerName?: string;
  /** Elements sharing this id are selected and moved together. Groups do not nest. */
  groupId?: string;
}

export interface ShapeElement extends BaseElement {
  type: ShapeKind;
  /** Vertex count for `polygon` shapes (3-16). Ignored by the other kinds. */
  sides?: number;
  /** Level labels from top to bottom for `pyramid` shapes (2-8). */
  rows?: string[];
  label?: LabelStyle;
}

export interface TextElement extends BaseElement {
  type: 'text';
  text: string;
  fontSize: number;
  fontFamily: FontFamily;
  align: TextAlign;
  /** Set once the user drags a side: lines break at the box width instead of running on. */
  wrap?: boolean;
}

/**
 * A typeset formula. The source is kept verbatim so the formula stays editable; the
 * drawn output is produced from it at render time rather than stored, which keeps the
 * file small and the glyphs sharp at any zoom.
 */
export interface FormulaElement extends BaseElement {
  type: 'formula';
  /** Formula source: LaTeX commands, or the text a spoken phrase compiled to. */
  source: string;
  /** The phrase the user typed before it was compiled, shown when editing again. */
  spoken?: string;
  fontSize: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface Binding {
  elementId: ElementId;
  anchor: Anchor;
  gap: number;
}

export interface LinearElement extends BaseElement {
  type: 'arrow' | 'line';
  points: Point[];
  startBinding?: Binding;
  endBinding?: Binding;
  arrowhead: Arrowhead;
  /** Drawn with right angles, leaving its ends vertically or horizontally. */
  elbow?: 'v' | 'h';
  label?: { text: string; fontSize: number; fontFamily?: FontFamily };
}

export interface FreehandElement extends BaseElement {
  type: 'freehand';
  points: Point[];
}

/** Source-pixel rectangle shown from an image, mirroring Excalidraw's crop object. */
export interface ImageCrop {
  x: number;
  y: number;
  w: number;
  h: number;
  naturalW: number;
  naturalH: number;
}

export interface ImageElement extends BaseElement {
  type: 'image';
  /** Embedded data URL only. Drawizz never fetches remote images. */
  src: string;
  crop?: ImageCrop;
}

export type Element =
  ShapeElement | TextElement | FormulaElement | LinearElement | FreehandElement | ImageElement;

export type Bounds = { x: number; y: number; w: number; h: number };

export interface Viewport {
  x: number;
  y: number;
  zoom: number;
}

export interface AppState {
  viewport: Viewport;
  grid: boolean;
  snap: boolean;
}

export interface SceneDoc {
  schemaVersion: typeof SCHEMA_VERSION;
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  isSample: boolean;
  elements: Record<ElementId, Element>;
  order: ElementId[];
  appState: AppState;
}

export interface SceneMeta {
  id: string;
  name: string;
  updatedAt: string;
  elementCount: number;
  isSample: boolean;
}

export type Tool =
  | 'select'
  | 'pan'
  | 'rectangle'
  | 'ellipse'
  | 'diamond'
  | 'star'
  | 'arrow'
  | 'line'
  | 'text'
  | 'formula'
  | 'freehand'
  | 'eraser';

export type SaveStatus = 'idle' | 'dirty' | 'saving' | 'saved' | 'error' | 'unavailable';

export interface SceneBackup {
  key?: number;
  sceneId: string;
  savedAt: string;
  doc: SceneDoc;
}

export const isShape = (el: Element): el is ShapeElement =>
  el.type === 'rectangle' ||
  el.type === 'ellipse' ||
  el.type === 'diamond' ||
  el.type === 'star' ||
  el.type === 'polygon' ||
  el.type === 'pyramid';

export const isLinear = (el: Element): el is LinearElement =>
  el.type === 'arrow' || el.type === 'line';

export const isBindable = (el: Element): el is ShapeElement | TextElement | FormulaElement =>
  isShape(el) || el.type === 'text' || el.type === 'formula';
