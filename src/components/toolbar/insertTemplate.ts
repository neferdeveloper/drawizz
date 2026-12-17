import { boundsOfElements, elementBounds, intersects, screenToWorld } from '../../domain/geometry';
import type { Element } from '../../domain/types';
import { useStore } from '../../state/store';

export function insertTemplate(elements: Element[]) {
  const state = useStore.getState();
  const bounds = boundsOfElements(elements);
  const vp = state.doc?.appState.viewport;
  if (!bounds || !vp || !state.doc) return;
  const { w, h } = state.canvasSize;
  const center = screenToWorld(vp, w / 2, h / 2);
  const gap = 56;
  const target = { ...bounds, x: center.x - bounds.w / 2, y: center.y - bounds.h / 2 };
  // Sweep down only through occupied rows. A distant object must not push the
  // template to the far edge of a large board.
  const rows = Object.values(state.doc.elements)
    .filter((el) => !el.hidden)
    .map(elementBounds)
    .filter((row) => row.x < target.x + target.w + gap && row.x + row.w > target.x - gap)
    .sort((a, b) => a.y - b.y);
  let moved = false;
  for (const row of rows) {
    if (row.y > target.y + target.h + gap) break;
    if (
      intersects(
        {
          ...target,
          x: target.x - gap,
          y: target.y - gap,
          w: target.w + 2 * gap,
          h: target.h + 2 * gap,
        },
        row,
      )
    ) {
      target.y = row.y + row.h + gap;
      moved = true;
    }
  }
  const dx = target.x - bounds.x;
  const dy = target.y - bounds.y;
  const navigate = moved || bounds.w * vp.zoom > w - 160 || bounds.h * vp.zoom > h - 150;
  state.setTool('select');
  state.addElementsCommit(
    elements.map((el) => ({ ...el, x: el.x + dx, y: el.y + dy })),
    { select: true, rememberView: navigate },
  );
  if (navigate) state.zoomToSelection();
}
