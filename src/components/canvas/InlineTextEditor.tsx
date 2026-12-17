import { useEffect, useRef, useState } from 'react';
import { useStore } from '../../state/store';
import { elementBounds, worldToScreen } from '../../domain/geometry';
import { fontForFamily, linearLabelPosition } from '../../domain/render';
import { isShape, type Element } from '../../domain/types';
import { useT } from '../../i18n/useT';

interface Layout {
  left: number;
  top: number;
  width: number;
  height: number;
  fontSize: number;
  align: 'left' | 'center' | 'right';
  family: string;
  singleLine: boolean;
}

function layoutFor(el: Element, zoom: number, vpX: number, vpY: number): Layout | null {
  if (el.type === 'text') {
    const p = worldToScreen({ x: vpX, y: vpY, zoom }, el.x, el.y);
    return {
      left: p.x - 4,
      top: p.y - 4,
      width: Math.max(el.w * zoom + 8, 200),
      height: Math.max(el.h * zoom + 8, 44),
      fontSize: Math.min(42, Math.max(12, el.fontSize * zoom)),
      align: el.align,
      family: fontForFamily(el.fontFamily),
      singleLine: false,
    };
  }
  if (isShape(el) && el.type !== 'pyramid') {
    const b = elementBounds(el);
    const p = worldToScreen({ x: vpX, y: vpY, zoom }, b.x, b.y);
    return {
      left: p.x + 8,
      top: p.y + 8,
      width: Math.max(b.w * zoom - 16, 140),
      height: Math.max(b.h * zoom - 16, 44),
      fontSize: Math.min(42, Math.max(12, (el.label?.fontSize ?? 16) * zoom)),
      align: el.label?.align ?? 'center',
      family: fontForFamily(el.label?.fontFamily ?? 'sans'),
      singleLine: false,
    };
  }
  if (el.type === 'arrow' || el.type === 'line') {
    const center = linearLabelPosition(el);
    const p = worldToScreen({ x: vpX, y: vpY, zoom }, center.x, center.y);
    return {
      left: p.x - 110,
      top: p.y - 26,
      width: 220,
      height: 44,
      fontSize: Math.min(32, Math.max(12, (el.label?.fontSize ?? 13) * zoom)),
      align: 'center',
      family: fontForFamily(el.label?.fontFamily ?? 'sans'),
      singleLine: true,
    };
  }
  return null;
}

function initialText(el: Element): string {
  if (el.type === 'text') return el.text;
  if ('label' in el && el.label) return el.label.text;
  return '';
}

export function InlineTextEditor() {
  const editingId = useStore((s) => s.editingId);
  const doc = useStore((s) => s.doc);
  const el = editingId && doc ? doc.elements[editingId] : null;
  const zoom = doc?.appState.viewport.zoom ?? 1;
  const vpX = doc?.appState.viewport.x ?? 0;
  const vpY = doc?.appState.viewport.y ?? 0;
  const t = useT();

  const [value, setValue] = useState(() => (el ? initialText(el) : ''));
  const initialRef = useRef(value);
  const finishedRef = useRef(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const node = textareaRef.current;
    if (!node) return;
    node.focus();
    const length = node.value.length;
    node.setSelectionRange(length, length);
  }, []);

  if (!el || !editingId) return null;

  const layout = layoutFor(el, zoom, vpX, vpY);
  if (!layout) return null;

  const finish = (mode: 'commit' | 'cancel') => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    const state = useStore.getState();
    const current = state.doc?.elements[editingId];
    if (!current) {
      state.setEditing(null);
      return;
    }
    const wasEmpty = initialRef.current.trim().length === 0;
    if (mode === 'commit') {
      const trimmed = value.slice(0, 2000);
      if (current.type === 'text' && trimmed.trim().length === 0) {
        if (!state.selection.includes(editingId)) state.select([editingId]);
        state.deleteSelection();
      } else if (trimmed !== initialRef.current) {
        state.updateLabel(editingId, trimmed);
      }
    } else if (wasEmpty) {
      if (current.type === 'text') {
        if (!state.selection.includes(editingId)) state.select([editingId]);
        state.deleteSelection();
      }
    }
    state.setEditing(null);
  };

  const placeholder =
    el.type === 'text'
      ? t('canvas.editorType')
      : el.type === 'arrow' || el.type === 'line'
        ? t('canvas.editorConnector')
        : t('canvas.editorShape');

  return (
    <div
      className="inline-editor-wrap"
      style={{
        left: layout.left,
        top: layout.top,
        width: layout.width,
        height: layout.height,
      }}
      onPointerDown={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
    >
      <textarea
        ref={textareaRef}
        className="inline-editor"
        value={value}
        placeholder={placeholder}
        aria-label={placeholder.replace('…', '')}
        maxLength={2000}
        spellCheck={false}
        style={{
          fontSize: layout.fontSize,
          textAlign: layout.align,
          fontFamily: layout.family,
          lineHeight: 1.25,
        }}
        onChange={(event) => setValue(event.target.value)}
        onBlur={() => finish('commit')}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === 'Escape') {
            event.preventDefault();
            // Esc finishes editing and keeps what was typed; an empty draft is
            // removed by the `cancel` branch below.
            finish(value.trim().length > 0 || !initialRef.current.trim() ? 'commit' : 'cancel');
            return;
          }
          if (
            event.key === 'Enter' &&
            (layout.singleLine || event.ctrlKey || event.metaKey || el.type !== 'text')
          ) {
            event.preventDefault();
            finish('commit');
          }
        }}
      />
      <span className="inline-editor-hint" aria-hidden="true">
        {layout.singleLine || el.type !== 'text' ? t('canvas.editorEnter') : t('canvas.editorEsc')}
      </span>
    </div>
  );
}
