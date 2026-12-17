import { describe, expect, it } from 'vitest';
import {
  isSafeColor,
  parseImportJson,
  sanitizeName,
  validateName,
  validateScene,
} from '../domain/validate';
import { createSampleScene } from '../samples/sample-scene';
import { createScene, createShape, createText } from '../domain/factory';
import { serializeBundle, serializeScene } from '../domain/serialize';
import { SCHEMA_VERSION } from '../domain/types';

describe('validation', () => {
  it('accepts the built-in sample scene', () => {
    const result = validateScene(createSampleScene());
    expect(result.ok).toBe(true);
  });

  it('accepts a plain empty scene', () => {
    expect(validateScene(createScene('Empty')).ok).toBe(true);
  });

  it('rejects a wrong schema version', () => {
    const scene = createScene('Old');
    const result = validateScene({ ...scene, schemaVersion: 99 });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.issues[0]).toContain('schemaVersion');
  });

  it('rejects order entries that point at missing elements', () => {
    const scene = createScene('Broken');
    const result = validateScene({ ...scene, order: ['ghost'] });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.issues.join(' ')).toContain('missing element');
  });

  it('rejects duplicate order entries', () => {
    const scene = createScene('Broken');
    const shape = createShape('rectangle', 0, 0, 10, 10);
    const result = validateScene({
      ...scene,
      elements: { [shape.id]: shape },
      order: [shape.id, shape.id],
    });
    expect(result.ok).toBe(false);
  });

  it('rejects oversized text fields', () => {
    const shape = createShape('rectangle', 0, 0, 10, 10);
    const result = validateScene({
      ...createScene('Big'),
      elements: { [shape.id]: { ...shape, label: { text: 'x'.repeat(5000), fontSize: 14 } } },
      order: [shape.id],
    });
    expect(result.ok).toBe(false);
  });

  it('rejects unsafe colors', () => {
    const shape = createShape('rectangle', 0, 0, 10, 10);
    const result = validateScene({
      ...createScene('Injected'),
      elements: {
        [shape.id]: { ...shape, style: { ...shape.style, stroke: 'red; background: url(http://x)' } },
      },
      order: [shape.id],
    });
    expect(result.ok).toBe(false);
  });

  it('accepts embedded image data URLs and rejects remote ones', () => {
    const png =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    const image = {
      id: 'img',
      type: 'image' as const,
      x: 0,
      y: 0,
      w: 120,
      h: 80,
      angle: 0,
      style: {
        stroke: 'transparent',
        fill: 'transparent',
        strokeWidth: 1,
        roughness: 'clean' as const,
        opacity: 1,
      },
      locked: false,
      src: png,
    };
    const good = validateScene({
      ...createScene('Pictures'),
      elements: { [image.id]: image },
      order: [image.id],
    });
    expect(good.ok).toBe(true);

    const bad = validateScene({
      ...createScene('Remote'),
      elements: { [image.id]: { ...image, src: 'https://example.com/pixel.png' } },
      order: [image.id],
    });
    expect(bad.ok).toBe(false);
  });

  it('rejects images whose crop rectangle is malformed', () => {
    const png =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    const image = {
      id: 'img',
      type: 'image' as const,
      x: 0,
      y: 0,
      w: 120,
      h: 80,
      angle: 0,
      style: {
        stroke: 'transparent',
        fill: 'transparent',
        strokeWidth: 1,
        roughness: 'clean' as const,
        opacity: 1,
      },
      locked: false,
      src: png,
      crop: { x: 0, y: 0, w: 0, h: 0, naturalW: 10, naturalH: 10 },
    };
    const result = validateScene({
      ...createScene('Crop'),
      elements: { [image.id]: image },
      order: [image.id],
    });
    expect(result.ok).toBe(false);
  });

  it('rejects malformed json', () => {
    const result = parseImportJson('{nope');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.issues[0]).toContain('valid JSON');
  });

  it('parses a single serialized board', () => {
    const scene = createScene('Round trip');
    const parsed = parseImportJson(serializeScene(scene));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.result.scenes).toHaveLength(1);
      expect(parsed.result.scenes[0]!.name).toBe('Round trip');
      expect(parsed.result.scenes[0]!.id).not.toBe(scene.id);
    }
  });

  it('parses a bundle', () => {
    const a = createScene('One');
    const b = createScene('Two');
    const parsed = parseImportJson(serializeBundle([a, b]));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.result.scenes).toHaveLength(2);
  });

  it('rejects oversized payloads before parsing', () => {
    const parsed = parseImportJson('x'.repeat(33 * 1024 * 1024));
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.issues[0]).toContain('larger than');
  });

  it('sanitizes names and validates them', () => {
    expect(sanitizeName('  Hello \u0000 world  ')).toBe('Hello world');
    expect(validateName('   ')).toBeTruthy();
    expect(validateName('x'.repeat(200))).toBeTruthy();
    expect(validateName('Fine name')).toBeNull();
  });

  it('recognizes safe colors only', () => {
    expect(isSafeColor('#fff')).toBe(true);
    expect(isSafeColor('rgba(0, 0, 0, 0.4)')).toBe(true);
    expect(isSafeColor('transparent')).toBe(true);
    expect(isSafeColor('url(javascript:alert(1))')).toBe(false);
  });

  it('preserves text dimensions on import', () => {
    const text = createText(0, 0, 'Imported text', undefined, 18);
    const parsed = validateScene({
      ...createScene('Text'),
      elements: { [text.id]: text },
      order: [text.id],
    });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const imported = parsed.doc.elements[text.id]!;
    expect(imported.type).toBe('text');
    if (imported.type === 'text') {
      expect(imported.w).toBeGreaterThan(0);
      expect(imported.h).toBeGreaterThan(0);
    }
  });

  it('stamps the expected schema version on import', () => {
    const parsed = validateScene(createScene('Version'));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.doc.schemaVersion).toBe(SCHEMA_VERSION);
  });
});
