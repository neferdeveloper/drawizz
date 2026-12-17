import { describe, expect, it, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Toolbar } from '../components/toolbar/Toolbar';
import { useStore } from '../state/store';

describe('toolbar accessibility', () => {
  beforeEach(() => {
    useStore.getState().setTool('select');
  });

  it('exposes a labelled vertical toolbar with a pressed state', () => {
    render(<Toolbar />);
    const toolbar = screen.getByRole('toolbar', { name: 'Drawing tools' });
    expect(toolbar).toHaveAttribute('aria-orientation', 'vertical');
    const select = screen.getByRole('button', { name: 'Select (V)' });
    expect(select).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Rectangle (R)' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('switches tools on click', async () => {
    const user = userEvent.setup();
    render(<Toolbar />);
    await user.click(screen.getByRole('button', { name: 'Ellipse (O)' }));
    expect(useStore.getState().tool).toBe('ellipse');
    expect(screen.getByRole('button', { name: 'Ellipse (O)' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('supports arrow-key roving focus', async () => {
    const user = userEvent.setup();
    render(<Toolbar />);
    const select = screen.getByRole('button', { name: 'Select (V)' });
    select.focus();
    await user.keyboard('{ArrowDown}');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Pan (H)' }));
    await user.keyboard('{ArrowUp}');
    expect(document.activeElement).toBe(select);
  });
});
