import { describe, expect, it } from 'vitest';
import { recognizeStroke } from '../domain/recognize';
import type { Point } from '../domain/types';

function noise(seed: number, amplitude = 1.4): () => Point {
  let value = seed;
  return () => {
    value = (value * 1103515245 + 12345) % 2147483648;
    const a = ((value / 2147483648) * 2 - 1) * amplitude;
    value = (value * 1103515245 + 12345) % 2147483648;
    const b = ((value / 2147483648) * 2 - 1) * amplitude;
    return { x: a, y: b };
  };
}

function rectangleStroke(w = 220, h = 130, jitter = 1): Point[] {
  const n = noise(7, jitter);
  const pts: Point[] = [];
  const corner = (x: number, y: number) => {
    const d = n();
    pts.push({ x, y });
    pts.push({ x: x + d.x, y: y + d.y });
  };
  corner(0, 0);
  for (let t = 0; t <= 1; t += 0.05) {
    const d = n();
    pts.push({ x: w * t + d.x, y: d.y });
  }
  corner(w, 0);
  for (let t = 0; t <= 1; t += 0.05) {
    const d = n();
    pts.push({ x: w + d.x, y: h * t + d.y });
  }
  corner(w, h);
  for (let t = 0; t <= 1; t += 0.05) {
    const d = n();
    pts.push({ x: w - w * t + d.x, y: h + d.y });
  }
  corner(0, h);
  for (let t = 0; t <= 1; t += 0.05) {
    const d = n();
    pts.push({ x: d.x, y: h - h * t + d.y });
  }
  return pts;
}

function ellipseStroke(w = 220, h = 140, jitter = 1.5): Point[] {
  const n = noise(11, jitter);
  const pts: Point[] = [];
  for (let t = 0; t <= Math.PI * 2 + 0.25; t += 0.06) {
    const d = n();
    pts.push({
      x: w / 2 + (w / 2) * Math.cos(t) + d.x,
      y: h / 2 + (h / 2) * Math.sin(t) + d.y,
    });
  }
  return pts;
}

function diamondStroke(w = 200, h = 140, jitter = 1.2): Point[] {
  const n = noise(23, jitter);
  const pts: Point[] = [];
  const corners = [
    { x: w / 2, y: 0 },
    { x: w, y: h / 2 },
    { x: w / 2, y: h },
    { x: 0, y: h / 2 },
  ];
  for (let c = 0; c < 4; c++) {
    const a = corners[c]!;
    const b = corners[(c + 1) % 4]!;
    for (let t = 0; t <= 1; t += 0.08) {
      const d = n();
      pts.push({ x: a.x + (b.x - a.x) * t + d.x, y: a.y + (b.y - a.y) * t + d.y });
    }
  }
  const d = n();
  pts.push({ x: corners[0]!.x + d.x, y: corners[0]!.y + d.y });
  return pts;
}

function polygonStroke(sides: number, w = 240, h = 230, jitter = 1.2, offset = 0): Point[] {
  const n = noise(53 + sides, jitter);
  const pts: Point[] = [];
  const rx = w / 2;
  const ry = h / 2;
  const corners = Array.from({ length: sides }, (_, i) => {
    const angle = -Math.PI / 2 + offset + (i * Math.PI * 2) / sides;
    return { x: rx + Math.cos(angle) * rx, y: ry + Math.sin(angle) * ry };
  });
  for (let c = 0; c < sides; c++) {
    const a = corners[c]!;
    const b = corners[(c + 1) % sides]!;
    for (let t = 0; t < 1; t += 0.06) {
      const d = n();
      pts.push({ x: a.x + (b.x - a.x) * t + d.x, y: a.y + (b.y - a.y) * t + d.y });
    }
  }
  const d = n();
  pts.push({ x: corners[0]!.x + d.x, y: corners[0]!.y + d.y });
  return pts;
}

function lineStroke(length = 300): Point[] {
  const n = noise(31, 1.2);
  const pts: Point[] = [];
  for (let t = 0; t <= 1; t += 0.03) {
    const d = n();
    pts.push({ x: length * t + d.x, y: d.y });
  }
  return pts;
}

function arrowStroke(length = 300): Point[] {
  const n = noise(37, 1.2);
  const pts: Point[] = [];
  for (let t = 0; t <= 0.78; t += 0.03) {
    const d = n();
    pts.push({ x: length * t + d.x, y: d.y });
  }
  const tip = { x: length, y: 0 };
  for (let t = 0; t <= 1; t += 0.08) {
    const d = n();
    pts.push({
      x: length * 0.82 + (tip.x - length * 0.82) * t + d.x,
      y: -46 + 46 * t + d.y,
    });
  }
  return pts;
}

function starStroke(w = 240, h = 230, points = 5, jitter = 1.2): Point[] {
  const n = noise(41, jitter);
  const pts: Point[] = [];
  const cx = w / 2;
  const cy = h / 2;
  const total = points * 2 + 1;
  for (let i = 0; i < total; i++) {
    const radius = i % 2 === 0 ? 1 : 0.42;
    const angle = -Math.PI / 2 + (i * Math.PI) / points;
    const from = {
      x: cx + Math.cos(angle) * (w / 2) * radius,
      y: cy + Math.sin(angle) * (h / 2) * radius,
    };
    const d = n();
    pts.push({ x: from.x + d.x, y: from.y + d.y });
    if (i < total - 1) {
      const nextAngle = -Math.PI / 2 + ((i + 1) * Math.PI) / points;
      const nextRadius = i % 2 === 0 ? 0.42 : 1;
      const to = {
        x: cx + Math.cos(nextAngle) * (w / 2) * nextRadius,
        y: cy + Math.sin(nextAngle) * (h / 2) * nextRadius,
      };
      for (let t = 0.25; t < 1; t += 0.25) {
        const m = n();
        pts.push({ x: from.x + (to.x - from.x) * t + m.x, y: from.y + (to.y - from.y) * t + m.y });
      }
    }
  }
  return pts;
}

function scribble(): Point[] {
  const pts: Point[] = [];
  for (let i = 0; i < 120; i++) {
    pts.push({ x: i * 4, y: Math.sin(i * 0.6) * 70 + Math.sin(i * 0.13) * 40 });
  }
  return pts;
}

describe('recognizeStroke', () => {
  it('recognises a hand-drawn rectangle', () => {
    const result = recognizeStroke(rectangleStroke());
    expect(result?.kind).toBe('rectangle');
    expect(result!.bounds.w).toBeGreaterThan(180);
    expect(result!.bounds.h).toBeGreaterThan(100);
  });

  it('recognises a hand-drawn ellipse', () => {
    expect(recognizeStroke(ellipseStroke())?.kind).toBe('ellipse');
  });

  it('recognises a hand-drawn diamond', () => {
    expect(recognizeStroke(diamondStroke())?.kind).toBe('diamond');
  });

  it('recognises a straight line', () => {
    expect(recognizeStroke(lineStroke())?.kind).toBe('line');
  });

  it('recognises an arrow with a drawn head', () => {
    expect(recognizeStroke(arrowStroke())?.kind).toBe('arrow');
  });

  it('recognises a hand-drawn five-point star', () => {
    const result = recognizeStroke(starStroke());
    expect(result?.kind).toBe('star');
    expect(result!.confidence).toBeGreaterThan(0.7);
  });

  it('recognises triangles, pentagons and hexagons', () => {
    const triangle = recognizeStroke(polygonStroke(3));
    expect(triangle?.kind).toBe('polygon');
    expect(triangle!.sides).toBe(3);

    const pentagon = recognizeStroke(polygonStroke(5, 240, 230, 1.2, 0.25));
    expect(pentagon?.kind).toBe('polygon');
    expect(pentagon!.sides).toBe(5);

    const hexagon = recognizeStroke(polygonStroke(6));
    expect(hexagon?.kind).toBe('polygon');
    expect(hexagon!.sides).toBe(6);

    const octagon = recognizeStroke(polygonStroke(8));
    expect(octagon?.kind).toBe('polygon');
    expect(octagon!.sides).toBe(8);
  });

  it('keeps a plain box a rectangle even though it has four corners', () => {
    expect(recognizeStroke(rectangleStroke(220, 220))?.kind).toBe('rectangle');
  });

  it('keeps a circle a circle and a box a box, not a star', () => {
    expect(recognizeStroke(ellipseStroke(240, 240))?.kind).toBe('ellipse');
    expect(recognizeStroke(rectangleStroke(220, 220))?.kind).toBe('rectangle');
  });

  it('leaves a scribble alone', () => {
    expect(recognizeStroke(scribble())).toBeNull();
  });

  it('ignores tiny strokes', () => {
    expect(recognizeStroke([
      { x: 0, y: 0 },
      { x: 2, y: 1 },
      { x: 4, y: 0 },
      { x: 6, y: 1 },
      { x: 8, y: 0 },
      { x: 10, y: 1 },
    ])).toBeNull();
  });

  it('returns the shape bounds and endpoints', () => {
    const result = recognizeStroke(lineStroke(240));
    expect(result).not.toBeNull();
    expect(result!.start.x).toBeLessThan(result!.end.x);
    expect(result!.bounds.w).toBeGreaterThan(200);
  });
});
