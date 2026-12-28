import { documentFill } from './color';
import { INK, MUTED } from './factory';
import type { Element } from './types';

/**
 * Drawizz stores colour as literal hex, so a board drawn in the dark theme carries
 * near-white ink. On a white page — the white board, Word, a slide — that ink has no
 * contrast. These helpers give the look of an element on paper without touching the board
 * itself, so switching the white board on and off never edits, saves or undoes anything.
 */
const PAPER_INKS = new Map<string, string>([
  [INK.dark.toLowerCase(), INK.light],
  [MUTED.dark.toLowerCase(), MUTED.light],
]);

/** The dark counterpart of a theme ink. Any other colour is the user's own and stays. */
export function paperInk(color: string): string {
  return PAPER_INKS.get(color.toLowerCase()) ?? color;
}

const cache = new WeakMap<Element, Element>();

/** An element the way it reads on white: theme inks turn dark and pale washes get body. */
export function onPaper(el: Element): Element {
  const known = cache.get(el);
  if (known) return known;
  const stroke = paperInk(el.style.stroke);
  const fill = documentFill(el.style.fill);
  const unchanged = stroke === el.style.stroke && fill === el.style.fill;
  const next = unchanged ? el : ({ ...el, style: { ...el.style, stroke, fill } } as Element);
  cache.set(el, next);
  return next;
}
