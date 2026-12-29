import { shortcutLabel } from '../../utils/platform';
import { foldSearch } from '../../utils/format';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Circle,
  Diamond,
  Download,
  Eraser,
  File,
  Hand,
  HelpCircle,
  Image,
  LayoutTemplate,
  LineChart,
  MousePointer2,
  Pen,
  Plus,
  Redo2,
  Save,
  Search,
  Settings2,
  Sigma,
  Square,
  StickyNote,
  Star,
  Triangle as Triangles,
  Sun,
  Type,
  Undo2,
  Upload,
  Wifi,
} from 'lucide-react';
import { useStore } from '../../state/store';
import { insertTemplate } from '../toolbar/insertTemplate';
import { insertShape } from '../toolbar/insertShape';
import { TOOL_SHORTCUTS } from '../../domain/factory';
import { TEMPLATES } from '../../domain/templates';
import { boardTexts } from '../../domain/find';
import type { Tool } from '../../domain/types';
import { useT } from '../../i18n/useT';
import type { MessageKey } from '../../i18n';

interface Command {
  id: string;
  group: 'found' | 'tools' | 'boards' | 'templates' | 'view' | 'windows';
  label: string;
  keywords: string;
  shortcut?: string;
  icon: React.ReactNode;
  run: () => void;
}

const TOOL_ICONS: Record<Tool, React.ReactNode> = {
  select: <MousePointer2 size={15} />,
  pan: <Hand size={15} />,
  rectangle: <Square size={15} />,
  ellipse: <Circle size={15} />,
  diamond: <Diamond size={15} />,
  star: <Star size={15} />,
  arrow: <LineChart size={15} />,
  line: <LineChart size={15} />,
  text: <Type size={15} />,
  formula: <Sigma size={15} />,
  freehand: <Pen size={15} />,
  eraser: <Eraser size={15} />,
};

/** Cheap fuzzy score: all query characters must appear in order. */
function score(query: string, label: string, keywords: string): number {
  const q = foldSearch(query.trim());
  if (!q) return 1;
  const hay = foldSearch(`${label} ${keywords}`);
  if (hay.includes(q)) return 100 - hay.indexOf(q);
  let index = 0;
  let gaps = 0;
  for (const char of q) {
    const found = hay.indexOf(char, index);
    if (found === -1) return 0;
    gaps += found - index;
    index = found + 1;
  }
  return 40 - gaps / 10;
}

/** Text matches shown among ordinary commands; find mode lists more. */
const FOUND_INLINE = 6;
const RESULT_LIMIT = 40;

export function CommandPalette() {
  const find = useStore((s) => s.paletteFind);
  const open = useStore((s) => s.paletteOpen);
  const closePalette = useStore((s) => s.closePalette);
  const doc = useStore((s) => s.doc);
  const scenes = useStore((s) => s.scenes);
  const t = useT();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActive(0);
    const timer = window.setTimeout(() => inputRef.current?.focus(), 20);
    return () => window.clearTimeout(timer);
  }, [open, find]);

  const commands = useMemo<Command[]>(() => {
    const state = () => useStore.getState();
    const list: Command[] = [];
    const tools = Object.keys(TOOL_SHORTCUTS) as Tool[];
    for (const tool of tools) {
      list.push({
        id: `tool:${tool}`,
        group: 'tools',
        label: t(`tool.${tool}` as MessageKey),
        keywords: `${tool} tool araç`,
        shortcut: TOOL_SHORTCUTS[tool],
        icon: TOOL_ICONS[tool],
        run: () => state().setTool(tool),
      });
    }
    for (const template of TEMPLATES) {
      list.push({
        id: `template:${template.id}`,
        group: 'templates',
        label: t(`templates.t.${template.id}.name` as MessageKey),
        keywords: `${template.id} template şablon ${t(`templates.filter.${template.category}` as MessageKey)}`,
        icon: <LayoutTemplate size={15} />,
        run: () => insertTemplate(template.build(state().theme)),
      });
    }
    list.push({
      id: 'shape:polygon',
      group: 'tools',
      label: t('palette.insertPolygon'),
      keywords:
        'polygon cokgen altigen besgen yedigen sekizgen hexagon pentagon triangle sekil shape',
      icon: <Star size={15} />,
      run: () => insertShape('polygon'),
    });
    list.push({
      id: 'shape:pyramid',
      group: 'tools',
      label: t('palette.insertPyramid'),
      keywords: 'pyramid piramit katman seviye level sekil shape',
      icon: <Triangles size={15} />,
      run: () => insertShape('pyramid'),
    });
    list.push({
      id: 'shape:note',
      group: 'tools',
      label: t('studio.note'),
      keywords: 'sticky note not yapiskan',
      icon: <StickyNote size={15} />,
      run: () => insertShape('note'),
    });
    for (const scene of scenes) {
      list.push({
        id: `board:${scene.id}`,
        group: 'boards',
        label: scene.name,
        keywords: 'board pano aç open',
        icon: <LayoutTemplate size={15} />,
        run: () => void state().switchBoard(scene.id),
      });
    }

    const windowCommands: Array<[string, string, React.ReactNode]> = [
      ['templates', t('templates.button'), <LayoutTemplate size={15} />],
      ['export', t('topbar.export'), <Download size={15} />],
      ['import', t('topbar.import'), <Upload size={15} />],
      ['sync', t('topbar.sync'), <Wifi size={15} />],
      ['backup', t('backup.title'), <Save size={15} />],
      ['limits', t('help.readLimits'), <Settings2 size={15} />],
      ['aiInk', t('ai.title'), <Settings2 size={15} />],
      ['help', t('topbar.help'), <HelpCircle size={15} />],
    ];
    for (const [dialog, label, icon] of windowCommands) {
      list.push({
        id: `dialog:${dialog}`,
        group: 'windows',
        label,
        keywords: 'pencere dialog aç open',
        icon,
        run: () => state().openDialog(dialog as never),
      });
    }
    const view: Array<[string, string, string | undefined, React.ReactNode, () => void]> = [
      [
        'new',
        t('boards.new'),
        undefined,
        <Plus size={15} />,
        () => void state().createBoard(t('common.untitledBoard')),
      ],
      [
        'find',
        t('palette.findTitle'),
        'Ctrl F',
        <Search size={15} />,
        () => state().openPalette(true),
      ],
      [
        'guides',
        t('inspector.smartGuides'),
        undefined,
        <Square size={15} />,
        () => state().setSmartGuides(!state().smartGuides),
      ],
      ['fit', t('canvas.fit'), 'Ctrl 0', <Image size={15} />, () => state().fitToContent('smooth')],
      ['zoom', t('canvas.zoomIn'), 'Ctrl +', <Plus size={15} />, () => state().zoomIn()],
      ['white', t('board.white'), 'W', <File size={15} />, () => state().toggleWhiteBoard()],
      [
        'theme',
        state().theme === 'dark' ? t('topbar.themeToLight') : t('topbar.themeToDark'),
        undefined,
        <Sun size={15} />,
        () => state().toggleTheme(),
      ],
      [
        'lang',
        state().lang === 'en' ? t('topbar.switchToTr') : t('topbar.switchToEn'),
        undefined,
        <Type size={15} />,
        () => state().toggleLang(),
      ],
      ['grid', t('inspector.dotGrid'), undefined, <Square size={15} />, () => state().toggleGrid()],
      ['undo', t('topbar.undo'), 'Ctrl Z', <Undo2 size={15} />, () => state().undo()],
      ['redo', t('topbar.redo'), 'Ctrl Shift Z', <Redo2 size={15} />, () => state().redo()],
    ];
    for (const [id, label, shortcut, icon, run] of view) {
      list.push({
        id: `view:${id}`,
        group: 'view',
        label,
        keywords: `view görünüm ${id}`,
        shortcut,
        icon,
        run,
      });
    }
    return list;
  }, [scenes, t]);

  const texts = useMemo(() => (open && doc ? boardTexts(doc) : []), [open, doc]);

  const results = useMemo(() => {
    const term = foldSearch(query.trim());
    const found = (limit: number): Command[] =>
      texts
        .filter((entry) => foldSearch(entry.text).includes(term))
        .slice(0, limit)
        .map((entry) => ({
          id: `found:${entry.id}`,
          group: 'found',
          label: entry.text,
          keywords: '',
          icon: entry.formula ? <Sigma size={15} /> : <Type size={15} />,
          run: () => {
            const state = useStore.getState();
            state.setTool('select');
            state.select([entry.id]);
            state.zoomToSelection('smooth');
          },
        }));
    if (find) return found(RESULT_LIMIT);
    if (!term) return commands.slice(0, RESULT_LIMIT);
    const ranked = commands
      .map((command) => ({ command, value: score(query, command.label, command.keywords) }))
      .filter((entry) => entry.value > 0)
      .sort((a, b) => b.value - a.value)
      .map((entry) => entry.command);
    // One letter matches nearly every text on a board, so it only searches commands.
    if (term.length < 2) return ranked.slice(0, RESULT_LIMIT);
    const matches = found(FOUND_INLINE);
    const isExact = (command: Command) =>
      foldSearch(`${command.label} ${command.keywords}`).includes(term);
    return [
      ...ranked.filter(isExact),
      ...matches,
      ...ranked.filter((command) => !isExact(command)),
    ].slice(0, RESULT_LIMIT);
  }, [commands, query, texts, find]);

  useEffect(() => {
    setActive(0);
  }, [query]);

  useEffect(() => {
    const node = listRef.current?.children[active] as HTMLElement | undefined;
    node?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  if (!open) return null;

  const run = (command: Command | undefined) => {
    if (!command) return;
    closePalette();
    command.run();
  };

  const groupLabel = (group: Command['group']) =>
    ({
      found: t('palette.group.found'),
      tools: t('palette.group.tools'),
      boards: t('palette.group.boards'),
      templates: t('palette.group.templates'),
      view: t('palette.group.view'),
      windows: t('palette.group.windows'),
    })[group];

  let lastGroup: Command['group'] | null = null;

  return (
    <div
      className="palette-backdrop"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) closePalette();
      }}
    >
      <div className="palette" role="dialog" aria-modal="true" aria-label={t(find ? 'palette.findTitle' : 'palette.title')}>
        <div className="palette-search">
          <input
            ref={inputRef}
            className="palette-input"
            value={query}
            placeholder={t(find ? 'palette.findPlaceholder' : 'palette.placeholder')}
            aria-label={t(find ? 'palette.findPlaceholder' : 'palette.placeholder')}
            spellCheck={false}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.preventDefault();
                closePalette();
                return;
              }
              if (event.key === 'ArrowDown') {
                event.preventDefault();
                setActive((index) => Math.min(results.length - 1, index + 1));
                return;
              }
              if (event.key === 'ArrowUp') {
                event.preventDefault();
                setActive((index) => Math.max(0, index - 1));
                return;
              }
              if (event.key === 'Enter') {
                event.preventDefault();
                run(results[active]);
              }
            }}
          />
          <kbd className="palette-esc">Esc</kbd>
        </div>

        {results.length === 0 ? (
          <p className="palette-empty">{t(find ? 'palette.findEmpty' : 'palette.empty')}</p>
        ) : (
          <ul className="palette-list" ref={listRef} role="listbox">
            {results.map((command, index) => {
              const showGroup = command.group !== lastGroup;
              lastGroup = command.group;
              return (
                <li key={command.id}>
                  {showGroup ? (
                    <span className="palette-group">{groupLabel(command.group)}</span>
                  ) : null}
                  <button
                    type="button"
                    role="option"
                    aria-selected={index === active}
                    className={`palette-item ${index === active ? 'is-active' : ''}`}
                    onPointerEnter={() => setActive(index)}
                    onClick={() => run(command)}
                  >
                    <span className="palette-icon" aria-hidden="true">
                      {command.icon}
                    </span>
                    <span className="palette-label">{command.label}</span>
                    {command.shortcut ? (
                      <kbd className="palette-kbd">{shortcutLabel(command.shortcut)}</kbd>
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        <footer className="palette-footer">
          <span>
            <kbd>↑</kbd>
            <kbd>↓</kbd> {t('palette.navigate')}
          </span>
          <span>
            <kbd>↵</kbd> {t('palette.run')}
          </span>
          {doc ? <span className="palette-board">{doc.name}</span> : null}
        </footer>
      </div>
    </div>
  );
}
