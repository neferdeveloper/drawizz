import { describe, expect, it, beforeAll, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CanvasContextMenu } from '../components/canvas/CanvasContextMenu';
import { useStore } from '../state/store';
import { createShape } from '../domain/factory';

function seedShape() {
  const state = useStore.getState();
  if (!state.doc) throw new Error('expected a document');
  const shape = createShape('rectangle', 0, 0, 100, 100);
  state.addElementsCommit([shape], { select: false });
  state.select([shape.id]);
  return shape;
}

describe('canvas context menu', () => {
  beforeAll(async () => {
    await useStore.getState().boot();
    await useStore.getState().createBoard('Menu test');
  });

  beforeEach(() => {
    useStore.getState().select([]);
  });

  it('offers canvas actions when nothing is selected', () => {
    render(<CanvasContextMenu x={10} y={10} hasTarget={false} onClose={() => {}} />);
    expect(screen.getByRole('menu', { name: 'Canvas menu' })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /Select all/ })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: /Duplicate/ })).toBeNull();
  });

  it('offers selection actions and wires duplicate', async () => {
    const user = userEvent.setup();
    const shape = seedShape();
    const before = useStore.getState().doc!.order.length;
    render(<CanvasContextMenu x={10} y={10} hasTarget onClose={() => {}} />);
    expect(screen.getByRole('menu', { name: 'Selection menu' })).toBeInTheDocument();
    await user.click(screen.getByRole('menuitem', { name: /Duplicate/ }));
    const doc = useStore.getState().doc!;
    expect(doc.order.length).toBe(before + 1);
    expect(doc.elements[shape.id]).toBeDefined();
  });

  it('moves focus with the arrow keys', async () => {
    const user = userEvent.setup();
    seedShape();
    render(<CanvasContextMenu x={10} y={10} hasTarget onClose={() => {}} />);
    const items = screen.getAllByRole('menuitem');
    expect(document.activeElement).toBe(items[0]);
    await user.keyboard('{ArrowDown}');
    expect(document.activeElement).toBe(items[1]);
    await user.keyboard('{ArrowUp}');
    expect(document.activeElement).toBe(items[0]);
  });

  it('disables paste when the clipboard is empty', () => {
    render(<CanvasContextMenu x={10} y={10} hasTarget={false} onClose={() => {}} />);
    expect(screen.getByRole('menuitem', { name: /Paste/ })).toBeDisabled();
  });
});
