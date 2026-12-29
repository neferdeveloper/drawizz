import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Copy,
  GitBranchPlus,
  Group,
  ListChecks,
  Lock,
  LockOpen,
  PencilLine,
  ScanSearch,
  Trash2,
  Ungroup,
  Check,
  MousePointer2,
  X,
  EyeOff,
} from 'lucide-react';
import type { Bounds, Viewport } from '../../domain/types';
import { useT } from '../../i18n/useT';
import { useStore } from '../../state/store';
import { IconButton } from '../ui/IconButton';
import { elementTypeLabel } from '../../utils/format';
import { groupStateOf } from '../../domain/operations';
import { canBranch } from '../../domain/branch';

export function SelectionActions({ bounds, vp }: { bounds: Bounds; vp: Viewport }) {
  const selection = useStore((s) => s.selection);
  const el = useStore((s) => s.doc?.elements[selection[0]!]);
  const grouped = useStore((s) => groupStateOf(s.doc?.elements ?? {}, s.selection));
  const shownCount = useStore(
    (s) => s.doc?.order.reduce((n, id) => n + Number(!s.doc!.elements[id]?.hidden), 0) ?? 0,
  );
  const canvas = useStore((s) => s.canvasSize);
  const rail = useStore((s) => s.railMode);
  const focus = useStore((s) => s.focusMode);
  const multi = useStore((s) => s.multiSelect);
  const t = useT();
  // Touch buttons and longer labels change the width, and the bar must stay on the canvas.
  const [half, setHalf] = useState(124);
  const observer = useRef<ResizeObserver | null>(null);
  const tools = useCallback((node: HTMLDivElement | null) => {
    observer.current?.disconnect();
    if (!node || typeof ResizeObserver === 'undefined') return;
    observer.current = new ResizeObserver(() => setHalf(node.offsetWidth / 2 + 5));
    observer.current.observe(node);
  }, []);
  if (!el || focus || !canvas.w) return null;
  const single = selection.length === 1;
  const everything = !single && selection.length === shownCount;
  const canEdit = single && !el.locked && el.type !== 'image' && el.type !== 'freehand';
  const left = vp.x + bounds.x * vp.zoom;
  const top = vp.y + bounds.y * vp.zoom;
  const bottom = top + bounds.h * vp.zoom;
  const right = left + bounds.w * vp.zoom;
  const minY = rail === 'top' ? 86 : 12;
  const maxY = canvas.h - (rail === 'bottom' ? 170 : 111);
  if (right < 0 || left > canvas.w || bottom < 0 || top > canvas.h) return null;
  const y = top - 89 >= minY ? top - 89 : bottom + (el.type === 'pyramid' ? 54 : 17);
  // Never cover the selection or a resize handle. The inspector keeps all
  // actions available if neither side has enough room.
  if (y < minY || y > maxY) return null;
  const state = useStore.getState;
  return (
    <div
      className="selection-actions-float"
      style={{
        top: y,
        left: Math.max(
          Math.min(canvas.w / 2, half + (rail === 'floating' ? 57 : 1)),
          Math.min(canvas.w - half, (left + right) / 2),
        ),
      }}
      role="group"
      aria-label={t('motion.actions')}
    >
      <div className="selection-tools" ref={tools}>
        <span className="selection-kind">
          {single
            ? elementTypeLabel(el.type, t)
            : t(grouped === 'group' ? 'group.count' : everything ? 'multi.everything' : 'multi.count', {
                count: selection.length,
              })}
        </span>
        <IconButton
          label={t('multi.start')}
          active={multi}
          onClick={() => state().setMultiSelect(!multi)}
        >
          <ListChecks size={17} />
        </IconButton>
        {canEdit && !multi && (
          <IconButton label={t('motion.edit')} onClick={() => state().setEditing(el.id)}>
            <PencilLine size={16} />
          </IconButton>
        )}
        {single && !multi && canBranch(el) && (
          <IconButton label={t('branch.add')} onClick={() => state().addBranch()}>
            <GitBranchPlus size={16} />
          </IconButton>
        )}
        <IconButton label={t('motion.duplicate')} onClick={() => state().duplicateSelection()}>
          <Copy size={16} />
        </IconButton>
        {grouped !== 'none' && (
          <button
            type="button"
            className="selection-word"
            onClick={() =>
              grouped === 'group' ? state().ungroupSelection() : state().groupSelection()
            }
          >
            {grouped === 'group' ? <Ungroup size={16} /> : <Group size={16} />}
            {t(grouped === 'group' ? 'group.ungroup' : 'group.group')}
          </button>
        )}
        <IconButton
          label={t(el.locked ? 'motion.unlock' : 'motion.lock')}
          active={el.locked}
          onClick={() => state().toggleLockSelected()}
        >
          {el.locked ? <Lock size={15} /> : <LockOpen size={15} />}
        </IconButton>
        <IconButton label={t('studio.locate')} onClick={() => state().zoomToSelection('smooth')}>
          <ScanSearch size={16} />
        </IconButton>
        <span className="zoom-divider" />
        <IconButton
          label={t('motion.delete')}
          tone="danger"
          disabled={el.locked}
          onClick={() => state().deleteSelection()}
        >
          <Trash2 size={15} />
        </IconButton>
      </div>
    </div>
  );
}

export function CanvasFeedback() {
  const t = useT();
  const tool = useStore((s) => s.tool);
  const focus = useStore((s) => s.focusMode);
  const announcement = useStore((s) => s.announcement);
  const editing = useStore((s) => s.editingId);
  const multi = useStore((s) => s.multiSelect);
  const allHidden = useStore(
    (s) => !!s.doc?.order.length && s.doc.order.every((id) => s.doc!.elements[id]?.hidden),
  );
  const [visible, setVisible] = useState(false);
  const [lastTool, setLastTool] = useState(tool);
  const [lastReceipt, setLastReceipt] = useState(false);
  useEffect(() => {
    if (tool !== 'select') {
      setLastTool(tool);
      setVisible(false);
      setLastReceipt(false);
    }
  }, [tool]);
  useEffect(() => {
    if (!announcement.text) return;
    setLastReceipt(true);
    setVisible(true);
    const id = window.setTimeout(() => setVisible(false), 1850);
    return () => window.clearTimeout(id);
  }, [announcement]);
  if (focus || editing) return null;
  const active = tool === 'select' ? lastTool : tool;
  const hint =
    active === 'pan'
      ? 'motion.pan'
      : active === 'text'
        ? 'motion.text'
        : active === 'formula'
          ? 'motion.formula'
          : active === 'arrow'
            ? 'motion.arrow'
            : active === 'eraser'
              ? 'motion.erase'
              : 'motion.drag';
  const drawing = tool !== 'select';
  return (
    <>
      {allHidden && (
        <button
          type="button"
          className="hidden-prompt"
          onClick={() => useStore.getState().revealLayers()}
        >
          <EyeOff size={16} />
          {t('layers.allHidden')}
          <b>{t('layers.showAll')}</b>
        </button>
      )}
      <div className="canvas-feedback" data-visible={visible || drawing || multi}>
        {!visible && multi ? (
          <span className="tool-guide" key="multi">
            <ListChecks size={15} />
            <b>{t('multi.title')}</b>
            <span>{t('multi.hint')}</span>
            <button
              type="button"
              aria-label={t('multi.done')}
              title={t('multi.done')}
              onClick={() => useStore.getState().setMultiSelect(false)}
            >
              <X size={14} />
            </button>
          </span>
        ) : visible || (!drawing && lastReceipt) ? (
          <span className="canvas-receipt" aria-hidden="true" key={announcement.nonce}>
            <Check size={15} />
            {announcement.text}
          </span>
        ) : active !== 'select' ? (
          <span aria-hidden={!drawing} className="tool-guide" key={active}>
            <MousePointer2 size={14} />
            <b>{t(`tool.${active}`)}</b>
            <span>{t(hint)}</span>
            <button
              type="button"
              disabled={!drawing}
              aria-label={t('motion.done')}
              title={t('motion.done')}
              onClick={() => useStore.getState().setTool('select')}
            >
              <X size={14} />
            </button>
          </span>
        ) : null}
      </div>
    </>
  );
}
