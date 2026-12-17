/**
 * Short codes for formula source, so writing a symbol does not need the LaTeX name.
 *
 * Typing `\int` on a tablet keyboard costs six taps and a layout switch for the
 * backslash; `//int` costs five and lives on the main screen. Codes are expanded when the
 * formula is compiled, never stored: the field keeps what the user typed, so the shorthand
 * stays editable and a wrong code is visible instead of silently rewritten.
 */

export interface FormulaShortcut {
  /** What the user types, including the `//` prefix. */
  code: string;
  /** What it becomes. Structural codes keep empty braces as a place to type into. */
  latex: string;
}

export const FORMULA_SHORTCUTS: FormulaShortcut[] = [
  { code: '//frac', latex: '\\frac{}{}' },
  { code: '//sqrt', latex: '\\sqrt{}' },
  { code: '//root', latex: '\\sqrt[]{}' },
  { code: '//int', latex: '\\int' },
  { code: '//iint', latex: '\\iint' },
  { code: '//oint', latex: '\\oint' },
  { code: '//iiint', latex: '\\iiint' },
  { code: '//sum', latex: '\\sum' },
  { code: '//prod', latex: '\\prod' },
  { code: '//lim', latex: '\\lim' },
  { code: '//pi', latex: '\\pi' },
  { code: '//alpha', latex: '\\alpha' },
  { code: '//beta', latex: '\\beta' },
  { code: '//gamma', latex: '\\gamma' },
  { code: '//delta', latex: '\\delta' },
  { code: '//theta', latex: '\\theta' },
  { code: '//lambda', latex: '\\lambda' },
  { code: '//mu', latex: '\\mu' },
  { code: '//sigma', latex: '\\sigma' },
  { code: '//omega', latex: '\\omega' },
  { code: '//phi', latex: '\\phi' },
  { code: '//times', latex: '\\times' },
  { code: '//div', latex: '\\div' },
  { code: '//pm', latex: '\\pm' },
  { code: '//le', latex: '\\le' },
  { code: '//ge', latex: '\\ge' },
  { code: '//ne', latex: '\\ne' },
  { code: '//inf', latex: '\\infty' },
  { code: '//partial', latex: '\\partial' },
  { code: '//deg', latex: '\\degree' },
  { code: '//to', latex: '\\to' },
];

const BY_NAME = new Map(FORMULA_SHORTCUTS.map((item) => [item.code.slice(2), item.latex]));

/** True when the text contains at least one code this build knows. */
export function hasShortcut(text: string): boolean {
  return /\/\/[a-zA-Z]+/.test(text);
}

/**
 * Replaces known `//name` codes with their LaTeX.
 *
 * Unknown codes are left alone on purpose: deleting `//integral` because this build has no
 * such shortcut would quietly eat the user's text, and showing it back is a better failure.
 */
export function expandShortcuts(text: string): string {
  if (!text) return text;
  return text.replace(/\/\/([a-zA-Z]+)/g, (whole, name: string, offset: number) => {
    const latex = BY_NAME.get(name.toLowerCase());
    if (!latex) return whole;
    // Explicit arguments replace the empty placeholders in a structural shortcut.
    if (/^\s*[[{]/.test(text.slice(offset + whole.length))) return latex.replace(/[[\]{}]+$/, '');
    return latex;
  });
}

/** Codes whose LaTeX the user can preview as a chip in the dialog. */
export function shortcutNames(): string[] {
  return FORMULA_SHORTCUTS.map((item) => item.code);
}
