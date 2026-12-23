import type { SceneDoc } from './types';

export interface BoardText {
  id: string;
  text: string;
  formula: boolean;
}

/** Everything readable on a board, topmost first: text, labels, pyramid levels, formulas. */
export function boardTexts(doc: SceneDoc): BoardText[] {
  const out: BoardText[] = [];
  for (let i = doc.order.length - 1; i >= 0; i--) {
    const el = doc.elements[doc.order[i]!];
    if (!el || el.hidden) continue;
    const parts: string[] = [];
    if (el.type === 'text') parts.push(el.text);
    else if (el.type === 'formula') parts.push(el.spoken ?? '', el.source);
    else {
      if ('label' in el && el.label) parts.push(el.label.text);
      if (el.type === 'pyramid') parts.push(...(el.rows ?? []));
    }
    if (el.layerName) parts.push(el.layerName);
    const text = parts
      .map((part) => part.replace(/\s+/g, ' ').trim())
      .filter(Boolean)
      .join(' · ');
    if (text) out.push({ id: el.id, text, formula: el.type === 'formula' });
  }
  return out;
}
