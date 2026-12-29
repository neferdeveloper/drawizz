import { connectDots, type Side } from './connect';
import { handlePoint, worldToScreen, type Handle } from '../../domain/geometry';
import type { GuideLine } from '../../domain/guides';
import type { Bounds, Point, Viewport } from '../../domain/types';

const connectorRotation: Record<Side, number> = { top: -90, right: 0, bottom: 90, left: 180 };

interface SelectionOverlayProps {
  viewport: Viewport;
  bounds: Bounds | null;
  handles: Handle[];
  showHandles: boolean;
  endpoints: { start: Point; end: Point } | null;
  connectBounds: Bounds | null;
  marquee: Bounds | null;
  guides: GuideLine[];
}

/** Screen-space offset from the frame's top edge to the rotate handle. */
export const ROTATE_HANDLE_OFFSET = 30;

export function SelectionOverlay({
  viewport,
  bounds,
  handles,
  showHandles,
  endpoints,
  connectBounds,
  marquee,
  guides,
}: SelectionOverlayProps) {
  const screen = bounds
    ? {
        x: bounds.x * viewport.zoom + viewport.x,
        y: bounds.y * viewport.zoom + viewport.y,
        w: bounds.w * viewport.zoom,
        h: bounds.h * viewport.zoom,
      }
    : null;

  const dots = connectBounds ? connectDots(connectBounds, viewport) : [];
  const marqueeScreen = marquee
    ? {
        x: marquee.x * viewport.zoom + viewport.x,
        y: marquee.y * viewport.zoom + viewport.y,
        w: marquee.w * viewport.zoom,
        h: marquee.h * viewport.zoom,
      }
    : null;

  return (
    <svg className="canvas-overlay" aria-hidden="true">
      {guides.map((guide) => {
        const a = worldToScreen(
          viewport,
          guide.axis === 'x' ? guide.at : guide.from,
          guide.axis === 'x' ? guide.from : guide.at,
        );
        const b = worldToScreen(
          viewport,
          guide.axis === 'x' ? guide.at : guide.to,
          guide.axis === 'x' ? guide.to : guide.at,
        );
        return (
          <line
            key={guide.axis + guide.at}
            className="smart-guide"
            x1={a.x}
            y1={a.y}
            x2={b.x}
            y2={b.y}
          />
        );
      })}
      {screen && !marquee ? (
        <rect
          className={`selection-frame ${showHandles ? '' : 'is-plain'}`}
          x={screen.x}
          y={screen.y}
          width={screen.w}
          height={screen.h}
          rx={2}
        />
      ) : null}

      {screen && showHandles && !marquee
        ? (() => {
            const cx = screen.x + screen.w / 2;
            const top = screen.y;
            const knob = top - ROTATE_HANDLE_OFFSET;
            return (
              <g className="rotate-affordance">
                <line
                  className="rotate-stem"
                  x1={cx}
                  y1={top - 6}
                  x2={cx}
                  y2={knob + 5}
                />
                <circle className="rotate-handle" cx={cx} cy={knob} r={5.5} />
              </g>
            );
          })()
        : null}

      {screen && showHandles && !marquee
        ? handles.map((handle) => {
            const at = handlePoint(bounds!, handle);
            const p = worldToScreen(viewport, at.x, at.y);
            // Without the pair above and below, the side handles set a width: bars, not squares.
            const bar = !handles.includes('n') && (handle === 'e' || handle === 'w');
            if (bar) {
              return (
                <rect
                  key={handle}
                  className={`selection-handle handle-${handle}`}
                  x={p.x - 3}
                  y={p.y - 7}
                  width={6}
                  height={14}
                  rx={3}
                />
              );
            }
            return (
              <rect
                key={handle}
                className={`selection-handle handle-${handle}`}
                x={p.x - 4.5}
                y={p.y - 4.5}
                width={9}
                height={9}
                rx={2}
              />
            );
          })
        : null}

      {endpoints ? (
        <g>
          {(['start', 'end'] as const).map((which) => {
            const p = worldToScreen(viewport, endpoints[which].x, endpoints[which].y);
            return (
              <circle key={which} className="endpoint-handle" cx={p.x} cy={p.y} r={4.5} />
            );
          })}
        </g>
      ) : null}

      {dots.map((dot) => (
        <g
          key={dot.side}
          className="connect-dot"
          transform={`translate(${dot.screen.x} ${dot.screen.y}) rotate(${connectorRotation[dot.side]})`}
        >
          <path
            className="connect-dot-core"
            d="M-3.5 -4 Q-3.8 -5.8 -2.1 -4.9 L3.6 -1 Q5 0 3.6 1 L-2.1 4.9 Q-3.8 5.8 -3.5 4 L-2.3 0Z"
          />
        </g>
      ))}

      {marqueeScreen ? (
        <rect
          className="marquee-box"
          x={marqueeScreen.x}
          y={marqueeScreen.y}
          width={marqueeScreen.w}
          height={marqueeScreen.h}
          rx={2}
        />
      ) : null}
    </svg>
  );
}
