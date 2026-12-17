import {
  createId,
  createFreehand,
  createLinear,
  createShape,
  createText,
  defaultStyle,
  mutedForTheme,
  inkForTheme,
} from '../domain/factory';
import { boundsOfElements, viewportForBounds } from '../domain/geometry';
import { syncBindings } from '../domain/bindings';
import { SCHEMA_VERSION, type Element, type SceneDoc } from '../domain/types';
import type { Lang } from '../i18n';

const copy = {
  tr: {
    name: 'Fikirden ürüne',
    title: 'Bir fikrin yolculuğu',
    steps: ['Keşfet', 'Tasarla', 'Paylaş'],
    questions: ['Kimin neye ihtiyacı var?', 'İlk taslak nasıl görünür?', 'Ne öğrendik?'],
    note: 'Geri bildirimle yeniden dene!',
  },
  en: {
    name: 'Sample board — Idea to launch',
    title: 'The journey of an idea',
    steps: ['Explore', 'Design', 'Share'],
    questions: ['Who needs what?', 'What could it look like?', 'What did we learn?'],
    note: 'Try again with feedback!',
  },
};

export function createSampleScene(theme: 'dark' | 'light' = 'dark', lang: Lang = 'en'): SceneDoc {
  const words = copy[lang];
  const dark = theme === 'dark';
  const ink = inkForTheme(theme);
  const blue = dark ? '#a6aeff' : '#5259d9';
  const muted = mutedForTheme(theme);
  const now = new Date().toISOString();
  const scene: SceneDoc = {
    schemaVersion: SCHEMA_VERSION,
    id: 'sample_scene',
    name: words.name,
    createdAt: now,
    updatedAt: now,
    isSample: true,
    elements: {},
    order: [],
    appState: { viewport: { x: 0, y: 0, zoom: 1 }, grid: true, snap: true },
  };
  const add = (el: Element) => {
    scene.elements[el.id] = el;
    scene.order.push(el.id);
  };
  function label(
    x: number,
    y: number,
    w: number,
    text: string,
    size: number,
    color: string,
    hand = false,
  ) {
    const el = createText(x - w / 2, y, text, defaultStyle(color), size);
    if (el.type !== 'text') return;
    el.w = w;
    el.align = 'center';
    el.fontFamily = hand ? 'hand' : 'sans';
    add(el);
  }
  // Local pen coordinates keep the illustrations editable and exportable.
  function draw(x: number, y: number, color: string, lines: number[][], width = 3) {
    for (const line of lines) {
      const points = [];
      for (let i = 0; i < line.length; i += 2) points.push({ x: line[i]!, y: line[i + 1]! });
      add(createFreehand(x, y, points, { ...defaultStyle(color), strokeWidth: width }));
    }
  }
  draw(414, 75, blue, [[-158, 0, -60, -9, 42, -6, 157, 0, 119, -1, 42, 1, -56, 5]], 3);
  draw(104, 141, dark ? '#ffcb56' : '#d48b12', [
    [
      -8, 24, -9, 14, -22, 1, -23, -16, -11, -28, 6, -29, 21, -20, 23, -7, 18, 5, 8, 14, 8, 24, -9,
      24,
    ],
    [-8, 31, 6, 30],
    [-4, 37, 3, 37],
    [-3, 21, -6, 1, 0, 9, 7, 0, 3, 21],
    [-35, -4, -45, -4],
    [-29, -28, -36, -35],
    [-1, -40, 0, -50],
    [28, -28, 36, -36],
    [34, -4, 44, -5],
  ]);
  draw(414, 141, blue, [
    [-34, 18, -34, -23, -34, -23, 24, -24, 24, -24, 26, 18, 26, 18, -34, 18],
    [-34, -11, 23, -12],
    [-27, -17, -26, -17],
    [-19, -17, -18, -17],
    [-23, -2, -23, 10, -23, 10, -10, 10, -10, 10, -10, -2, -10, -2, -23, -2],
    [-1, 0, 16, -1],
    [-1, 8, 10, 8],
    [-21, 27, 36, 28, 36, 28, 35, -12],
  ]);
  draw(724, 141, dark ? '#5bdfb7' : '#0c967e', [
    [-37, -2, 36, -32, 36, -32, 17, 29, 17, 29, -10, 9, -10, 9, 35, -31, -9, 9, -9, 9, -37, -2],
    [-9, 10, -9, 29, -9, 29, 1, 18],
    [-24, 22, -36, 33],
    [-34, 15, -40, 20],
  ]);
  const ids = [createId('step'), createId('step'), createId('step')];
  const fills = dark ? ['#53432b', '#323664', '#183f3e'] : ['#ffedb2', '#e0e2ff', '#c6f4e5'];
  const strokes = dark ? ['#ffda7c', '#c0c5ff', '#80ead1'] : ['#895314', '#4147af', '#106b5a'];
  for (let i = 0; i < 3; i++) {
    const el = createShape('rectangle', i * 310, 201, 208, 92, {
      ...defaultStyle(strokes[i]),
      fill: fills[i]!,
      strokeWidth: 2,
    });
    el.id = ids[i]!;
    if (el.type === 'rectangle')
      el.label = { text: words.steps[i]!, fontSize: 33, fontFamily: 'hand', align: 'center' };
    add(el);
    if (i === 2) break;
    const arrow = createLinear(
      'arrow',
      { x: i * 310 + 220, y: 247 },
      { x: i * 310 + 298, y: 247 },
      defaultStyle(muted),
    );
    if (arrow.type === 'arrow') {
      arrow.startBinding = { elementId: ids[i]!, anchor: 'right', gap: 14 };
      arrow.endBinding = { elementId: ids[i + 1]!, anchor: 'left', gap: 14 };
    }
    add(arrow);
  }
  draw(
    0,
    348,
    blue,
    [
      [724, 0, 718, 46, 662, 68, 579, 71],
      [250, 71, 166, 68, 111, 46, 104, 1],
      [90, 21, 104, 0, 104, 0, 122, 18],
    ],
    2.5,
  );
  label(414, 400, 320, words.note, 24, blue, true);
  words.questions.forEach((q, i) => label(104 + i * 310, 307, 208, q, 15, muted));
  label(414, 0, 540, words.title, 50, ink, true);
  scene.elements = syncBindings(scene);
  scene.appState.viewport = viewportForBounds(
    boundsOfElements(Object.values(scene.elements)),
    1180,
    700,
    90,
    1.1,
  );
  return scene;
}
