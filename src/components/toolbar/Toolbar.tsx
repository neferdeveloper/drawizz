import { QuickInsert } from './QuickInsert';
import { PenColor } from './PenColor';
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import {
  ArrowUpRight,
  Circle,
  Diamond,
  Eraser,
  Hand,
  Minus,
  MousePointer2,
  Pencil,
  Sigma,
  Square,
  Star,
  Type,
} from 'lucide-react';
import { useStore } from '../../state/store';
import { TOOL_SHORTCUTS } from '../../domain/factory';
import type { Tool } from '../../domain/types';
import { useT } from '../../i18n/useT';
import type { MessageKey } from '../../i18n';

const GROUPS: Array<Array<{ tool: Tool; icon: ReactNode }>> = [
  [
    { tool: 'select', icon: <MousePointer2 size={19} /> },
    { tool: 'pan', icon: <Hand size={19} /> },
  ],
  [
    { tool: 'rectangle', icon: <Square size={18} /> },
    { tool: 'ellipse', icon: <Circle size={18} /> },
    { tool: 'diamond', icon: <Diamond size={18} /> },
    { tool: 'star', icon: <Star size={18} /> },
  ],
  [
    { tool: 'arrow', icon: <ArrowUpRight size={19} /> },
    { tool: 'line', icon: <Minus size={19} /> },
  ],
  [
    { tool: 'text', icon: <Type size={18} /> },
    { tool: 'formula', icon: <Sigma size={18} /> },
    { tool: 'freehand', icon: <Pencil size={18} /> },
    { tool: 'eraser', icon: <Eraser size={18} /> },
  ],
];

const ORDER: Tool[] = GROUPS.flat().map((item) => item.tool);

export function Toolbar() {
  const tool = useStore((s) => s.tool);
  const setTool = useStore((s) => s.setTool);
  const hasDoc = useStore((s) => Boolean(s.doc));
  const railMode = useStore((s) => s.railMode);
  const buttons = useRef<Array<HTMLButtonElement | null>>([]);
  const t = useT();
  const horizontal = railMode === 'top' || railMode === 'bottom';

  const rail = useRef<HTMLElement>(null);
  const indicator = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const parent = rail.current;
    const mark = indicator.current;
    const active = buttons.current[ORDER.indexOf(tool)];
    if (!parent || !mark || !active) return;
    const measure = () => {
      // Use layout coordinates so a pressed button's scale never shrinks the highlight.
      let x = 0,
        y = 0;
      for (
        let node: HTMLElement | null = active;
        node && node !== parent;
        node = node.offsetParent as HTMLElement | null
      ) {
        x += node.offsetLeft;
        y += node.offsetTop;
      }
      mark.style.width = active.offsetWidth + 'px';
      mark.style.height = active.offsetHeight + 'px';
      mark.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0)';
      mark.dataset.ready = 'true';
    };
    measure();
    active.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(parent);
    observer.observe(active);
    return () => observer.disconnect();
  }, [tool, railMode]);
  const focusTool = (index: number) => {
    const next = (index + ORDER.length) % ORDER.length;
    buttons.current[next]?.focus();
  };

  const onKeyDown = (event: React.KeyboardEvent, index: number) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowRight') {
      event.preventDefault();
      focusTool(index + 1);
    } else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') {
      event.preventDefault();
      focusTool(index - 1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      focusTool(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      focusTool(ORDER.length - 1);
    }
  };

  let flatIndex = -1;

  return (
    <nav
      ref={rail}
      className={`rail rail-${railMode} ${horizontal ? 'rail-horizontal' : ''} ${hasDoc ? '' : 'is-disabled'}`}
      role="toolbar"
      aria-orientation={horizontal ? 'horizontal' : 'vertical'}
      aria-label={t('toolbar.label')}
      aria-disabled={hasDoc ? undefined : true}
      data-placement={railMode}
    >
      <span ref={indicator} className="tool-indicator" aria-hidden="true" />
      {GROUPS.map((group, groupIndex) => (
        <div className="rail-group" key={groupIndex}>
          {groupIndex > 0 ? <div className="rail-divider" aria-hidden="true" /> : null}
          {group.map((item) => {
            flatIndex += 1;
            const index = flatIndex;
            const active = tool === item.tool;
            const label = t(`tool.${item.tool}` as MessageKey);
            return (
              <button
                key={item.tool}
                ref={(el) => {
                  buttons.current[index] = el;
                }}
                type="button"
                className={`tool-btn ${active ? 'is-active' : ''}`}
                aria-label={t('toolbar.toolAria', { label, shortcut: TOOL_SHORTCUTS[item.tool] })}
                aria-pressed={active}
                tabIndex={active ? 0 : -1}
                data-tip={`${label} · ${TOOL_SHORTCUTS[item.tool]}`}
                data-shortcut={TOOL_SHORTCUTS[item.tool]}
                title={label + ' · ' + TOOL_SHORTCUTS[item.tool]}
                onClick={() => setTool(item.tool)}
                onKeyDown={(event) => onKeyDown(event, index)}
              >
                <span className="tool-icon" aria-hidden="true">
                  {item.icon}
                </span>
              </button>
            );
          })}
        </div>
      ))}
      <div className="rail-group">
        <div className="rail-divider" aria-hidden="true" />
        <PenColor
          className="tool-btn pen-color"
          side={railMode === 'top' ? 'below' : railMode === 'bottom' ? 'above' : 'right'}
        >
          {null}
        </PenColor>
        <QuickInsert />
      </div>
    </nav>
  );
}
