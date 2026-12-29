import { createSampleScene } from '../samples/sample-scene';
import {
  createFormula,
  createLinear,
  createPyramid,
  createScene,
  createShape,
  createText,
  defaultStyle,
  inkForTheme,
  mutedForTheme,
} from './factory';
import { getActiveLang } from '../i18n';
import { makeBinding, resolveBindingPoint, syncBindings } from './bindings';
import { linearEnds, sideAnchorPoint } from './geometry';
import {
  isBindable,
  isLinear,
  type Anchor,
  type Element,
  type LinearElement,
  type Point,
  type ShapeElement,
  type ShapeKind,
  type Style,
  type TextElement,
} from './types';

/** Template captions follow the UI language; Turkish is the default voice. */
function pick(en: string, tr: string): string {
  return getActiveLang() === 'en' ? en : tr;
}

export type TemplateTheme = 'light' | 'dark';

export type TemplateCategory = 'flow' | 'structure' | 'analysis' | 'data' | 'math' | 'study';

export interface TemplateDef {
  id: string;
  category: TemplateCategory;
  build: (theme: TemplateTheme) => Element[];
}

const FILL = {
  blue: 'rgba(90, 169, 255, 0.22)',
  amber: 'rgba(255, 180, 84, 0.22)',
  green: 'rgba(74, 222, 128, 0.2)',
  red: 'rgba(255, 107, 107, 0.2)',
  violet: 'rgba(192, 132, 252, 0.2)',
  teal: 'rgba(45, 212, 191, 0.18)',
} as const;

function styleFor(theme: TemplateTheme, fill: string = 'transparent'): Style {
  return { ...defaultStyle(inkForTheme(theme)), fill };
}

function box(
  kind: ShapeKind,
  x: number,
  y: number,
  w: number,
  h: number,
  label: string,
  theme: TemplateTheme,
  fill: string = 'transparent',
  fontSize = 15,
): Element {
  const el = createShape(kind, x, y, w, h, styleFor(theme, fill)) as ShapeElement;
  if (label) el.label = { text: label, fontSize, align: 'center' };
  return el;
}

function label(x: number, y: number, text: string, theme: TemplateTheme, size = 16): Element {
  return createText(x, y, text, styleFor(theme), size);
}

/**
 * A quiet, centred caption used for axis names and swimlane markers. Using the
 * measured box as the anchor keeps it centred over the column it names instead
 * of drifting to the left like a plain left-aligned text would.
 */
function caption(
  x: number,
  y: number,
  width: number,
  text: string,
  theme: TemplateTheme,
  size = 12,
): Element {
  const el = createText(x, y, text, styleFor(theme), size) as TextElement;
  el.style = { ...el.style, stroke: mutedForTheme(theme) };
  el.w = Math.max(width, el.w);
  el.align = 'center';
  return el;
}

/** A text label centred on `cx`, so free-standing captions line up with a shape. */
function centered(cx: number, y: number, text: string, theme: TemplateTheme, size = 14): Element {
  const el = createText(cx, y, text, styleFor(theme), size) as TextElement;
  el.x = cx - el.w / 2;
  el.align = 'center';
  return el;
}

function arrow(x1: number, y1: number, x2: number, y2: number, theme: TemplateTheme): Element {
  return createLinear(
    'arrow',
    { x: x1, y: y1 },
    { x: x2, y: y2 },
    { ...styleFor(theme), strokeWidth: 3 },
  );
}

/**
 * Where a ray from the ellipse centre towards `toward` meets the rim. Connectors use
 * it so they start on the outline instead of inside the body.
 */
function ellipseRim(cx: number, cy: number, rx: number, ry: number, toward: Point): Point {
  const dx = toward.x - cx;
  const dy = toward.y - cy;
  const k = Math.hypot(dx / rx, dy / ry) || 1;
  return { x: cx + dx / k, y: cy + dy / k };
}

/** Where a ray from a box centre towards `toward` leaves the box border. */
function boxBorder(centre: Point, w: number, h: number, toward: Point): Point {
  const dx = toward.x - centre.x;
  const dy = toward.y - centre.y;
  const tx = dx === 0 ? Infinity : w / 2 / Math.abs(dx);
  const ty = dy === 0 ? Infinity : h / 2 / Math.abs(dy);
  const t = Math.min(tx, ty);
  return { x: centre.x + dx * t, y: centre.y + dy * t };
}

function line(x1: number, y1: number, x2: number, y2: number, theme: TemplateTheme): Element {
  return createLinear('line', { x: x1, y: y1 }, { x: x2, y: y2 }, styleFor(theme));
}

type Side = Exclude<Anchor, 'auto'>;

/**
 * A connector that belongs to both shapes: it leaves one side, turns at right angles and stays
 * attached when either of them is moved.
 */
function join(
  from: Element,
  to: Element,
  sides: [Side, Side],
  theme: TemplateTheme,
  { kind = 'arrow', text }: { kind?: 'arrow' | 'line'; text?: string } = {},
): Element {
  const el = createLinear(kind, sideAnchorPoint(from, sides[0]), sideAnchorPoint(to, sides[1]), {
    ...styleFor(theme),
    ...(kind === 'arrow' ? { strokeWidth: 3 } : {}),
  }) as LinearElement;
  el.elbow = sides[0] === 'top' || sides[0] === 'bottom' ? 'v' : 'h';
  el.startBinding = { elementId: from.id, anchor: sides[0], gap: 0 };
  el.endBinding = { elementId: to.id, anchor: sides[1], gap: kind === 'arrow' ? 3 : 0 };
  if (text) el.label = { text, fontSize: 17 };
  return el;
}

/**
 * Ties loose connector ends to the shapes they were drawn up to. Without it a box moved out of
 * a finished diagram leaves its arrows behind. An end is only tied where that does not move
 * the line, so the drawing looks exactly as it was laid out.
 */
function attach(elements: Element[]): Element[] {
  const doc = {
    ...createScene('template'),
    elements: Object.fromEntries(elements.map((el) => [el.id, el])),
    order: elements.map((el) => el.id),
  };
  const shapes = elements.filter(isBindable);
  const nearest = (end: Point, other: Point) => {
    let best: { binding: ReturnType<typeof makeBinding>; off: number } | null = null;
    for (const shape of shapes) {
      for (const gap of [0, 4, 6]) {
        const binding = makeBinding(shape.id, gap);
        const at = resolveBindingPoint(doc, binding, other);
        const off = at ? Math.hypot(at.x - end.x, at.y - end.y) : Infinity;
        if (off <= 2.5 && (!best || off < best.off)) best = { binding, off };
      }
    }
    return best?.binding;
  };
  for (const el of elements) {
    if (!isLinear(el) || el.startBinding || el.endBinding) continue;
    const [start, end] = linearEnds(el);
    if (!start || !end) continue;
    const startBinding = nearest(start, end);
    const endBinding = nearest(end, start);
    if (!startBinding && !endBinding) continue;
    doc.elements[el.id] = { ...el, startBinding, endBinding };
  }
  const synced = syncBindings(doc);
  return elements.map((el) => synced[el.id]!);
}

function flowchart(theme: TemplateTheme): Element[] {
  const cx = 120;
  const start = box('ellipse', cx - 90, 0, 180, 72, pick('Start', 'Başlangıç'), theme, FILL.green);
  const work = box('rectangle', cx - 110, 122, 220, 84, pick('Process', 'İşlem'), theme, FILL.blue);
  const ask = box('diamond', cx - 115, 256, 230, 124, pick('Decision?', 'Karar?'), theme, FILL.amber);
  const next = box(
    'rectangle',
    cx - 110,
    440,
    220,
    84,
    pick('Another step', 'Başka işlem'),
    theme,
    FILL.blue,
  );
  const end = box('ellipse', cx - 90, 574, 180, 72, pick('End', 'Bitiş'), theme, FILL.red);
  const side = box('rectangle', cx + 250, 276, 190, 84, pick('Side path', 'Yan yol'), theme, FILL.violet);
  return [
    start,
    work,
    ask,
    next,
    end,
    side,
    join(start, work, ['bottom', 'top'], theme),
    join(work, ask, ['bottom', 'top'], theme),
    join(ask, next, ['bottom', 'top'], theme, { text: pick('Yes', 'Evet') }),
    join(ask, side, ['right', 'left'], theme, { text: pick('No', 'Hayır') }),
    join(next, end, ['bottom', 'top'], theme),
    join(side, end, ['bottom', 'right'], theme),
  ];
}

function pyramid(theme: TemplateTheme): Element[] {
  return [
    createPyramid(
      0,
      0,
      380,
      340,
      [
        pick('Vision', 'Vizyon'),
        pick('Strategy', 'Strateji'),
        pick('Tactics', 'Taktik'),
        pick('Operations', 'Operasyon'),
        pick('Daily work', 'Günlük işler'),
      ],
      styleFor(theme),
    ),
  ];
}

function mindmap(theme: TemplateTheme): Element[] {
  const hub = box('ellipse', -110, -52, 220, 104, pick('Central idea', 'Merkez fikir'), theme, FILL.blue, 22);
  const out: Element[] = [hub];
  const fills = [FILL.green, FILL.amber, FILL.violet, FILL.teal, FILL.red, FILL.blue];
  for (let index = 0; index < 6; index++) {
    // Three branches on each side, every one with two thoughts of its own.
    const right = index % 2 === 1;
    const row = Math.floor(index / 2);
    const cy = (row - 1) * 150;
    const fill = fills[index]!;
    const branch = box(
      'rectangle',
      right ? 190 : -190 - 160,
      cy - 32,
      160,
      64,
      pick(`Branch ${index + 1}`, `Dal ${index + 1}`),
      theme,
      fill,
      20,
    );
    out.push(branch, join(hub, branch, right ? ['right', 'left'] : ['left', 'right'], theme, { kind: 'line' }));
    for (const [slot, text] of [pick('Thought', 'Düşünce'), pick('Example', 'Örnek')].entries()) {
      const leaf = box(
        'rectangle',
        right ? 410 : -410 - 140,
        cy - 60 + slot * 64,
        140,
        52,
        text,
        theme,
        'transparent',
        18,
      );
      out.push(leaf, join(branch, leaf, right ? ['right', 'left'] : ['left', 'right'], theme, { kind: 'line' }));
    }
  }
  return out;
}

function kanban(theme: TemplateTheme): Element[] {
  const out: Element[] = [];
  const columns = [
    pick('To do', 'Yapılacak'),
    pick('In progress', 'Devam ediyor'),
    pick('Done', 'Bitti'),
  ];
  const fills = [FILL.red, FILL.amber, FILL.green];
  columns.forEach((title, index) => {
    const x = index * 280;
    out.push(box('rectangle', x, 0, 250, 330, '', theme, 'transparent'));
    out.push(label(x + 16, 14, title, theme, 19));
    for (let card = 0; card < 3; card++) {
      out.push(
        box(
          'rectangle',
          x + 14,
          56 + card * 92,
          222,
          76,
          pick(`Card ${card + 1}`, `Kart ${card + 1}`),
          theme,
          fills[index],
          14,
        ),
      );
    }
  });
  return out;
}

function orgchart(theme: TemplateTheme): Element[] {
  const lead = box('rectangle', 331, 0, 220, 80, pick('General manager', 'Genel Müdür'), theme, FILL.blue, 21);
  const out: Element[] = [lead];
  for (let index = 0; index < 3; index++) {
    const cx = 141 + index * 300;
    const team = box(
      'rectangle',
      cx - 95,
      146,
      190,
      76,
      pick(`Team ${index + 1}`, `Birim ${index + 1}`),
      theme,
      FILL.teal,
      20,
    );
    out.push(team, join(lead, team, ['bottom', 'top'], theme, { kind: 'line' }));
    for (const slot of [0, 1]) {
      const person = box(
        'rectangle',
        cx - 141 + slot * 150,
        288,
        132,
        64,
        pick('Name', 'İsim'),
        theme,
        FILL.violet,
        18,
      );
      out.push(person, join(team, person, ['bottom', 'top'], theme, { kind: 'line' }));
    }
  }
  return out;
}

function timeline(theme: TemplateTheme): Element[] {
  const out: Element[] = [];
  const steps = [
    pick('Planning', 'Planlama'),
    pick('Design', 'Tasarım'),
    pick('Build', 'Geliştirme'),
    pick('Test', 'Test'),
    pick('Launch', 'Yayın'),
  ];
  const fills = [FILL.blue, FILL.violet, FILL.teal, FILL.amber, FILL.green];
  const spacing = 166;
  steps.forEach((text, index) => {
    const x = index * spacing;
    const above = index % 2 === 0;
    const fill = fills[index];
    if (index) out.push(arrow(x - spacing + 12, 128, x - 12, 128, theme));
    out.push(box('ellipse', x - 12, 116, 24, 24, '', theme, fill));
    out.push(line(x, above ? 116 : 140, x, above ? 68 : 188, theme));
    out.push(box('rectangle', x - 72, above ? 6 : 188, 144, 62, text, theme, fill, 18));
  });
  return out;
}

function matrix(theme: TemplateTheme): Element[] {
  const out: Element[] = [];
  out.push(
    box('rectangle', 0, 0, 280, 220, pick('Strengths', 'Güçlü yönler'), theme, FILL.green, 16),
  );
  out.push(
    box('rectangle', 290, 0, 280, 220, pick('Weaknesses', 'Zayıf yönler'), theme, FILL.red, 16),
  );
  out.push(
    box('rectangle', 0, 230, 280, 220, pick('Opportunities', 'Fırsatlar'), theme, FILL.blue, 16),
  );
  out.push(
    box('rectangle', 290, 230, 280, 220, pick('Threats', 'Tehditler'), theme, FILL.amber, 16),
  );
  out.push(centered(285, -50, pick('SWOT analysis', 'SWOT analizi'), theme, 24));
  return out;
}

function cycle(theme: TemplateTheme): Element[] {
  const out: Element[] = [];
  const cx = 300;
  const cy = 240;
  const radius = 180;
  const steps = [
    pick('Discover', 'Keşfet'),
    pick('Design', 'Tasarla'),
    pick('Build', 'Uygula'),
    pick('Measure', 'Ölç'),
    pick('Improve', 'İyileştir'),
  ];
  const points = steps.map((_, index) => {
    const angle = -Math.PI / 2 + (index * Math.PI * 2) / steps.length;
    return { x: cx + Math.cos(angle) * radius, y: cy + Math.sin(angle) * radius };
  });
  points.forEach((point, index) => {
    out.push(
      box('ellipse', point.x - 70, point.y - 34, 140, 68, steps[index]!, theme, FILL.blue, 14),
    );
    const next = points[(index + 1) % points.length]!;
    const start = ellipseRim(point.x, point.y, 70, 34, next);
    const end = ellipseRim(next.x, next.y, 70, 34, point);
    out.push(arrow(start.x, start.y, end.x, end.y, theme));
  });
  out.push(centered(cx, cy - 10, pick('Cycle', 'Döngü'), theme, 17));
  return out;
}

function funnel(theme: TemplateTheme): Element[] {
  const out: Element[] = [];
  const rows = [
    { text: pick('Visits', 'Ziyaret'), w: 420, fill: FILL.blue },
    { text: pick('Interest', 'İlgi'), w: 340, fill: FILL.teal },
    { text: pick('Quote', 'Teklif'), w: 260, fill: FILL.amber },
    { text: pick('Customer', 'Müşteri'), w: 180, fill: FILL.green },
  ];
  let y = 0;
  rows.forEach((row) => {
    out.push(box('rectangle', (420 - row.w) / 2, y, row.w, 86, row.text, theme, row.fill, 15));
    y += 96;
  });
  return out;
}

/**
 * Venn diagram: the three circle centres form an equilateral triangle, and each
 * label sits on the rim it names, so no text lands under another circle.
 */
function venn(theme: TemplateTheme): Element[] {
  const out: Element[] = [];
  // An equilateral triangle of circles: each pair overlaps, and all three meet in
  // the middle. Letters sit on the outer rim so no label lands under another circle.
  const d = 134;
  const r = 120;
  const cx = 310;
  const h = (Math.sqrt(3) / 2) * d;
  const top = { x: cx, y: 40 };
  const left = { x: cx - d / 2, y: top.y + h };
  const right = { x: cx + d / 2, y: top.y + h };
  const incenter = { x: cx, y: top.y + (2 * h) / 3 };
  const circles: Array<{ letter: string; at: { x: number; y: number }; fill: string }> = [
    { letter: 'A', at: left, fill: FILL.blue },
    { letter: 'B', at: right, fill: FILL.amber },
    { letter: 'C', at: top, fill: FILL.green },
  ];
  for (const circle of circles) {
    out.push(
      box('ellipse', circle.at.x - r, circle.at.y - r, r * 2, r * 2, '', theme, circle.fill),
    );
  }
  for (const circle of circles) {
    // Push each letter outwards, away from the shared middle.
    const dx = circle.at.x - incenter.x;
    const dy = circle.at.y - incenter.y;
    const len = Math.hypot(dx, dy) || 1;
    const lx = circle.at.x + (dx / len) * (r * 0.58);
    const ly = circle.at.y + (dy / len) * (r * 0.58);
    out.push(centered(lx, ly - 11, circle.letter, theme, 18));
  }
  out.push(centered(incenter.x, incenter.y - 8, 'A ∩ B ∩ C', theme, 14));
  return out;
}

const CATALOGUE: TemplateDef[] = [
  { id: 'flowchart', category: 'flow', build: flowchart },
  { id: 'pyramid', category: 'structure', build: pyramid },
  { id: 'mindmap', category: 'structure', build: mindmap },
  { id: 'kanban', category: 'data', build: kanban },
  { id: 'orgchart', category: 'structure', build: orgchart },
  { id: 'timeline', category: 'flow', build: timeline },
  { id: 'matrix', category: 'analysis', build: matrix },
  { id: 'cycle', category: 'flow', build: cycle },
  { id: 'funnel', category: 'data', build: funnel },
  { id: 'venn', category: 'analysis', build: venn },
  { id: 'fishbone', category: 'analysis', build: fishbone },
  { id: 'gantt', category: 'flow', build: gantt },
  { id: 'swimlane', category: 'flow', build: swimlane },
  { id: 'fivewhy', category: 'analysis', build: fiveWhy },
  { id: 'decisiontree', category: 'analysis', build: decisionTree },
  { id: 'table', category: 'data', build: tableGrid },
  { id: 'retro', category: 'structure', build: retro },
  { id: 'brainstorm', category: 'structure', build: brainstorm },
  { id: 'journey', category: 'flow', build: userJourney },
  { id: 'proscons', category: 'analysis', build: prosCons },
  { id: 'icebreaker', category: 'structure', build: icebreaker },
  { id: 'empathy', category: 'analysis', build: empathyMap },
  { id: 'impacteffort', category: 'analysis', build: impactEffort },
  { id: 'sprint', category: 'flow', build: sprintPlan },
  { id: 'okr', category: 'data', build: okrTree },
  { id: 'storymap', category: 'structure', build: storyMap },
  { id: 'raid', category: 'data', build: raidLog },
  { id: 'businessmodel', category: 'analysis', build: businessModel },
  { id: 'lean', category: 'analysis', build: leanCanvas },
  { id: 'roadmap', category: 'flow', build: roadmap },
  { id: 'moscow', category: 'data', build: moscow },
  { id: 'architecture', category: 'structure', build: architecture },
  { id: 'wireframe', category: 'structure', build: wireframe },
  { id: 'persona', category: 'structure', build: persona },
  { id: 'raci', category: 'data', build: raci },
  { id: 'integrals', category: 'math', build: integrals },
  { id: 'derivatives', category: 'math', build: derivatives },
  { id: 'quadratic', category: 'math', build: quadratic },
  { id: 'unitcircle', category: 'math', build: unitCircle },
  {
    id: 'ideaflow',
    category: 'flow',
    build: (theme) => {
      const scene = createSampleScene(theme, getActiveLang());
      return scene.order.map((id) => scene.elements[id]!);
    },
  },
  { id: 'cornell', category: 'study', build: cornell },
  { id: 'weekplan', category: 'study', build: weekplan },
  { id: 'mistakes', category: 'study', build: mistakes },
];

/** Formula sheets are drawings; everything else is a diagram people rearrange. */
export const TEMPLATES: TemplateDef[] = CATALOGUE.map((template) =>
  template.category === 'math'
    ? template
    : { ...template, build: (theme) => attach(template.build(theme)) },
);

/**
 * Icebreaker / warm-up board: one prompt ellipse, then four conversation cards in a
 * single row beneath it. A row keeps every connector above the cards, so no shaft can
 * cut through a neighbouring card the way a radial layout did.
 */
function icebreaker(theme: TemplateTheme): Element[] {
  const hub = box(
    'ellipse',
    -170,
    -60,
    340,
    120,
    pick('One thing about me', 'Beni tanıtan bir şey'),
    theme,
    FILL.violet,
    18,
  );
  const out: Element[] = [centered(0, -270, pick('Icebreaker', 'Buz kırıcı'), theme, 24), hub];
  const prompts: Array<[string, string]> = [
    [pick('A place I love', 'Sevdiğim bir yer'), FILL.blue],
    [pick('A skill I bring', 'Getirdiğim bir beceri'), FILL.green],
    [pick('A tiny win', 'Küçük bir başarı'), FILL.amber],
    [pick('A current worry', 'Aklımdaki bir konu'), FILL.red],
  ];
  prompts.forEach(([text, fill], index) => {
    const centre = { x: index % 2 ? 300 : -300, y: index < 2 ? -140 : 140 };
    out.push(box('rectangle', centre.x - 115, centre.y - 52, 230, 104, text, theme, fill, 16));
    const start = ellipseRim(0, 0, 170, 60, centre);
    const end = boxBorder(centre, 230, 104, { x: 0, y: 0 });
    out.push(arrow(start.x, start.y, end.x, end.y, theme));
  });
  return out;
}

/**
 * Empathy map: the four Miro/Google quadrants with the person at the crossing.
 * The quadrant titles sit in their outer corners so the centre circle never
 * lands on top of a label.
 */
function empathyMap(theme: TemplateTheme): Element[] {
  const out: Element[] = [];
  out.push(label(0, -56, pick('Empathy map', 'Empati haritası'), theme, 24));
  const quadrants: Array<[string, number, number, string]> = [
    [pick('Says', 'Söyledikleri'), 0, 0, FILL.blue],
    [pick('Thinks', 'Düşündükleri'), 380, 0, FILL.violet],
    [pick('Does', 'Yaptıkları'), 0, 280, FILL.green],
    [pick('Feels', 'Hissettikleri'), 380, 280, FILL.amber],
  ];
  for (const [text, x, y, fill] of quadrants) {
    out.push(box('rectangle', x, y, 300, 200, '', theme, fill, 16));
    out.push(label(x + 18, y + 16, text, theme, 16));
  }
  out.push(
    box('ellipse', 240, 192, 200, 96, pick('The person', 'Kullanıcı'), theme, FILL.teal, 15),
  );
  return out;
}

/** Impact / effort matrix — the prioritisation grid every workshop starts with. */
function impactEffort(theme: TemplateTheme): Element[] {
  const out: Element[] = [];
  out.push(label(70, -58, pick('Impact / effort', 'Etki / çaba'), theme, 24));
  // The axis captions sit on their own rows, clear of both the title and the grid.
  out.push(caption(70, -30, 610, pick('↑ higher impact', '↑ etki artar'), theme, 12));
  out.push(
    box(
      'rectangle',
      70,
      0,
      300,
      220,
      pick('Quick wins', 'Hızlı kazanımlar'),
      theme,
      FILL.green,
      16,
    ),
  );
  out.push(
    box('rectangle', 380, 0, 300, 220, pick('Big bets', 'Büyük yatırımlar'), theme, FILL.blue, 16),
  );
  out.push(
    box('rectangle', 70, 230, 300, 220, pick('Fill-ins', 'Boşluklar'), theme, FILL.amber, 16),
  );
  out.push(
    box('rectangle', 380, 230, 300, 220, pick('Thankless', 'Zahmetli işler'), theme, FILL.red, 16),
  );
  out.push(caption(70, 468, 610, pick('higher effort →', 'çaba artar →'), theme, 12));
  return out;
}

/** Sprint plan: goal, team, and the three swimlanes of a two-week sprint. */
function sprintPlan(theme: TemplateTheme): Element[] {
  const out: Element[] = [];
  out.push(label(0, -52, pick('Sprint plan', 'Sprint planı'), theme, 24));
  out.push(
    box('rectangle', 0, 0, 720, 78, pick('Sprint goal', 'Sprint hedefi'), theme, FILL.violet, 17),
  );
  const rows: Array<[string, string]> = [
    [pick('To do', 'Yapılacak'), FILL.blue],
    [pick('In progress', 'Devam ediyor'), FILL.amber],
    [pick('Done', 'Bitti'), FILL.green],
  ];
  rows.forEach(([title, fill], index) => {
    const y = 120 + index * 132;
    out.push(box('rectangle', 0, y, 200, 110, title, theme, fill, 15));
    for (let slot = 0; slot < 2; slot++) {
      out.push(
        box(
          'rectangle',
          220 + slot * 255,
          y,
          245,
          110,
          pick('Ticket', 'Görev'),
          theme,
          'transparent',
          13,
        ),
      );
    }
  });
  return out;
}

/** OKR tree: one objective with three measurable key results. */
function okrTree(theme: TemplateTheme): Element[] {
  const goal = box('rectangle', 170, 0, 380, 92, pick('Objective', 'Hedef'), theme, FILL.violet, 18);
  const out: Element[] = [centered(360, -56, pick('OKRs', 'OKR'), theme, 24), goal];
  for (let index = 0; index < 3; index++) {
    const x = 30 + index * 230;
    const text = pick(`Key result ${index + 1}`, `Anahtar sonuç ${index + 1}`);
    const result = box('rectangle', x, 160, 200, 92, text, theme, FILL.teal, 15);
    const step = box('rectangle', x, 304, 200, 76, pick('First step', 'İlk adım'), theme, FILL.amber, 14);
    out.push(result, step);
    out.push(join(goal, result, ['bottom', 'top'], theme, { kind: 'line' }));
    out.push(join(result, step, ['bottom', 'top'], theme));
  }
  return out;
}

/**
 * User story map: the activity backbone across the top, the story cards under
 * each step, and a release line underneath. Lane captions on the left make the
 * rows readable at a glance instead of a bare block of boxes.
 */
function storyMap(theme: TemplateTheme): Element[] {
  const out: Element[] = [];
  out.push(label(110, -56, pick('User story map', 'Kullanıcı hikâye haritası'), theme, 24));
  const activities = [
    pick('Discover', 'Keşfet'),
    pick('Choose', 'Seç'),
    pick('Buy', 'Satın al'),
    pick('Use', 'Kullan'),
  ];
  const colW = 190;
  const gap = 20;
  const left = 130;
  out.push(caption(0, 22, left - 12, pick('Backbone', 'Omurga'), theme, 12));
  out.push(caption(0, 132, left - 12, pick('Stories', 'Hikâyeler'), theme, 12));
  out.push(caption(0, 340, left - 12, pick('Release', 'Sürüm'), theme, 12));
  activities.forEach((activity, index) => {
    const x = left + index * (colW + gap);
    out.push(box('rectangle', x, 0, colW, 76, activity, theme, FILL.blue, 15));
    for (let story = 0; story < 3; story++) {
      out.push(
        box(
          'rectangle',
          x,
          92 + story * 76,
          colW,
          64,
          pick('Story', 'Hikâye'),
          theme,
          story === 0 ? FILL.green : 'transparent',
          13,
        ),
      );
    }
    out.push(
      box('rectangle', x, 330, colW, 44, pick('Release 1', 'Sürüm 1'), theme, FILL.violet, 13),
    );
  });
  return out;
}

/** RAID log: risks, assumptions, issues and dependencies in one table. */
function raidLog(theme: TemplateTheme): Element[] {
  const out: Element[] = [];
  out.push(label(0, -52, pick('RAID log', 'RAID kaydı'), theme, 24));
  const columns: Array<[string, string]> = [
    [pick('Risks', 'Riskler'), FILL.red],
    [pick('Assumptions', 'Varsayımlar'), FILL.amber],
    [pick('Issues', 'Sorunlar'), FILL.violet],
    [pick('Dependencies', 'Bağımlılıklar'), FILL.teal],
  ];
  columns.forEach(([title, fill], index) => {
    const x = index * 210;
    out.push(box('rectangle', x, 0, 190, 68, title, theme, fill, 15));
    for (let row = 0; row < 3; row++) {
      out.push(box('rectangle', x, 78 + row * 78, 190, 68, '', theme, 'transparent', 13));
    }
  });
  return out;
}

function fishbone(theme: TemplateTheme): Element[] {
  const out: Element[] = [];
  const spineY = 260;
  const step = 290;
  const problem = box('rectangle', 880, spineY - 56, 210, 112, pick('Problem', 'Sorun'), theme, FILL.red, 20);
  out.push(problem, arrow(0, spineY, 880, spineY, theme));
  const causes = [
    [pick('People', 'İnsan'), pick('Method', 'Yöntem')],
    [pick('Machine', 'Makine'), pick('Material', 'Malzeme')],
    [pick('Measurement', 'Ölçüm'), pick('Environment', 'Ortam')],
  ];
  causes.forEach((pair, index) => {
    pair.forEach((text, below) => {
      const cx = 110 + index * step;
      const top = below ? spineY * 2 - 58 : 0;
      out.push(box('rectangle', cx - 90, top, 180, 58, text, theme, below ? FILL.teal : FILL.blue, 21));
      const from = { x: cx, y: below ? top : 58 };
      const to = { x: cx + 120, y: spineY };
      out.push(line(from.x, from.y, to.x, to.y, theme));
      // Two causes on every bone, each on a small bone of its own.
      for (const along of [0.36, 0.72]) {
        const x = from.x + (to.x - from.x) * along;
        const y = from.y + (to.y - from.y) * along;
        out.push(line(x - 110, y, x, y, theme));
        out.push(caption(x - 110, y - 27, 104, pick('Cause', 'Neden'), theme, 18));
      }
    });
  });
  return out;
}

function gantt(theme: TemplateTheme): Element[] {
  const out: Element[] = [];
  const colW = 160,
    rowH = 66,
    left = 144;
  const rows = [
    { text: pick('Research', 'Araştırma'), start: 0, span: 1, fill: FILL.blue },
    { text: pick('Design', 'Tasarım'), start: 0.75, span: 1, fill: FILL.violet },
    { text: pick('Build', 'Geliştirme'), start: 1.5, span: 1.5, fill: FILL.teal },
    { text: pick('Test', 'Test'), start: 2.75, span: 0.75, fill: FILL.amber },
    { text: pick('Launch', 'Yayın'), start: 3.5, span: 0.5, fill: FILL.green },
  ];
  for (let week = 0; week < 4; week++) {
    out.push(
      centered(
        left + (week + 0.5) * colW,
        0,
        pick(`Week ${week + 1}`, `Hafta ${week + 1}`),
        theme,
        17,
      ),
    );
  }
  for (let i = 0; i <= 4; i++) {
    const x = left + i * colW;
    const guide = line(x, 36, x, 36 + rows.length * rowH, theme);
    guide.style = { ...guide.style, opacity: 0.26, strokeWidth: 1.5 };
    out.push(guide);
  }
  rows.forEach((row, index) => {
    const y = 48 + index * rowH;
    out.push(label(0, y + 10, row.text, theme, 17));
    out.push(
      box(
        'rectangle',
        left + row.start * colW + 4,
        y,
        row.span * colW - 8,
        42,
        '',
        theme,
        row.fill,
      ),
    );
  });
  return out;
}

function swimlane(theme: TemplateTheme): Element[] {
  const out: Element[] = [];
  const lanes = [
    pick('Customer', 'Müşteri'),
    pick('Support', 'Destek'),
    pick('Engineering', 'Teknik'),
  ];
  lanes.forEach((text, index) => {
    const y = index * 150;
    out.push(box('rectangle', 0, y, 820, 130, '', theme, 'transparent'));
    out.push(centered(75, y + 54, text, theme, 17));
    for (let step = 0; step < 3; step++) {
      out.push(
        box(
          'rectangle',
          150 + step * 220,
          y + 34,
          170,
          62,
          pick(`Step ${step + 1}`, `Adım ${step + 1}`),
          theme,
          index === 0 ? FILL.blue : index === 1 ? FILL.teal : FILL.amber,
          13,
        ),
      );
      if (step < 2) {
        out.push(arrow(150 + step * 220 + 170, y + 65, 150 + (step + 1) * 220, y + 65, theme));
      }
    }
  });
  return out;
}

function fiveWhy(theme: TemplateTheme): Element[] {
  const out: Element[] = [];
  for (let index = 0; index < 5; index++) {
    const y = index * 108;
    out.push(
      box(
        'rectangle',
        0,
        y,
        420,
        84,
        pick(`Why ${index + 1}?`, `Neden ${index + 1}?`),
        theme,
        index % 2 === 0 ? FILL.blue : FILL.teal,
        14,
      ),
    );
    if (index < 4) out.push(arrow(210, y + 84, 210, y + 108, theme));
  }
  out.push(
    box('rectangle', 480, 432, 320, 84, pick('Root cause', 'Kök neden'), theme, FILL.red, 15),
  );
  out.push(arrow(420, 474, 480, 474, theme));
  return out;
}

function decisionTree(theme: TemplateTheme): Element[] {
  const out: Element[] = [];
  const pitch = 150;
  const question = (n: number) => pick(`Question ${n}?`, `Soru ${n}?`);
  const rows = [
    { count: 1, y: 0, w: 250, h: 116 },
    { count: 2, y: 200, w: 220, h: 106 },
    { count: 4, y: 390, w: 200, h: 100 },
    { count: 8, y: 574, w: 132, h: 64 },
  ];
  let above: Element[] = [];
  let asked = 0;
  rows.forEach(({ count, y, w, h }, level) => {
    const leaves = level === rows.length - 1;
    const row = Array.from({ length: count }, (_, index) => {
      const cx = ((index + 0.5) * 8 * pitch) / count;
      const yes = index % 2 === 0;
      const text = leaves
        ? pick(`Outcome ${index + 1}`, `Sonuç ${index + 1}`)
        : level === 0
          ? pick('Main question?', 'Ana soru?')
          : question((asked += 1));
      const fill = leaves ? (yes ? FILL.green : FILL.red) : level === 0 ? FILL.violet : FILL.amber;
      const kind = leaves ? 'rectangle' : 'diamond';
      return box(kind, cx - w / 2, y, w, h, text, theme, fill, level === 0 ? 21 : 19);
    });
    row.forEach((child, index) => {
      out.push(child);
      const parent = above[Math.floor(index / 2)];
      if (!parent) return;
      const text = index % 2 === 0 ? pick('Yes', 'Evet') : pick('No', 'Hayır');
      out.push(join(parent, child, ['bottom', 'top'], theme, { text }));
    });
    above = row;
  });
  return out;
}

function retro(theme: TemplateTheme): Element[] {
  const out: Element[] = [];
  out.push(label(0, -52, pick('Sprint retrospective', 'Sprint değerlendirmesi'), theme, 22));
  const columns: Array<{ title: string; fill: string }> = [
    { title: pick('What went well', 'İyi gidenler'), fill: FILL.green },
    { title: pick('What to improve', 'Geliştirilecekler'), fill: FILL.amber },
    { title: pick('Action items', 'Aksiyonlar'), fill: FILL.blue },
  ];
  columns.forEach((column, index) => {
    const x = index * 300;
    out.push(box('rectangle', x, 0, 260, 420, '', theme, 'transparent'));
    out.push(label(x + 18, 16, column.title, theme, 16));
    for (let card = 0; card < 3; card++) {
      out.push(
        box(
          'rectangle',
          x + 16,
          62 + card * 88,
          228,
          70,
          pick('Add a note', 'Not ekle'),
          theme,
          column.fill,
          13,
        ),
      );
    }
  });
  return out;
}

/** Brainstorm: the idea in the middle and room for six thoughts around it. */
function brainstorm(theme: TemplateTheme): Element[] {
  const hub = box('ellipse', -140, -58, 280, 116, pick('Big idea', 'Ana fikir'), theme, FILL.violet, 20);
  const out: Element[] = [centered(0, -290, pick('Brainstorm', 'Fikir fırtınası'), theme, 24), hub];
  const fills = [FILL.blue, FILL.amber, FILL.green, FILL.teal, FILL.red, FILL.violet];
  fills.forEach((fill, index) => {
    const centre = { x: ((index % 3) - 1) * 290, y: index < 3 ? -170 : 170 };
    out.push(
      box(
        'rectangle',
        centre.x - 100,
        centre.y - 46,
        200,
        92,
        pick(`Idea ${index + 1}`, `Fikir ${index + 1}`),
        theme,
        fill,
        16,
      ),
    );
    const start = ellipseRim(0, 0, 140, 58, centre);
    const end = boxBorder(centre, 200, 92, { x: 0, y: 0 });
    out.push(arrow(start.x, start.y, end.x, end.y, theme));
  });
  return out;
}

function userJourney(theme: TemplateTheme): Element[] {
  const out: Element[] = [];
  out.push(label(0, -52, pick('User journey', 'Kullanıcı yolculuğu'), theme, 22));
  const stages = [
    pick('Discover', 'Keşfet'),
    pick('Sign up', 'Kaydol'),
    pick('First value', 'İlk değer'),
    pick('Habit', 'Alışkanlık'),
    pick('Advocacy', 'Savunuculuk'),
  ];
  const steps = [
    pick('Search', 'Arama'),
    pick('Form', 'Form'),
    pick('Onboarding', 'Kurulum'),
    pick('Daily use', 'Günlük kullanım'),
    pick('Invite', 'Davet'),
  ];
  stages.forEach((stage, index) => {
    const x = index * 230;
    out.push(
      box('rectangle', x, 0, 196, 54, stage, theme, index % 2 === 0 ? FILL.blue : FILL.teal, 15),
    );
    if (index < stages.length - 1) {
      out.push(arrow(x + 196, 27, x + 230, 27, theme));
    }
    out.push(box('rectangle', x, 88, 196, 116, steps[index]!, theme, FILL.violet, 14));
    out.push(arrow(x + 98, 54, x + 98, 88, theme));
    out.push(box('rectangle', x, 240, 196, 74, pick('Emotion', 'Duygu'), theme, FILL.amber, 13));
    out.push(line(x + 98, 204, x + 98, 240, theme));
  });
  return out;
}

function prosCons(theme: TemplateTheme): Element[] {
  const title = pick('Decision: option A vs B', 'Karar: A seçeneği / B seçeneği');
  const ask = box('rectangle', 190, 0, 340, 96, pick('Decision', 'Karar'), theme, FILL.violet, 18);
  const pros = box('rectangle', 0, 160, 340, 96, pick('Pros', 'Artılar'), theme, FILL.green, 17);
  const cons = box('rectangle', 380, 160, 340, 96, pick('Cons', 'Eksiler'), theme, FILL.red, 17);
  const made = box(
    'rectangle',
    190,
    320,
    340,
    96,
    pick('Decision made', 'Verilen karar'),
    theme,
    FILL.blue,
    16,
  );
  return [
    centered(360, -56, title, theme, 22),
    ask,
    pros,
    cons,
    made,
    join(ask, pros, ['bottom', 'top'], theme),
    join(ask, cons, ['bottom', 'top'], theme),
    join(pros, made, ['bottom', 'top'], theme),
    join(cons, made, ['bottom', 'top'], theme),
  ];
}

// Both canvases use a five-column grid. Columns two and four are split
// vertically, and the two financial blocks each span half of the grid.
function strategyCanvas(theme: TemplateTheme, title: string, blocks: [string, string][]) {
  const out: Element[] = [label(0, -52, title, theme, 25)];
  const gap = 12,
    pitch = 220,
    height = 300,
    half = (height - gap) / 2;
  const layout = [
    [0, 1, 0, height],
    [1, 1, 0, half],
    [1, 1, half + gap, half],
    [2, 1, 0, height],
    [3, 1, 0, half],
    [3, 1, half + gap, half],
    [4, 1, 0, height],
    [0, 2.5, height + gap, 150],
    [2.5, 2.5, height + gap, 150],
  ] as const;
  layout.forEach(([column, span, y, h], i) => {
    const [text, fill] = blocks[i]!;
    out.push(box('rectangle', column * pitch, y, pitch * span - gap, h, text, theme, fill, 19));
  });
  return out;
}

function businessModel(theme: TemplateTheme): Element[] {
  return strategyCanvas(theme, pick('Business Model Canvas', 'İş modeli tuvali'), [
    [pick('Key partners', 'Kilit ortaklar'), FILL.blue],
    [pick('Key activities', 'Kilit faaliyetler'), FILL.teal],
    [pick('Key resources', 'Kilit kaynaklar'), FILL.teal],
    [pick('Value propositions', 'Değer önerisi'), FILL.violet],
    [pick('Customer relations', 'Müşteri ilişkileri'), FILL.green],
    [pick('Channels', 'Kanallar'), FILL.green],
    [pick('Customer segments', 'Müşteri segmentleri'), FILL.amber],
    [pick('Cost structure', 'Maliyet yapısı'), FILL.red],
    [pick('Revenue streams', 'Gelir akışları'), FILL.amber],
  ]);
}

function leanCanvas(theme: TemplateTheme): Element[] {
  return strategyCanvas(theme, pick('Lean Canvas', 'Yalın tuval'), [
    [pick('Problem', 'Problem'), FILL.red],
    [pick('Solution', 'Çözüm'), FILL.green],
    [pick('Key metrics', 'Kilit metrikler'), FILL.green],
    [pick('Unique value proposition', 'Benzersiz değer önerisi'), FILL.violet],
    [pick('Unfair advantage', 'Kopyalanamaz avantaj'), FILL.blue],
    [pick('Channels', 'Kanallar'), FILL.blue],
    [pick('Customer segments', 'Müşteri segmentleri'), FILL.amber],
    [pick('Cost structure', 'Maliyet yapısı'), FILL.red],
    [pick('Revenue streams', 'Gelir akışları'), FILL.teal],
  ]);
}

/**
 * Product roadmap: quarters along the top, swimlanes down the side. Bars are plain
 * shapes, so the timeline reads from the grid alone.
 */
function roadmap(theme: TemplateTheme): Element[] {
  const out: Element[] = [];
  out.push(label(0, -60, pick('Product roadmap', 'Ürün yol haritası'), theme, 24));
  const labelW = 150;
  const quarterW = 190;
  const rowH = 74;
  const quarters = [1, 2, 3, 4].map((n) => pick('Q' + n, n + '. çeyrek'));
  quarters.forEach((quarter, index) => {
    out.push(caption(labelW + index * quarterW, 0, quarterW, quarter, theme, 16));
  });
  const lanes = [
    pick('Discovery', 'Keşif'),
    pick('Design', 'Tasarım'),
    pick('Delivery', 'Geliştirme'),
    pick('Growth', 'Büyüme'),
  ];
  lanes.forEach((lane, index) => {
    const y = 34 + index * rowH;
    out.push(label(0, y + 14, lane, theme, 14));
    out.push(box('rectangle', labelW, y, quarterW * 4, 44, '', theme, 'transparent'));
  });
  // Every bar stays inside the four-quarter grid: start + span never passes 4.
  const bars: Array<[number, number, number, string]> = [
    [0, 1, 0, FILL.blue],
    [0.5, 1.5, 1, FILL.violet],
    [1.5, 1.5, 2, FILL.teal],
    [2.5, 1.5, 3, FILL.green],
  ];
  for (const [start, span, laneIndex, fill] of bars) {
    out.push(
      box(
        'rectangle',
        labelW + start * quarterW + 8,
        40 + laneIndex * rowH,
        span * quarterW - 16,
        32,
        '',
        theme,
        fill,
      ),
    );
  }
  return out;
}

/** MoSCoW prioritisation: four buckets, three placeholder cards each. */
function moscow(theme: TemplateTheme): Element[] {
  const out: Element[] = [];
  out.push(label(0, -56, pick('MoSCoW priorities', 'MoSCoW öncelikleri'), theme, 24));
  const buckets: Array<[string, string]> = [
    [pick('Must have', 'Olmalı'), FILL.red],
    [pick('Should have', 'Olması iyi'), FILL.amber],
    [pick('Could have', 'Olabilir'), FILL.blue],
    [pick("Won't have", 'Bu sürümde yok'), FILL.teal],
  ];
  buckets.forEach(([title, fill], index) => {
    const x = index * 224;
    out.push(box('rectangle', x, 0, 200, 74, title, theme, fill, 17));
    for (let card = 0; card < 3; card++) {
      out.push(box('rectangle', x, 90 + card * 82, 200, 68, '', theme, 'transparent', 13));
    }
  });
  return out;
}

/**
 * System architecture: clients on top, one gateway, three services, one database.
 * Connectors run straight through the empty gutters between layers, so no shaft
 * ever lands on a box body.
 */
function architecture(theme: TemplateTheme): Element[] {
  const cx = 360;
  const web = box('rectangle', cx - 250, 0, 210, 76, pick('Web app', 'Web uygulaması'), theme, FILL.blue, 16);
  const phone = box('rectangle', cx + 40, 0, 210, 76, pick('Mobile app', 'Mobil uygulama'), theme, FILL.blue, 16);
  const gate = box('rectangle', cx - 130, 144, 260, 76, pick('API gateway', 'API geçidi'), theme, FILL.violet, 16);
  const store = box('rectangle', cx - 130, 432, 260, 76, pick('Database', 'Veritabanı'), theme, FILL.green, 16);
  const out: Element[] = [
    centered(cx, -58, pick('System architecture', 'Sistem mimarisi'), theme, 24),
    web,
    phone,
    gate,
    store,
    join(web, gate, ['bottom', 'top'], theme),
    join(phone, gate, ['bottom', 'top'], theme),
  ];
  const services = [
    pick('Auth', 'Kimlik'),
    pick('Core', 'Çekirdek'),
    pick('Notifications', 'Bildirim'),
  ];
  services.forEach((text, index) => {
    const service = box('rectangle', cx - 308 + index * 216, 288, 184, 76, text, theme, FILL.teal, 16);
    out.push(service);
    out.push(join(gate, service, ['bottom', 'top'], theme));
    out.push(join(service, store, ['bottom', 'top'], theme, { kind: 'line' }));
  });
  return out;
}

/** Lo-fi browser wireframe, the first frame of every product sketch. */
function wireframe(theme: TemplateTheme): Element[] {
  const out: Element[] = [];
  out.push(label(0, -56, pick('Low-fi wireframe', 'Kaba taslak ekran'), theme, 24));
  out.push(box('rectangle', 0, 0, 760, 520, '', theme, 'transparent'));
  out.push(box('rectangle', 0, 0, 760, 64, '', theme, FILL.blue));
  out.push(label(22, 20, pick('Logo', 'Logo'), theme, 18));
  out.push(box('rectangle', 620, 18, 120, 30, pick('Sign in', 'Giriş'), theme, FILL.green, 12));
  out.push(box('rectangle', 0, 64, 190, 456, '', theme, FILL.violet));
  out.push(caption(16, 84, 158, pick('Navigation', 'Menü'), theme, 13));
  for (let item = 0; item < 5; item++) {
    out.push(
      box('rectangle', 18, 122 + item * 54, 154, 34, pick('Item', 'Öğe'), theme, 'transparent', 12),
    );
  }
  out.push(
    box('rectangle', 210, 88, 530, 120, pick('Hero headline', 'Ana başlık'), theme, FILL.amber, 17),
  );
  out.push(box('rectangle', 210, 226, 254, 150, '', theme, FILL.teal));
  out.push(box('rectangle', 486, 226, 254, 150, '', theme, FILL.teal));
  out.push(caption(210, 240, 254, pick('Card', 'Kart'), theme, 13));
  out.push(caption(486, 240, 254, pick('Card', 'Kart'), theme, 13));
  out.push(
    box('rectangle', 210, 396, 254, 44, pick('Main action', 'Ana işlem'), theme, FILL.green, 13),
  );
  out.push(
    box(
      'rectangle',
      486,
      396,
      254,
      44,
      pick('Secondary action', 'İkincil işlem'),
      theme,
      'transparent',
      13,
    ),
  );
  return out;
}

/** Persona sheet: the four-quadrant card product teams fill before any feature. */
function persona(theme: TemplateTheme): Element[] {
  const out: Element[] = [label(0, -56, pick('Persona', 'Persona'), theme, 24)];
  out.push(box('rectangle', 0, 0, 270, 512, '', theme, 'transparent'));
  out.push(box('ellipse', 45, 28, 180, 180, pick('Name', 'Adı'), theme, FILL.violet, 18));
  const facts = [
    pick('Role:', 'Rolü:'),
    pick('Age:', 'Yaşı:'),
    pick('Lives in:', 'Yaşadığı yer:'),
    pick('In their words:', 'Kendi sözüyle:'),
  ];
  facts.forEach((text, index) => {
    out.push(label(28, 244 + index * 62, text, theme, 16));
    out.push(line(28, 288 + index * 62, 242, 288 + index * 62, theme));
  });
  const quarters: Array<[string, string]> = [
    [pick('Goals', 'Hedefler'), FILL.green],
    [pick('Frustrations', 'Zorluklar'), FILL.red],
    [pick('Behaviours', 'Davranışlar'), FILL.blue],
    [pick('Needs', 'İhtiyaçlar'), FILL.amber],
  ];
  quarters.forEach(([text, fill], index) => {
    const x = 294 + (index % 2) * 312;
    const y = index < 2 ? 0 : 262;
    out.push(box('rectangle', x, y, 300, 250, text, theme, fill, 17));
  });
  return out;
}

/** RACI matrix: tasks across the top, roles down the side, a letter per cell. */
function raci(theme: TemplateTheme): Element[] {
  const out: Element[] = [];
  out.push(label(0, -56, pick('RACI matrix', 'RACI matrisi'), theme, 24));
  const colW = 170;
  const labelW = 180;
  const rowH = 62;
  const tasks = [pick('Task 1', 'Görev 1'), pick('Task 2', 'Görev 2'), pick('Task 3', 'Görev 3')];
  tasks.forEach((task, index) => {
    out.push(box('rectangle', labelW + index * colW, 0, colW - 8, 56, task, theme, FILL.blue, 15));
  });
  const roles = [pick('Product', 'Ürün'), pick('Design', 'Tasarım'), pick('Engineering', 'Teknik')];
  const letters = [
    ['A', 'R', 'C'],
    ['C', 'A', 'R'],
    ['I', 'C', 'A'],
  ];
  roles.forEach((role, row) => {
    const y = 70 + row * rowH;
    out.push(box('rectangle', 0, y, labelW - 8, rowH - 8, role, theme, FILL.violet, 15));
    tasks.forEach((_, col) => {
      out.push(
        box(
          'rectangle',
          labelW + col * colW,
          y,
          colW - 8,
          rowH - 8,
          letters[row]![col]!,
          theme,
          'transparent',
          15,
        ),
      );
    });
  });
  return out;
}

function tableGrid(theme: TemplateTheme): Element[] {
  const out: Element[] = [];
  const cols = 3;
  const rows = 3;
  const cellW = 200;
  const cellH = 66;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      out.push(
        box(
          'rectangle',
          c * cellW,
          r * cellH,
          cellW,
          cellH,
          r === 0 ? pick(`Header ${c + 1}`, `Başlık ${c + 1}`) : '',
          theme,
          r === 0 ? FILL.blue : 'transparent',
          14,
        ),
      );
    }
  }
  return out;
}
function equation(
  cx: number,
  cy: number,
  source: string,
  theme: TemplateTheme,
  size = 26,
): Element {
  const el = createFormula(cx, cy, source, styleFor(theme), size);
  el.x -= el.w / 2;
  el.y -= el.h / 2;
  return el;
}

function integrals(theme: TemplateTheme): Element[] {
  const steps = [
    [pick('Integral', 'İntegral'), '\\int_0^2 (3x^2+1)\\,dx', FILL.blue],
    [pick('Antiderivative', 'İlkel fonksiyon'), '\\left[x^3+x\\right]_0^2', FILL.violet],
    [pick('Evaluate', 'Sınırları uygula'), '(8+2)-0=10', FILL.green],
  ] as const;
  const out = [
    centered(400, 0, pick('Definite integral', 'Belirli integral'), theme, 26),
    equation(400, 88, '\\int_a^b f(x)\\,dx=F(b)-F(a)', theme, 30),
  ];
  steps.forEach(([name, source, fill], index) => {
    const x = index * 280;
    out.push(
      box('rectangle', x, 164, 240, 168, '', theme, fill),
      centered(x + 120, 183, name, theme, 17),
      equation(x + 120, 263, source, theme, 25),
    );
    if (index) out.push(arrow(x - 34, 248, x - 7, 248, theme));
  });
  return out;
}

function derivatives(theme: TemplateTheme): Element[] {
  const out = [
    label(0, 0, pick('Derivative rules', 'Türev kuralları'), theme, 26),
    centered(314, 12, pick('Rule', 'Kural'), theme, 16),
    centered(626, 12, pick('Example', 'Örnek'), theme, 16),
  ];
  const rows = [
    [pick('Power', 'Kuvvet'), "(x^n)'=nx^{n-1}", "(x^4)'=4x^3"],
    [pick('Product', 'Çarpım'), "(uv)'=u'v+uv'", "(x\\sin x)'=\\sin x+x\\cos x"],
    [pick('Chain', 'Zincir'), "(f\\circ g)'=(f'\\circ g)g'", "(\\sin x^2)'=2x\\cos x^2"],
  ] as const;
  rows.forEach(([name, rule, example], i) => {
    const y = 58 + i * 92;
    out.push(
      box('rectangle', 0, y, 144, 78, name, theme, [FILL.blue, FILL.amber, FILL.green][i], 17),
      equation(314, y + 39, rule, theme, 23),
      equation(626, y + 39, example, theme, 23),
    );
  });
  return out;
}

function quadratic(theme: TemplateTheme): Element[] {
  const out = [
    centered(345, 0, pick('Quadratic equations', 'İkinci derece denklemler'), theme, 26),
    equation(345, 75, 'ax^2+bx+c=0,\\quad a\\ne 0', theme, 26),
    box('rectangle', 0, 115, 690, 104, '', theme, FILL.blue),
    equation(138, 167, '\\Delta=b^2-4ac', theme),
    equation(475, 167, 'x_{1,2}=\\frac{-b\\pm\\sqrt{\\Delta}}{2a}', theme, 29),
  ];
  const cases = [
    ['\\Delta>0', pick('Two real roots', 'İki farklı gerçek kök'), FILL.green],
    ['\\Delta=0', pick('Repeated root', 'Çift katlı kök'), FILL.amber],
    ['\\Delta<0', pick('No real roots', 'Gerçek kök yok'), FILL.violet],
  ] as const;
  cases.forEach(([source, name, fill], i) => {
    const x = i * 234;
    out.push(
      box('rectangle', x, 239, 222, 105, '', theme, fill),
      equation(x + 111, 273, source, theme),
      centered(x + 111, 303, name, theme, 16),
    );
  });
  return out;
}

function unitCircle(theme: TemplateTheme): Element[] {
  const radius = 150;
  const cx = 190;
  const cy = 190;
  const px = cx + radius / 2;
  const py = cy - (radius * Math.sqrt(3)) / 2;
  const blue = theme === 'dark' ? '#5aa9ff' : '#1860ac';
  const orange = theme === 'dark' ? '#ffb454' : '#9b5700';
  return [
    arrow(2, cy, 378, cy, theme),
    arrow(cx, 378, cx, 2, theme),
    line(cx, cy, px, py, theme),
    createLinear(
      'line',
      { x: cx, y: cy },
      { x: px, y: cy },
      { ...defaultStyle(blue), strokeWidth: 4 },
    ),
    createLinear(
      'line',
      { x: px, y: cy },
      { x: px, y: py },
      { ...defaultStyle(orange), strokeWidth: 4 },
    ),
    box('ellipse', 40, 40, 300, 300, '', theme),
    createShape('ellipse', px - 5, py - 5, 10, 10, { ...defaultStyle(orange), fill: orange }),
    equation(383, 208, 'x', theme, 18),
    equation(170, 9, 'y', theme, 18),
    equation(228, 169, '\\theta', theme, 19),
    equation(280, 38, 'P', theme, 19),
    equation(227, 209, '\\cos\\theta', theme, 17),
    equation(298, 124, '\\sin\\theta', theme, 17),
    centered(566, 13, pick('Unit circle', 'Birim çember'), theme, 26),
    equation(566, 89, '\\theta=60^\\circ=\\frac{\\pi}{3}', theme, 26),
    equation(566, 164, 'P=(\\cos\\theta,\\sin\\theta)', theme, 26),
    equation(566, 233, 'P=\\left(\\frac12,\\frac{\\sqrt{3}}{2}\\right)', theme, 26),
    box('rectangle', 410, 290, 312, 70, '', theme, FILL.blue),
    equation(566, 325, '\\cos^2\\theta+\\sin^2\\theta=1', theme, 24),
  ];
}

function cornell(theme: TemplateTheme): Element[] {
  const cells: [number, number, number, number, string, string, string][] = [
    [
      0,
      58,
      205,
      246,
      FILL.amber,
      pick('Questions', 'Sorular'),
      pick('Which terms are new?', 'Hangi kavramlar yeni?'),
    ],
    [
      217,
      58,
      463,
      246,
      FILL.blue,
      pick('Notes', 'Ders notları'),
      pick('Key points, examples and diagrams', 'Ana fikirler, örnekler ve çizimler'),
    ],
    [
      0,
      316,
      680,
      100,
      FILL.green,
      pick('Summary', 'Özet'),
      pick('Explain the topic in your own words.', 'Konuyu kendi cümlelerinle açıkla.'),
    ],
  ];
  const elements = [label(0, 0, pick('Topic  /  Date', 'Konu  /  Tarih'), theme, 25)];
  for (const [x, y, w, h, fill, title, hint] of cells) {
    elements.push(
      box('rectangle', x, y, w, 37, title, theme, fill, 16),
      box('rectangle', x, y + 43, w, h - 43, hint, theme, 'transparent', 14),
    );
  }
  return elements;
}

function weekplan(theme: TemplateTheme): Element[] {
  const days = pick('Mon Tue Wed Thu Fri Sat Sun', 'Pzt Sal Çar Per Cum Cmt Paz').split(' ');
  const slots = [pick('Morning', 'Sabah'), pick('Afternoon', 'Öğle'), pick('Evening', 'Akşam')];
  const elements = [label(0, 0, pick('This week’s goal', 'Haftanın hedefi'), theme, 24)];
  slots.forEach((slot, i) => elements.push(centered(46, 124 + i * 80, slot, theme)));
  days.forEach((day, i) => {
    const x = 98 + i * 102;
    elements.push(box('rectangle', x, 51, 95, 43, day, theme, i < 5 ? FILL.blue : FILL.violet, 17));
    slots.forEach((_, j) => {
      const task =
        i === 0 && j === 0
          ? pick('Reading', 'Okuma')
          : i === 2 && j === 1
            ? pick('Practice', 'Soru çöz')
            : i === 5 && j === 2
              ? pick('Review', 'Tekrar')
              : '';
      elements.push(
        box(
          'rectangle',
          x,
          101 + j * 80,
          95,
          73,
          task,
          theme,
          task ? FILL.green : 'transparent',
          14,
        ),
      );
    });
  });
  return elements;
}

function mistakes(theme: TemplateTheme): Element[] {
  const elements = [label(0, 0, pick('Exam review', 'Yanlış defteri'), theme, 24)];
  const columns = [
    [pick('Topic', 'Konu'), pick('Functions', 'Fonksiyonlar'), FILL.blue],
    [pick('Mistake', 'Hata'), pick('Missed the domain', 'Tanım kümesini atladım'), FILL.red],
    [
      pick('Next step', 'Sonraki adım'),
      pick('Check constraints first', 'Önce koşulları yaz'),
      FILL.green,
    ],
    [pick('Review', 'Tekrar'), pick('Friday', 'Cuma'), FILL.amber],
  ] as const;
  columns.forEach(([title, example, fill], i) => {
    elements.push(box('rectangle', i * 182, 50, 174, 46, title, theme, fill, 17));
    for (let j = 0; j < 4; j++)
      elements.push(
        box(
          'rectangle',
          i * 182,
          104 + j * 74,
          174,
          66,
          j === 0 ? example : '',
          theme,
          'transparent',
          15,
        ),
      );
  });
  return elements;
}
