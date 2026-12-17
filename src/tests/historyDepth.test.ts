import { describe, expect, it } from 'vitest';
import { useStore } from '../state/store';
import { createShape } from '../domain/factory';
import { HISTORY_DEPTHS, LIMITS } from '../domain/types';

async function boardWith(n: number) {
  await useStore.getState().boot();
  await useStore.getState().createBoard(`Depth test ${n}`);
  const state = () => useStore.getState();
  state().setHistoryDepth(100);
  for (let i = 0; i < n; i += 1) {
    const shape = { ...createShape('rectangle', i * 10, 0, 20, 20), id: `depth_${i}` };
    state().addElementsCommit([shape]);
  }
  return state;
}

describe('undo depth setting', () => {
  it('offers a bounded list of depths', () => {
    expect(HISTORY_DEPTHS.length).toBeGreaterThan(2);
    for (const depth of HISTORY_DEPTHS) {
      expect(depth).toBeGreaterThanOrEqual(LIMITS.historyMin);
      expect(depth).toBeLessThanOrEqual(LIMITS.historyMax);
    }
  });

  it('records as many steps as the chosen depth allows', async () => {
    const state = await boardWith(12);
    expect(state().history.past.length).toBe(12);
    expect(state().history.cap).toBe(100);
  });

  it('trims old snapshots when the depth is lowered', async () => {
    const state = await boardWith(30);
    expect(state().history.past.length).toBe(30);

    state().setHistoryDepth(10);
    expect(state().historyDepth).toBe(10);
    expect(state().history.cap).toBe(10);
    expect(state().history.past.length).toBe(10);

    // The most recent step is still the newest undo target.
    state().undo();
    expect(state().doc!.elements.depth_29).toBeUndefined();
    expect(state().doc!.elements.depth_28).toBeDefined();
  });

  it('stops growing past the chosen depth', async () => {
    const state = await boardWith(5);
    state().setHistoryDepth(25);
    for (let i = 5; i < 40; i += 1) {
      const shape = { ...createShape('rectangle', i * 10, 0, 20, 20), id: `depth_${i}` };
      state().addElementsCommit([shape]);
    }
    expect(state().history.past.length).toBe(25);
  });

  it('clamps out-of-range values instead of failing', async () => {
    const state = () => useStore.getState();
    state().setHistoryDepth(5);
    expect(state().historyDepth).toBe(LIMITS.historyMin);
    state().setHistoryDepth(99999);
    expect(state().historyDepth).toBe(LIMITS.historyMax);
  });

  it('persists the choice for the next session', async () => {
    useStore.getState().setHistoryDepth(200);
    expect(localStorage.getItem('drawizz-history-depth')).toBe('200');
  });
});
