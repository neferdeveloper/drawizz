import { describe, expect, it } from 'vitest';
import {
  boundsOfElements,
  containsPoint,
  distanceToSegment,
  elementBounds,
  handlePoint,
  hitTest,
  normalizeRect,
  resizeRect,
  screenToWorld,
  worldToScreen,
  zoomAtPoint,
  viewportForBounds,
} from '../domain/geometry';
import { createFreehand, createLinear, createShape, createText } from '../domain/factory';

describe('normalizeRect', () => {
  it('flips negative sizes', () => {
    expect(normalizeRect(100, 100, -40, -20)).toEqual({ x: 60, y: 80, w: 40, h: 20 });
  });
});

describe('viewport transforms', () => {
  const vp = { x: 40, y: -20, zoom: 2 };

  it('round trips screen and world coordinates', () => {
    const world = screenToWorld(vp, 240, 180);
    const screen = worldToScreen(vp, world.x, world.y);
    expect(screen.x).toBeCloseTo(240);
    expect(screen.y).toBeCloseTo(180);
  });

  it('keeps the world point under the cursor fixed while zooming', () => {
    const before = screenToWorld(vp, 300, 200);
    const zoomed = zoomAtPoint(vp, 300, 200, 3);
    const after = screenToWorld(zoomed, 300, 200);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
  });

  it('clamps zoom to the allowed range', () => {
    expect(zoomAtPoint(vp, 0, 0, 100).zoom).toBe(8);
    expect(zoomAtPoint(vp, 0, 0, 0.00001).zoom).toBe(0.1);
  });

  it('fits content into the viewport', () => {
    const vpFit = viewportForBounds({ x: 100, y: 100, w: 400, h: 200 }, 1000, 600, 50);
    expect(vpFit.zoom).toBeLessThanOrEqual(1.4);
    const center = worldToScreen(vpFit, 300, 200);
    expect(center.x).toBeCloseTo(500, 0);
    expect(center.y).toBeCloseTo(300, 0);
  });
});

describe('resize', () => {
  const start = { x: 0, y: 0, w: 100, h: 100 };

  it('resizes from the south-east corner', () => {
    expect(resizeRect(start, 'se', { x: 150, y: 160 }, false)).toEqual({
      x: 0,
      y: 0,
      w: 150,
      h: 160,
    });
  });

  it('resizes from the north-west corner keeping the opposite corner', () => {
    const result = resizeRect(start, 'nw', { x: -30, y: -20 }, false);
    expect(result).toEqual({ x: -30, y: -20, w: 130, h: 120 });
  });

  it('keeps aspect ratio when requested', () => {
    const result = resizeRect(start, 'se', { x: 200, y: 100 }, true);
    expect(result.w / result.h).toBeCloseTo(1);
  });

  it('never collapses below the minimum size', () => {
    const result = resizeRect(start, 'se', { x: -50, y: -50 }, false);
    expect(result.w).toBeGreaterThanOrEqual(8);
    expect(result.h).toBeGreaterThanOrEqual(8);
  });

  it('returns handle positions', () => {
    expect(handlePoint(start, 'nw')).toEqual({ x: 0, y: 0 });
    expect(handlePoint(start, 'e')).toEqual({ x: 100, y: 50 });
  });
});

describe('freehand bounds', () => {
  it('derives the box from the points, repairing an inflated stored box', () => {
    const stroke = createFreehand(0, 0, [
      { x: 520, y: 290 },
      { x: 560, y: 330 },
      { x: 600, y: 300 },
    ]);
    if (stroke.type !== 'freehand') throw new Error('expected freehand');
    // Boards written by the old factory kept absolute points with a box anchored at 0.
    const legacy = {
      ...stroke,
      x: 0,
      y: 0,
      w: 600,
      h: 330,
      points: [
        { x: 520, y: 290 },
        { x: 560, y: 330 },
        { x: 600, y: 300 },
      ],
    };
    expect(elementBounds(legacy)).toEqual({ x: 520, y: 290, w: 80, h: 40 });
    expect(elementBounds(stroke)).toEqual({ x: 520, y: 290, w: 80, h: 40 });
  });
});

describe('hit testing', () => {
  const rect = { ...createShape('rectangle', 0, 0, 100, 100), id: 'r1' };
  const text = { ...createText(200, 0, 'Hi'), id: 't1' };
  const line = { ...createLinear('line', { x: 0, y: 200 }, { x: 100, y: 200 }), id: 'l1' };
  const elements = { r1: rect, t1: text, l1: line };
  const order = ['r1', 't1', 'l1'];

  it('hits shapes at their interior', () => {
    expect(hitTest(elements, order, { x: 50, y: 50 })?.id).toBe('r1');
  });

  it('hits filled shapes anywhere inside', () => {
    const filled = {
      ...createShape('rectangle', 0, 0, 100, 100, {
        stroke: '#000',
        fill: 'rgba(90, 169, 255, 0.22)',
        strokeWidth: 2,
        roughness: 'clean',
        opacity: 1,
      }),
      id: 'f1',
    };
    expect(hitTest({ f1: filled }, ['f1'], { x: 50, y: 50 })?.id).toBe('f1');
  });

  it('misses outside shapes', () => {
    expect(hitTest(elements, order, { x: 500, y: 500 })).toBeNull();
  });

  it('prefers the topmost element', () => {
    const topText = { ...createText(10, 10, 'Top'), id: 'top' };
    const withTop = { ...elements, top: topText };
    expect(hitTest(withTop, [...order, 'top'], { x: 20, y: 20 })?.id).toBe('top');
  });

  it('hits lines within tolerance', () => {
    expect(hitTest(elements, order, { x: 50, y: 204 })?.id).toBe('l1');
    expect(hitTest(elements, order, { x: 50, y: 260 })).toBeNull();
  });

  it('hits images anywhere inside their rectangle', () => {
    const image = {
      ...createShape('rectangle', 400, 400, 120, 80),
      id: 'img',
      type: 'image' as const,
      src: 'data:image/png;base64,AAAA',
    };
    expect(hitTest({ img: image }, ['img'], { x: 450, y: 440 })?.id).toBe('img');
    expect(hitTest({ img: image }, ['img'], { x: 600, y: 500 })).toBeNull();
  });

  it('skips locked elements', () => {
    const locked = { ...rect, locked: true };
    expect(hitTest({ ...elements, r1: locked }, order, { x: 50, y: 50 })?.id).not.toBe('r1');
  });

  it('prefers the nearest stroke when two lines are close', () => {
    const near = { ...createLinear('line', { x: 0, y: 0 }, { x: 200, y: 0 }), id: 'near' };
    const farOnTop = { ...createLinear('line', { x: 0, y: 9 }, { x: 200, y: 9 }), id: 'far' };
    const scene = { near, far: farOnTop };
    expect(hitTest(scene, ['near', 'far'], { x: 100, y: 1 })?.id).toBe('near');
    expect(hitTest(scene, ['near', 'far'], { x: 100, y: 8 })?.id).toBe('far');
  });

  it('hits a star on its spikes and not in the notches', () => {
    const star = { ...createShape('star', 0, 0, 100, 100), id: 's1' };
    const scene = { s1: star };
    expect(hitTest(scene, ['s1'], { x: 50, y: 2 })?.id).toBe('s1');
    expect(hitTest(scene, ['s1'], { x: 50, y: 50 })?.id).toBe('s1');
    expect(hitTest(scene, ['s1'], { x: 6, y: 6 })).toBeNull();
  });

  it('computes distance to a segment', () => {
    expect(distanceToSegment({ x: 5, y: 5 }, { x: 0, y: 0 }, { x: 10, y: 0 })).toBe(5);
  });
});

describe('bounds', () => {
  it('unions element bounds', () => {
    const a = createShape('rectangle', 0, 0, 50, 50);
    const b = createShape('rectangle', 100, 100, 50, 50);
    expect(boundsOfElements([a, b])).toEqual({ x: 0, y: 0, w: 150, h: 150 });
  });

  it('pads line bounds by stroke width', () => {
    const line = createLinear('line', { x: 0, y: 0 }, { x: 100, y: 0 });
    expect(elementBounds(line)).toEqual({ x: -1, y: -1, w: 102, h: 2 });
  });

  it('returns null for no elements', () => {
    expect(boundsOfElements([])).toBeNull();
  });

  it('detects point containment', () => {
    expect(containsPoint({ x: 0, y: 0, w: 10, h: 10 }, { x: 5, y: 5 })).toBe(true);
    expect(containsPoint({ x: 0, y: 0, w: 10, h: 10 }, { x: 11, y: 5 })).toBe(false);
  });
});
