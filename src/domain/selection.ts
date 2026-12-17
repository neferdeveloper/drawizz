import { syncBindings } from './bindings';
import type { Element, SceneDoc } from './types';

/**
 * A board narrowed to the selected elements. Exporters and the clipboard work on a
 * SceneDoc, so this is what makes "export just what I picked" possible: the subset
 * keeps the original order and drops connectors whose endpoints were left behind.
 */
export function selectionDoc(doc: SceneDoc, ids: string[]): SceneDoc | null {
  const wanted = new Set(ids);
  const order = doc.order.filter((id) => wanted.has(id) && doc.elements[id]);
  if (order.length === 0) return null;

  const elements: Record<string, Element> = {};
  for (const id of order) {
    const el = doc.elements[id];
    if (el) elements[id] = el;
  }

  const subset: SceneDoc = {
    ...doc,
    elements,
    order,
    appState: { ...doc.appState, grid: false },
  };
  return { ...subset, elements: syncBindings(subset) };
}

/** A filename stem for an exported selection, e.g. `Plan-secim`. */
export function selectionFileName(doc: SceneDoc, suffix: string): string {
  const base = doc.name.trim().replace(/[\\/:*?"<>|]+/g, '-').slice(0, 60) || 'drawizz';
  return `${base}-selection.${suffix}`;
}
