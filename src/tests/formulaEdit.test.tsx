import { describe, expect, it, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FormulaDialog } from '../components/chrome/FormulaDialog';
import { useStore } from '../state/store';
import { createFormula } from '../domain/factory';
import { defaultStyle } from '../domain/factory';
import { formulaSize, layoutFormula } from '../domain/formula';
import type { FormulaElement } from '../domain/types';

function placeFormula(source: string, fontSize = 32): FormulaElement {
  const el = createFormula(100, 100, source, defaultStyle('#111111'), fontSize);
  const state = useStore.getState();
  state.addElementsCommit([el], { select: true });
  return asFormula(el);
}

/** The placement helper is typed loosely by the factory, so narrow it here. */
function asFormula(el: unknown): FormulaElement {
  return el as FormulaElement;
}

function formula(id: string): FormulaElement {
  return useStore.getState().doc!.elements[id] as FormulaElement;
}

describe('editing a formula already on the board', () => {
  beforeEach(async () => {
    await useStore.getState().boot();
    await useStore.getState().createBoard('Formula edit test');
    const state = useStore.getState();
    const el = placeFormula('\\int_0^1 x');
    state.closeDialog();
    state.openFormulaDialog({ x: el.x, y: el.y }, el.id);
  });

  it('opens with the existing formula filled in, not an empty field', () => {
    render(<FormulaDialog />);
    const field = screen.getByRole('textbox') as HTMLTextAreaElement;
    expect(field.value).toBe('\\int_0^1 x');
  });

  it('says it is editing and offers update, not insert', () => {
    render(<FormulaDialog />);
    expect(
      screen.getByRole('button', { name: /formülü güncelle|update formula/i }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^ekle$|^insert$/i })).toBeNull();
  });

  it('updates the element in place instead of adding a second one', async () => {
    const user = userEvent.setup();
    const before = Object.keys(useStore.getState().doc!.elements).length;
    const id = useStore.getState().formulaEditingId!;

    render(<FormulaDialog />);
    const field = screen.getByRole('textbox') as HTMLTextAreaElement;
    // `user.type` treats "{" and "}" as key syntax, so LaTeX braces must be set directly.
    fireEvent.change(field, { target: { value: '\\frac{a}{b}' } });
    await user.click(screen.getByRole('button', { name: /formülü güncelle|update formula/i }));

    const after = Object.keys(useStore.getState().doc!.elements).length;
    expect(after).toBe(before);
    expect(formula(id).source).toBe('\\frac{a}{b}');
  });

  it('rejects invalid TeX and updates the frame when a longer formula replaces it', async () => {
    const user = userEvent.setup();
    const id = useStore.getState().formulaEditingId!;
    render(<FormulaDialog />);
    const input = screen.getByRole('textbox');
    const save = screen.getByRole('button', { name: /formülü güncelle|update formula/i });
    fireEvent.change(input, { target: { value: '\\frac{' } });
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(save).toBeDisabled();
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(formula(id).source).toBe('\\int_0^1 x');
    const source = '\\int_{-\\infty}^{\\infty}e^{-x^2}\\,dx=\\sqrt{\\pi}';
    fireEvent.change(input, { target: { value: source } });
    await user.click(save);
    expect(formula(id)).toMatchObject(formulaSize(source, 32));
  });

  it('opens and saves spoken input without turning its words into literal variables', async () => {
    const el = createFormula(0, 0, '\\int x^{2}\\,dx', defaultStyle(), 28, 'integral x kare dx');
    const state = useStore.getState();
    state.addElementsCommit([el], { select: true });
    state.openFormulaDialog({ x: 0, y: 0 }, el.id);
    render(<FormulaDialog />);
    expect(screen.getByRole('checkbox')).toBeChecked();
    expect(screen.getByRole('textbox')).toHaveValue('integral x kare dx');
    await userEvent.click(screen.getByRole('button', { name: /formülü güncelle|update formula/i }));
    expect(formula(el.id)).toMatchObject({
      source: '\\int x^{2}\\,dx',
      spoken: 'integral x kare dx',
    });
  });

  it('keeps the element where it was put', async () => {
    const user = userEvent.setup();
    const id = useStore.getState().formulaEditingId!;
    const original = formula(id);

    render(<FormulaDialog />);
    await user.click(screen.getByRole('button', { name: /formülü güncelle|update formula/i }));

    const updated = formula(id);
    expect(updated.x).toBe(original.x);
    expect(updated.y).toBe(original.y);
    expect(updated.style.stroke).toBe(original.style.stroke);
  });

  it('can change the size while editing', async () => {
    const user = userEvent.setup();
    const id = useStore.getState().formulaEditingId!;

    render(<FormulaDialog />);
    const size = screen.getByRole('spinbutton');
    // The field is controlled and clamps per keystroke, so a typed sequence lands on a
    // different number than intended; setting the value once is what the user does with
    // the spinner anyway.
    fireEvent.change(size, { target: { value: '48' } });
    await user.click(screen.getByRole('button', { name: /formülü güncelle|update formula/i }));

    expect(formula(id).fontSize).toBe(48);
  });
});

describe('the integral sign is drawn as an integral', () => {
  it('uses the filled TeX integral outline and positions limits on opposite sides of the baseline', () => {
    const layout = layoutFormula('\\int_0^1', 40);
    const [sign, upper, lower] = layout.items.filter((item) => item.kind === 'path');
    expect(sign?.code).toBe('222B');
    expect(sign?.stroke).toBe(0);
    expect(sign?.d).toContain('Z');
    expect(layout.w).toBeGreaterThan(40);
    expect(layout.h + layout.d).toBeGreaterThan(80);
    expect(upper!.y).toBeLessThan(-30);
    expect(lower!.y).toBeGreaterThan(20);
    expect(upper!.x).toBeGreaterThan(lower!.x);
    const stacked = layoutFormula('\\int\\limits_0^1', 40);
    expect(stacked.h + stacked.d).toBeGreaterThan(layout.h + layout.d);
  });

  it('keeps its limits clear of the sign', () => {
    // The sign reaches well above the baseline and below it; the box must reserve that or
    // the limits sit on top of the terminal.
    const withLimits = layoutFormula('\\int_{-2}^{5} x', 40);
    const plain = layoutFormula('x', 40);
    expect(withLimits.h + withLimits.d).toBeGreaterThan(plain.h + plain.d);
  });

  it('draws subscripts and superscripts on a letter', () => {
    const layout = layoutFormula('x_1^2', 40);
    const glyphs = layout.items.filter((item) => item.kind === 'path');
    // x, 1 and 2 are three separate glyph items, not one merged string.
    expect(glyphs.length).toBeGreaterThanOrEqual(3);
  });
});
