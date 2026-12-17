import { useEffect, useRef, useState } from 'react';
import { useStore } from '../../state/store';
import { useT } from '../../i18n/useT';

export function BoardTitle() {
  const doc = useStore((s) => s.doc);
  const renameBoard = useStore((s) => s.renameBoard);
  const t = useT();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(doc?.name ?? '');
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const committingRef = useRef(false);

  useEffect(() => {
    if (!editing) setValue(doc?.name ?? '');
  }, [doc?.name, editing]);

  useEffect(() => {
    if (editing) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [editing]);

  if (!doc) return null;

  const commit = async () => {
    if (committingRef.current) return;
    committingRef.current = true;
    try {
      const message = await renameBoard(doc.id, value);
      if (message) {
        setError(message);
        inputRef.current?.focus();
        return;
      }
      setError(null);
      setEditing(false);
    } finally {
      committingRef.current = false;
    }
  };

  if (!editing) {
    return (
      <div className="board-title-wrap">
        <h1 className="board-title">
          <button
            type="button"
            className="board-title-button"
            onClick={() => setEditing(true)}
            title={t('board.rename')}
            aria-label={t('board.nameAria', { name: doc.name })}
          >
            <span className="board-title-text">{doc.name}</span>
          </button>
        </h1>
        {doc.isSample ? <span className="chip chip-accent">{t('common.sample')}</span> : null}
      </div>
    );
  }

  return (
    <form
      className="board-title-form"
      onSubmit={(event) => {
        event.preventDefault();
        void commit();
      }}
    >
      <input
        ref={inputRef}
        className={`board-title-input ${error ? 'has-error' : ''}`}
        value={value}
        maxLength={140}
        aria-label={t('board.nameLabel')}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? 'board-title-error' : undefined}
        onChange={(event) => {
          setValue(event.target.value);
          if (error) setError(null);
        }}
        onBlur={() => void commit()}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            setValue(doc.name);
            setError(null);
            setEditing(false);
          }
        }}
      />
      {error ? (
        <span id="board-title-error" className="field-error" role="alert">
          {error}
        </span>
      ) : null}
    </form>
  );
}
