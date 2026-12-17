import { beforeEach, describe, expect, it } from 'vitest';
import { migratePreferences, useStore } from '../state/store';
import { clearAll } from '../state/db';

describe('layout preferences', () => {
  beforeEach(async () => {
    localStorage.clear();
    await clearAll();
    useStore.getState().setInspectorWidth(300);
    useStore.getState().setRailMode('docked');
  });

  it('clamps the inspector width to a usable range', () => {
    const state = () => useStore.getState();
    state().setInspectorWidth(100);
    expect(state().inspectorWidth).toBe(240);
    state().setInspectorWidth(5000);
    expect(state().inspectorWidth).toBe(560);
    state().setInspectorWidth(342.6);
    expect(state().inspectorWidth).toBe(343);
  });

  it('remembers the inspector width', () => {
    useStore.getState().setInspectorWidth(412);
    expect(localStorage.getItem('drawizz-inspector-width')).toBe('412');
  });

  it('switches the toolbar between left, floating, top and bottom', () => {
    const state = () => useStore.getState();
    expect(state().railMode).toBe('docked');
    state().setRailMode('floating');
    expect(state().railMode).toBe('floating');
    expect(localStorage.getItem('drawizz-rail-mode')).toBe('floating');
    state().setRailMode('top');
    expect(localStorage.getItem('drawizz-rail-mode')).toBe('top');
    state().setRailMode('bottom');
    expect(localStorage.getItem('drawizz-rail-mode')).toBe('bottom');
    state().setRailMode('docked');
    expect(localStorage.getItem('drawizz-rail-mode')).toBe('docked');
  });
});

describe('preference migration from the old app name', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('moves legacy keys to the new prefix and removes them', () => {
    localStorage.setItem('draviz-theme', 'light');
    localStorage.setItem('draviz-lang', 'tr');
    localStorage.setItem('draviz-history-depth', '200');

    migratePreferences();

    expect(localStorage.getItem('drawizz-theme')).toBe('light');
    expect(localStorage.getItem('drawizz-lang')).toBe('tr');
    expect(localStorage.getItem('drawizz-history-depth')).toBe('200');
    expect(localStorage.getItem('draviz-theme')).toBeNull();
    expect(localStorage.getItem('draviz-lang')).toBeNull();
    expect(localStorage.getItem('draviz-history-depth')).toBeNull();
  });

  it('never overwrites a value already saved under the new prefix', () => {
    localStorage.setItem('drawizz-theme', 'dark');
    localStorage.setItem('draviz-theme', 'light');

    migratePreferences();

    expect(localStorage.getItem('drawizz-theme')).toBe('dark');
    expect(localStorage.getItem('draviz-theme')).toBeNull();
  });
});
