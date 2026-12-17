import { describe, expect, it } from 'vitest';
import {
  createFreehand,
  createId,
  createLinear,
  createScene,
  createShape,
  createText,
  defaultStyle,
  estimateTextHeight,
  estimateTextWidth,
} from '../domain/factory';
import { SCHEMA_VERSION } from '../domain/types';

describe('factory', () => {
  it('creates unique ids', () => {
    const ids = new Set(Array.from({ length: 200 }, () => createId('t')));
    expect(ids.size).toBe(200);
  });

  it('creates a valid empty scene', () => {
    const scene = createScene('Test board');
    expect(scene.schemaVersion).toBe(SCHEMA_VERSION);
    expect(scene.name).toBe('Test board');
    expect(scene.elements).toEqual({});
    expect(scene.order).toEqual([]);
    expect(scene.appState.viewport).toEqual({ x: 0, y: 0, zoom: 1 });
  });

  it('creates shapes with requested bounds and default style', () => {
    const shape = createShape('rectangle', 10, 20, 120, 80);
    expect(shape.x).toBe(10);
    expect(shape.y).toBe(20);
    expect(shape.w).toBe(120);
    expect(shape.h).toBe(80);
    expect(shape.style.strokeWidth).toBe(2);
    expect(shape.angle).toBe(0);
    expect(shape.locked).toBe(false);
  });

  it('creates text sized to its content', () => {
    const text = createText(0, 0, 'Hello\nworld', defaultStyle(), 20);
    expect(text.type).toBe('text');
    expect(text.w).toBe(Math.max(60, estimateTextWidth('Hello\nworld', 20)));
    expect(text.h).toBe(estimateTextHeight('Hello\nworld', 20));
    expect(text.h).toBeGreaterThanOrEqual(54);
  });

  it('creates a linear element whose local points start at zero', () => {
    const line = createLinear('arrow', { x: 10, y: 10 }, { x: 110, y: 60 });
    expect(line.type).toBe('arrow');
    if (line.type !== 'arrow') throw new Error('expected arrow');
    expect(line.points).toEqual([
      { x: 0, y: 0 },
      { x: 100, y: 50 },
    ]);
  });

  it('normalizes freehand bounds and offsets points', () => {
    const stroke = createFreehand(100, 100, [
      { x: 0, y: 0 },
      { x: -20, y: 10 },
      { x: 10, y: 30 },
    ]);
    expect(stroke.type).toBe('freehand');
    if (stroke.type !== 'freehand') throw new Error('expected freehand');
    expect(stroke.x).toBe(80);
    expect(stroke.y).toBe(100);
    expect(stroke.w).toBe(30);
    expect(stroke.h).toBe(30);
    const xs = stroke.points.map((p) => p.x);
    expect(Math.min(...xs)).toBe(0);
  });

  it('keeps freehand bounds tight when every point is positive', () => {
    const stroke = createFreehand(0, 0, [
      { x: 520, y: 290 },
      { x: 560, y: 330 },
      { x: 600, y: 300 },
    ]);
    if (stroke.type !== 'freehand') throw new Error('expected freehand');
    expect(stroke.x).toBe(520);
    expect(stroke.y).toBe(290);
    expect(stroke.w).toBe(80);
    expect(stroke.h).toBe(40);
    expect(stroke.points[0]).toEqual({ x: 0, y: 0 });
  });
});
