import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Link2,
  Loader2,
  Radio,
  RefreshCw,
  Send,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { Dialog } from '../ui/Dialog';
import { Button } from '../ui/Button';
import { useStore } from '../../state/store';
import { buildAppendPayload, buildSyncBundle, mergeSyncBundle } from '../../state/sync';
import {
  isDesktopShell,
  hostSyncCodeActive,
  syncAppend,
  syncDiscover,
  syncErrorKey,
  syncListBoards,
  syncPull,
  syncPush,
  type DiscoveredHost,
  type PeerBoard,
} from '../../state/tauriSync';
import { listScenes } from '../../state/db';
import { useT } from '../../i18n/useT';
import type { MessageKey } from '../../i18n';

type Tab = 'host' | 'join';

export function SyncDialog() {
  const closeDialog = useStore((s) => s.closeDialog);
  const syncHost = useStore((s) => s.syncHost);
  const startSyncHost = useStore((s) => s.startSyncHost);
  const stopSyncHost = useStore((s) => s.stopSyncHost);
  const refreshAfterSync = useStore((s) => s.refreshAfterSync);
  const toast = useStore((s) => s.toast);
  const t = useT();
  const available = isDesktopShell();

  const [trustedNetwork, setTrustedNetwork] = useState(false);
  const [codeActive, setCodeActive] = useState(false);
  const [tab, setTab] = useState<Tab>('host');
  const [address, setAddress] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<{
    added: number;
    updated: number;
    removed: number;
    skipped: number;
  } | null>(null);

  // Discovery: found hosts plus a manual-entry escape hatch when a network blocks broadcasts.
  const [devices, setDevices] = useState<DiscoveredHost[]>([]);
  const [scanning, setScanning] = useState(false);
  const [manual, setManual] = useState(false);
  const [scanned, setScanned] = useState(false);

  // Sending one board into a chosen board on the other device.
  const [peerBoards, setPeerBoards] = useState<PeerBoard[] | null>(null);
  const [targetBoard, setTargetBoard] = useState<string>('');
  const [localBoard, setLocalBoard] = useState<string>('');
  const [sending, setSending] = useState(false);

  // On a tablet the on-screen keyboard eats half the screen, so while a field is being
  // typed into the decorative copy collapses and the two inputs stay above the keyboard.
  const [typing, setTyping] = useState(false);

  const hostAddress = syncHost ? `${syncHost.ips[0] ?? 'localhost'}:${syncHost.port}` : '';
  const effectiveAddress = manual ? address : address || devices[0]?.address || '';

  const copyAddress = async () => {
    if (!hostAddress) return;
    try {
      await navigator.clipboard.writeText(hostAddress);
      toast(t('sync.addressCopied'), 'success');
    } catch {
      toast(t('sync.copyFailed'), 'warning');
    }
  };

  const scan = useCallback(async () => {
    if (!available || !trustedNetwork) return;
    setScanning(true);
    setScanned(false);
    try {
      const found = await syncDiscover(trustedNetwork);
      setDevices(found);
      setScanned(true);
      // A single host is unambiguous, so pre-fill it and let the user just type the code.
      if (found.length === 1) setAddress(found[0]!.address);
    } catch {
      setDevices([]);
      setScanned(true);
    } finally {
      setScanning(false);
    }
  }, [available, trustedNetwork]);

  useEffect(() => {
    if (tab === 'join' && available && trustedNetwork) void scan();
    // A deliberate one-shot per tab visit; the timer would fight the user's re-scan.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, available, trustedNetwork]);

  useEffect(() => {
    if (!syncHost) return;
    setCodeActive(false);
    let cancelled = false;
    async function refresh() {
      try {
        const active = await hostSyncCodeActive();
        if (!cancelled) setCodeActive(active);
      } catch { if (!cancelled) setCodeActive(false); }
    }
    void refresh();
    const timer = window.setInterval(() => void refresh(), 1000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [syncHost]);

  useEffect(() => {
    if (tab !== 'join') return;
    void listScenes().then((metas) => {
      if (metas.length > 0 && !localBoard) setLocalBoard(metas[0]!.id);
    });
  }, [tab, localBoard]);

  const join = async () => {
    if (busy || !trustedNetwork) return;
    const target = manual ? address.trim() : effectiveAddress;
    if (target.length < 3 || code.trim().length !== 6) {
      setError(t('sync.validation'));
      return;
    }
    setBusy(true);
    setError(null);
    setSummary(null);
    try {
      const payload = await syncPull(target, code.trim(), trustedNetwork);
      const parsed: unknown = JSON.parse(payload);
      const result = await mergeSyncBundle(parsed);
      const bundle = await buildSyncBundle();
      await syncPush(target, code.trim(), JSON.stringify(bundle), trustedNetwork);
      await refreshAfterSync();
      setSummary(result);
      toast(t('sync.joinedToast'), 'success');
    } catch (caught) {
      const key = syncErrorKey(caught);
      setError(t((key ?? 'sync.error.generic') as MessageKey));
    } finally {
      setBusy(false);
    }
  };

  const loadPeerBoards = async () => {
    if (!trustedNetwork || code.length !== 6) return;
    const target = manual ? address.trim() : effectiveAddress;
    setError(null);
    try {
      const boards = await syncListBoards(target, code.trim(), trustedNetwork);
      setPeerBoards(boards);
      if (boards.length > 0) setTargetBoard(boards[0]!.id);
    } catch (caught) {
      const key = syncErrorKey(caught);
      setError(t((key ?? 'sync.error.generic') as MessageKey));
    }
  };

  const sendBoard = async () => {
    if (sending || !trustedNetwork || !targetBoard || !localBoard) return;
    const target = manual ? address.trim() : effectiveAddress;
    setSending(true);
    setError(null);
    try {
      const payload = await buildAppendPayload(localBoard, targetBoard);
      if (!payload) {
        setError(t('sync.appendNeedsBoards'));
        return;
      }
      await syncAppend(target, code.trim(), JSON.stringify(payload), trustedNetwork);
      const boardName = peerBoards?.find((board) => board.id === targetBoard)?.name ?? target;
      toast(t('sync.sentBoard', { board: payload.fromBoard, target: boardName }), 'success');
    } catch (caught) {
      const key = syncErrorKey(caught);
      setError(t((key ?? 'sync.error.generic') as MessageKey));
    } finally {
      setSending(false);
    }
  };

  const addressField = useRef<HTMLDivElement>(null);
  const devicesId = 'sync-device-list';

  return (
    <Dialog
      title={t('sync.title')}
      description={typing ? undefined : t('sync.description')}
      onClose={closeDialog}
      width="lg"
      footer={
        <>
          <span className="dialog-footer-note">{t('sync.securityNote')}</span>
          <div className="dialog-footer-actions">
            <Button variant="ghost" onClick={closeDialog}>
              {t('common.close')}
            </Button>
          </div>
        </>
      }
    >
      {!available ? (
        <div className="dialog-error" role="alert">
          <AlertTriangle size={15} aria-hidden="true" />
          <div>
            <strong>{t('sync.needsApp')}</strong>
            <p>{t('sync.needsAppCopy')}</p>
          </div>
        </div>
      ) : null}

      <label className="sync-secondary">
        <input type="checkbox" checked={trustedNetwork} onChange={(event) => setTrustedNetwork(event.target.checked)} />
        {' '}{t('sync.trustedNetwork')}
      </label>
      <div
        className={`sync-shell ${typing ? 'is-typing' : ''}`}
        onFocusCapture={() => setTyping(true)}
        onBlurCapture={(event) => {
          // Only collapse the compact layout when focus has actually left the dialog.
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
            setTyping(false);
          }
        }}
      >
        <div className="segmented sync-tabs" role="tablist" aria-label={t('sync.title')}>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'host'}
          className={`seg-btn seg-text ${tab === 'host' ? 'is-active' : ''}`}
          onClick={() => {
            setTab('host');
            setError(null);
          }}
        >
          <Radio size={13} aria-hidden="true" /> {t('sync.tabHost')}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'join'}
          className={`seg-btn seg-text ${tab === 'join' ? 'is-active' : ''}`}
          onClick={() => {
            setTab('join');
            setError(null);
          }}
        >
          <Link2 size={13} aria-hidden="true" /> {t('sync.tabJoin')}
        </button>
      </div>

      {tab === 'host' ? (
        <div className="sync-panel">
          <div className="sync-steps">
            <p>{t('sync.hostStep1')}</p>
            <p>{t('sync.hostStep2')}</p>
            <p>{t('sync.hostStep3')}</p>
          </div>

          {syncHost ? (
            <div className="sync-live">
              <div className="sync-live-head">
                <span className="sync-live-dot" aria-hidden="true" />
                <strong>{t('sync.live')}</strong>
              </div>
              <div className="sync-code-row">
                <div>
                  <span className="control-label">{t('sync.addressLabel')}</span>
                  <p className="sync-mono">{hostAddress || t('sync.noAddress')}</p>
                </div>
                <Button
                  size="sm"
                  icon={<Copy size={13} aria-hidden="true" />}
                  onClick={() => void copyAddress()}
                  disabled={!hostAddress}
                >
                  {t('sync.copy')}
                </Button>
              </div>
              <div className="sync-code-row">
                <div>
                  <span className="control-label">{t('sync.codeLabel')}</span>
                  <p className="sync-code">{codeActive ? syncHost.code : '------'}</p>
                </div>
                <span className="sync-hint">{t(codeActive ? 'sync.codeHint' : 'sync.codeInactive')}</span>
              </div>
              <Button
                size="sm"
                icon={<WifiOff size={13} aria-hidden="true" />}
                onClick={() => void stopSyncHost()}
              >
                {t('sync.stop')}
              </Button>
            </div>
          ) : (
            <Button
              variant="primary"
              icon={<Wifi size={15} aria-hidden="true" />}
              onClick={() => void startSyncHost(trustedNetwork)}
              disabled={!available || !trustedNetwork}
            >
              {t('sync.startHost')}
            </Button>
          )}

          {syncHost && syncHost.ips.length > 1 ? (
            <p className="sync-secondary">
              {t('sync.otherAddresses')} {syncHost.ips.slice(1).join(' · ')}
            </p>
          ) : null}
        </div>
      ) : (
        <div className="sync-panel">
          <div className="sync-steps">
            <p>{t('sync.joinStep1')}</p>
            <p>{t('sync.joinStep2')}</p>
          </div>

          <div className="sync-device-picker" ref={addressField}>
            <div className="sync-device-head">
              <span className="control-label">{t('sync.discovered')}</span>
              <button
                type="button"
                className="sync-link-btn"
                onClick={() => void scan()}
                disabled={scanning || !available || !trustedNetwork}
              >
                {scanning ? (
                  <Loader2 size={12} className="spin" aria-hidden="true" />
                ) : (
                  <RefreshCw size={12} aria-hidden="true" />
                )}
                {t('sync.discoverAgain')}
              </button>
            </div>

            {scanning ? (
              <p className="sync-device-empty" aria-live="polite">
                {t('sync.discovering')}
              </p>
            ) : devices.length > 0 ? (
              <ul className="sync-device-list" id={devicesId}>
                {devices.map((device) => (
                  <li key={device.address}>
                    <button
                      type="button"
                      className={`sync-device ${effectiveAddress === device.address ? 'is-active' : ''}`}
                      onClick={() => {
                        setManual(false);
                        setAddress(device.address);
                        setPeerBoards(null);
                      }}
                    >
                      <Wifi size={14} aria-hidden="true" />
                      <span className="sync-device-name">{device.name}</span>
                      <span className="sync-device-addr">{device.address}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : scanned ? (
              <p className="sync-device-empty" aria-live="polite">
                {t('sync.noDevices')}
              </p>
            ) : (
              <p className="sync-device-empty" aria-live="polite">
                {t('sync.pickDevice')}
              </p>
            )}

            <button
              type="button"
              className="sync-link-btn"
              onClick={() => setManual((value) => !value)}
            >
              {manual ? t('sync.useList') : t('sync.useManual')}
            </button>
          </div>

          <div className="sync-form">
            {manual || devices.length === 0 ? (
              <label className="sync-field">
                <span className="control-label">{t('sync.addressLabel')}</span>
                <input
                  className="sync-input"
                  value={address}
                  onChange={(event) => setAddress(event.target.value)}
                  placeholder="192.168.1.20:47321"
                  autoComplete="off"
                  spellCheck={false}
                  inputMode="url"
                  aria-label={t('sync.addressLabel')}
                />
              </label>
            ) : null}
            <label className="sync-field">
              <span className="control-label">{t('sync.codeLabel')}</span>
              <input
                className="sync-input sync-code-input"
                value={code}
                onChange={(event) => setCode(event.target.value.replace(/[^\d]/g, '').slice(0, 6))}
                placeholder="000000"
                autoComplete="one-time-code"
                inputMode="numeric"
                aria-label={t('sync.codeLabel')}
              />
            </label>
            <Button
              variant="primary"
              className="sync-join-btn"
              icon={<RefreshCw size={15} aria-hidden="true" />}
              onClick={() => void join()}
              disabled={busy || !available || !trustedNetwork}
            >
              {busy ? t('sync.syncing') : t('sync.syncNow')}
            </Button>
          </div>

          <div className="sync-send">
            <div className="sync-device-head">
              <span className="control-label">{t('sync.chooseBoard')}</span>
            </div>
            <p className="sync-hint sync-hint-left">{t('sync.chooseBoardHint')}</p>
            {peerBoards === null ? (
              <Button
                size="sm"
                icon={<RefreshCw size={13} aria-hidden="true" />}
                onClick={() => void loadPeerBoards()}
                disabled={!effectiveAddress || code.trim().length !== 6 || !trustedNetwork}
              >
                {t('sync.loadBoards')}
              </Button>
            ) : peerBoards.length === 0 ? (
              <p className="sync-device-empty">{t('sync.noPeerBoards')}</p>
            ) : (
              <div className="sync-board-row">
                <select
                  className="sync-input sync-select"
                  value={targetBoard}
                  onChange={(event) => setTargetBoard(event.target.value)}
                  aria-label={t('sync.chooseBoard')}
                >
                  {peerBoards.map((board) => (
                    <option key={board.id} value={board.id}>
                      {board.name}
                    </option>
                  ))}
                </select>
                <select
                  className="sync-input sync-select"
                  value={localBoard}
                  onChange={(event) => setLocalBoard(event.target.value)}
                  aria-label={t('sync.sendBoard')}
                >
                  <LocalBoardOptions />
                </select>
                <Button
                  variant="primary"
                  size="sm"
                  icon={<Send size={13} aria-hidden="true" />}
                  onClick={() => void sendBoard()}
                  disabled={sending || !targetBoard || !localBoard || !trustedNetwork}
                >
                  {sending ? t('sync.sendingBoard') : t('sync.sendBoard')}
                </Button>
              </div>
            )}
          </div>

          {error ? (
            <div className="dialog-error" role="alert">
              <AlertTriangle size={15} aria-hidden="true" />
              <div>
                <strong>{t('sync.failed')}</strong>
                <p>{error}</p>
              </div>
            </div>
          ) : null}

          {summary ? (
            <div className="import-summary" role="status">
              <CheckCircle2 size={16} aria-hidden="true" />
              <div>
                <strong>{t('sync.done')}</strong>
                <p>
                  {t('sync.result', {
                    added: summary.added,
                    updated: summary.updated,
                    removed: summary.removed,
                    skipped: summary.skipped,
                  })}
                </p>
              </div>
            </div>
          ) : null}
        </div>
      )}
      </div>
    </Dialog>
  );
}

/** Local boards rendered as <option>s; kept separate so the select stays a child of its label. */
function LocalBoardOptions() {
  const scenes = useStore((s) => s.scenes);
  return (
    <>
      {scenes.map((scene) => (
        <option key={scene.id} value={scene.id}>
          {scene.name}
        </option>
      ))}
    </>
  );
}

