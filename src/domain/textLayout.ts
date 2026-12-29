import { estimateTextHeight, estimateTextWidth } from './factory';
import { fontForFamily, wrapText } from './render';
import type { FontFamily, TextElement } from './types';

/** Letters from the Latin and the extended Turkish range; the fonts load them separately. */
const SAMPLE = 'Aağış';

let pen: OffscreenCanvasRenderingContext2D | null | undefined;
const ready = new Set<FontFamily>();

/** Asks for the bundled fonts early, so the first text is already measured with the real one. */
export function loadTextFonts(): void {
  if (typeof document === 'undefined' || !document.fonts?.load) return;
  for (const family of ['sans', 'serif', 'hand', 'mono'] as const) {
    void document.fonts.load(`20px ${fontForFamily(family)}`, SAMPLE).catch(() => undefined);
  }
}

/**
 * The drawn width of one line. Counting letters is only a guess: "ill" and "WWW" differ
 * threefold, and frames that ignore that float next to their text. Where nothing can be
 * measured (tests, a font still on its way) the guess is used.
 */
export function lineWidth(line: string, fontSize: number, family: FontFamily): number {
  if (pen === undefined) {
    pen =
      typeof OffscreenCanvas === 'undefined' ? null : new OffscreenCanvas(1, 1).getContext('2d');
  }
  if (!pen) return estimateTextWidth(line, fontSize);
  // Measured large and scaled down, so small sizes do not pick up rounding.
  const font = `100px ${fontForFamily(family)}`;
  if (!ready.has(family)) {
    if (!document.fonts?.check(font, SAMPLE)) return estimateTextWidth(line, fontSize);
    ready.add(family);
  }
  pen.font = font;
  return (pen.measureText(line).width * fontSize) / 100;
}

type Written = Pick<TextElement, 'text' | 'fontSize' | 'fontFamily' | 'wrap' | 'w'>;

/** The lines as they are drawn: as typed, or broken to the width the user dragged. */
export function textLines(el: Written): string[] {
  if (!el.wrap) return el.text.split('\n');
  return wrapText(el.text, el.w, (line) => lineWidth(line, el.fontSize, el.fontFamily));
}

/** The box around the glyphs. A wrapped text keeps its width and grows downwards. */
export function textBox(el: Written): { w: number; h: number } {
  const lines = textLines(el);
  const h = Math.max(estimateTextHeight(lines.join('\n'), el.fontSize), el.fontSize);
  if (el.wrap) return { w: el.w, h };
  const widest = Math.max(...lines.map((line) => lineWidth(line, el.fontSize, el.fontFamily)));
  return { w: Math.max(40, Math.ceil(widest)), h };
}

/** Fits the box to changed text or type, keeping the edge the text is aligned to in place. */
export function refitText(el: TextElement): TextElement {
  const { w, h } = textBox(el);
  const slack = el.w - w;
  const x = el.align === 'left' ? el.x : el.align === 'center' ? el.x + slack / 2 : el.x + slack;
  return { ...el, x, w, h };
}
