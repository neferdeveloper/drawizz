import { useEffect } from 'react';
import { useStore } from './state/store';
import { onBoardFileOpened, takeStartupFile } from './state/tauriSync';
import { parseImportJson } from './domain/validate';
import { t } from './i18n';
import { useAutosave } from './hooks/useAutosave';
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts';
import { useSyncHost } from './hooks/useSyncHost';
import { TopBar } from './components/chrome/TopBar';
import { Toolbar } from './components/toolbar/Toolbar';
import { CanvasStage } from './components/canvas/CanvasStage';
import { InspectorPanel } from './components/panels/InspectorPanel';
import { BoardsPanel } from './components/panels/BoardsPanel';
import { Toasts } from './components/chrome/Toasts';
import { Announcer } from './components/chrome/Announcer';
import { HelpDialog } from './components/chrome/HelpDialog';
import { ExportDialog } from './components/chrome/ExportDialog';
import { ImportDialog } from './components/chrome/ImportDialog';
import { LimitsDialog } from './components/chrome/LimitsDialog';
import { BackupDialog } from './components/chrome/BackupDialog';
import { ConfirmDialog } from './components/chrome/ConfirmDialog';
import { SyncDialog } from './components/chrome/SyncDialog';
import { CleanupDialog } from './components/chrome/CleanupDialog';
import { FormulaDialog } from './components/chrome/FormulaDialog';
import { AiInkDialog } from './components/chrome/AiInkDialog';
import { TemplatesDialog } from './components/chrome/TemplatesDialog';
import { TransferDialog } from './components/chrome/TransferDialog';
import { CommandPalette } from './components/chrome/CommandPalette';
import { LoadingShell } from './components/chrome/LoadingShell';
import { FileDropOverlay } from './components/chrome/FileDropOverlay';

function Dialogs() {
  const dialog = useStore((s) => s.dialog);
  switch (dialog) {
    case 'help':
      return <HelpDialog />;
    case 'export':
      return <ExportDialog />;
    case 'import':
      return <ImportDialog />;
    case 'limits':
      return <LimitsDialog />;
    case 'backup':
      return <BackupDialog />;
    case 'sync':
      return <SyncDialog />;
    case 'cleanup':
      return <CleanupDialog />;
    case 'templates':
      return <TemplatesDialog />;
    case 'transfer':
      return <TransferDialog />;
    case 'formula':
      return <FormulaDialog />;
    case 'aiInk':
      return <AiInkDialog />;
    default:
      return null;
  }
}

export default function App() {
  const boot = useStore((s) => s.boot);
  const loading = useStore((s) => s.loading);
  const doc = useStore((s) => s.doc);
  const docName = doc?.name;
  const sidebar = useStore((s) => s.sidebar);
  const setSidebar = useStore((s) => s.setSidebar);
  const focus = useStore((s) => s.focusMode);
  const reduce = useStore((s) => s.reducedMotion);
  useEffect(() => {
    document.documentElement.dataset.motion = reduce ? 'reduced' : 'system';
  }, [reduce]);
  const railMode = useStore((s) => s.railMode);
  const hasKeyboard = useStore((s) => s.hasKeyboard);

  useAutosave();
  useKeyboardShortcuts();
  useSyncHost();

  useEffect(() => {
    // A board opened by double-clicking a .drawizz file arrives on the command line, or as
    // an event on a Mac; it goes through the same validation as a dropped file before
    // anything is stored.
    const openPending = () =>
      void takeStartupFile().then((file) => {
        if (!file) return;
        const parsed = parseImportJson(file.text, { fileName: file.name });
        if (!parsed.ok) {
          useStore.getState().toast(parsed.issues[0] ?? t('import.unreadable'), 'error');
          return;
        }
        void useStore
          .getState()
          .importScenes(parsed.result.scenes, { fit: parsed.result.fit })
          .then(() => useStore.getState().toast(t('import.opened'), 'success'));
      });
    let stopped = false;
    let stop: (() => void) | undefined;
    void boot().then(async () => {
      if (stopped) return;
      const unlisten = await onBoardFileOpened(openPending).catch(() => undefined);
      if (stopped) unlisten?.();
      else stop = unlisten;
      openPending();
    });
    return () => {
      stopped = true;
      stop?.();
    };
  }, [boot]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!window.matchMedia('(max-width: 900px)').matches) return;
    useStore.setState({ inspectorOpen: false });
  }, []);

  useEffect(() => {
    const appName = import.meta.env.VITE_APP_NAME ?? 'Drawizz';
    document.title = docName ? `${docName} — ${appName}` : appName;
  }, [docName]);

  // A paired hardware keyboard proves itself with a real key press; until then the
  // UI hides shortcut hints that only make sense with one.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing || event.key === 'Unidentified') return;
      if (event.metaKey || event.ctrlKey || event.altKey) {
        useStore.getState().setHasKeyboard(true);
        return;
      }
      if (event.key.length === 1 || event.key.startsWith('Arrow') || event.key === 'Escape') {
        useStore.getState().setHasKeyboard(true);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.keyboard = hasKeyboard ? 'on' : 'off';
  }, [hasKeyboard]);

  const uiScale = useStore((s) => s.uiScale);

  // Interface text size: the desktop shell zooms its WebView (real reflow), while a
  // browser tab falls back to a CSS zoom on the app shell.
  useEffect(() => {
    document.documentElement.dataset.uiScale = String(uiScale);
    const inShell = '__TAURI_INTERNALS__' in window;
    // Never stack the two: the shell zoom is the real one, CSS is only the fallback.
    document.documentElement.style.setProperty('--ui-zoom', inShell ? '1' : String(uiScale));
    let cancelled = false;
    const apply = async () => {
      if (!inShell) return;
      try {
        const { getCurrentWebview } = await import('@tauri-apps/api/webview');
        if (!cancelled) await getCurrentWebview().setZoom(uiScale);
      } catch {
        /* Fall back to CSS zoom if the capability is missing. */
        document.documentElement.style.setProperty('--ui-zoom', String(uiScale));
      }
    };
    void apply();
    return () => {
      cancelled = true;
    };
  }, [uiScale]);

  useEffect(() => {
    if (!sidebar) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest('.boards-panel') || target.closest('.boards-btn')) return;
      setSidebar(null);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [sidebar, setSidebar]);

  if (loading) return <LoadingShell />;

  // A top or bottom bar centres over the canvas, so it belongs inside the main area.
  const horizontalRail = railMode === 'top' || railMode === 'bottom';

  return (
    <div className={focus ? 'app-shell is-focused' : 'app-shell'} data-rail={railMode}>
      <TopBar />
      <div className="workspace">
        {horizontalRail ? null : <Toolbar />}
        <main className="main-area">
          {horizontalRail ? <Toolbar /> : null}
          <CanvasStage />
          <BoardsPanel open={sidebar === 'boards' && !focus} />
        </main>
        <InspectorPanel />
      </div>
      <Dialogs />
      <CommandPalette />
      <ConfirmDialog />
      <FileDropOverlay />
      <Toasts />
      <Announcer />
    </div>
  );
}
