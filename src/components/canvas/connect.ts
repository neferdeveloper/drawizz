import { sideAnchorPoint, worldToScreen } from '../../domain/geometry';
import type { Bounds, Point, Viewport } from '../../domain/types';

export type Side = 'top' | 'right' | 'bottom' | 'left';
export const SIDES: Side[] = ['top', 'right', 'bottom', 'left'];

export interface ConnectDot {
  side: Side;
  world: Point;
  screen: Point;
}

export function connectDots(bounds: Bounds, viewport: Viewport): ConnectDot[] {
  const gap = 12 / viewport.zoom;
  return SIDES.map((side) => {
    const world = sideAnchorPoint(bounds, side, gap);
    return { side, world, screen: worldToScreen(viewport, world.x, world.y) };
  });
}
