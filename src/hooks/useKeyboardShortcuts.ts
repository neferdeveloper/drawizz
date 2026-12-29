import { useEffect } from 'react';
import { useStore } from '../state/store';
import { TOOL_SHORTCUTS } from '../domain/factory';
import { CLIPBOARD_MARKER, copyBoardToClipboard } from '../utils/clipboard';
import { insertImageFile } from '../utils/insertImage';
import { t } from '../i18n';
import type { Tool } from '../domain/types';

/** Custom clipboard type so a copied selection can be recognised on paste. */
const CLIPBOARD_TYPE = 'application/x-drawizz-selection';

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

const SHORTCUT_TO_TOOL: Record<string, Tool> = Object.fromEntries(
  (Object.entries(TOOL_SHORTCUTS) as Array<[Tool, string]>).map(([tool, key]) => [
    key.toLowerCase(),
    tool,
  ]),
) as Record<string, Tool>;

export function useKeyboardShortcuts(): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing) return;
      if (
        event.target instanceof HTMLElement &&
        event.target.closest('[role="menu"],[data-studio-menu]')
      )
        return;
      const state = useStore.getState();
      const paletteKey = (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k';
      if (paletteKey) {
        event.preventDefault();
        if (state.paletteOpen) state.closePalette();
        else state.openPalette();
        return;
      }
      const findKey =
        (event.metaKey || event.ctrlKey) &&
        !event.altKey &&
        !event.shiftKey &&
        event.key.toLowerCase() === 'f';
      if (findKey && !state.dialog && !state.confirm && !state.editingId) {
        event.preventDefault();
        if (state.paletteOpen && state.paletteFind) state.closePalette();
        else if (state.doc) state.openPalette(true);
        return;
      }
      if (state.paletteOpen) return;
      if (state.dialog || state.confirm) return;
      if (state.editingId) return;
      if (isEditableTarget(event.target)) return;

      const mod = event.metaKey || event.ctrlKey;
      const key = event.key;
      const lower = key.toLowerCase();

      if (mod && lower === 's') {
        event.preventDefault();
        void state.saveNow();
        return;
      }
      if (mod && lower === 'z') {
        event.preventDefault();
        if (event.shiftKey) state.redo();
        else state.undo();
        return;
      }
      if (mod && lower === 'y') {
        event.preventDefault();
        state.redo();
        return;
      }
      if (mod && lower === 'a') {
        event.preventDefault();
        state.selectAll();
        return;
      }
      if (mod && lower === 'd') {
        event.preventDefault();
        state.duplicateSelection();
        return;
      }
      if (mod && lower === 'g') {
        event.preventDefault();
        if (event.shiftKey) state.ungroupSelection();
        else state.groupSelection();
        return;
      }
      // Matched on the physical key: Ctrl+Alt is AltGr, which can change the character.
      if (mod && event.altKey && (event.code === 'KeyC' || event.code === 'KeyV')) {
        event.preventDefault();
        if (event.code === 'KeyC') state.copyStyle();
        else state.pasteStyle();
        return;
      }
      // Arrows rather than brackets, which need AltGr on a Turkish keyboard.
      if (mod && (key === 'ArrowUp' || key === 'ArrowDown')) {
        if (state.selection.length === 0) return;
        event.preventDefault();
        if (key === 'ArrowUp') state.arrangeSelection(event.shiftKey ? 'front' : 'forward');
        else state.arrangeSelection(event.shiftKey ? 'back' : 'backward');
        return;
      }
      if (mod && event.shiftKey && lower === 'c') {
        event.preventDefault();
        const doc = state.doc;
        if (doc) {
          void copyBoardToClipboard(doc, { background: null, scale: state.exportScale })
            .then((result) => {
              const latest = useStore.getState();
              latest.toast(
                result === 'copied' ? t('export.clipboardCopied') : t('export.clipboardBlocked'),
                result === 'copied' ? 'success' : 'warning',
              );
            })
            .catch(() => useStore.getState().toast(t('export.copyFailed'), 'error'));
        }
        return;
      }
      // Copy, cut and paste are handled by the clipboard listeners below; the browser's
      // own events carry system images that Ctrl V should be able to insert.
      if (mod && (lower === 'c' || lower === 'x' || lower === 'v')) {
        return;
      }
      if (mod && event.shiftKey && lower === 'e') {
        event.preventDefault();
        state.openDialog('export');
        return;
      }
      if (mod && key === '0') {
        event.preventDefault();
        state.fitToContent('smooth');
        return;
      }
      if (mod && key === '1') {
        event.preventDefault();
        state.actualSize();
        return;
      }
      if (mod && (key === '=' || key === '+')) {
        event.preventDefault();
        state.zoomIn();
        return;
      }
      if (mod && key === '-') {
        event.preventDefault();
        state.zoomOut();
        return;
      }
      if (mod) return;

      if (lower === 'f' && !event.altKey && !event.repeat) {
        event.preventDefault();
        state.toggleFocus();
        return;
      }
      if (lower === 'w' && !event.altKey && !event.repeat) {
        event.preventDefault();
        state.toggleWhiteBoard();
        return;
      }
      if (event.shiftKey && event.code === 'Digit1' && state.selection.length) {
        event.preventDefault();
        state.zoomToSelection('smooth');
        return;
      }
      if (key === 'Escape' && state.focusMode) {
        state.toggleFocus();
        return;
      }
      if (key === 'Enter' && event.target instanceof HTMLElement && event.target.closest('button'))
        return;

      if (key === 'Delete' || key === 'Backspace') {
        if (state.selection.length > 0) {
          event.preventDefault();
          state.deleteSelection();
        }
        return;
      }
      if (key === 'Escape') {
        if (state.inspectorOpen && window.matchMedia('(max-width:900px)').matches) {
          state.toggleInspector();
          return;
        }
        if (state.tool !== 'select') {
          state.setTool('select');
        } else {
          state.clearSelection();
          state.setSidebar(null);
        }
        return;
      }
      if (key === '?' || (event.shiftKey && key === '/')) {
        event.preventDefault();
        state.openDialog('help');
        return;
      }
      if (key === 'Enter') {
        if (state.selection.length === 1) {
          const selected = state.doc?.elements[state.selection[0]!];
          if (selected && selected.type !== 'image') {
            event.preventDefault();
            state.setEditing(state.selection[0]!);
          }
        }
        return;
      }
      if (key.startsWith('Arrow')) {
        if (state.selection.length === 0) return;
        event.preventDefault();
        const step = event.shiftKey ? 10 : 1;
        if (key === 'ArrowLeft') state.nudge(-step, 0);
        if (key === 'ArrowRight') state.nudge(step, 0);
        if (key === 'ArrowUp') state.nudge(0, -step);
        if (key === 'ArrowDown') state.nudge(0, step);
        return;
      }
      const tool = SHORTCUT_TO_TOOL[lower];
      if (tool && !event.altKey) {
        event.preventDefault();
        state.setTool(tool);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    /** Labels the system clipboard as ours and adds a picture for other programs. */
    const publishSelection = (event: ClipboardEvent) => {
      const state = useStore.getState();
      try {
        event.clipboardData?.setData(
          CLIPBOARD_TYPE,
          JSON.stringify({ app: 'drawizz', count: state.selection.length }),
        );
      } catch {
        /* Custom clipboard types are best-effort; the in-app clipboard still works. */
      }

      // Also publish an image flavour, so the very same shortcut pastes into Word or
      // LibreOffice as a picture. The write happens right after the event, inside the
      // browser's user-activation window; the in-app clipboard is set separately, so
      // a blocked image write costs the user nothing.
      void state.copySelectionImage({ silent: true });
    };

    // Safari's engine keeps Copy, Cut and Paste disabled outside text fields unless the page
    // claims them first, and a disabled command never reaches the listeners below.
    const claim = (event: Event) => {
      const state = useStore.getState();
      if (state.dialog || state.confirm || state.editingId || !state.doc) return;
      if (isEditableTarget(event.target)) return;
      if (event.type !== 'beforepaste' && state.selection.length === 0) return;
      event.preventDefault();
    };

    const onCopy = (event: ClipboardEvent) => {
      const state = useStore.getState();
      if (state.dialog || state.confirm || state.editingId) return;
      if (isEditableTarget(event.target)) return;
      if (state.selection.length === 0) return;
      try {
        state.copySelection();
      } catch {
        /* The in-app clipboard stays as-is; the image flavour below may still land. */
      }
      publishSelection(event);
    };

    const onCut = (event: ClipboardEvent) => {
      const state = useStore.getState();
      if (state.dialog || state.confirm || state.editingId || state.selection.length === 0) return;
      if (isEditableTarget(event.target)) return;
      const elements = state.doc?.elements;
      const removable = state.selection.filter((id) => !elements?.[id]?.locked);
      if (removable.length > 0) {
        // The picture reads the selection before its first await, so it is captured while
        // the elements are still on the board.
        state.select(removable);
        publishSelection(event);
      }
      state.cutSelection();
    };

    const onPaste = (event: ClipboardEvent) => {
      const state = useStore.getState();
      if (state.dialog || state.confirm || state.editingId || !state.doc) return;
      if (isEditableTarget(event.target)) return;
      const data = event.clipboardData;
      if (!data) return;

      const images = Array.from(data.items)
        .filter((item) => item.kind === 'file' && item.type.startsWith('image/'))
        .map((item) => item.getAsFile())
        .filter((file): file is File => Boolean(file));

      // A Drawizz selection copied from this app wins over leftovers in the OS clipboard.
      let ownSelection = false;
      let marker = '';
      try {
        ownSelection = data.getData(CLIPBOARD_TYPE).length > 0;
        marker = data.getData('text/plain');
      } catch {
        ownSelection = false;
      }
      // Since Ctrl+C now also writes an image flavour, the custom type is often absent.
      // The plain-text marker identifies our own copy, so an image pasted from Word is
      // inserted as a picture while our own selection stays editable.
      if (!ownSelection && marker.startsWith(CLIPBOARD_MARKER)) {
        ownSelection = true;
      }
      // Some WebViews withhold text/plain from a paste event that also carries an image.
      // A copy made moments ago in this app is then our own selection, and letting it
      // through as an image would paste a flat 460px screenshot that ignores every later
      // colour or font edit — the washed-out duplicate this guards against.
      if (!ownSelection && state.clipboard.length > 0 && Date.now() - state.clipboardAt < 60_000) {
        ownSelection = true;
      }

      if (ownSelection && state.clipboard.length > 0) {
        event.preventDefault();
        state.paste();
        return;
      }
      if (images.length > 0) {
        event.preventDefault();
        void images.reduce<Promise<unknown>>(
          (chain, file) => chain.then(() => insertImageFile(file)),
          Promise.resolve(),
        );
        return;
      }
      if (state.clipboard.length > 0) {
        event.preventDefault();
        state.paste();
      }
    };

    const claims = ['beforecopy', 'beforecut', 'beforepaste'];
    for (const name of claims) document.addEventListener(name, claim);
    document.addEventListener('copy', onCopy);
    document.addEventListener('cut', onCut);
    document.addEventListener('paste', onPaste);

    // Copying anything from another program requires focusing it first, so losing focus
    // invalidates the "I copied this myself just now" signal. That keeps a screenshot
    // taken from Word pasting as a picture even right after a Drawizz copy.
    const forgetOwnCopy = () => {
      const state = useStore.getState();
      if (state.clipboardAt !== 0) useStore.setState({ clipboardAt: 0 });
    };
    window.addEventListener('blur', forgetOwnCopy);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') forgetOwnCopy();
    });

    return () => {
      for (const name of claims) document.removeEventListener(name, claim);
      document.removeEventListener('copy', onCopy);
      document.removeEventListener('cut', onCut);
      document.removeEventListener('paste', onPaste);
      window.removeEventListener('blur', forgetOwnCopy);
    };
  }, []);
}
