import { useEffect, useRef, useState, type DragEvent } from 'react';
import { AlertTriangle, CheckCircle2, FileUp, Upload } from 'lucide-react';
import { Dialog } from '../ui/Dialog';
import { Button } from '../ui/Button';
import { useStore } from '../../state/store';
import { parseImportJson, type ParsedImport } from '../../domain/validate';
import { LIMITS } from '../../domain/types';
import { useT } from '../../i18n/useT';

type Phase = 'idle' | 'reading' | 'ready' | 'error';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function ImportDialog() {
  const closeDialog = useStore((s) => s.closeDialog);
  const importScenes = useStore((s) => s.importScenes);
  const storageAvailable = useStore((s) => s.storageAvailable);
  const theme = useStore((s) => s.theme);
  const pendingImportFile = useStore((s) => s.pendingImportFile);
  const clearPendingImportFile = useStore((s) => s.clearPendingImportFile);
  const inputRef = useRef<HTMLInputElement>(null);
  const handledFileRef = useRef<File | null>(null);
  const t = useT();
  const [phase, setPhase] = useState<Phase>('idle');
  const [issues, setIssues] = useState<string[]>([]);
  const [result, setResult] = useState<ParsedImport | null>(null);
  const [fileName, setFileName] = useState('');
  const [fileSize, setFileSize] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);

  const fail = (nextIssues: string[]) => {
    setIssues(nextIssues);
    setResult(null);
    setPhase('error');
  };

  const inspectFile = async (file: File) => {
    setFileName(file.name);
    setFileSize(file.size);
    setIssues([]);
    setResult(null);
    if (file.size > LIMITS.maxImportBytes) {
      fail([
        t('import.tooLarge', { mb: Math.round(LIMITS.maxImportBytes / 1024 / 1024) }),
      ]);
      return;
    }
    if (!/\.(draviz|drawizz|excalidraw|json)$/i.test(file.name)) {
      fail([t('import.wrongType')]);
      return;
    }
    setPhase('reading');
    try {
      const text = await file.text();
      const parsed = parseImportJson(text, { fileName: file.name, theme });
      if (!parsed.ok) {
        fail(parsed.issues);
        return;
      }
      setResult(parsed.result);
      setPhase('ready');
    } catch {
      fail([t('import.unreadable')]);
    }
  };

  const inspectRef = useRef(inspectFile);
  inspectRef.current = inspectFile;

  useEffect(() => {
    if (!pendingImportFile || handledFileRef.current === pendingImportFile) return;
    handledFileRef.current = pendingImportFile;
    clearPendingImportFile();
    void inspectRef.current(pendingImportFile);
  }, [pendingImportFile, clearPendingImportFile]);

  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (file) void inspectFile(file);
  };

  const onImport = async () => {
    if (!result) return;
    setBusy(true);
    const before = useStore.getState().scenes.length;
    await importScenes(result.scenes, { fit: result.fit });
    const after = useStore.getState().scenes.length;
    setBusy(false);
    if (after > before) {
      closeDialog();
    } else {
      fail([t('import.saveFailed')]);
    }
  };

  const totalElements = result?.scenes.reduce((sum, scene) => sum + scene.order.length, 0) ?? 0;

  return (
    <Dialog
      title={t('import.title')}
      description={t('import.description')}
      onClose={closeDialog}
      width="lg"
      footer={
        <>
          <span className="dialog-footer-note">{t('import.footerNote')}</span>
          <div className="dialog-footer-actions">
            <Button variant="ghost" onClick={closeDialog} disabled={busy}>
              {t('common.cancel')}
            </Button>
            <Button
              variant="primary"
              icon={<Upload size={15} aria-hidden="true" />}
              onClick={() => void onImport()}
              disabled={phase !== 'ready' || !storageAvailable || busy}
            >
              {busy
                ? t('import.importing')
                : result && result.scenes.length > 1
                  ? t('import.importBoards', { count: result.scenes.length })
                  : t('import.importBoard')}
            </Button>
          </div>
        </>
      }
    >
      {!storageAvailable ? (
        <div className="dialog-error" role="alert">
          <AlertTriangle size={15} aria-hidden="true" />
          <div>
            <strong>{t('import.storageTitle')}</strong>
            <p>{t('import.storageCopy')}</p>
          </div>
        </div>
      ) : null}

      <input
        ref={inputRef}
        type="file"
        accept=".draviz,.drawizz,.excalidraw,.json,application/json"
        className="visually-hidden"
        aria-label={t('import.fileAria')}
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void inspectFile(file);
          event.target.value = '';
        }}
      />

      <div
        className={`file-drop ${dragging ? 'is-dragging' : ''} ${phase === 'error' ? 'has-error' : ''}`}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
      >
        <FileUp size={26} aria-hidden="true" className="file-drop-icon" />
        <p className="file-drop-title">{t('import.dropTitle')}</p>
        <p className="file-drop-copy">
          {t('import.dropCopy', { mb: Math.round(LIMITS.maxImportBytes / 1024 / 1024) })}
        </p>
        <Button size="sm" onClick={() => inputRef.current?.click()}>
          {t('import.choose')}
        </Button>
        {fileName ? (
          <p className="file-drop-name">
            {fileName} · {formatBytes(fileSize)}
          </p>
        ) : null}
        {phase === 'idle' ? <p className="file-drop-tip">{t('import.dragHint')}</p> : null}
      </div>

      {phase === 'reading' ? (
        <div className="import-loading" role="status">
          <span className="spinner" aria-hidden="true" />
          {t('import.checking')}
        </div>
      ) : null}

      {phase === 'error' ? (
        <div className="dialog-error" role="alert">
          <AlertTriangle size={15} aria-hidden="true" />
          <div>
            <strong>{t('import.cannotImport')}</strong>
            <ul className="issue-list">
              {issues.map((issue, index) => (
                <li key={index}>{issue}</li>
              ))}
            </ul>
          </div>
        </div>
      ) : null}

      {phase === 'ready' && result ? (
        <div className="import-ready">
          <div className="import-summary">
            <CheckCircle2 size={16} aria-hidden="true" />
            <div>
              <strong>
                {t('import.ready', {
                  boards: t.count('board', result.scenes.length),
                  elements: t.count('element', totalElements),
                })}
              </strong>
              <p>
                {result.source === 'excalidraw'
                  ? t('import.sourceExcalidraw')
                  : t('import.validated')}
              </p>
            </div>
          </div>
          <ul className="import-board-list">
            {result.scenes.slice(0, 8).map((scene, index) => (
              <li key={index}>
                <span className="import-board-name">{scene.name}</span>
                <span className="import-board-meta">
                  {t.count('element', scene.order.length)}
                </span>
              </li>
            ))}
            {result.scenes.length > 8 ? (
              <li className="import-board-more">
                {t('import.moreBoards', { count: result.scenes.length - 8 })}
              </li>
            ) : null}
          </ul>
          {result.warnings.length > 0 ? (
            <div className="import-warnings" role="status">
              <strong>{t('import.warningsTitle')}</strong>
              <ul>
                {result.warnings.map((warning, index) => (
                  <li key={index}>{warning}</li>
                ))}
              </ul>
            </div>
          ) : null}
          <p className="dialog-fineprint">
            {result.source === 'excalidraw'
              ? t('import.excalidrawFineprint')
              : t('import.fineprint')}
          </p>
        </div>
      ) : null}
    </Dialog>
  );
}
