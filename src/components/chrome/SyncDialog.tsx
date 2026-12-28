import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Copy,
  Loader2,
  MonitorSmartphone,
  RefreshCw,
  Send,
  Wifi,
} from 'lucide-react';
import { Dialog } from '../ui/Dialog';
import { Button } from '../ui/Button';
import { useStore } from '../../state/store';
import {
  buildAppendPayload,
  buildBoardBundle,
  buildSyncBundle,
  canSend,
  deliveryFor,
  describeChanges,
  isUpToDate,
  mergeSyncBundle,
} from '../../state/sync';
import {
  isDesktopShell,
  hostSyncCodeActive,
  syncDisconnect,
  syncAppend,
  syncDiscover,
  syncErrorKey,
  syncListBoards,
  syncPull,
  syncPush,
  type DiscoveredHost,
  type PeerBoard,
} from '../../state/tauriSync';
import { getScene, listScenes } from '../../state/db';
import type { SceneMeta } from '../../domain/types';
import { useLang, useT } from '../../i18n/useT';
import type { MessageKey } from '../../i18n';

const CODE_LENGTH = 6;
/** The select value that keeps the sent board a board of its own. */
const OWN_BOARD = '';

/** The other device looks for deliveries every second and then renews what it offers. */
const SETTLE_MS = 2000;
/** While it is on screen, the other device's board list is read again this often. */
const REFRESH_MS = 4000;
/** How often to ask again for everything while the other device is still packing its boards. */
const PULL_RETRIES = 6;

const wait = (ms: number) => new Promise<void>((done) => window.setTimeout(done, ms));

/** "482913" reads and types far more easily as "482 913". */
const spaced = (code: string) =>
  code.length > 3 ? `${code.slice(0, 3)} ${code.slice(3)}` : code;

const clock = (iso: string, lang: string) =>
  new Date(iso).toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' });

function ErrorNote({ text }: { text: string }) {
  const t = useT();
  return (
    <div className="dialog-error" role="alert">
      <AlertTriangle size={15} aria-hidden="true" />
      <div>
        <strong>{t('sync.failed')}</strong>
        <p>{text}</p>
      </div>
    </div>
  );
}

/** The device that shows the code. It has nothing to choose: things arrive here. */
function HostPanel({ available, trustedNetwork }: { available: boolean; trustedNetwork: boolean }) {
  const t = useT();
  const lang = useLang();
  const host = useStore((s) => s.syncHost);
  const peer = useStore((s) => s.syncPeer);
  const arrivals = useStore((s) => s.syncArrivals);
  const [starting, setStarting] = useState(false);
  const [codeActive, setCodeActive] = useState(false);
  useEffect(() => {
    if (!host) return;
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
  }, [host]);
  const { toast, closeDialog, startSyncHost, stopSyncHost, switchBoard } = useStore.getState();

  if (!host) {
    return (
      <div className="sync-panel">
        <p className="sync-lead">{t('sync.hostLead')}</p>
        <Button
          variant="primary"
          className="sync-main-btn"
          icon={
            starting ? (
              <Loader2 size={16} className="spin" aria-hidden="true" />
            ) : (
              <Wifi size={16} aria-hidden="true" />
            )
          }
          disabled={!available || starting || !trustedNetwork}
          onClick={() => {
            setStarting(true);
            void startSyncHost(trustedNetwork).finally(() => setStarting(false));
          }}
        >
          {t('sync.startHost')}
        </Button>
      </div>
    );
  }

  const address = host.ips[0] ? `${host.ips[0]}:${host.port}` : '';
  const copyAddress = async () => {
    try {
      await navigator.clipboard.writeText(address);
      toast(t('sync.addressCopied'), 'success');
    } catch {
      toast(t('sync.copyFailed'), 'warning');
    }
  };

  return (
    <div className="sync-panel">
      <div className="sync-code-card">
        <span className="sync-label">{t('sync.codeLabel')}</span>
        <p className="sync-code" aria-label={codeActive ? host.code : undefined}>
          <span>{codeActive ? host.code.slice(0, 3) : '---'}</span>
          <span>{codeActive ? host.code.slice(3) : '---'}</span>
        </p>
        <p className="sync-lead">{t(codeActive ? 'sync.codeActive' : 'sync.codeInactive')}</p>
        {codeActive ? <p className="sync-lead">{t('sync.hostHow')}</p> : null}
        <p className="sync-state" data-on={peer !== null} role="status">
          <i aria-hidden="true" />
          {peer === null
            ? t('sync.waiting')
            : t('sync.peerJoined', { name: peer || t('sync.otherDevice') })}
        </p>
      </div>

      <section className="sync-card">
        <h3>{t('sync.inbox')}</h3>
        {arrivals.length === 0 ? (
          <p className="sync-lead">{t('sync.inboxEmpty')}</p>
        ) : (
          <ul className="sync-inbox">
            {arrivals.map(({ id, at, text, boardId }) => (
              <li key={id}>
                <CheckCircle2 size={16} aria-hidden="true" />
                <span>{text}</span>
                <time dateTime={at}>{clock(at, lang)}</time>
                {boardId ? (
                  <Button
                    size="sm"
                    onClick={() => {
                      closeDialog();
                      void switchBoard(boardId);
                    }}
                  >
                    {t('sync.open')}
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="sync-foot">
        <p className="sync-lead">
          {t('sync.keepsRunning')}{' '}
          {address ? t('sync.addressHint', { address }) : t('sync.noAddress')}
        </p>
        <div className="sync-foot-actions">
          <Button
            size="sm"
            icon={<Copy size={13} aria-hidden="true" />}
            disabled={!address}
            onClick={() => void copyAddress()}
          >
            {t('sync.copy')}
          </Button>
          <Button size="sm" onClick={() => void stopSyncHost()}>
            {t('sync.stop')}
          </Button>
        </div>
      </div>
    </div>
  );
}

/** Finding the other device and typing the code it shows. */
function ConnectForm({ available, problem, trustedNetwork }: { available: boolean; problem: string | null; trustedNetwork: boolean }) {
  const t = useT();
  const [devices, setDevices] = useState<DiscoveredHost[] | null>(null);
  const [scanning, setScanning] = useState(false);
  const [picked, setPicked] = useState('');
  const [manual, setManual] = useState(false);
  const [typed, setTyped] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  // Until something is tried here, the reason the last connection ended still stands. It may
  // arrive after this form is already on screen, so it cannot be copied into the state.
  const [tried, setError] = useState<string | null | undefined>(undefined);
  const error = tried === undefined ? problem : tried;
  const alive = useRef(true);

  const scan = useCallback(async () => {
    if (!available || !trustedNetwork) return;
    setScanning(true);
    let found: DiscoveredHost[] = [];
    try {
      found = await syncDiscover(trustedNetwork);
    } catch {
      /* No network answers the same way as no device. */
    }
    if (!alive.current) return;
    setDevices(found);
    setScanning(false);
  }, [available, trustedNetwork]);

  useEffect(() => {
    alive.current = true;
    void scan();
    return () => {
      alive.current = false;
    };
  }, [scan]);

  // The other device often shows its code only after this list is already open.
  const none = devices !== null && devices.length === 0;
  useEffect(() => {
    if (!none || scanning) return;
    const timer = window.setTimeout(() => void scan(), 2500);
    return () => window.clearTimeout(timer);
  }, [none, scanning, scan]);

  const target = devices?.find((entry) => entry.address === picked) ?? devices?.[0];
  const address = manual ? typed.trim() : (target?.address ?? '');

  const connect = async (digits: string) => {
    if (busy || !trustedNetwork) return;
    if (address.length < 3 || digits.length < CODE_LENGTH) {
      setError(t(address.length < 3 ? 'sync.needsDevice' : 'sync.needsCode'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { device, boards } = await syncListBoards(address, digits, trustedNetwork);
      const name = device || (manual ? '' : (target?.name ?? '')) || t('sync.otherDevice');
      // Puts the on-screen keyboard away; the next screen has nothing to type.
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      useStore.setState({ syncLink: { address, code: digits, name, boards } });
    } catch (caught) {
      setError(t((syncErrorKey(caught) ?? 'sync.error.generic') as MessageKey));
      setBusy(false);
    }
  };

  return (
    <div className="sync-panel">
      <p className="sync-lead">{t('sync.joinLead')}</p>
      <section className="sync-step">
        <div className="sync-head">
          <h3>{t(manual ? 'sync.addressLabel' : 'sync.discovered')}</h3>
          <button
            type="button"
            className="sync-link-btn"
            onClick={() => {
              setManual(!manual);
              setError(null);
            }}
          >
            {t(manual ? 'sync.useList' : 'sync.useManual')}
          </button>
        </div>
        {manual ? (
          <input
            className="sync-input"
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            placeholder="192.168.1.20:47321"
            autoComplete="off"
            spellCheck={false}
            inputMode="url"
            aria-label={t('sync.addressLabel')}
          />
        ) : devices && devices.length > 0 ? (
          <ul className="sync-devices">
            {devices.map((device) => (
              <li key={device.address}>
                <button
                  type="button"
                  className="sync-device"
                  aria-pressed={device === target}
                  onClick={() => setPicked(device.address)}
                >
                  <MonitorSmartphone size={17} aria-hidden="true" />
                  <b>{device.name}</b>
                  <span>{device.address}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="sync-searching" aria-live="polite">
            <Loader2 size={15} className="spin" aria-hidden="true" />
            {t(devices === null ? 'sync.discovering' : 'sync.noDevices')}
          </p>
        )}
      </section>

      <section className="sync-step">
        <h3>{t('sync.codeLabel')}</h3>
        <div className="sync-connect">
          <input
            className="sync-input sync-code-input"
            value={spaced(code)}
            onChange={(event) => {
              const digits = event.target.value.replace(/\D/g, '').slice(0, CODE_LENGTH);
              setCode(digits);
              // The last digit is the only thing left to do, so it connects on its own.
              if (digits.length === CODE_LENGTH && digits !== code && address.length >= 3)
                void connect(digits);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') void connect(code);
            }}
            placeholder="000 000"
            autoComplete="one-time-code"
            inputMode="numeric"
            aria-label={t('sync.codeLabel')}
          />
          <Button
            variant="primary"
            className="sync-main-btn"
            disabled={busy || !available || !trustedNetwork}
            icon={busy ? <Loader2 size={16} className="spin" aria-hidden="true" /> : undefined}
            onClick={() => void connect(code)}
          >
            {t(busy ? 'sync.connecting' : 'sync.connect')}
          </Button>
        </div>
      </section>
      {error ? <ErrorNote text={error} /> : null}
    </div>
  );
}

/** Connected: what goes from this device to the other one, by name and one step at a time. */
function TransferPanel({ onLost, trustedNetwork }: { onLost: (problem: string | null) => void; trustedNetwork: boolean }) {
  const t = useT();
  const link = useStore((s) => s.syncLink)!;
  const openId = useStore((s) => s.doc?.id);
  const scenes = useStore((s) => s.scenes);
  const { name } = link;
  const [mine, setMine] = useState<SceneMeta[]>([]);
  const [theirs, setTheirs] = useState<PeerBoard[]>(link.boards);
  const [source, setSource] = useState('');
  const [target, setTarget] = useState(OWN_BOARD);
  const [busy, setBusy] = useState<'send' | 'all' | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const [synced, setSynced] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [away, setAway] = useState(false);
  const sentAt = useRef(0);

  /** A code that no longer works ends the connection; anything else may pass on a retry. */
  const failed = useCallback(
    (caught: unknown) => {
      const key = syncErrorKey(caught) ?? 'sync.error.generic';
      if (/bad-code|unauthorized/.test(key)) onLost(t(key as MessageKey));
      else setError(t(key as MessageKey));
    },
    [onLost, t],
  );

  const reloadTheirs = useCallback(async () => {
    const { boards } = await syncListBoards(link.address, link.code, trustedNetwork);
    setTheirs(boards);
    setAway(false);
    return boards;
  }, [link, trustedNetwork]);

  // Boards come and go over there too, so the list does not stay the way it was at first. The
  // same look tells whether the other device is still there.
  useEffect(() => {
    let timer = 0;
    let current = true;
    const refresh = async () => {
      try {
        await reloadTheirs();
      } catch (caught) {
        if (!current) return;
        if (/bad-code|unauthorized/.test(syncErrorKey(caught) ?? '')) return failed(caught);
        setAway(true);
      }
      if (current) timer = window.setTimeout(() => void refresh(), REFRESH_MS);
    };
    void refresh();
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [reloadTheirs, failed]);

  useEffect(() => {
    let current = true;
    void useStore
      .getState()
      .flushSave()
      .then(() => listScenes())
      .then((metas) => {
        if (current) setMine(metas);
      })
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [scenes]);

  const board =
    mine.find((entry) => entry.id === source) ??
    mine.find((entry) => entry.id === openId) ??
    mine[0];
  const into = theirs.find((entry) => entry.id === target);
  const delivery = board ? deliveryFor(board, theirs) : 'new';
  const outcome = into
    ? t('sync.willAppend', { board: into.name })
    : t(`sync.will.${delivery}` as MessageKey, { name });

  const send = async () => {
    if (!board || busy) return;
    setBusy('send');
    setSent(null);
    setError(null);
    try {
      await useStore.getState().flushSave();
      const doc = await getScene(board.id);
      if (!doc) return;
      if (!canSend(doc, into?.elementCount)) {
        setError(t('sync.boardTooLarge'));
        return;
      }
      if (into) {
        const payload = await buildAppendPayload(board.id, into.id);
        if (!payload || payload.elements.length === 0) {
          setError(t('sync.emptyBoard'));
          return;
        }
        await syncAppend(link.address, link.code, JSON.stringify(payload), trustedNetwork);
        setSent(t('sync.sentInto', { board: board.name, target: into.name }));
      } else {
        const how = deliveryFor(doc, await reloadTheirs());
        if (how !== 'same') {
          const copyName = t('sync.copyName', { board: doc.name });
          const bundle = buildBoardBundle(doc, how, copyName);
          await syncPush(link.address, link.code, JSON.stringify(bundle), trustedNetwork);
        }
        setSent(t(how === 'same' ? 'sync.alreadyThere' : 'sync.sentBoard', { board: doc.name, name }));
      }
      sentAt.current = Date.now();
      window.setTimeout(() => void reloadTheirs().catch(() => undefined), SETTLE_MS);
    } catch (caught) {
      failed(caught);
    } finally {
      setBusy(null);
    }
  };

  /** Everything the other device has, including what changed there just now. */
  const pullAll = async () => {
    // What was sent a moment ago has to be part of what comes back.
    await wait(Math.max(0, sentAt.current + SETTLE_MS - Date.now()));
    for (let retry = 0; ; retry += 1) {
      const boards = await reloadTheirs();
      const bundle: unknown = JSON.parse(await syncPull(link.address, link.code, trustedNetwork));
      if (retry === PULL_RETRIES || isUpToDate(bundle, boards)) return bundle;
      await wait(SETTLE_MS);
    }
  };

  const syncAll = async () => {
    if (busy) return;
    setBusy('all');
    setSynced(null);
    setError(null);
    try {
      await useStore.getState().flushSave();
      const stats = await mergeSyncBundle(await pullAll());
      const bundle = await buildSyncBundle();
      await syncPush(link.address, link.code, JSON.stringify(bundle), trustedNetwork);
      await useStore.getState().refreshAfterSync();
      const changes = describeChanges(stats, t);
      setSynced(changes ? t('sync.result', { changes }) : t('sync.resultSame'));
      if (stats.rejected > 0) setError(t('sync.rejected', { count: stats.rejected }));
      sentAt.current = Date.now();
      window.setTimeout(() => void reloadTheirs().catch(() => undefined), SETTLE_MS);
    } catch (caught) {
      failed(caught);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="sync-panel">
      <div className="sync-linked">
        <p className="sync-state" data-on={!away} role="status">
          <i aria-hidden="true" />
          {t(away ? 'sync.away' : 'sync.connectedTo', { name })}
        </p>
        <button type="button" className="sync-link-btn" onClick={() => onLost(null)}>
          {t('sync.disconnect')}
        </button>
      </div>

      <section className="sync-card">
        <h3>{t('sync.sendTitle')}</h3>
        <div className="sync-route">
          <label>
            <span className="sync-label">{t('sync.from')}</span>
            <select
              className="sync-input"
              value={board?.id ?? ''}
              onChange={(event) => {
                setSource(event.target.value);
                setSent(null);
              }}
            >
              {mine.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.id === openId ? t('sync.openBoard', { board: entry.name }) : entry.name}
                </option>
              ))}
            </select>
          </label>
          <ArrowRight size={20} aria-hidden="true" />
          <label>
            <span className="sync-label">{t('sync.to', { name })}</span>
            <select
              className="sync-input"
              value={into ? target : OWN_BOARD}
              onChange={(event) => {
                setTarget(event.target.value);
                setSent(null);
              }}
            >
              <option value={OWN_BOARD}>{t('sync.ownBoard')}</option>
              {theirs.length > 0 ? (
                <optgroup label={t('sync.intoBoard')}>
                  {theirs.map((entry) => (
                    <option key={entry.id} value={entry.id}>
                      {entry.name}
                    </option>
                  ))}
                </optgroup>
              ) : null}
            </select>
          </label>
        </div>
        <p className="sync-lead">{outcome}</p>
        <Button
          variant="primary"
          className="sync-main-btn"
          disabled={!board || busy !== null}
          icon={
            busy === 'send' ? (
              <Loader2 size={16} className="spin" aria-hidden="true" />
            ) : (
              <Send size={15} aria-hidden="true" />
            )
          }
          onClick={() => void send()}
        >
          {busy === 'send'
            ? t('sync.sendingBoard')
            : t('sync.sendBoard', { board: board?.name ?? '' })}
        </Button>
        {sent ? (
          <p className="sync-done" role="status">
            <CheckCircle2 size={16} aria-hidden="true" />
            {sent}
          </p>
        ) : null}
      </section>

      <section className="sync-card">
        <h3>{t('sync.allTitle')}</h3>
        <p className="sync-lead">{t('sync.allCopy')}</p>
        <Button
          className="sync-main-btn"
          disabled={busy !== null}
          icon={
            <RefreshCw
              size={15}
              className={busy === 'all' ? 'spin' : undefined}
              aria-hidden="true"
            />
          }
          onClick={() => void syncAll()}
        >
          {t(busy === 'all' ? 'sync.syncing' : 'sync.syncNow')}
        </Button>
        {synced ? (
          <p className="sync-done" role="status">
            <CheckCircle2 size={16} aria-hidden="true" />
            {synced}
          </p>
        ) : null}
      </section>
      {error ? <ErrorNote text={error} /> : null}
    </div>
  );
}

function JoinPanel({ available, trustedNetwork }: { available: boolean; trustedNetwork: boolean }) {
  const t = useT();
  const linked = useStore((s) => s.syncLink !== null);
  const [problem, setProblem] = useState<string | null>(null);
  const lost = useCallback((reason: string | null) => {
    setProblem(reason);
    void syncDisconnect().catch(() => undefined);
    useStore.setState({ syncLink: null });
  }, []);
  if (!trustedNetwork) return <p className="sync-lead">{t('sync.trustedNetwork')}</p>;
  return linked ? (
    <TransferPanel onLost={lost} trustedNetwork={trustedNetwork} />
  ) : (
    <ConnectForm available={available} problem={problem} trustedNetwork={trustedNetwork} />
  );
}

export function SyncDialog() {
  const closeDialog = useStore((s) => s.closeDialog);
  const t = useT();
  const available = isDesktopShell();
  const [trustedNetwork, setTrustedNetwork] = useState(false);
  // Picks up where the user left off: showing a code, or connected to another device.
  const [tab, setTab] = useState<'host' | 'join'>(() =>
    useStore.getState().syncLink && !useStore.getState().syncHost ? 'join' : 'host',
  );
  // On a tablet the on-screen keyboard takes half the screen, so while a field is being
  // typed into, the explanations fold away and the fields stay above the keyboard.
  const [typing, setTyping] = useState(false);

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

      <label className="sync-lead">
        <input type="checkbox" checked={trustedNetwork} onChange={(event) => setTrustedNetwork(event.target.checked)} />
        {' '}{t('sync.trustedNetwork')}
      </label>
      <div
        className={`sync-shell ${typing ? 'is-typing' : ''}`}
        onFocusCapture={(event) => setTyping(event.target instanceof HTMLInputElement)}
        onBlurCapture={() => setTyping(false)}
      >
        <div className="segmented sync-tabs" role="tablist" aria-label={t('sync.title')}>
          {(['host', 'join'] as const).map((name) => (
            <button
              key={name}
              type="button"
              role="tab"
              aria-selected={tab === name}
              className={`seg-btn seg-text ${tab === name ? 'is-active' : ''}`}
              onClick={() => setTab(name)}
            >
              {t(name === 'host' ? 'sync.tabHost' : 'sync.tabJoin')}
            </button>
          ))}
        </div>
        {tab === 'host' ? <HostPanel available={available} trustedNetwork={trustedNetwork} /> : <JoinPanel available={available} trustedNetwork={trustedNetwork} />}
      </div>
    </Dialog>
  );
}
