import { describe, expect, it } from 'vitest';
import { convertExcalidraw, looksLikeExcalidraw } from '../domain/excalidraw';
import { parseImportJson } from '../domain/validate';
import { INK } from '../domain/factory';
import demoFile from '../../samples/excalidraw-demo.excalidraw?raw';

type Raw = Record<string, unknown>;

function base(overrides: Raw = {}): Raw {
  return {
    angle: 0,
    strokeColor: '#1e1e1e',
    backgroundColor: 'transparent',
    strokeWidth: 2,
    strokeStyle: 'solid',
    roughness: 1,
    opacity: 100,
    seed: 1,
    versionNonce: 1,
    locked: false,
    ...overrides,
  };
}

function shape(id: string, type: string, x: number, y: number, w: number, h: number, extra: Raw = {}) {
  return { id, type, x, y, width: w, height: h, ...base(extra), ...extra };
}

function text(id: string, x: number, y: number, value: string, extra: Raw = {}) {
  return {
    id,
    type: 'text',
    x,
    y,
    width: value.length * 10,
    height: 25,
    text: value,
    originalText: value,
    fontSize: 20,
    fontFamily: 1,
    textAlign: 'center',
    verticalAlign: 'middle',
    ...base(extra),
    ...extra,
  };
}

const sceneOf = (elements: unknown[], extra: Raw = {}) => ({
  type: 'excalidraw',
  version: 2,
  source: 'https://excalidraw.com',
  elements,
  appState: { viewBackgroundColor: '#ffffff' },
  files: {},
  ...extra,
});

describe('looksLikeExcalidraw', () => {
  it('detects a standard Excalidraw scene', () => {
    expect(looksLikeExcalidraw(sceneOf([]))).toBe(true);
    expect(looksLikeExcalidraw([shape('r1', 'rectangle', 0, 0, 10, 10)])).toBe(true);
  });

  it('does not mistake a Drawizz scene for Excalidraw', () => {
    expect(looksLikeExcalidraw({ schemaVersion: 1, elements: {}, order: [] })).toBe(false);
    expect(looksLikeExcalidraw({ hello: 'world' })).toBe(false);
  });
});

describe('convertExcalidraw', () => {
  it('converts shapes, styles and locks', () => {
    const result = convertExcalidraw(
      sceneOf([
        shape('r1', 'rectangle', 10, 20, 120, 80, { strokeColor: '#1971c2', locked: true }),
        shape('e1', 'ellipse', 200, 0, 100, 60, { backgroundColor: '#b2f2bb', fillStyle: 'solid' }),
        shape('d1', 'diamond', 400, 0, 80, 80, { roughness: 0 }),
      ]),
      'Shapes',
      'light',
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const [rectId, ellipseId, diamondId] = result.doc.order;
    const rect = result.doc.elements[rectId!]!;
    expect(rect.type).toBe('rectangle');
    expect(rect.x).toBe(10);
    expect(rect.y).toBe(20);
    expect(rect.w).toBe(120);
    expect(rect.h).toBe(80);
    expect(rect.style.stroke).toBe('#1971c2');
    expect(rect.locked).toBe(true);

    const ellipse = result.doc.elements[ellipseId!]!;
    expect(ellipse.type).toBe('ellipse');
    expect(ellipse.style.fill).toBe('#b2f2bb');

    const diamond = result.doc.elements[diamondId!]!;
    expect(diamond.type).toBe('diamond');
    expect(diamond.style.roughness).toBe('clean');
  });

  it('attaches bound container text as a shape label', () => {
    const result = convertExcalidraw(
      sceneOf([
        shape('r1', 'rectangle', 0, 0, 200, 100, { boundElements: [{ type: 'text', id: 't1' }] }),
        text('t1', 20, 30, 'Hello board', { containerId: 'r1' }),
      ]),
      'Labels',
      'light',
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.doc.order).toHaveLength(1);
    const shapeEl = result.doc.elements[result.doc.order[0]!]!;
    expect(shapeEl.type).toBe('rectangle');
    if (shapeEl.type !== 'rectangle') return;
    expect(shapeEl.label?.text).toBe('Hello board');
    expect(shapeEl.label?.fontSize).toBe(20);
  });

  it('keeps standalone text as its own element', () => {
    const result = convertExcalidraw(sceneOf([text('t1', 0, 0, 'Notes')]), 'Notes', 'light');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const el = result.doc.elements[result.doc.order[0]!]!;
    expect(el.type).toBe('text');
    if (el.type !== 'text') return;
    expect(el.text).toBe('Notes');
    expect(el.w).toBeGreaterThan(0);
  });

  it('rebinds two-point arrows to their shapes', () => {
    const result = convertExcalidraw(
      sceneOf([
        shape('a', 'rectangle', 0, 0, 100, 100),
        shape('b', 'rectangle', 300, 0, 100, 100),
        {
          id: 'arrow1',
          type: 'arrow',
          x: 100,
          y: 50,
          width: 200,
          height: 0,
          points: [
            [0, 0],
            [200, 0],
          ],
          startBinding: { elementId: 'a', focus: 0, gap: 4 },
          endBinding: { elementId: 'b', focus: 0, gap: 4 },
          startArrowhead: null,
          endArrowhead: 'arrow',
          ...base(),
        },
      ]),
      'Arrows',
      'light',
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const arrowEl = result.doc.elements[result.doc.order[2]!]!;
    expect(arrowEl.type).toBe('arrow');
    if (arrowEl.type !== 'arrow') return;
    const aId = result.doc.order[0]!;
    const bId = result.doc.order[1]!;
    expect(arrowEl.startBinding?.elementId).toBe(aId);
    expect(arrowEl.endBinding?.elementId).toBe(bId);
    expect(arrowEl.points).toHaveLength(2);
    expect(arrowEl.x).toBeCloseTo(104, 1);
    expect(arrowEl.x + arrowEl.points[1]!.x).toBeCloseTo(296, 1);
  });

  it('keeps multi-segment arrows as static paths and warns', () => {
    const result = convertExcalidraw(
      sceneOf([
        shape('a', 'rectangle', 0, 0, 100, 100),
        shape('b', 'rectangle', 300, 300, 100, 100),
        {
          id: 'elbow',
          type: 'arrow',
          x: 100,
          y: 50,
          width: 300,
          height: 300,
          points: [
            [0, 0],
            [150, 0],
            [150, 250],
            [300, 250],
          ],
          startBinding: { elementId: 'a', focus: 0, gap: 4 },
          endBinding: { elementId: 'b', focus: 0, gap: 4 },
          startArrowhead: null,
          endArrowhead: 'arrow',
          ...base(),
        },
      ]),
      'Elbow',
      'light',
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const arrowEl = result.doc.elements[result.doc.order[2]!]!;
    expect(arrowEl.type).toBe('arrow');
    if (arrowEl.type !== 'arrow') return;
    expect(arrowEl.points).toHaveLength(4);
    expect(arrowEl.startBinding).toBeUndefined();
    expect(arrowEl.endBinding).toBeUndefined();
    expect(result.warnings.join(' ')).toContain('multi-segment');
  });

  it('converts freedraw strokes', () => {
    const result = convertExcalidraw(
      sceneOf([
        {
          id: 'f1',
          type: 'freedraw',
          x: 50,
          y: 60,
          width: 40,
          height: 20,
          points: [
            [0, 0],
            [10, 5],
            [20, 2],
            [40, 20],
          ],
          ...base({ strokeColor: '#e03131' }),
        },
      ]),
      'Ink',
      'light',
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const el = result.doc.elements[result.doc.order[0]!]!;
    expect(el.type).toBe('freehand');
    if (el.type !== 'freehand') return;
    expect(el.points).toHaveLength(4);
    expect(el.x).toBe(50);
    expect(el.style.stroke).toBe('#e03131');
  });

  it('imports embedded images with their crop rectangle', () => {
    const src =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    const result = convertExcalidraw(
      sceneOf(
        [
          {
            id: 'img1',
            type: 'image',
            x: 24,
            y: 32,
            width: 180,
            height: 120,
            fileId: 'file1',
            status: 'saved',
            crop: { x: 0, y: 0, width: 32, height: 32, naturalWidth: 64, naturalHeight: 64 },
            ...base(),
          },
        ],
        {
          files: {
            file1: {
              id: 'file1',
              mimeType: 'image/png',
              dataURL: src,
              created: 1,
              lastRetrieved: 1,
            },
          },
        },
      ),
      'Picture',
      'light',
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.warnings).toHaveLength(0);
    const image = result.doc.elements[result.doc.order[0]!]!;
    expect(image.type).toBe('image');
    if (image.type !== 'image') return;
    expect(image.src).toBe(src);
    expect(image.w).toBe(180);
    expect(image.h).toBe(120);
    expect(image.crop).toEqual({ x: 0, y: 0, w: 32, h: 32, naturalW: 64, naturalH: 64 });
  });

  it('keeps a placeholder for images whose pixels are missing and skips unsupported elements', () => {
    const result = convertExcalidraw(
      sceneOf([
        shape('r1', 'rectangle', 0, 0, 100, 100),
        { id: 'img', type: 'image', x: 40, y: 60, width: 320, height: 200, ...base() },
        { id: 'frame', type: 'frame', x: 0, y: 0, width: 10, height: 10, ...base() },
      ]),
      'Mixed',
      'light',
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.doc.order).toHaveLength(2);
    const placeholder = result.doc.elements[result.doc.order[1]!]!;
    expect(placeholder.type).toBe('image');
    if (placeholder.type !== 'image') return;
    expect(placeholder.src.startsWith('data:image/svg+xml;base64,')).toBe(true);
    expect(placeholder.x).toBe(40);
    expect(placeholder.y).toBe(60);
    expect(placeholder.w).toBe(320);
    expect(placeholder.h).toBe(200);
    expect(result.warnings.join(' ')).toContain('image');
    expect(result.warnings.join(' ')).toContain('unsupported');
  });

  it('warns when a stroke sits where the file deleted an image', () => {
    const stroke = {
      id: 's1',
      type: 'freedraw',
      x: 120,
      y: 130,
      width: 40,
      height: 20,
      points: [
        [0, 0],
        [20, 10],
        [40, 20],
      ],
      ...base(),
    };
    const removedImage = {
      id: 'gone',
      type: 'image',
      x: 100,
      y: 100,
      width: 300,
      height: 200,
      isDeleted: true,
      fileId: 'nofile',
      ...base(),
    };
    const result = convertExcalidraw(
      sceneOf([shape('r1', 'rectangle', 0, 0, 50, 50), stroke, removedImage]),
      'Strays',
      'light',
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.doc.order).toHaveLength(2);
    expect(result.warnings.join(' ')).toContain('deleted image');
  });

  it('keeps dashed strokes and warns about patterned fills', () => {
    const result = convertExcalidraw(
      sceneOf([
        shape('r1', 'rectangle', 0, 0, 100, 100, {
          strokeStyle: 'dashed',
          backgroundColor: '#ffc9c9',
          fillStyle: 'hachure',
        }),
      ]),
      'Styles',
      'light',
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.doc.elements[result.doc.order[0]!]!.style.strokeStyle).toBe('dashed');
    expect(result.warnings.join(' ')).toContain('patterned');
  });

  it('keeps the outermost Excalidraw group', () => {
    const result = convertExcalidraw(
      sceneOf([
        shape('r1', 'rectangle', 0, 0, 50, 50, { groupIds: ['inner', 'outer'] }),
        shape('r2', 'rectangle', 80, 0, 50, 50, { groupIds: ['outer'] }),
        shape('r3', 'rectangle', 160, 0, 50, 50, { groupIds: [] }),
      ]),
      'Groups',
      'light',
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const [a, b, c] = result.doc.order.map((id) => result.doc.elements[id]!.groupId);
    expect(a).toBeTruthy();
    expect(b).toBe(a);
    expect(c).toBeUndefined();
  });

  it('adjusts near-black strokes for the dark theme', () => {
    const result = convertExcalidraw(
      sceneOf([shape('r1', 'rectangle', 0, 0, 100, 100, { strokeColor: '#000000' })]),
      'Contrast',
      'dark',
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const el = result.doc.elements[result.doc.order[0]!]!;
    expect(el.style.stroke).toBe(INK.dark);
    expect(result.warnings.join(' ')).toContain('stroke color');
  });

  it('keeps dark strokes on light fills so labels stay readable', () => {
    const result = convertExcalidraw(
      sceneOf([
        shape('r1', 'rectangle', 0, 0, 100, 100, {
          strokeColor: '#1e1e1e',
          backgroundColor: '#ffec99',
          fillStyle: 'solid',
        }),
      ]),
      'Readable',
      'dark',
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const el = result.doc.elements[result.doc.order[0]!]!;
    expect(el.style.stroke).toBe('#1e1e1e');
    expect(el.style.fill).toBe('#ffec99');
    expect(result.warnings.join(' ')).not.toContain('stroke color');
  });

  it('darkens low-contrast strokes on light fills and keeps the hue', () => {
    const result = convertExcalidraw(
      sceneOf([
        shape('r1', 'rectangle', 0, 0, 100, 100, {
          strokeColor: '#2f9e44',
          backgroundColor: '#b2f2bb',
          fillStyle: 'solid',
        }),
      ]),
      'Legible',
      'dark',
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const el = result.doc.elements[result.doc.order[0]!]!;
    expect(el.style.stroke).not.toBe('#2f9e44');
    expect(result.warnings.join(' ')).toContain('stroke color');
    const channels = [1, 3, 5].map((i) => parseInt(el.style.stroke.slice(i, i + 2), 16));
    expect(channels[1]!).toBeGreaterThan(channels[0]!);
    expect(channels[1]!).toBeGreaterThan(channels[2]!);
  });

  it('rejects non-Excalidraw input and empty scenes', () => {
    const invalid = convertExcalidraw({ hello: 'world' }, 'Nope');
    expect(invalid.ok).toBe(false);

    const empty = convertExcalidraw(sceneOf([]), 'Empty');
    expect(empty.ok).toBe(false);
  });

  it('fills a readable viewport for the imported board', () => {
    const result = convertExcalidraw(
      sceneOf([shape('r1', 'rectangle', 0, 0, 400, 300)]),
      'View',
      'light',
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.doc.appState.viewport.zoom).toBeGreaterThan(0);
    expect(result.doc.appState.viewport.zoom).toBeLessThanOrEqual(1.4);
  });
});

describe('Excalidraw import through the file parser', () => {
  it('uses the file name, marks the source and fit flag', () => {
    const parsed = parseImportJson(
      JSON.stringify(sceneOf([shape('r1', 'rectangle', 0, 0, 100, 50)])),
      { fileName: 'sketch-ideas.excalidraw', theme: 'light' },
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.result.source).toBe('excalidraw');
    expect(parsed.result.fit).toBe(true);
    expect(parsed.result.scenes[0]!.name).toBe('sketch ideas');
  });

  it('rejects an Excalidraw library file', () => {
    const parsed = parseImportJson(
      JSON.stringify({ type: 'excalidrawlib', version: 2, libraryItems: [] }),
    );
    expect(parsed.ok).toBe(false);
  });

  it('imports the bundled sample .excalidraw fixture cleanly', () => {
    const parsed = parseImportJson(demoFile, {
      fileName: 'excalidraw-demo.excalidraw',
      theme: 'light',
    });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.result.source).toBe('excalidraw');
    expect(parsed.result.scenes[0]!.name).toBe('excalidraw demo');
    expect(parsed.result.scenes[0]!.order).toHaveLength(8);

    const doc = parsed.result.scenes[0]!;
    const shapes = doc.order
      .map((id) => doc.elements[id]!)
      .filter((el) => el.type === 'rectangle' || el.type === 'ellipse' || el.type === 'diamond');
    expect(shapes.map((el) => ('label' in el ? el.label?.text : undefined))).toEqual([
      'Capture idea',
      'Sketch flow',
      'Ship it',
    ]);

    const arrows = doc.order
      .map((id) => doc.elements[id]!)
      .filter((el) => el.type === 'arrow');
    expect(arrows).toHaveLength(2);
    for (const arrow of arrows) {
      if (arrow.type !== 'arrow') continue;
      expect(arrow.startBinding).toBeDefined();
      expect(arrow.endBinding).toBeDefined();
    }

    const warnings = parsed.result.warnings.join(' ');
    expect(doc.order.some((id) => doc.elements[id]!.style.strokeStyle)).toBe(true);
    expect(warnings).toContain('patterned');
  });
});
