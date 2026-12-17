import { LIMITS, type Viewport } from './types';
import type { SceneShapes } from './operations';

// Only edits that also navigate the canvas (template insertion) remember the view.
type Snapshot = SceneShapes & { viewport?: Viewport };

export interface History {
  past: Snapshot[];
  future: Snapshot[];
  cap: number;
}

export function emptyHistory(cap: number = LIMITS.historyCap): History {
  return { past: [], future: [], cap };
}

export function cloneShapes(shapes: Snapshot): Snapshot {
  return structuredClone(shapes);
}

export function withSnapshot(history: History, shapes: Snapshot): History {
  const past = [...history.past, cloneShapes(shapes)];
  const overflow = Math.max(0, past.length - history.cap);
  return {
    past: overflow > 0 ? past.slice(overflow) : past,
    future: [],
    cap: history.cap,
  };
}

export function undoHistory(
  history: History,
  current: SceneShapes,
  viewport?: Viewport,
): { history: History; shapes: Snapshot } | null {
  const previous = history.past[history.past.length - 1];
  if (!previous) return null;
  return {
    shapes: previous,
    history: {
      past: history.past.slice(0, -1),
      future: [
        cloneShapes(previous.viewport && viewport ? { ...current, viewport } : current),
        ...history.future,
      ].slice(0, history.cap),
      cap: history.cap,
    },
  };
}

export function redoHistory(
  history: History,
  current: SceneShapes,
  viewport?: Viewport,
): { history: History; shapes: Snapshot } | null {
  const next = history.future[0];
  if (!next) return null;
  return {
    shapes: next,
    history: {
      past: [
        ...history.past,
        cloneShapes(next.viewport && viewport ? { ...current, viewport } : current),
      ].slice(-history.cap),
      future: history.future.slice(1),
      cap: history.cap,
    },
  };
}

export function canUndo(history: History): boolean {
  return history.past.length > 0;
}

export function canRedo(history: History): boolean {
  return history.future.length > 0;
}
