import { createSampleScene } from '../samples/sample-scene';
import {
  createFormula,
  createLinear,
  createPyramid,
  createShape,
  createText,
  defaultStyle,
  inkForTheme,
  mutedForTheme,
} from './factory';
import { getActiveLang } from '../i18n';
import type { Element, Point, ShapeElement, ShapeKind, Style, TextElement } from './types';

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

/** A point `dist` px away from `a`, walking towards `b`. */
function pull(a: Point, b: Point, dist: number): Point {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  return { x: a.x + (dx / len) * dist, y: a.y + (dy / len) * dist };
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

function flowchart(theme: TemplateTheme): Element[] {
  const out: Element[] = [];
  const cx = 120;
  out.push(box('ellipse', cx - 90, 0, 180, 72, pick('Start', 'Başlangıç'), theme, FILL.green));
  out.push(arrow(cx, 72, cx, 112, theme));
  out.push(box('rectangle', cx - 110, 112, 220, 84, pick('Process', 'İşlem'), theme, FILL.blue));
  out.push(arrow(cx, 196, cx, 236, theme));
  out.push(box('diamond', cx - 105, 236, 210, 120, pick('Decision?', 'Karar?'), theme, FILL.amber));
  out.push(arrow(cx, 356, cx, 396, theme));
  out.push(
    box('rectangle', cx - 110, 396, 220, 84, pick('Another step', 'Başka işlem'), theme, FILL.blue),
  );
  out.push(arrow(cx, 480, cx, 520, theme));
  out.push(box('ellipse', cx - 90, 520, 180, 72, pick('End', 'Bitiş'), theme, FILL.red));
  out.push(arrow(cx + 105, 296, cx + 260, 296, theme));
  out.push(
    box('rectangle', cx + 260, 254, 190, 84, pick('Side path', 'Yan yol'), theme, FILL.violet),
  );
  out.push(line(cx + 355, 338, cx + 355, 556, theme));
  out.push(arrow(cx + 355, 556, cx + 90, 556, theme));
  return out;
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
  const out: Element[] = [];
  const cx = 300;
  const cy = 220;
  const hubW = 200;
  const hubH = 90;
  const branchW = 170;
  const branchH = 68;
  out.push(
    box(
      'ellipse',
      cx - hubW / 2,
      cy - hubH / 2,
      hubW,
      hubH,
      pick('Central idea', 'Merkez fikir'),
      theme,
      FILL.blue,
      17,
    ),
  );
  const branches = [
    { dx: -260, dy: -160, text: pick('Branch 1', 'Dal 1'), fill: FILL.green },
    { dx: 0, dy: -200, text: pick('Branch 2', 'Dal 2'), fill: FILL.amber },
    { dx: 260, dy: -160, text: pick('Branch 3', 'Dal 3'), fill: FILL.violet },
    { dx: -260, dy: 160, text: pick('Branch 4', 'Dal 4'), fill: FILL.violet },
    { dx: 0, dy: 200, text: pick('Branch 5', 'Dal 5'), fill: FILL.green },
    { dx: 260, dy: 160, text: pick('Branch 6', 'Dal 6'), fill: FILL.amber },
  ];
  for (const b of branches) {
    const bx = cx + b.dx - branchW / 2;
    const by = cy + b.dy - branchH / 2;
    out.push(box('rectangle', bx, by, branchW, branchH, b.text, theme, b.fill, 14));
    // Run the connector rim-to-border so it never cuts through the hub or the card.
    const centre = { x: cx + b.dx, y: cy + b.dy };
    const start = ellipseRim(cx, cy, hubW / 2, hubH / 2, centre);
    const end = boxBorder(centre, branchW, branchH, { x: cx, y: cy });
    const a = pull(start, end, 4);
    const bb = pull(end, start, 6);
    out.push(arrow(a.x, a.y, bb.x, bb.y, theme));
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
  const out: Element[] = [];
  const topW = 220;
  out.push(
    box(
      'rectangle',
      300 - topW / 2,
      0,
      topW,
      80,
      pick('General manager', 'Genel Müdür'),
      theme,
      FILL.blue,
      16,
    ),
  );
  const childY = 190;
  const positions = [90, 300, 510];
  out.push(line(300, 80, 300, 130, theme));
  out.push(line(90, 130, 510, 130, theme));
  positions.forEach((x, index) => {
    out.push(line(x, 130, x, childY, theme));
    out.push(
      box(
        'rectangle',
        x - 80,
        childY,
        160,
        76,
        pick(`Team ${index + 1}`, `Birim ${index + 1}`),
        theme,
        FILL.teal,
        14,
      ),
    );
  });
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
  out.push(label(160, 470, pick('SWOT analysis', 'SWOT analizi'), theme, 18));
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

export const TEMPLATES: TemplateDef[] = [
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

/**
 * Icebreaker / warm-up board: one prompt ellipse, then four conversation cards in a
 * single row beneath it. A row keeps every connector above the cards, so no shaft can
 * cut through a neighbouring card the way a radial layout did.
 */
function icebreaker(theme: TemplateTheme): Element[] {
  const out: Element[] = [];
  const cardW = 200;
  const cardH = 96;
  const gap = 24;
  const rowW = 4 * cardW + 3 * gap;
  const hubCX = rowW / 2;
  out.push(label(0, -56, pick('Icebreaker', 'Buz kırıcı'), theme, 24));
  out.push(
    box(
      'ellipse',
      hubCX - 170,
      10,
      340,
      104,
      pick('One thing about me', 'Beni tanıtan bir şey'),
      theme,
      FILL.violet,
      17,
    ),
  );
  const prompts: Array<[string, string]> = [
    [pick('A place I love', 'Sevdiğim bir yer'), FILL.blue],
    [pick('A skill I bring', 'Getirdiğim bir beceri'), FILL.green],
    [pick('A tiny win', 'Küçük bir başarı'), FILL.amber],
    [pick('A current worry', 'Aklımdaki bir konu'), FILL.red],
  ];
  const cy = 62;
  const cardY = 216;
  prompts.forEach(([text, fill], index) => {
    const x = index * (cardW + gap);
    out.push(box('rectangle', x, cardY, cardW, cardH, text, theme, fill, 15));
    const centre = { x: x + cardW / 2, y: cardY + cardH / 2 };
    const start = ellipseRim(hubCX, cy, 170, 52, centre);
    const end = boxBorder(centre, cardW, cardH, { x: hubCX, y: cy });
    const a = pull(start, end, 6);
    const b = pull(end, start, 6);
    out.push(arrow(a.x, a.y, b.x, b.y, theme));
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
  out.push(label(0, -40, pick('Sprint plan', 'Sprint planı'), theme, 24));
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
          220 + slot * 250,
          y,
          230,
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
  const out: Element[] = [];
  out.push(label(0, -40, pick('OKRs', 'OKR'), theme, 24));
  out.push(box('rectangle', 170, 0, 380, 92, pick('Objective', 'Hedef'), theme, FILL.violet, 18));
  const results = [
    pick('Key result 1', 'Anahtar sonuç 1'),
    pick('Key result 2', 'Anahtar sonuç 2'),
    pick('Key result 3', 'Anahtar sonuç 3'),
  ];
  out.push(line(360, 92, 360, 150, theme));
  out.push(line(130, 150, 590, 150, theme));
  results.forEach((text, index) => {
    const x = 30 + index * 230;
    out.push(line(x + 100, 150, x + 100, 200, theme));
    out.push(box('rectangle', x, 200, 200, 100, text, theme, FILL.teal, 14));
  });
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
  out.push(label(0, -40, pick('RAID log', 'RAID kaydı'), theme, 24));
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
  const spineY = 230;
  out.push(line(0, spineY, 640, spineY, theme));
  out.push(arrow(640, spineY, 780, spineY, theme));
  out.push(
    box('rectangle', 780, spineY - 46, 210, 92, pick('Problem', 'Sorun'), theme, FILL.red, 16),
  );
  const ribs = [
    { x: 140, dir: -1, text: pick('People', 'İnsan') },
    { x: 320, dir: 1, text: pick('Process', 'Yöntem') },
    { x: 500, dir: -1, text: pick('Machine', 'Makine') },
  ];
  for (const rib of ribs) {
    const tipY = spineY + rib.dir * 150;
    out.push(line(rib.x, spineY, rib.x + 100, tipY - rib.dir * 32, theme));
    out.push(box('rectangle', rib.x + 15, tipY - 32, 170, 64, rib.text, theme, FILL.blue, 18));
  }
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
  out.push(box('diamond', 220, 0, 220, 120, pick('Condition?', 'Koşul?'), theme, FILL.amber, 15));
  out.push(line(330, 120, 330, 170, theme));
  out.push(line(150, 170, 510, 170, theme));
  const branches = [
    { x: 60, text: pick('Yes', 'Evet'), fill: FILL.green },
    { x: 420, text: pick('No', 'Hayır'), fill: FILL.red },
  ];
  for (const branch of branches) {
    out.push(line(branch.x + 90, 170, branch.x + 90, 230, theme));
    out.push(box('rectangle', branch.x, 230, 180, 84, branch.text, theme, branch.fill, 16));
    out.push(arrow(branch.x + 90, 314, branch.x + 90, 380, theme));
    out.push(
      box('rectangle', branch.x, 380, 180, 84, pick('Outcome', 'Sonuç'), theme, FILL.blue, 14),
    );
  }
  return out;
}

function retro(theme: TemplateTheme): Element[] {
  const out: Element[] = [];
  out.push(label(0, -34, pick('Sprint retrospective', 'Sprint değerlendirmesi'), theme, 22));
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

/**
 * Brainstorm: the idea hub on top, then one row of five capture cards underneath. A
 * single row means every connector runs through empty space between the hub and the
 * cards, instead of crossing the staggered neighbours the old layout produced.
 */
function brainstorm(theme: TemplateTheme): Element[] {
  const out: Element[] = [];
  const cardW = 160;
  const cardH = 84;
  const gap = 22;
  const rowW = 5 * cardW + 4 * gap;
  const hubW = 240;
  const hubH = 90;
  const hubCX = rowW / 2;
  out.push(label(0, -34, pick('Brainstorm', 'Fikir fırtınası'), theme, 22));
  out.push(
    box(
      'ellipse',
      hubCX - hubW / 2,
      20,
      hubW,
      hubH,
      pick('Big idea', 'Ana fikir'),
      theme,
      FILL.violet,
      17,
    ),
  );
  const fills = [FILL.blue, FILL.amber, FILL.green, FILL.teal, FILL.red];
  const cy = 20 + hubH / 2;
  const cardY = 200;
  for (let index = 0; index < 5; index++) {
    const x = index * (cardW + gap);
    out.push(
      box(
        'rectangle',
        x,
        cardY,
        cardW,
        cardH,
        pick(`Idea ${index + 1}`, `Fikir ${index + 1}`),
        theme,
        fills[index]!,
        16,
      ),
    );
    const centre = { x: x + cardW / 2, y: cardY + cardH / 2 };
    const start = ellipseRim(hubCX, cy, hubW / 2, hubH / 2, centre);
    const end = boxBorder(centre, cardW, cardH, { x: hubCX, y: cy });
    const a = pull(start, end, 6);
    const b = pull(end, start, 4);
    out.push(arrow(a.x, a.y, b.x, b.y, theme));
  }
  return out;
}

function userJourney(theme: TemplateTheme): Element[] {
  const out: Element[] = [];
  out.push(label(0, -34, pick('User journey', 'Kullanıcı yolculuğu'), theme, 22));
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
    const x = index * 210;
    out.push(
      box('rectangle', x, 0, 196, 54, stage, theme, index % 2 === 0 ? FILL.blue : FILL.teal, 15),
    );
    if (index < stages.length - 1) {
      out.push(arrow(x + 196, 27, x + 210, 27, theme));
    }
    out.push(box('rectangle', x, 88, 196, 116, steps[index]!, theme, FILL.violet, 14));
    out.push(arrow(x + 98, 54, x + 98, 88, theme));
    out.push(box('rectangle', x, 240, 196, 74, pick('Emotion', 'Duygu'), theme, FILL.amber, 13));
    out.push(line(x + 98, 204, x + 98, 240, theme));
  });
  return out;
}

function prosCons(theme: TemplateTheme): Element[] {
  const out: Element[] = [];
  out.push(
    label(0, -34, pick('Decision: option A vs B', 'Karar: A seçeneği / B seçeneği'), theme, 22),
  );
  out.push(box('rectangle', 190, 0, 340, 96, pick('Decision', 'Karar'), theme, FILL.violet, 18));
  out.push(box('rectangle', 0, 160, 340, 96, pick('Pros', 'Artılar'), theme, FILL.green, 17));
  out.push(box('rectangle', 380, 160, 340, 96, pick('Cons', 'Eksiler'), theme, FILL.red, 17));
  out.push(arrow(320, 96, 170, 160, theme));
  out.push(arrow(400, 96, 550, 160, theme));
  out.push(
    box(
      'rectangle',
      190,
      300,
      340,
      96,
      pick('Decision made', 'Verilen karar'),
      theme,
      FILL.blue,
      16,
    ),
  );
  out.push(arrow(170, 256, 320, 300, theme));
  out.push(arrow(550, 256, 400, 300, theme));
  return out;
}

export const STRATEGY_CANVAS_SOURCES = {
  businessmodel: [{ name: 'Strategyzer.com', href: 'https://www.strategyzer.com/' }],
  lean: [
    { name: 'Ash Maurya / LEANSpark', href: 'https://leanspark.ai/leancanvas' },
    { name: 'Strategyzer.com', href: 'https://www.strategyzer.com/' },
  ],
} as const;

// Both canvases use a five-column grid. Columns two and four are split
// vertically, and the two financial blocks each span half of the grid.
function strategyCanvas(
  theme: TemplateTheme,
  title: string,
  blocks: [string, string][],
  source: keyof typeof STRATEGY_CANVAS_SOURCES,
) {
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
  // Keep the credit on inserted boards and in image exports, not just in the gallery.
  STRATEGY_CANVAS_SOURCES[source].forEach(({ name, href }, index) => {
    const credit = name === 'Strategyzer.com' ? name : name + ' (' + href + ')';
    out.push(label(0, height + gap + 162 + index * 26, credit, theme, 16));
  });
  return out;
}

function businessModel(theme: TemplateTheme): Element[] {
  return strategyCanvas(
    theme,
    pick('Business Model Canvas', 'İş modeli tuvali'),
    [
      [pick('Key partners', 'Kilit ortaklar'), FILL.blue],
      [pick('Key activities', 'Kilit faaliyetler'), FILL.teal],
      [pick('Key resources', 'Kilit kaynaklar'), FILL.teal],
      [pick('Value propositions', 'Değer önerisi'), FILL.violet],
      [pick('Customer relations', 'Müşteri ilişkileri'), FILL.green],
      [pick('Channels', 'Kanallar'), FILL.green],
      [pick('Customer segments', 'Müşteri segmentleri'), FILL.amber],
      [pick('Cost structure', 'Maliyet yapısı'), FILL.red],
      [pick('Revenue streams', 'Gelir akışları'), FILL.amber],
    ],
    'businessmodel',
  );
}

function leanCanvas(theme: TemplateTheme): Element[] {
  return strategyCanvas(
    theme,
    pick('Lean Canvas', 'Yalın tuval'),
    [
      [pick('Problem', 'Problem'), FILL.red],
      [pick('Solution', 'Çözüm'), FILL.green],
      [pick('Key metrics', 'Kilit metrikler'), FILL.green],
      [pick('Unique value proposition', 'Benzersiz değer önerisi'), FILL.violet],
      [pick('Unfair advantage', 'Kopyalanamaz avantaj'), FILL.blue],
      [pick('Channels', 'Kanallar'), FILL.blue],
      [pick('Customer segments', 'Müşteri segmentleri'), FILL.amber],
      [pick('Cost structure', 'Maliyet yapısı'), FILL.red],
      [pick('Revenue streams', 'Gelir akışları'), FILL.teal],
    ],
    'lean',
  );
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
  const out: Element[] = [];
  out.push(label(0, -62, pick('System architecture', 'Sistem mimarisi'), theme, 24));
  const centreX = 360;
  out.push(
    box(
      'rectangle',
      centreX - 240,
      0,
      200,
      76,
      pick('Web app', 'Web uygulaması'),
      theme,
      FILL.blue,
      15,
    ),
  );
  out.push(
    box(
      'rectangle',
      centreX + 40,
      0,
      200,
      76,
      pick('Mobile app', 'Mobil uygulama'),
      theme,
      FILL.blue,
      15,
    ),
  );
  out.push(
    box(
      'rectangle',
      centreX - 130,
      148,
      260,
      76,
      pick('API gateway', 'API geçidi'),
      theme,
      FILL.violet,
      16,
    ),
  );
  out.push(arrow(centreX - 140, 76, centreX - 90, 148, theme));
  out.push(arrow(centreX + 140, 76, centreX + 90, 148, theme));
  const services = [
    pick('Auth', 'Kimlik'),
    pick('Core', 'Çekirdek'),
    pick('Notifications', 'Bildirim'),
  ];
  services.forEach((text, index) => {
    const x = centreX - 308 + index * 216;
    out.push(box('rectangle', x, 296, 184, 76, text, theme, FILL.teal, 15));
    out.push(arrow(centreX, 224, x + 92, 296, theme));
  });
  out.push(
    box(
      'rectangle',
      centreX - 130,
      444,
      260,
      76,
      pick('Database', 'Veritabanı'),
      theme,
      FILL.green,
      16,
    ),
  );
  services.forEach((_, index) => {
    const x = centreX - 308 + index * 216;
    out.push(line(x + 92, 372, x + 92, 408, theme));
  });
  out.push(line(centreX - 216, 408, centreX + 216, 408, theme));
  out.push(line(centreX, 408, centreX, 444, theme));
  return out;
}

/** Lo-fi browser wireframe, the first frame of every product sketch. */
function wireframe(theme: TemplateTheme): Element[] {
  const out: Element[] = [];
  out.push(label(0, -56, pick('Low-fi wireframe', 'Kaba taslak ekran'), theme, 24));
  out.push(box('rectangle', 0, 0, 760, 520, '', theme, 'transparent'));
  out.push(box('rectangle', 0, 0, 760, 64, '', theme, FILL.blue));
  out.push(caption(16, 20, 120, pick('Logo', 'Logo'), theme, 14));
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
  out.push(box('rectangle', 210, 396, 250, 44, '', theme, FILL.green));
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
  const out: Element[] = [];
  out.push(label(0, -56, pick('Persona', 'Persona'), theme, 24));
  out.push(box('rectangle', 0, 0, 300, 250, pick('Goals', 'Hedefler'), theme, FILL.green, 16));
  out.push(
    box('rectangle', 312, 0, 300, 250, pick('Frustrations', 'Zorluklar'), theme, FILL.red, 16),
  );
  out.push(
    box('rectangle', 0, 262, 300, 250, pick('Behaviours', 'Davranışlar'), theme, FILL.blue, 16),
  );
  out.push(
    box('rectangle', 312, 262, 300, 250, pick('Needs', 'İhtiyaçlar'), theme, FILL.amber, 16),
  );
  out.push(box('rectangle', 660, 0, 260, 512, '', theme, 'transparent'));
  out.push(
    box('ellipse', 700, 30, 180, 180, pick('Persona name', 'Persona adı'), theme, FILL.violet, 16),
  );
  out.push(label(700, 236, pick('Role', 'Rol'), theme, 14));
  out.push(label(700, 268, pick('Age / location', 'Yaş / konum'), theme, 14));
  out.push(label(700, 300, pick('One quote', 'Bir alıntı'), theme, 14));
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
