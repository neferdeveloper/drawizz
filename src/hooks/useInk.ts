import { inkForTheme, PALETTE } from '../domain/factory';
import { paperInk } from '../domain/paper';
import { useStore } from '../state/store';

/**
 * The automatic ink as the board shows it, and its way back. On a white board the ink
 * looks dark, but it is stored as the theme's own so it follows later theme changes.
 */
export function useInk() {
  const theme = useStore((s) => s.theme);
  const white = useStore((s) => s.whiteBoard);
  const ink = inkForTheme(theme);
  const shownInk = white ? paperInk(ink) : ink;
  return {
    shownInk,
    shown: (color: string) => (white ? paperInk(color) : color),
    stored: (color: string) => (color.toLowerCase() === shownInk.toLowerCase() ? ink : color),
    presets: [shownInk, ...PALETTE],
  };
}
