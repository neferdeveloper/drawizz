import { createPyramid, createShape, defaultStyle, inkForTheme } from '../../domain/factory';
import { screenToWorld } from '../../domain/geometry';
import { withAlpha } from '../../domain/color';
import { useStore } from '../../state/store';
export function insertShape(kind: 'note' | 'polygon' | 'pyramid') {
  const state = useStore.getState();
  if (!state.doc) return;
  const { x, y } = screenToWorld(
    state.doc.appState.viewport,
    state.canvasSize.w / 2,
    state.canvasSize.h / 2,
  );
  const ink = state.penColor ?? inkForTheme(state.theme);
  const style = {
    ...defaultStyle(ink),
    strokeWidth: state.penWidth,
    fill: state.penFill ? withAlpha(ink, 0.18) : 'transparent',
  };
  const el =
    kind === 'note'
      ? createShape('rectangle', x - 100, y - 85, 200, 170, {
          ...defaultStyle('#664812'),
          fill: '#ffed9e',
          strokeWidth: 1,
        })
      : kind === 'polygon'
        ? createShape('polygon', x - 90, y - 90, 180, 180, style, 6)
        : createPyramid(
            x - 150,
            y - 130,
            300,
            260,
            state.lang === 'tr' ? ['Tepe', 'Orta', 'Alt'] : ['Top', 'Middle', 'Base'],
            style,
          );
  if (kind === 'note' && el.type === 'rectangle')
    el.label = { text: '', fontFamily: 'hand', fontSize: 27, align: 'center' };
  state.setTool('select');
  state.addElementsCommit([el], { select: true });
  if (kind === 'note') state.setEditing(el.id);
}
