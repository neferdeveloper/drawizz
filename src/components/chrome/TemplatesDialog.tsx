import { foldSearch } from '../../utils/format';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Maximize2,
  Plus,
  Minus,
  Search,
  X,
} from 'lucide-react';
import { useStore } from '../../state/store';
import { Dialog } from '../ui/Dialog';
import { STRATEGY_CANVAS_SOURCES, TEMPLATES, type TemplateCategory } from '../../domain/templates';
import { createScene } from '../../domain/factory';
import { sceneToSvg } from '../../domain/exporters';
import { insertTemplate } from '../toolbar/insertTemplate';
import type { Element, SceneDoc } from '../../domain/types';
import { useT } from '../../i18n/useT';
import type { MessageKey } from '../../i18n';

const FILTERS: Array<'all' | TemplateCategory> = [
  'all',
  'flow',
  'structure',
  'analysis',
  'data',
  'math',
  'study',
];

function previewDoc(elements: Element[]): SceneDoc {
  const doc = createScene('preview');
  const map: Record<string, Element> = {};
  const order: string[] = [];
  for (const el of elements) {
    map[el.id] = el;
    order.push(el.id);
  }
  return {
    ...doc,
    elements: map,
    order,
    appState: { ...doc.appState, grid: false },
  };
}

type Category = (typeof FILTERS)[number];

function Categories({
  active,
  select,
  counts,
}: {
  active: Category;
  select: (key: Category) => void;
  counts: Record<Category, number>;
}) {
  const t = useT();
  const bar = useRef<HTMLDivElement>(null);
  const marker = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const list = bar.current!;
    const mark = marker.current!;
    const button = list.querySelector<HTMLButtonElement>('[aria-selected=true]')!;
    const measure = () => {
      mark.style.transform = 'translate(' + button.offsetLeft + 'px,' + button.offsetTop + 'px)';
      mark.style.width = button.offsetWidth + 'px';
      // Keep the active category visible on narrow screens.
      if (
        button.offsetLeft < list.scrollLeft ||
        button.offsetLeft + button.offsetWidth > list.scrollLeft + list.clientWidth
      ) {
        list.scrollTo({ left: button.offsetLeft + (button.offsetWidth - list.clientWidth) / 2 });
      }
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(list);
    // Counts can change the width of the tabs to the left during search.
    list.querySelectorAll('button').forEach((tab) => observer.observe(tab));
    return () => observer.disconnect();
  }, [active]);
  return (
    <div className="template-filters" role="tablist" ref={bar} aria-label={t('templates.filters')}>
      <span ref={marker} className="category-marker" aria-hidden="true" />
      {FILTERS.map((key, index) => (
        <button
          key={key}
          type="button"
          role="tab"
          id={'category-' + key}
          aria-selected={active === key}
          aria-controls="template-results"
          tabIndex={active === key ? 0 : -1}
          className="template-filter"
          onClick={() => select(key)}
          onKeyDown={(e) => {
            const n = FILTERS.length;
            const target =
              e.key === 'ArrowRight'
                ? (index + 1) % n
                : e.key === 'ArrowLeft'
                  ? (index + n - 1) % n
                  : e.key === 'Home'
                    ? 0
                    : e.key === 'End'
                      ? n - 1
                      : null;
            if (target === null) return;
            e.preventDefault();
            select(FILTERS[target]!);
            const buttons = bar.current?.querySelectorAll<HTMLButtonElement>('button');
            buttons?.[target]?.focus({ preventScroll: true });
          }}
        >
          {t(`templates.filter.${key}` as MessageKey)}
          <span className="template-filter-count">{counts[key]}</span>
        </button>
      ))}
    </div>
  );
}

function TemplatePreview({ src, name }: { src: string; name: string }) {
  const t = useT();
  const pane = useRef<HTMLDivElement>(null);
  const img = useRef<HTMLImageElement>(null);
  const [zoom, setZoom] = useState(1);
  useLayoutEffect(() => {
    const frame = pane.current!;
    const art = img.current!;
    const measure = () => {
      if (!art.naturalWidth || !art.naturalHeight) return;
      const scale = Math.min(
        Math.max(1, frame.clientWidth - 20) / art.naturalWidth,
        Math.max(1, frame.clientHeight - 20) / art.naturalHeight,
      );
      art.style.width = art.naturalWidth * scale * zoom + 'px';
      art.style.height = art.naturalHeight * scale * zoom + 'px';
      frame.scrollLeft = (frame.scrollWidth - frame.clientWidth) / 2;
      frame.scrollTop = (frame.scrollHeight - frame.clientHeight) / 2;
    };
    art.addEventListener('load', measure);
    measure();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    observer?.observe(frame);
    return () => {
      observer?.disconnect();
      art.removeEventListener('load', measure);
    };
  }, [zoom]);
  return (
    <div className="preview-art">
      <div ref={pane} className="preview-scroll" tabIndex={zoom > 1 ? 0 : -1}>
        <img ref={img} src={src} alt={name} draggable={false} />
      </div>
      <div className="preview-zoom">
        <button
          className="icon-btn"
          disabled={zoom === 1}
          onClick={() => setZoom(zoom - 0.5)}
          aria-label={t('canvas.zoomOut')}
        >
          <Minus size={16} />
        </button>
        <button
          type="button"
          className="preview-ratio"
          onClick={() => setZoom(1)}
          aria-label={t('canvas.zoomValue', { zoom: zoom * 100 + '%' })}
        >
          {zoom * 100}%
        </button>
        <button
          className="icon-btn"
          disabled={zoom === 4}
          onClick={() => setZoom(zoom + 0.5)}
          aria-label={t('canvas.zoomIn')}
        >
          <Plus size={16} />
        </button>
      </div>
    </div>
  );
}

export function TemplatesDialog() {
  const closeDialog = useStore((s) => s.closeDialog);
  const toast = useStore((s) => s.toast);
  const theme = useStore((s) => s.theme);
  const reduced = useStore((s) => s.reducedMotion);
  const t = useT();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Category>('all');
  const [shown, setShown] = useState<Category>('all');
  const [detail, setDetail] = useState<number | null>(null);
  const results = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const returnTo = useRef<{ index: number; scroll: number } | null>(null);

  const cards = useMemo(
    () =>
      TEMPLATES.map(({ id, category, build }) => {
        const elements = build(theme);
        const name = t(`templates.t.${id}.name` as MessageKey);
        const desc = t(`templates.t.${id}.desc` as MessageKey);
        const terms = foldSearch(
          [id, name, desc, t(`templates.filter.${category}` as MessageKey)].join(' '),
        );
        const svg = sceneToSvg(previewDoc(elements), { padding: 16, background: null });
        return {
          id,
          category,
          elements,
          name,
          desc,
          terms,
          preview: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg),
        };
      }),
    [theme, t],
  );

  const terms = foldSearch(query.trim()).split(/\s+/);
  const matches = cards.filter((card) => terms.every((term) => card.terms.includes(term)));
  const counts: Record<Category, number> = {
    all: matches.length,
    flow: 0,
    structure: 0,
    analysis: 0,
    data: 0,
    math: 0,
    study: 0,
  };
  for (const card of matches) counts[card.category]++;
  const visible = matches.filter((card) => shown === 'all' || card.category === shown);
  const current = detail !== null ? visible[detail] : null;
  const sources =
    current?.id === 'businessmodel' || current?.id === 'lean'
      ? STRATEGY_CANVAS_SOURCES[current.id]
      : [];

  // Reuse the outgoing fade on repeated taps. Only the final choice opens.
  const requested = useRef(filter);
  useLayoutEffect(() => {
    requested.current = filter;
  }, [filter]);
  const changing = filter !== shown;
  useLayoutEffect(() => {
    const pane = results.current;
    if (!pane || !changing) return;
    if (!pane.animate || reduced || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setShown(requested.current);
      return;
    }
    pane.inert = true;
    const fade = pane.animate([{ opacity: 1 }, { opacity: 0, transform: 'translateY(-5px)' }], {
      duration: 120,
      easing: 'ease-in',
      fill: 'forwards',
    });
    fade.onfinish = () => setShown(requested.current);
    return () => {
      fade.onfinish = null;
      fade.cancel();
      pane.inert = false;
    };
  }, [changing, reduced]);

  useLayoutEffect(() => {
    if (results.current) results.current.scrollTop = 0;
  }, [query, shown]);

  useLayoutEffect(() => {
    if (detail !== null) {
      if (!back.current?.closest('.template-detail')?.contains(document.activeElement))
        back.current?.focus({ preventScroll: true });
    } else if (returnTo.current && results.current) {
      results.current.scrollTop = returnTo.current.scroll;
      const previews = results.current.querySelectorAll<HTMLButtonElement>('.template-expand');
      previews[returnTo.current.index]?.focus({ preventScroll: true });
      returnTo.current = null;
    }
  }, [detail]);

  function insert(elements: Element[]) {
    if (!useStore.getState().doc) return;
    insertTemplate(elements);
    toast(t('templates.inserted'), 'success');
    closeDialog();
  }
  function clearSearch() {
    setQuery('');
    search.current?.focus();
  }
  function step(delta: number) {
    setDetail((i) => (i === null ? null : (i + delta + visible.length) % visible.length));
  }

  return (
    <Dialog
      title={t('templates.title')}
      description={t('templates.subtitle')}
      onClose={closeDialog}
      onEscape={current ? () => setDetail(null) : closeDialog}
      width="lg"
    >
      <div className="template-gallery">
        {current && detail !== null ? (
          <div
            className="template-detail"
            onKeyDown={(e) => {
              if (
                !(e.target as HTMLElement).closest('.preview-scroll') &&
                (e.key === 'ArrowLeft' || e.key === 'ArrowRight')
              ) {
                e.preventDefault();
                step(e.key === 'ArrowLeft' ? -1 : 1);
              }
            }}
          >
            <div className="preview-controls">
              <button type="button" ref={back} className="btn" onClick={() => setDetail(null)}>
                <ArrowLeft size={16} />
                {t('templates.back')}
              </button>
              {visible.length > 1 && (
                <>
                  <button
                    className="icon-btn"
                    aria-label={t('templates.previous')}
                    onClick={() => step(-1)}
                  >
                    <ChevronLeft size={18} />
                  </button>
                  <span>
                    {detail + 1} / {visible.length}
                  </span>
                  <button
                    className="icon-btn"
                    aria-label={t('templates.next')}
                    onClick={() => step(1)}
                  >
                    <ChevronRight size={18} />
                  </button>
                </>
              )}
            </div>
            <TemplatePreview key={current.id} src={current.preview} name={current.name} />
            <div className="preview-footer">
              <div aria-live="polite">
                <h3>{current.name}</h3>
                <p>{current.desc}</p>
                {sources.length > 0 && (
                  <p className="template-sources">
                    {t('templates.sources')}{' '}
                    {sources.map(({ name, href }, index) => (
                      <span key={href}>
                        {index > 0 && ' · '}
                        <a href={href} target="_blank" rel="noreferrer">
                          {name}
                        </a>
                      </span>
                    ))}
                  </p>
                )}
              </div>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => insert(current.elements)}
              >
                <Plus size={16} />
                {t('templates.insert')}
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="template-search">
              <Search size={17} aria-hidden="true" />
              <input
                ref={search}
                type="search"
                value={query}
                placeholder={t('templates.search')}
                aria-label={t('templates.search')}
                onChange={(e) => setQuery(e.target.value)}
              />
              {query && (
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={t('templates.clearSearch')}
                  onClick={clearSearch}
                >
                  <X size={15} />
                </button>
              )}
            </div>
            <Categories active={filter} select={setFilter} counts={counts} />
            <div
              className="template-results"
              id="template-results"
              ref={results}
              role="tabpanel"
              aria-labelledby={'category-' + filter}
              aria-busy={changing}
            >
              <div key={shown} className="template-page">
                {!visible.length && (
                  <div className="template-empty" role="status">
                    <Search size={24} />
                    <p>{t('templates.noResults')}</p>
                    {matches.length ? (
                      <button className="btn" onClick={() => setFilter('all')}>
                        {t('templates.filter.all')} ({matches.length})
                      </button>
                    ) : (
                      <button className="btn" onClick={clearSearch}>
                        {t('templates.clearSearch')}
                      </button>
                    )}
                  </div>
                )}
                <ul className={shown === 'math' ? 'template-grid is-math' : 'template-grid'}>
                  {visible.map((card, index) => (
                    <li key={card.id}>
                      <button
                        type="button"
                        className="template-card"
                        onClick={() => insert(card.elements)}
                        aria-label={t('templates.insert') + ': ' + card.name}
                      >
                        <span className="template-thumb">
                          <img src={card.preview} alt="" loading={index < 9 ? 'eager' : 'lazy'} />
                        </span>
                        <span className="template-name">
                          {card.name}
                          <Plus aria-hidden="true" size={16} />
                        </span>
                        <span className="template-desc">{card.desc}</span>
                      </button>
                      <button
                        className="template-expand"
                        type="button"
                        title={t('templates.preview', { name: card.name })}
                        aria-label={t('templates.preview', { name: card.name })}
                        onClick={() => {
                          returnTo.current = { index, scroll: results.current?.scrollTop ?? 0 };
                          setDetail(index);
                        }}
                      >
                        <Maximize2 size={15} />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </>
        )}
      </div>
    </Dialog>
  );
}
