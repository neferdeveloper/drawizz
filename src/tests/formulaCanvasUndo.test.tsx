import { describe, expect, it, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FormulaCanvas } from '../components/chrome/FormulaCanvas';

/** jsdom lays nothing out, so the pad reports a zero-size box; the drawing needs a real one. */
function giveThePadASize() {
  vi.spyOn(SVGSVGElement.prototype, 'getBoundingClientRect').mockReturnValue({
    width: 400,
    height: 200,
    top: 0,
    left: 0,
    right: 400,
    bottom: 200,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  } as DOMRect);
}

function drawStroke(pad: SVGSVGElement) {
  fireEvent.pointerDown(pad, { clientX: 10, clientY: 10, pointerId: 1 });
  fireEvent.pointerMove(pad, { clientX: 40, clientY: 40, pointerId: 1 });
  fireEvent.pointerMove(pad, { clientX: 70, clientY: 20, pointerId: 1 });
  fireEvent.pointerUp(pad, { clientX: 70, clientY: 20, pointerId: 1 });
}

describe('undo in the drawing pad', () => {
  let recognized: unknown[];

  beforeEach(() => {
    recognized = [];
  });

  function setup() {
    giveThePadASize();
    const onRecognized = (...args: unknown[]) => recognized.push(args);
    render(
      <FormulaCanvas
        expanded={false}
        onToggleExpanded={() => {}}
        onRecognized={onRecognized as never}
      />,
    );
    return screen.getByRole('img', { name: /çizim|drawing/i }) as unknown as SVGSVGElement;
  }

  it('offers an undo button next to clear', () => {
    setup();
    expect(screen.getByRole('button', { name: /son çizgiyi geri al|undo stroke/i })).toBeInTheDocument();
  });

  it('removes the last stroke with Ctrl+Z', async () => {
    const user = userEvent.setup();
    const pad = setup();

    drawStroke(pad);
    drawStroke(pad);
    // Two strokes drawn: the recognition should see two.
    const readButton = screen.getByRole('button', { name: /çizimi oku|read drawing/i });
    await user.click(readButton);
    const before = (recognized.at(-1) as [string, number, string[], { points: unknown[] }[]])[3];
    expect(before.length).toBeGreaterThanOrEqual(2);

    // The pad took focus on the first stroke, so Ctrl+Z lands here.
    fireEvent.keyDown(pad.parentElement!, { key: 'z', ctrlKey: true });

    await user.click(readButton);
    const after = (recognized.at(-1) as [string, number, string[], { points: unknown[] }[]])[3];
    expect(after.length).toBe(before.length - 1);
  });

  it('undoes one stroke per press, not everything', async () => {
    const user = userEvent.setup();
    const pad = setup();

    drawStroke(pad);
    drawStroke(pad);
    drawStroke(pad);

    const readButton = screen.getByRole('button', { name: /çizimi oku|read drawing/i });
    await user.click(readButton);
    const start = (recognized.at(-1) as [string, number, string[], unknown[]])[3].length;

    fireEvent.keyDown(pad.parentElement!, { key: 'z', ctrlKey: true });
    await user.click(readButton);
    const once = (recognized.at(-1) as [string, number, string[], unknown[]])[3].length;
    expect(once).toBe(start - 1);

    fireEvent.keyDown(pad.parentElement!, { key: 'z', ctrlKey: true });
    await user.click(readButton);
    const twice = (recognized.at(-1) as [string, number, string[], unknown[]])[3].length;
    expect(twice).toBe(start - 2);
  });

  it('does nothing on an empty pad', () => {
    const pad = setup();
    expect(() => fireEvent.keyDown(pad.parentElement!, { key: 'z', ctrlKey: true })).not.toThrow();
    expect(
      screen.getByRole('button', { name: /son çizgiyi geri al|undo stroke/i }),
    ).toBeDisabled();
  });

  it('does not hijack Shift+Ctrl+Z, which means redo', () => {
    const pad = setup();
    drawStroke(pad);
    const event = new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, shiftKey: true, bubbles: true });
    pad.parentElement!.dispatchEvent(event);
    // Not prevented: the redo shortcut belongs to the board, not the pad.
    expect(event.defaultPrevented).toBe(false);
  });
});
