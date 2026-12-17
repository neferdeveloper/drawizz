import { beforeEach, describe, expect, it } from 'vitest';
import {
  applyAppendPayload,
  buildAppendPayload,
  isAppendPayload,
} from '../state/sync';
import { clearAll, getScene, saveScene } from '../state/db';
import { createLinear, createScene, createShape, createText } from '../domain/factory';
import { makeBinding } from '../domain/bindings';
import type { Element, LinearElement, SceneDoc } from '../domain/types';

/**
 * The board hand-off is additive: a tablet sends what it drew, the desktop drops it
 * into a board it already has. Nothing on the receiving board may be rewritten, and
 * incoming ids must not collide with local ones.
 */

function boardWith(name: string, elements: Element[]): SceneDoc {
  const doc = createScene(name);
  doc.elements = {};
  doc.order = [];
  for (const el of elements) {
    doc.elements[el.id] = el;
    doc.order.push(el.id);
  }
  return doc;
}

describe('append payload', () => {
  beforeEach(async () => {
    await clearAll();
  });

  it('carries one board and names the target board', async () => {
    const shape = createShape('rectangle', 10, 10, 120, 80);
    const doc = boardWith('Sketch', [shape]);
    await saveScene(doc, { backup: false });
    const target = boardWith('Plan', []);
    await saveScene(target, { backup: false });

    const payload = await buildAppendPayload(doc.id, target.id);
    expect(payload).not.toBeNull();
    expect(payload!.fromBoard).toBe('Sketch');
    expect(payload!.targetBoardId).toBe(target.id);
    expect(payload!.elements).toHaveLength(1);
    expect(isAppendPayload(payload)).toBe(true);
  });

  it('adds to the target board without touching existing content', async () => {
    const target = boardWith('Plan', [createShape('ellipse', 400, 400, 100, 100)]);
    await saveScene(target, { backup: false });
    const existingIds = Object.keys(target.elements);

    const incomingShape = createShape('rectangle', 0, 0, 60, 40);
    const incomingText = createText(0, 80, 'from the tablet', undefined, 16);
    const payload = {
      kind: 'drawizz.append' as const,
      version: 1 as const,
      targetBoardId: target.id,
      fromBoard: 'Tablet sketch',
      elements: [incomingShape, incomingText],
    };

    const result = await applyAppendPayload(payload);
    expect(result).not.toBeNull();
    expect(result!.applied).toBe(2);
    expect(result!.boardName).toBe('Plan');

    const after = await getScene(target.id);
    expect(after).not.toBeNull();
    // Existing work survives untouched.
    for (const id of existingIds) expect(after!.elements[id]).toBeDefined();
    expect(after!.order).toHaveLength(3);
    // Fresh ids, so a second hand-off cannot overwrite the first.
    expect(after!.order.filter((id) => id === incomingShape.id)).toHaveLength(0);
    expect(after!.order.filter((id) => id === incomingText.id)).toHaveLength(0);
  });

  it('keeps connector bindings pointing at the remapped shapes', async () => {
    const target = boardWith('Plan', []);
    await saveScene(target, { backup: false });

    const a = createShape('rectangle', 0, 0, 100, 60);
    const b = createShape('rectangle', 300, 0, 100, 60);
    const arrow = createLinear('arrow', { x: 100, y: 30 }, { x: 300, y: 30 }) as LinearElement;
    arrow.startBinding = makeBinding(a.id);
    arrow.endBinding = makeBinding(b.id);
    const payload = {
      kind: 'drawizz.append' as const,
      version: 1 as const,
      targetBoardId: target.id,
      fromBoard: 'Tablet',
      elements: [a, b, arrow] as Element[],
    };

    await applyAppendPayload(payload);
    const after = await getScene(target.id);
    const arrows = after!.order
      .map((id) => after!.elements[id]!)
      .filter((el): el is LinearElement => el.type === 'arrow');
    expect(arrows).toHaveLength(1);
    const built = arrows[0]!;
    expect(built.startBinding?.elementId).toBeDefined();
    expect(built.endBinding?.elementId).toBeDefined();
    // The bindings must resolve inside this board, not to the sender's ids.
    expect(after!.elements[built.startBinding!.elementId]).toBeDefined();
    expect(after!.elements[built.endBinding!.elementId]).toBeDefined();
    expect(built.startBinding!.elementId).not.toBe(a.id);
  });

  it('rejects a payload that names a board this device does not have', async () => {
    const payload = {
      kind: 'drawizz.append' as const,
      version: 1 as const,
      targetBoardId: 'scene_missing',
      fromBoard: 'Tablet',
      elements: [createShape('rectangle', 0, 0, 10, 10)],
    };
    expect(await applyAppendPayload(payload)).toBeNull();
  });

  it('ignores junk instead of throwing', async () => {
    expect(await applyAppendPayload({ kind: 'nope' })).toBeNull();
    expect(await applyAppendPayload(null)).toBeNull();
    expect(isAppendPayload({ kind: 'drawizz.append', version: 1 })).toBe(false);
  });

  it('places incoming elements over the target board, not off-screen', async () => {
    const far = createShape('rectangle', 5000, 5000, 100, 100);
    const target = boardWith('Plan', [createShape('ellipse', 0, 0, 200, 200)]);
    await saveScene(target, { backup: false });

    const payload = {
      kind: 'drawizz.append' as const,
      version: 1 as const,
      targetBoardId: target.id,
      fromBoard: 'Tablet',
      elements: [far] as Element[],
    };
    await applyAppendPayload(payload);
    const after = await getScene(target.id);
    const placed = after!.order
      .map((id) => after!.elements[id]!)
      .find((el) => el.type === 'rectangle')!;
    // Centred on the existing content (center 100,100), so the block lands near it.
    expect(Math.abs(placed.x - 100)).toBeLessThan(300);
    expect(Math.abs(placed.y - 100)).toBeLessThan(300);
  });
});
