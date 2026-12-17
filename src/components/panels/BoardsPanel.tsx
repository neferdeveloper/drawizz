import { useState } from 'react';
import {
  Pin,
  Search,
  Copy,
  FilePlus2,
  LayoutTemplate,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useStore } from '../../state/store';
import { foldSearch, formatRelativeTime, localeFor } from '../../utils/format';
import { IconButton } from '../ui/IconButton';
import { Button } from '../ui/Button';
import { useLang, useT } from '../../i18n/useT';

const pinKey = 'drawizz-pinned';
function readPins(): string[] {
  try {
    const pins: unknown = JSON.parse(localStorage.getItem(pinKey) ?? '[]');
    if (Array.isArray(pins)) return pins.filter((id) => typeof id === 'string');
  } catch {
    /* Storage may be disabled. */
  }
  return [];
}
export function BoardsPanel({ open }: { open: boolean }) {
  const scenes = useStore((s) => s.scenes);
  const currentId = useStore((s) => s.doc?.id ?? null);
  const storageAvailable = useStore((s) => s.storageAvailable);
  const setSidebar = useStore((s) => s.setSidebar);
  const switchBoard = useStore((s) => s.switchBoard);
  const createBoard = useStore((s) => s.createBoard);
  const duplicateBoard = useStore((s) => s.duplicateBoard);
  const deleteBoard = useStore((s) => s.deleteBoard);
  const openDialog = useStore((s) => s.openDialog);
  const requestConfirm = useStore((s) => s.requestConfirm);
  const closeConfirm = useStore((s) => s.closeConfirm);
  const t = useT();
  const lang = useLang();

  const [pins, setPins] = useState(readPins);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('recent');
  const term = foldSearch(query.trim());
  const results = scenes
    .filter((scene) => foldSearch(scene.name).includes(term))
    .sort(
      (a, b) =>
        Number(pins.includes(b.id)) - Number(pins.includes(a.id)) ||
        (sort === 'recent'
          ? b.updatedAt.localeCompare(a.updatedAt)
          : a.name.localeCompare(b.name, localeFor(lang), { numeric: true })),
    );
  const togglePin = (id: string) => {
    const next = pins.includes(id) ? pins.filter((pin) => pin !== id) : [...pins, id];
    setPins(next);
    try {
      localStorage.setItem(pinKey, JSON.stringify(next));
    } catch {
      /* Keep session pins. */
    }
  };
  const close = () => setSidebar(null);
  const newBoardName = t('common.untitledBoard');
  const boardCount =
    scenes.length === 1
      ? t('boards.subtitle.one')
      : t('boards.subtitle.other', {
          count: scenes.length.toLocaleString(localeFor(lang)),
        });

  const confirmDelete = (id: string, name: string) => {
    requestConfirm({
      title: t('boards.deleteTitle'),
      message: t('boards.deleteMessage', { name }),
      confirmLabel: t('boards.deleteConfirm'),
      tone: 'danger',
      onConfirm: async () => {
        await deleteBoard(id);
        closeConfirm();
      },
    });
  };

  return (
    <aside
      className="boards-panel"
      data-open={open}
      aria-hidden={!open}
      ref={(node) => {
        if (node) node.inert = !open;
      }}
      id="boards-panel"
      aria-label={t('boards.title')}
    >
      <header className="boards-header">
        <div>
          <h2 className="boards-title">{t('boards.title')}</h2>
          <p className="boards-subtitle">{boardCount}</p>
        </div>
        <IconButton label={t('boards.close')} onClick={close}>
          <X size={16} aria-hidden="true" />
        </IconButton>
      </header>

      <div className="boards-actions">
        <Button
          variant="primary"
          size="sm"
          icon={<Plus size={15} aria-hidden="true" />}
          onClick={() => void createBoard(newBoardName)}
          className="boards-new"
        >
          {t('boards.new')}
        </Button>
        <IconButton label={t('templates.button')} onClick={() => openDialog('templates')}>
          <LayoutTemplate size={16} aria-hidden="true" />
        </IconButton>
        <IconButton label={t('boards.importFile')} onClick={() => openDialog('import')}>
          <Upload size={16} aria-hidden="true" />
        </IconButton>
      </div>

      <div className="studio-search">
        <label className="studio-filter">
          <Search size={15} />
          <input
            type="search"
            aria-label={t('studio.findBoard')}
            placeholder={t('studio.findBoard')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && !query) close();
            }}
          />
        </label>
        <select
          aria-label={t('studio.sort')}
          value={sort}
          onChange={(e) => setSort(e.target.value)}
        >
          <option value="recent">{t('studio.recent')}</option>
          <option value="name">{t('studio.alphabetical')}</option>
        </select>
      </div>
      {!storageAvailable ? (
        <p className="boards-warning" role="status">
          {t('boards.storageWarning')}
        </p>
      ) : null}

      {scenes.length === 0 ? (
        <div className="boards-empty">
          <div className="boards-empty-mark" aria-hidden="true">
            <span />
            <span />
            <span />
          </div>
          <h3>{t('boards.emptyTitle')}</h3>
          <p>{t('boards.emptyCopy')}</p>
          <Button
            variant="primary"
            size="sm"
            icon={<FilePlus2 size={15} aria-hidden="true" />}
            onClick={() => void createBoard(newBoardName)}
            disabled={!storageAvailable}
          >
            {t('boards.create')}
          </Button>
        </div>
      ) : (
        <ul className="boards-list">
          {!results.length && <li className="section-empty">{t('studio.noBoards')}</li>}
          {results.map((scene) => {
            const pinned = pins.includes(scene.id);
            const isCurrent = scene.id === currentId;
            return (
              <li key={scene.id}>
                <div className={`board-row ${isCurrent ? 'is-current' : ''}`}>
                  <button
                    type="button"
                    className="board-row-main"
                    onClick={() => void switchBoard(scene.id)}
                    aria-current={isCurrent ? 'true' : undefined}
                    title={t('boards.open', { name: scene.name })}
                  >
                    <span className="board-row-top">
                      <span className="board-row-name">{scene.name}</span>
                      {scene.isSample ? (
                        <span className="chip chip-accent chip-xs">{t('common.sample')}</span>
                      ) : null}
                    </span>
                    <span className="board-row-meta">
                      {t.count('element', scene.elementCount)} ·{' '}
                      {formatRelativeTime(scene.updatedAt, lang)}
                    </span>
                  </button>
                  <div className={pinned ? 'board-row-actions is-pinned' : 'board-row-actions'}>
                    <IconButton
                      active={pinned}
                      label={t(pinned ? 'studio.unpin' : 'studio.pin', { name: scene.name })}
                      onClick={() => togglePin(scene.id)}
                    >
                      <Pin size={14} />
                    </IconButton>
                    <IconButton
                      label={t('boards.duplicate', { name: scene.name })}
                      onClick={() => void duplicateBoard(scene.id)}
                      disabled={!storageAvailable}
                    >
                      <Copy size={14} aria-hidden="true" />
                    </IconButton>
                    <IconButton
                      label={t('boards.delete', { name: scene.name })}
                      tone="danger"
                      onClick={() => confirmDelete(scene.id, scene.name)}
                      disabled={!storageAvailable}
                    >
                      <Trash2 size={14} aria-hidden="true" />
                    </IconButton>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <footer className="boards-footer">
        <p className="boards-footer-note">{t('boards.footer')}</p>
      </footer>
    </aside>
  );
}
