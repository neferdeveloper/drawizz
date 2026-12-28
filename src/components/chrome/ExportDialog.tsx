import { useState, type ReactNode } from 'react';
import { AlertTriangle, ArrowRight, ClipboardCopy, Download, FileJson, Image, Layers } from 'lucide-react';
import { Dialog } from '../ui/Dialog';
import { Button } from '../ui/Button';
import { useStore } from '../../state/store';
import { sceneToPngBlob, sceneToSvg, PngExportError } from '../../domain/exporters';
import { exportFileName, serializeBundle, serializeScene } from '../../domain/serialize';
import { getScene, listScenes } from '../../state/db';
import { downloadBlob } from '../../utils/download';
import { copyBoardToClipboard, inkForDocument } from '../../utils/clipboard';
import { useT } from '../../i18n/useT';
import type { MessageKey } from '../../i18n';

type Format = 'svg' | 'png' | 'json' | 'bundle' | 'clipboard';

interface FormatInfo {
  labelKey?: MessageKey;
  label?: string;
  hintKey: MessageKey;
  icon: ReactNode;
}

const FORMAT_INFO: Record<Format, FormatInfo> = {
  svg: {
    label: 'SVG',
    hintKey: 'export.svgHint',
    icon: <Image size={18} aria-hidden="true" />,
  },
  png: {
    label: 'PNG',
    hintKey: 'export.pngHint',
    icon: <Image size={18} aria-hidden="true" />,
  },
  json: {
    labelKey: 'export.jsonLabel',
    hintKey: 'export.jsonHint',
    icon: <FileJson size={18} aria-hidden="true" />,
  },
  bundle: {
    labelKey: 'export.bundleLabel',
    hintKey: 'export.bundleHint',
    icon: <Layers size={18} aria-hidden="true" />,
  },
  clipboard: {
    labelKey: 'export.clipboardLabel',
    hintKey: 'export.clipboardHint',
    icon: <ClipboardCopy size={18} aria-hidden="true" />,
  },
};

export function ExportDialog() {
  const doc = useStore((s) => s.doc);
  const closeDialog = useStore((s) => s.closeDialog);
  const exportScale = useStore((s) => s.exportScale);
  const toast = useStore((s) => s.toast);
  const scenes = useStore((s) => s.scenes);
  const whiteBoard = useStore((s) => s.whiteBoard);
  const t = useT();
  const [format, setFormat] = useState<Format>('svg');
  const [includeBackground, setIncludeBackground] = useState(true);
  const [scale, setScale] = useState(exportScale);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!doc) return null;

  const empty = doc.order.length === 0;
  const canvasColor =
    typeof document !== 'undefined'
      ? getComputedStyle(document.documentElement).getPropertyValue('--board').trim()
      : '#0e1013';
  const background = includeBackground ? canvasColor || '#0e1013' : null;
  const imageDisabled = empty && (format === 'svg' || format === 'png' || format === 'clipboard');
  const copyMode = format === 'clipboard';
  const formatLabel = (key: Format): string => {
    const info = FORMAT_INFO[key];
    return info.label ?? (info.labelKey ? t(info.labelKey) : key);
  };

  const run = async () => {
    if (!doc || busy) return;
    setBusy(true);
    setError(null);
    // What leaves a white board has to look the way the board does.
    const drawn = whiteBoard ? inkForDocument(doc) : doc;
    try {
      if (format === 'clipboard') {
        const result = await copyBoardToClipboard(doc, { background: null, scale });
        if (result === 'unsupported') {
          const blob = await sceneToPngBlob(doc, { background: null, scale });
          await downloadBlob(blob, exportFileName(doc, 'png'));
          toast(t('export.clipboardBlocked'), 'warning');
        } else {
          toast(t('export.clipboardCopied'), 'success');
        }
        closeDialog();
        return;
      }
      if (format === 'svg') {
        const svg = sceneToSvg(drawn, { background, title: doc.name });
        await downloadBlob(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), exportFileName(doc, 'svg'));
      } else if (format === 'png') {
        const blob = await sceneToPngBlob(drawn, { background, scale });
        await downloadBlob(blob, exportFileName(doc, 'png'));
      } else if (format === 'json') {
        await downloadBlob(
          new Blob([serializeScene(doc)], { type: 'application/json;charset=utf-8' }),
          exportFileName(doc, 'drawizz'),
        );
      } else {
        const metas = await listScenes();
        const docs = [];
        for (const meta of metas) {
          const scene = await getScene(meta.id);
          if (scene) docs.push(scene);
        }
        if (docs.length === 0) throw new Error(t('export.noBoardsToBackup'));
        await downloadBlob(
          new Blob([serializeBundle(docs)], { type: 'application/json;charset=utf-8' }),
          `drawizz-backup-${new Date().toISOString().slice(0, 10)}.drawizz`,
        );
      }
      toast(
        format === 'json' || format === 'bundle'
          ? t('export.downloadedSafe')
          : t('export.downloadedFormat', { format: formatLabel(format) }),
        'success',
      );
      closeDialog();
    } catch (caught) {
      if (caught instanceof PngExportError && caught.code === 'empty') {
        setError(t('export.emptyImage'));
      } else if (caught instanceof PngExportError) {
        setError(`${t('export.couldNotCreate')} ${t('export.trySvg')}`);
      } else {
        setError(caught instanceof Error ? caught.message : t('export.couldNotCreate'));
      }
    } finally {
      setBusy(false);
    }
  };

  const fileName =
    format === 'bundle'
      ? `drawizz-backup-${new Date().toISOString().slice(0, 10)}.drawizz`
      : exportFileName(doc, format === 'json' ? 'drawizz' : format === 'svg' ? 'svg' : 'png');

  return (
    <Dialog
      title={t('export.title')}
      description={t('export.description')}
      onClose={closeDialog}
      width="lg"
      footer={
        <>
          <span className="dialog-footer-note">
            {copyMode
              ? t('export.clipboardFooter')
              : scenes.length > 1 && format === 'bundle'
                ? t('export.boardsIncluded', { count: scenes.length })
                : fileName}
          </span>
          <div className="dialog-footer-actions">
            <Button variant="ghost" onClick={closeDialog} disabled={busy}>
              {t('common.cancel')}
            </Button>
            <Button
              variant="primary"
              icon={
                copyMode ? (
                  <ClipboardCopy size={15} aria-hidden="true" />
                ) : (
                  <Download size={15} aria-hidden="true" />
                )
              }
              onClick={() => void run()}
              disabled={busy || imageDisabled}
            >
              {busy ? t('export.exporting') : copyMode ? t('export.copyImage') : t('export.exportFile')}
            </Button>
          </div>
        </>
      }
    >
      <div className="export-formats" role="radiogroup" aria-label={t('export.formatsAria')}>
        {(Object.keys(FORMAT_INFO) as Format[]).map((key) => {
          const info = FORMAT_INFO[key];
          const active = format === key;
          return (
            <button
              key={key}
              type="button"
              role="radio"
              aria-checked={active}
              className={`format-card ${active ? 'is-active' : ''}`}
              onClick={() => {
                setFormat(key);
                setError(null);
              }}
            >
              <span className="format-icon">{info.icon}</span>
              <span className="format-title">{formatLabel(key)}</span>
              <span className="format-hint">{t(info.hintKey)}</span>
            </button>
          );
        })}
      </div>

      {copyMode ? null : (format === 'svg' || format === 'png') && (
        <div className="export-options">
          <label className="check-row">
            <input
              type="checkbox"
              checked={includeBackground}
              onChange={(event) => setIncludeBackground(event.target.checked)}
            />
            {t('export.includeBackground')}
          </label>
          {format === 'png' ? (
            <label className="select-row">
              {t('export.resolution')}
              <select
                value={scale}
                onChange={(event) => setScale(Number(event.target.value))}
                aria-label={t('export.resolutionAria')}
              >
                <option value={1}>1×</option>
                <option value={2}>2×</option>
                <option value={3}>3×</option>
              </select>
            </label>
          ) : null}
        </div>
      )}

      {empty ? (
        <p className="inline-note">
          {format === 'json' ? t('export.emptyJson') : t('export.emptyImage')}
        </p>
      ) : null}

      {copyMode ? (
        <p className="inline-note">{t('export.clipboardNote')}</p>
      ) : null}

      {error ? (
        <div className="dialog-error" role="alert">
          <AlertTriangle size={15} aria-hidden="true" />
          <div>
            <strong>{t('export.failed')}</strong>
            <p>{error}</p>
            {format === 'png' ? (
              <button type="button" className="link-btn" onClick={() => setFormat('svg')}>
                {t('export.exportInstead')} <ArrowRight size={13} aria-hidden="true" />
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      <p className="dialog-fineprint">{t('export.fineprint')}</p>
    </Dialog>
  );
}
