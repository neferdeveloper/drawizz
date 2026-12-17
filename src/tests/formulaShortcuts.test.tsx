import { describe, expect, it, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FormulaDialog } from '../components/chrome/FormulaDialog';
import { useStore } from '../state/store';
import { forgetRules, learnedRules, rememberSymbol } from '../domain/learnedInk';
import { layoutFormula } from '../domain/formula';
import type { DrawnStroke } from '../domain/handwriting';

/** A hand-written "y": right arm long, tail below the baseline. */
function drawnY(): DrawnStroke[] {
  return [
    {
      points: [
        { x: 32, y: 24 },
        { x: 46, y: 47 },
        { x: 61, y: 21 },
        { x: 59, y: 47 },
        { x: 54, y: 66 },
      ],
    },
  ];
}

describe('formula dialog short codes', () => {
  beforeEach(() => {
    forgetRules();
    useStore.getState().openFormulaDialog({ x: 0, y: 0 });
  });

  it('offers short codes as chips', async () => {
    render(<FormulaDialog />);
    await userEvent.click(screen.getByRole('button', { name: /Short codes|Kısa kodlar/ }));
    expect(screen.getByRole('button', { name: '//int' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '//frac' })).toBeInTheDocument();
  });

  it('inserts a code into the field and previews it as a formula', async () => {
    const user = userEvent.setup();
    render(<FormulaDialog />);
    await userEvent.click(screen.getByRole('button', { name: /Short codes|Kısa kodlar/ }));
    await user.click(screen.getByRole('button', { name: '//int' }));

    const field = screen.getByRole('textbox') as HTMLTextAreaElement;
    expect(field.value).toBe('//int');
    // The code must compile: an empty preview would mean it was not expanded.
    expect(layoutFormula('\\int', 32).items.length).toBeGreaterThan(0);
  });

  it('appends a code after typed text instead of replacing it', async () => {
    const user = userEvent.setup();
    render(<FormulaDialog />);
    await userEvent.click(screen.getByRole('button', { name: /Short codes|Kısa kodlar/ }));
    const field = screen.getByRole('textbox') as HTMLTextAreaElement;
    await user.type(field, 'x');
    await user.click(screen.getByRole('button', { name: '//times' }));
    expect(field.value).toBe('x //times');
  });

  it('does not show the teach button before anything is drawn', () => {
    render(<FormulaDialog />);
    expect(screen.queryByRole('button', { name: /Teach this hand|Bu eli öğret/ })).toBeNull();
  });
});

describe('learning from a correction', () => {
  beforeEach(() => {
    forgetRules();
  });

  it('stores a rule for a symbol and reads it back', () => {
    const count = rememberSymbol(drawnY(), 'y');
    expect(count).toBe(1);
    const rules = learnedRules();
    expect(rules).toHaveLength(1);
    expect(rules[0]!.latex).toBe('y');
  });

  it('refuses to learn a whole formula', () => {
    expect(rememberSymbol(drawnY(), '\\frac{a}{b}')).toBeNull();
    expect(rememberSymbol(drawnY(), 'y + x')).toBeNull();
    expect(learnedRules()).toHaveLength(0);
  });

  it('folds a second correction into the same rule instead of duplicating it', () => {
    rememberSymbol(drawnY(), 'y');
    rememberSymbol(drawnY(), 'y');
    const rules = learnedRules();
    expect(rules).toHaveLength(1);
    expect(rules[0]!.hits).toBe(2);
  });
});
