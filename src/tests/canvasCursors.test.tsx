import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CanvasStage } from '../components/canvas/CanvasStage';
import {
  CURSOR_CONNECT,
  CURSOR_PICKER,
  CURSOR_PRECISE,
  TOOL_CURSOR,
  stageCursor,
} from '../components/canvas/canvasCursors';
import { createScene, createShape, TOOL_SHORTCUTS } from '../domain/factory';
import type { Tool } from '../domain/types';
import { useStore } from '../state/store';

const original = useStore.getState();

function setup() {
  const doc = createScene('Pointer test');
  const rect = createShape('rectangle', 100, 100, 120, 80);
  doc.elements[rect.id] = rect;
  doc.order = [rect.id];
  useStore.setState({ doc, tool: 'select', loading: false });
  render(<CanvasStage />);
  const stage = screen.getByRole('application');
  stage.setPointerCapture = vi.fn();
  stage.hasPointerCapture = () => false;
  return stage;
}

function selectTool(tool: Tool) {
  act(() => useStore.getState().setTool(tool));
}

describe('drawing cursors', () => {
  beforeEach(() => {
    // This jsdom version does not supply PointerEvent, so otherwise clientX/Y are lost.
    if (!window.PointerEvent) vi.stubGlobal('PointerEvent', MouseEvent);
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      },
    );
  });

  afterEach(() => {
    cleanup();
    useStore.setState(original, true);
    vi.unstubAllGlobals();
  });

  it('switches immediately without needing a move, drag or canvas exit', () => {
    const stage = setup();
    for (const tool of Object.keys(TOOL_SHORTCUTS) as Tool[]) {
      selectTool(tool);
      expect(stage.style.cursor).toBe(TOOL_CURSOR[tool]);
    }
    expect(TOOL_CURSOR.freehand).not.toBe(TOOL_CURSOR.eraser);
    expect(TOOL_CURSOR.star).not.toBe(TOOL_CURSOR.formula);
  });

  it('reserves the tip for contact and uses standalone SVG with a native fallback', () => {
    for (const image of [TOOL_CURSOR.freehand, TOOL_CURSOR.eraser, CURSOR_PICKER]) {
      expect(image).toMatch(/\) 4 23, default$/);
      expect(decodeURIComponent(image)).toContain('d="M4 23');
    }
    for (const image of [...Object.values(TOOL_CURSOR), CURSOR_PRECISE, CURSOR_CONNECT]) {
      if (['default', 'text', 'grab'].includes(image)) continue;
      const match = image.match(
        /^url\("data:image\/svg\+xml,([^"]+)"\) (\d+) (\d+), (default|alias)$/,
      );
      expect(match).not.toBeNull();
      const svg = new DOMParser().parseFromString(decodeURIComponent(match![1]!), 'image/svg+xml');
      expect(svg.documentElement.tagName).toBe('svg');
      expect(Number(match![2])).toBeLessThan(Number(svg.documentElement.getAttribute('width')));
      expect(Number(match![3])).toBeLessThan(Number(svg.documentElement.getAttribute('height')));
      expect(svg.querySelector('image, script, foreignObject, use')).toBeNull();
    }
  });

  it('uses the same drafting anchor without an extra glyph on a live shape', () => {
    for (const tool of ['rectangle', 'diamond', 'ellipse', 'star', 'arrow', 'line'] as const) {
      expect(TOOL_CURSOR[tool]).toContain(') 4 4,');
      expect(stageCursor(tool, 'draw', 'default', false)).toBe(CURSOR_PRECISE);
    }
    expect(CURSOR_PRECISE).toContain(') 4 4,');
    for (const tool of ['freehand', 'eraser'] as const) {
      expect(stageCursor(tool, 'draw', 'default', false)).toBe(TOOL_CURSOR[tool]);
    }
  });

  it('shows four directional connector tabs and clears their cursor on tool changes', () => {
    const stage = setup();
    fireEvent.pointerMove(stage, { clientX: 232, clientY: 140, pointerType: 'mouse' });
    expect(stage.querySelectorAll('.connect-dot-core')).toHaveLength(4);
    expect(stage.querySelector('.connect-dot circle')).toBeNull();
    expect(stage.style.cursor).toBe(CURSOR_CONNECT);
    selectTool('freehand');
    selectTool('select');
    expect(stage.style.cursor).toBe('default');
  });

  it('preserves a held pan through Space release and returns to the active tool on up', () => {
    const stage = setup();
    selectTool('freehand');
    fireEvent.keyDown(stage, { code: 'Space' });
    expect(stage.style.cursor).toBe('grab');
    fireEvent.pointerDown(stage, { clientX: 10, clientY: 10, button: 0, pointerId: 1 });
    fireEvent.keyUp(stage, { code: 'Space' });
    expect(stage.style.cursor).toBe('grabbing');
    fireEvent.pointerUp(stage, { clientX: 10, clientY: 10, button: 0, pointerId: 1 });
    expect(stage.style.cursor).toBe(TOOL_CURSOR.freehand);
  });

  it('keeps Space over a selection hover and releases it on lost window focus', () => {
    const stage = setup();
    fireEvent.keyDown(stage, { code: 'Space' });
    fireEvent.pointerMove(stage, { clientX: 232, clientY: 140, pointerType: 'mouse' });
    expect(stage.style.cursor).toBe('grab');
    fireEvent.blur(window);
    expect(stage.style.cursor).toBe(CURSOR_CONNECT);
  });
});
