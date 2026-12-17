import { useState } from 'react';
import { Database, FolderOpen } from 'lucide-react';
import { Button } from '../ui/Button';
import { useT } from '../../i18n/useT';
import { isWindowsApp } from '../../utils/platform';
import { openAppFolder } from '../../state/tauriSync';

declare const __APP_VERSION__: string;

/**
 * Where the Windows install keeps its program and board folders, with a button to reveal
 * each one.
 *
 * Only the Windows build renders this: an Android tablet has no install folder, no
 * `%LOCALAPPDATA%`, and no File Explorer, so naming those paths there would be wrong.
 * Cache clearing lives in the Clean up dialog instead, where every platform reaches it.
 */
export function DataLocation() {
  const t = useT();
  const [busy, setBusy] = useState<'install' | 'data' | null>(null);
  const version = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '';

  if (!isWindowsApp()) return null;

  const open = async (which: 'install' | 'data') => {
    setBusy(which);
    await openAppFolder(which);
    setBusy(null);
  };

  return (
    <div className="data-location">
      <div className="data-location-head">
        <Database size={14} aria-hidden="true" />
        <strong>{t('help.dataTitle')}</strong>
        {version ? <span className="data-location-version">v{version}</span> : null}
      </div>
      <p className="data-location-copy">{t('help.dataCopy')}</p>
      <div className="data-location-paths">
        <code>%LOCALAPPDATA%\com.drawizz.desktop</code>
        <span>{t('help.dataBoards')}</span>
      </div>
      <div className="data-location-actions">
        <Button
          size="sm"
          icon={<FolderOpen size={13} aria-hidden="true" />}
          onClick={() => void open('data')}
          disabled={busy !== null}
        >
          {busy === 'data' ? t('help.opening') : t('help.openData')}
        </Button>
        <Button
          size="sm"
          icon={<FolderOpen size={13} aria-hidden="true" />}
          onClick={() => void open('install')}
          disabled={busy !== null}
        >
          {busy === 'install' ? t('help.opening') : t('help.openInstall')}
        </Button>
      </div>
    </div>
  );
}
