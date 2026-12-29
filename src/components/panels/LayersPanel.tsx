import { Fragment, useState, useRef, useEffect, useMemo, useLayoutEffect } from 'react';
import {
  Eye,
  EyeOff,
  GripVertical,
  PencilLine,
  ScanSearch,
  ChevronRight,
  ListFilter,
  ArrowUpRight,
  Check,
  CheckCheck,
  Circle,
  Copy,
  Diamond,
  Group,
  Image as ImageIcon,
  ListChecks,
  Lock,
  LockOpen,
  Minus,
  Pencil,
  Sigma,
  Search,
  Hexagon,
  Star,
  Pyramid,
  Square,
  Trash2,
  Type,
  Ungroup,
} from 'lucide-react';
import { useStore } from '../../state/store';
import { foldSearch, elementTypeLabel } from '../../utils/format';
import type { Element } from '../../domain/types';
import { groupStateOf, listGroups } from '../../domain/operations';
import { useT, type Translator } from '../../i18n/useT';

/** Holding a layer this long starts picking several, as in any phone list. */
const LONG_PRESS_MS = 450;

function iconFor(el: Element) {
  const size = 14;
  switch (el.type) {
    case 'polygon':
      return <Hexagon size={size} />;
    case 'pyramid':
      return <Pyramid size={size} />;
    case 'star':
      return <Star size={size} />;
    case 'rectangle':
      return <Square size={size} aria-hidden="true" />;
    case 'ellipse':
      return <Circle size={size} aria-hidden="true" />;
    case 'diamond':
      return <Diamond size={size} aria-hidden="true" />;
    case 'formula':
      return <Sigma size={size} aria-hidden="true" />;
    case 'text':
      return <Type size={size} aria-hidden="true" />;
    case 'arrow':
      return <ArrowUpRight size={size} aria-hidden="true" />;
    case 'line':
      return <Minus size={size} aria-hidden="true" />;
    case 'freehand':
      return <Pencil size={size} aria-hidden="true" />;
    case 'image':
      return <ImageIcon size={size} aria-hidden="true" />;
  }
}

function nameFor(el: Element, t: Translator): string {
  if (el.layerName) return el.layerName;
  if (el.type === 'formula') return (el.spoken ?? el.source).slice(0, 48);
  if (el.type === 'text') {
    const line = el.text.split('\n')[0]?.trim();
    return line ? line.slice(0, 48) : t('layers.emptyText');
  }
  if ('label' in el && el.label?.text) {
    return el.label.text.split('\n')[0]!.slice(0, 48);
  }
  return elementTypeLabel(el.type, t);
}

type Drop = { target: string; above: boolean };

function LayerName({
  value,
  save,
  close,
}: {
  value: string;
  save: (name: string) => void;
  close: () => void;
}) {
  const t = useT();
  const cancelled = useRef(false);
  return (
    <input
      className="layer-rename"
      aria-label={t('layers.renameHint')}
      autoFocus
      maxLength={100}
      defaultValue={value}
      onFocus={(e) => e.target.select()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.nativeEvent.isComposing) return;
        if (e.key === 'Escape') {
          cancelled.current = true;
          close();
        }
        if (e.key === 'Enter') e.currentTarget.blur();
      }}
      onBlur={(e) => {
        if (!cancelled.current) save(e.currentTarget.value.trim());
        close();
      }}
    />
  );
}

export function LayersPanel({ expanded, expand }: { expanded: boolean; expand: () => void }) {
  const elements = useStore((s) => s.doc?.elements);
  const order = useStore((s) => s.doc?.order);
  const selection = useStore((s) => s.selection);
  const hover = useStore((s) => s.hoveredId);
  const multi = useStore((s) => s.multiSelect);
  const grouped = useStore((s) => groupStateOf(s.doc?.elements ?? {}, s.selection));
  const t = useT();
  const longPress = useRef<{ timer: number; x: number; y: number } | null>(null);
  /** The click that follows a long press must not undo what the press just did. */
  const skipClick = useRef(false);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'shown' | 'hidden'>('all');
  const [limit, setLimit] = useState(300);
  const [folded, setFolded] = useState<ReadonlySet<string>>(new Set());
  const groups = useMemo(
    () => (elements && order ? listGroups({ elements, order }) : null),
    [elements, order],
  );
  const [renaming, setRenaming] = useState<string | null>(null);
  const [drag, setDrag] = useState<string | null>(null);
  const [drop, setDrop] = useState<Drop | null>(null);
  const list = useRef<HTMLUListElement>(null);
  const selectedRow = useRef<HTMLLIElement>(null);
  const positions = useRef(new Map<string, number>());
  const pointerY = useRef(0);
  const ids = useMemo(() => {
    if (!order || !elements) return [];
    const term = foldSearch(query.trim());
    return [...order].reverse().filter((id) => {
      const el = elements[id];
      if (!el || (filter !== 'all' && !!el.hidden !== (filter === 'hidden'))) return false;
      return (
        !term || foldSearch(nameFor(el, t) + ' ' + elementTypeLabel(el.type, t)).includes(term)
      );
    });
  }, [elements, order, filter, query, t]);
  const visible = ids.slice(0, limit);
  const selectedId = selection.length === 1 ? selection[0] : null;
  const selectedIds = useMemo(() => new Set(selection), [selection]);

  useEffect(() => {
    if (!expanded || !selectedId) return;
    const index = ids.indexOf(selectedId);
    if (index >= limit) setLimit(index + 1);
  }, [expanded, ids, selectedId, limit]);
  useEffect(() => {
    if (!expanded || !selectedId) return;
    const reveal = () => {
      const row = selectedRow.current;
      const pane = row?.closest<HTMLElement>('.inspector-scroll');
      if (!pane || !row) return;
      const b = row.getBoundingClientRect(),
        p = pane.getBoundingClientRect();
      if (b.top < p.top + 98) pane.scrollTop += b.top - p.top - 98;
      else if (b.bottom > p.bottom) pane.scrollTop += b.bottom - p.bottom;
    };
    // Compute the scroll offset against the final panel height, not a moving row.
    const panel = list.current?.closest('.panel-main')?.querySelector('.panel-design');
    const transition = panel
      ?.getAnimations?.()
      .find((a) => a instanceof CSSTransition && a.transitionProperty === 'grid-template-rows');
    if (!transition) {
      reveal();
      return;
    }
    transition.addEventListener('finish', reveal, { once: true });
    return () => transition.removeEventListener('finish', reveal);
  }, [selectedId, expanded, limit]);

  // Only animate rows displaced by an actual reordering, never a search or a scroll.
  useLayoutEffect(() => {
    const nodes = list.current?.querySelectorAll<HTMLElement>('[data-layer]');
    if (!nodes) return;
    if (
      positions.current.size &&
      !useStore.getState().reducedMotion &&
      !window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      nodes.forEach((node) => {
        const y = positions.current.get(node.dataset.layer!);
        if (y !== undefined && y !== node.offsetTop)
          node.animate?.(
            [{ transform: 'translateY(' + (y - node.offsetTop) + 'px)' }, { transform: 'none' }],
            { duration: 270, easing: 'cubic-bezier(.2,.8,.2,1)' },
          );
      });
    }
    positions.current.clear();
  }, [order]);

  function move(id: string, target: string, above: boolean) {
    positions.current.clear();
    list.current
      ?.querySelectorAll<HTMLElement>('[data-layer]')
      .forEach((node) => positions.current.set(node.dataset.layer!, node.offsetTop));
    useStore.getState().reorderLayer(id, target, above);
    if (useStore.getState().doc?.order === order) positions.current.clear();
  }
  function targetAt(y: number): Drop | null {
    const parent = list.current;
    if (!parent) return null;
    const rect = parent.getBoundingClientRect();
    const row = document
      .elementFromPoint(rect.left + rect.width / 2, y)
      ?.closest<HTMLElement>('[data-layer]');
    if (!row || !parent.contains(row)) return null;
    const bounds = row.getBoundingClientRect();
    return { target: row.dataset.layer!, above: y < bounds.top + bounds.height / 2 };
  }
  useEffect(() => {
    if (!drag) return;
    const scroll = list.current?.closest<HTMLElement>('.inspector-scroll');
    if (!scroll) return;
    const tick = window.setInterval(() => {
      const b = scroll.getBoundingClientRect();
      const dir = pointerY.current < b.top + 80 ? -1 : pointerY.current > b.bottom - 38 ? 1 : 0;
      if (dir) {
        scroll.scrollTop += dir * 10;
        setDrop(targetAt(pointerY.current));
      }
    }, 30);
    return () => window.clearInterval(tick);
  }, [drag]);
  function endDrag() {
    setDrag(null);
    setDrop(null);
  }
  function choose(id: string, multi = false) {
    const state = useStore.getState();
    if (state.tool !== 'select') state.setTool('select');
    if (multi) state.toggleSelected(id);
    else state.select([id]);
  }
  function chooseGroup(members: string[], additive: boolean) {
    const state = useStore.getState();
    if (state.tool !== 'select') state.setTool('select');
    const shown = members.filter((id) => !elements?.[id]?.hidden);
    if (!additive) return state.select(shown);
    const all = shown.every((id) => selectedIds.has(id));
    const others = state.selection.filter((id) => !shown.includes(id));
    state.select(all ? others : [...others, ...shown]);
  }
  function fold(groupId: string) {
    const next = new Set(folded);
    if (!next.delete(groupId)) next.add(groupId);
    setFolded(next);
  }
  function endPress() {
    if (longPress.current) window.clearTimeout(longPress.current.timer);
    longPress.current = null;
  }
  useEffect(() => endPress, []);
  function changeVisibility(id: string, hidden: boolean) {
    const state = useStore.getState();
    state.setHovered(null);
    state.updateElement(id, { hidden });
    state.announce(t(hidden ? 'layers.didHide' : 'layers.didShow'));
  }
  if (!order || !elements) return null;
  return (
    <section className="inspector-section layer-browser" data-expanded={expanded}>
      <div className="layer-head">
        <div className="section-heading">
          <h3>{t('layers.title')}</h3>
          <span className="section-count">
            {ids.length === order.length
              ? order.length
              : t('layers.count', { visible: ids.length, total: order.length })}
          </span>
          <div className="layer-spacer" />
          {!!order.length && (
            <button
              type="button"
              className="layer-multi"
              aria-pressed={multi}
              aria-label={t('multi.start')}
              title={t('multi.start')}
              onClick={() => useStore.getState().setMultiSelect(!multi)}
            >
              <ListChecks size={15} />
              {expanded && <span>{t(multi ? 'multi.done' : 'multi.start')}</span>}
            </button>
          )}
          {!expanded && (
            <button
              type="button"
              className="layer-action"
              title={t('layers.expand')}
              aria-label={t('layers.expand')}
              onClick={expand}
            >
              <ChevronRight size={16} />
            </button>
          )}
        </div>
        {multi && (
          <div className="layer-batch" role="group" aria-label={t('motion.actions')}>
            <b>{t('multi.count', { count: selection.length })}</b>
            <button
              type="button"
              className="layer-action"
              title={t('multi.all')}
              aria-label={t('multi.all')}
              onClick={() => useStore.getState().select(ids)}
            >
              <CheckCheck size={17} />
            </button>
            <button
              type="button"
              className="layer-action"
              title={t(grouped === 'group' ? 'group.ungroup' : 'group.group')}
              aria-label={t(grouped === 'group' ? 'group.ungroup' : 'group.group')}
              disabled={grouped === 'none'}
              onClick={() => {
                const state = useStore.getState();
                if (grouped === 'group') state.ungroupSelection();
                else state.groupSelection();
                state.setMultiSelect(false);
              }}
            >
              {grouped === 'group' ? <Ungroup size={16} /> : <Group size={16} />}
            </button>
            <button
              type="button"
              className="layer-action"
              title={t('motion.duplicate')}
              aria-label={t('motion.duplicate')}
              disabled={!selection.length}
              onClick={() => useStore.getState().duplicateSelection()}
            >
              <Copy size={16} />
            </button>
            <button
              type="button"
              className="layer-action is-danger"
              title={t('motion.delete')}
              aria-label={t('motion.delete')}
              disabled={!selection.length}
              onClick={() => {
                useStore.getState().deleteSelection();
                useStore.getState().setMultiSelect(false);
              }}
            >
              <Trash2 size={16} />
            </button>
          </div>
        )}
        {!!order.length && (
          <div className="layer-controls">
            <label className="studio-filter">
              <Search size={15} />
              <input
                type="search"
                value={query}
                placeholder={t('studio.find')}
                aria-label={t('studio.find')}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setLimit(300);
                }}
              />
            </label>
            <label
              className="layer-filter"
              data-filtered={filter !== 'all'}
              title={t('motion.filter')}
            >
              {filter === 'hidden' ? (
                <EyeOff size={16} />
              ) : filter === 'shown' ? (
                <Eye size={16} />
              ) : (
                <ListFilter size={16} />
              )}
              <select
                aria-label={t('motion.filter')}
                value={filter}
                onChange={(e) => {
                  setFilter(e.target.value as typeof filter);
                  setLimit(300);
                }}
              >
                <option value="all">{t('templates.filter.all')}</option>
                <option value="shown">{t('motion.shown')}</option>
                <option value="hidden">{t('motion.hidden')}</option>
              </select>
            </label>
          </div>
        )}
      </div>
      {!ids.length && (
        <div className="layer-empty">
          <p className="section-empty">{t(order.length ? 'studio.noLayers' : 'layers.empty')}</p>
          {!!order.length && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setFilter('all');
              }}
            >
              {t('layers.clear')}
            </button>
          )}
        </div>
      )}
      {!!ids.length && (
        <ul className="layers-list" aria-label={t('layers.aria')} ref={list}>
          {visible.map((id, index) => {
            const el = elements[id]!;
            const selected = selectedIds.has(id);
            const name = nameFor(el, t);
            const toggleLabel = t(el.hidden ? 'layers.show' : 'layers.hide', { name });
            const lockLabel = t(el.locked ? 'layers.unlock' : 'layers.lock', { name });
            const renameLabel = t('layers.rename', { name });
            const locate = t('layers.locate', { name });
            const color = el.type === 'image' ? '#238cdc' : el.style.stroke;
            const { groupId } = el;
            const group = groupId ? groups?.get(groupId) : undefined;
            const opens = group && elements[visible[index - 1] ?? '']?.groupId !== groupId;
            const closed = groupId !== undefined && folded.has(groupId) && !query;
            const whole = group?.ids.every((member) => selectedIds.has(member)) ?? false;
            const header = group && groupId && opens && (
              <li
                className={'layer-group' + (whole ? ' is-selected' : '')}
                onPointerEnter={(e) => {
                  if (e.pointerType === 'mouse') useStore.getState().setHovered(id);
                }}
                onPointerLeave={() => useStore.getState().setHovered(null)}
              >
                <button
                  type="button"
                  className="layer-fold"
                  aria-expanded={!closed}
                  aria-label={t(closed ? 'group.unfold' : 'group.fold')}
                  title={t(closed ? 'group.unfold' : 'group.fold')}
                  onClick={() => fold(groupId)}
                >
                  <ChevronRight size={14} />
                </button>
                <button
                  type="button"
                  className="layer-group-main"
                  aria-pressed={whole}
                  onClick={(e) =>
                    chooseGroup(group.ids, multi || e.shiftKey || e.ctrlKey || e.metaKey)
                  }
                >
                  <Group size={15} aria-hidden="true" />
                  <b>{t('group.name', { number: group.number })}</b>
                  <span>{t.count('element', group.ids.length)}</span>
                </button>
                {!multi && (
                  <button
                    type="button"
                    className="layer-action"
                    aria-label={t('group.ungroup')}
                    title={t('group.ungroup')}
                    onClick={() => {
                      chooseGroup(group.ids, false);
                      useStore.getState().ungroupSelection();
                    }}
                  >
                    <Ungroup size={15} />
                  </button>
                )}
              </li>
            );
            const row = closed ? null : (
              <li
                data-layer={id}
                ref={id === selectedId ? selectedRow : null}
                className={
                  'layer-row' +
                  (selected ? ' is-selected' : '') +
                  (hover === id ? ' is-linked' : '')
                }
                data-hidden={!!el.hidden}
                data-multi={multi || undefined}
                data-grouped={group ? true : undefined}
                data-dragging={drag === id}
                data-drop={
                  drop?.target === id && id !== drag ? (drop.above ? 'above' : 'below') : undefined
                }
                onPointerEnter={(e) => {
                  if (!drag && !el.hidden && e.pointerType === 'mouse')
                    useStore.getState().setHovered(id);
                }}
                onPointerLeave={() => {
                  if (useStore.getState().hoveredId === id) useStore.getState().setHovered(null);
                }}
              >
                <span className="layer-line" style={{ background: color }} />
                {multi && (
                  <span className="layer-check" data-on={selected} aria-hidden="true">
                    {selected && <Check size={12} strokeWidth={3} />}
                  </span>
                )}
                {expanded && !multi && (
                  <button
                    type="button"
                    className="layer-grip"
                    aria-label={t('layers.drag', { name })}
                    title={t('layers.dragShort')}
                    onPointerDown={(e) => {
                      if (e.button !== 0) return;
                      pointerY.current = e.clientY;
                      e.currentTarget.setPointerCapture(e.pointerId);
                      setDrag(id);
                      useStore.getState().setHovered(null);
                    }}
                    onPointerMove={(e) => {
                      if (!drag) return;
                      pointerY.current = e.clientY;
                      setDrop(targetAt(e.clientY));
                    }}
                    onPointerCancel={endDrag}
                    onLostPointerCapture={endDrag}
                    onPointerUp={(e) => {
                      const d = targetAt(e.clientY);
                      if (d && drag === id) move(id, d.target, d.above);
                      endDrag();
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        e.stopPropagation();
                        endDrag();
                        return;
                      }
                      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
                      e.preventDefault();
                      e.stopPropagation();
                      const up = e.key === 'ArrowUp';
                      const target = ids[index + (up ? -1 : 1)];
                      if (target) move(id, target, up);
                    }}
                  >
                    <GripVertical size={14} />
                  </button>
                )}
                {renaming === id ? (
                  <LayerName
                    value={name}
                    close={() => setRenaming(null)}
                    save={(next) => {
                      if (next !== name) {
                        useStore.getState().updateElement(id, { layerName: next || undefined });
                        useStore.getState().announce(t('layers.didRename'));
                      }
                    }}
                  />
                ) : (
                  <>
                    <button
                      className="layer-main"
                      type="button"
                      aria-pressed={selected}
                      disabled={multi && el.hidden}
                      onPointerDown={(e) => {
                        skipClick.current = false;
                        if (e.pointerType === 'mouse' || multi || el.hidden) return;
                        longPress.current = {
                          x: e.clientX,
                          y: e.clientY,
                          timer: window.setTimeout(() => {
                            longPress.current = null;
                            skipClick.current = true;
                            const state = useStore.getState();
                            state.setMultiSelect(true);
                            if (!state.selection.includes(id)) state.select([id], true);
                          }, LONG_PRESS_MS),
                        };
                      }}
                      onPointerMove={(e) => {
                        const press = longPress.current;
                        if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 10)
                          endPress();
                      }}
                      onPointerUp={endPress}
                      onPointerCancel={endPress}
                      onContextMenu={(e) => {
                        // The long press is taken; Android would open its own menu on it.
                        if (longPress.current || skipClick.current) e.preventDefault();
                      }}
                      onClick={(e) => {
                        if (skipClick.current) {
                          skipClick.current = false;
                          return;
                        }
                        if (!el.hidden) choose(id, multi || e.shiftKey || e.ctrlKey || e.metaKey);
                        else changeVisibility(id, false);
                      }}
                      onDoubleClick={() => {
                        if (multi) return;
                        if (expanded) setRenaming(id);
                        else if (!el.hidden) {
                          choose(id);
                          useStore.getState().setEditing(id);
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'F2') {
                          e.preventDefault();
                          setRenaming(id);
                        }
                      }}
                      title={
                        t('layers.rowTitle', { name, type: elementTypeLabel(el.type, t) }) +
                        (expanded ? ' · ' + t('layers.renameHelp') : '')
                      }
                    >
                      <span className="layer-icon" aria-hidden="true">
                        {iconFor(el)}
                      </span>
                      <span className="layer-name">{name}</span>
                    </button>
                    {expanded && !multi && (
                      <button
                        className="layer-action layer-extra"
                        type="button"
                        title={renameLabel}
                        aria-label={renameLabel}
                        onClick={() => setRenaming(id)}
                      >
                        <PencilLine size={14} />
                      </button>
                    )}
                    {expanded && !multi && !el.hidden && (
                      <button
                        className="layer-action layer-extra"
                        type="button"
                        title={locate}
                        aria-label={locate}
                        onClick={() => {
                          choose(id);
                          const state = useStore.getState();
                          if (state.inspectorOpen && window.matchMedia('(max-width:900px)').matches)
                            state.toggleInspector();
                          state.zoomToSelection('smooth');
                        }}
                      >
                        <ScanSearch size={15} />
                      </button>
                    )}
                    {!multi && (
                      <>
                        <button
                          className="layer-action"
                          type="button"
                          title={toggleLabel}
                          aria-label={toggleLabel}
                          aria-pressed={!!el.hidden}
                          onClick={() => {
                            changeVisibility(id, !el.hidden);
                          }}
                        >
                          {el.hidden ? <EyeOff size={15} /> : <Eye size={15} />}
                        </button>
                        <button
                          type="button"
                          className="layer-action layer-lock"
                          title={lockLabel}
                          aria-label={lockLabel}
                          aria-pressed={el.locked}
                          onClick={() => useStore.getState().toggleLock(id)}
                        >
                          {el.locked ? <Lock size={14} /> : <LockOpen size={14} />}
                        </button>
                      </>
                    )}
                  </>
                )}
              </li>
            );
            return (
              <Fragment key={id}>
                {header}
                {row}
              </Fragment>
            );
          })}
        </ul>
      )}
      {ids.length > limit && (
        <button type="button" className="btn" onClick={() => setLimit(limit + 300)}>
          {t('studio.moreLayers')}
        </button>
      )}
    </section>
  );
}
