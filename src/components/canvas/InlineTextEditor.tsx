import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { useStore } from '../../state/store';
import { elementBounds, worldToScreen } from '../../domain/geometry';
import { paperInk } from '../../domain/paper';
import { fontForFamily, linearLabelPosition } from '../../domain/render';
import { textBox } from '../../domain/textLayout';
import { isShape, type Element, type Viewport } from '../../domain/types';
import { useT } from '../../i18n/useT';

interface Layout {
  frame: CSSProperties;
  fontSize: number;
  align: 'left' | 'center' | 'right';
  family: string;
  /** Lines break at the frame, or run on until the user breaks them. */
  wraps: boolean;
  singleLine: boolean;
}

/** Room for the caret behind the last letter. */
const CARET = 0.7;

function layoutFor(el: Element, value: string, vp: Viewport): Layout | null {
  const { zoom } = vp;
  if (el.type === 'text') {
    // Exactly where and as large as the text is drawn, and as wide as it is by now.
    const box = textBox({ ...el, text: value || ' ' });
    const size = el.fontSize * zoom;
    const room = el.wrap ? 0 : Math.max(size * CARET, value ? 0 : 150);
    const slack = (el.w - box.w) * zoom - room;
    const p = worldToScreen(vp, el.x, el.y);
    const shift = el.align === 'left' ? 0 : el.align === 'center' ? slack / 2 : slack;
    return {
      frame: { left: p.x + shift, top: p.y, width: box.w * zoom + room, height: box.h * zoom },
      fontSize: size,
      align: el.align,
      family: fontForFamily(el.fontFamily),
      wraps: Boolean(el.wrap),
      singleLine: false,
    };
  }
  if (isShape(el) && el.type !== 'pyramid') {
    const b = elementBounds(el);
    const middle = worldToScreen(vp, b.x + b.w / 2, b.y + b.h / 2);
    const width = Math.max(b.w * zoom - 16, 140);
    const height = Math.max(b.h * zoom - 16, 44);
    return {
      frame: { left: middle.x - width / 2, top: middle.y - height / 2, width, height },
      fontSize: Math.max(12, (el.label?.fontSize ?? 16) * zoom),
      align: el.label?.align ?? 'center',
      family: fontForFamily(el.label?.fontFamily ?? 'sans'),
      wraps: true,
      singleLine: false,
    };
  }
  if (el.type === 'arrow' || el.type === 'line') {
    const at = linearLabelPosition(el);
    const p = worldToScreen(vp, at.x, at.y);
    return {
      frame: { left: p.x - 110, top: p.y - 30, width: 220, height: 40 },
      fontSize: Math.max(12, (el.label?.fontSize ?? 13) * zoom),
      align: 'center',
      family: fontForFamily(el.label?.fontFamily ?? 'sans'),
      wraps: true,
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

/** Controls that change the look of the text being typed. Using them does not end typing. */
const STYLING = '[data-styles-text], .cp-panel';

export function InlineTextEditor() {
  const editingId = useStore((s) => s.editingId);
  const doc = useStore((s) => s.doc);
  const white = useStore((s) => s.whiteBoard);
  const el = editingId && doc ? doc.elements[editingId] : null;
  const t = useT();

  const [value, setValue] = useState(() => (el ? initialText(el) : ''));
  const initialRef = useRef(value);
  const latest = useRef(value);
  latest.current = value;
  const finishedRef = useRef(false);
  const styling = useRef(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const finish = useCallback(
    (mode: 'commit' | 'cancel') => {
      if (finishedRef.current || !editingId) return;
      finishedRef.current = true;
      const state = useStore.getState();
      const current = state.doc?.elements[editingId];
      if (!current) {
        state.setEditing(null);
        return;
      }
      const remove = () => {
        if (!state.selection.includes(editingId)) state.select([editingId]);
        state.deleteSelection();
      };
      if (mode === 'commit') {
        const text = latest.current.slice(0, 2000);
        if (current.type === 'text' && text.trim().length === 0) remove();
        else if (text !== initialText(current)) state.updateLabel(editingId, text);
      } else if (initialRef.current.trim().length === 0 && current.type === 'text') {
        remove();
      }
      state.setEditing(null);
    },
    [editingId],
  );

  useEffect(() => {
    const node = textareaRef.current;
    if (!node) return;
    node.focus();
    const length = node.value.length;
    node.setSelectionRange(length, length);
  }, []);

  // Picking a typeface, a size or a colour applies to what was typed so far, right away, and
  // typing goes on afterwards. Anything else outside the text ends it.
  useEffect(() => {
    const inside = (event: Event) =>
      event.target instanceof HTMLElement || event.target instanceof SVGElement
        ? event.target.closest(STYLING) !== null
        : false;
    const press = (event: PointerEvent) => {
      const node = textareaRef.current;
      if (!node || node.contains(event.target as Node)) return;
      styling.current = inside(event);
      if (styling.current) {
        const text = latest.current.slice(0, 2000);
        const state = useStore.getState();
        const current = editingId ? state.doc?.elements[editingId] : undefined;
        if (current && text.trim() && text !== initialText(current)) {
          state.updateLabel(current.id, text);
        }
      } else if (document.activeElement !== node) {
        window.setTimeout(() => finish('commit'));
      }
    };
    const back = (event: MouseEvent) => {
      if (!styling.current || !inside(event)) return;
      const target = event.target as HTMLElement;
      // A number field or an open colour panel still needs the focus.
      if (target.closest('input, .cp-panel, [aria-haspopup]')) return;
      textareaRef.current?.focus({ preventScroll: true });
    };
    window.addEventListener('pointerdown', press, true);
    window.addEventListener('click', back);
    return () => {
      window.removeEventListener('pointerdown', press, true);
      window.removeEventListener('click', back);
    };
  }, [editingId, finish]);

  const layout = el && doc ? layoutFor(el, value, doc.appState.viewport) : null;
  const plain = el?.type === 'text';

  // A label sits in the middle of its shape while it is typed, just as it will be drawn.
  useLayoutEffect(() => {
    const node = textareaRef.current;
    if (!node) return;
    if (plain) {
      node.style.height = '';
      return;
    }
    node.style.height = '0';
    node.style.height = `${node.scrollHeight}px`;
  });

  if (!el || !editingId || !layout) return null;

  const placeholder = plain
    ? t('canvas.editorType')
    : el.type === 'arrow' || el.type === 'line'
      ? t('canvas.editorConnector')
      : t('canvas.editorShape');

  return (
    <div
      className="inline-editor-wrap"
      data-plain={plain || undefined}
      style={layout.frame}
      onPointerDown={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
    >
      <textarea
        ref={textareaRef}
        className="inline-editor"
        value={value}
        rows={1}
        placeholder={placeholder}
        aria-label={placeholder.replace('…', '')}
        maxLength={2000}
        spellCheck={false}
        style={{
          fontSize: layout.fontSize,
          textAlign: layout.align,
          fontFamily: layout.family,
          lineHeight: 1.25,
          whiteSpace: layout.wraps ? 'pre-wrap' : 'pre',
          color: white ? paperInk(el.style.stroke) : el.style.stroke,
        }}
        onChange={(event) => setValue(event.target.value)}
        onBlur={() => {
          if (!styling.current) finish('commit');
        }}
        onFocus={() => {
          styling.current = false;
        }}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === 'Escape') {
            event.preventDefault();
            // Esc finishes editing and keeps what was typed; an empty draft is
            // removed by the `cancel` branch above.
            finish(value.trim().length > 0 || !initialRef.current.trim() ? 'commit' : 'cancel');
            return;
          }
          if (
            event.key === 'Enter' &&
            !event.shiftKey &&
            (layout.singleLine || event.ctrlKey || event.metaKey || !plain)
          ) {
            event.preventDefault();
            finish('commit');
          }
        }}
      />
      <span className="inline-editor-hint" aria-hidden="true">
        {plain ? t('canvas.editorEsc') : t('canvas.editorEnter')}
      </span>
    </div>
  );
}
