import { shortcutLabel } from '../../utils/platform';
import { useEffect, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowRightFromLine,
  ArrowUpToLine,
  ClipboardPaste,
  Copy,
  FileImage,
  FileCode2,
  Group,
  ImagePlus,
  ListChecks,
  Lock,
  LockOpen,
  Maximize,
  MousePointerSquareDashed,
  Paintbrush,
  PaintbrushVertical,
  Scan,
  Scissors,
  Trash2,
  Ungroup,
} from 'lucide-react';
import { useStore } from '../../state/store';
import { useT } from '../../i18n/useT';
import { insertImageFile } from '../../utils/insertImage';
import { groupStateOf } from '../../domain/operations';

export interface ContextMenuState {
  x: number;
  y: number;
  hasTarget: boolean;
}

interface MenuItem {
  key: string;
  label: string;
  shortcut?: string;
  icon: React.ReactNode;
  run: () => void;
  disabled?: boolean;
  danger?: boolean;
}

interface MenuGroup {
  key: string;
  items: MenuItem[];
}

interface CanvasContextMenuProps extends ContextMenuState {
  onClose: () => void;
}

/**
 * Right-click menu for the canvas. It mirrors the shortcuts and the inspector
 * actions so common edits do not require a trip to the side panel.
 */
export function CanvasContextMenu({ x, y, hasTarget, onClose }: CanvasContextMenuProps) {
  const t = useT();
  const menuRef = useRef<HTMLDivElement>(null);
  const imageInput = useRef<HTMLInputElement>(null);
  const selection = useStore((s) => s.selection);
  const clipboard = useStore((s) => s.clipboard);
  const canvasSize = useStore((s) => s.canvasSize);
  const lockState = useStore((s) => {
    const first = s.selection[0] ? s.doc?.elements[s.selection[0]] : undefined;
    return first?.locked === true;
  });
  const grouped = useStore((s) => groupStateOf(s.doc?.elements ?? {}, s.selection));
  const hasStyle = useStore((s) => s.copiedStyle !== null);
  const [active, setActive] = useState(0);

  const state = () => useStore.getState();
  const close = onClose;

  const groups: MenuGroup[] = hasTarget
    ? [
        {
          key: 'edit',
          items: [
            {
              key: 'duplicate',
              label: t('common.duplicate'),
              shortcut: 'Ctrl D',
              icon: <Copy size={15} aria-hidden="true" />,
              run: () => state().duplicateSelection(),
            },
            {
              key: 'copy',
              label: t('menu.copy'),
              shortcut: 'Ctrl C',
              icon: <Copy size={15} aria-hidden="true" />,
              run: () => {
                state().copySelection();
                state().toast(t('menu.copied'), 'success');
              },
            },
            {
              key: 'cut',
              label: t('menu.cut'),
              shortcut: 'Ctrl X',
              icon: <Scissors size={15} aria-hidden="true" />,
              run: () => state().cutSelection(),
              disabled: lockState && selection.length === 1,
            },
            {
              key: 'multi',
              label: t('multi.start'),
              icon: <ListChecks size={15} aria-hidden="true" />,
              run: () => state().setMultiSelect(true),
            },
          ],
        },
        {
          key: 'style',
          items: [
            {
              key: 'copyStyle',
              label: t('menu.copyStyle'),
              shortcut: 'Ctrl Alt C',
              icon: <Paintbrush size={15} aria-hidden="true" />,
              run: () => state().copyStyle(),
            },
            {
              key: 'pasteStyle',
              label: t('menu.pasteStyle'),
              shortcut: 'Ctrl Alt V',
              icon: <PaintbrushVertical size={15} aria-hidden="true" />,
              run: () => state().pasteStyle(),
              disabled: !hasStyle,
            },
          ],
        },
        ...(grouped === 'none'
          ? []
          : [
              {
                key: 'group',
                items: [
                  grouped === 'group'
                    ? {
                        key: 'ungroup',
                        label: t('group.ungroup'),
                        shortcut: 'Ctrl Shift G',
                        icon: <Ungroup size={15} aria-hidden="true" />,
                        run: () => state().ungroupSelection(),
                      }
                    : {
                        key: 'group',
                        label: t('group.group'),
                        shortcut: 'Ctrl G',
                        icon: <Group size={15} aria-hidden="true" />,
                        run: () => state().groupSelection(),
                      },
                ],
              },
            ]),
        {
          key: 'arrange',
          items: [
            {
              key: 'front',
              label: t('inspector.toFront'),
              shortcut: 'Ctrl Shift ↑',
              icon: <ArrowUpToLine size={15} aria-hidden="true" />,
              run: () => state().arrangeSelection('front'),
            },
            {
              key: 'forward',
              label: t('inspector.forward'),
              shortcut: 'Ctrl ↑',
              icon: <ArrowUpToLine size={15} aria-hidden="true" />,
              run: () => state().arrangeSelection('forward'),
            },
            {
              key: 'backward',
              label: t('inspector.backward'),
              shortcut: 'Ctrl ↓',
              icon: <ArrowDownToLine size={15} aria-hidden="true" />,
              run: () => state().arrangeSelection('backward'),
            },
            {
              key: 'back',
              label: t('inspector.toBack'),
              shortcut: 'Ctrl Shift ↓',
              icon: <ArrowDownToLine size={15} aria-hidden="true" />,
              run: () => state().arrangeSelection('back'),
            },
          ],
        },
        {
          key: 'export',
          items: [
            {
              key: 'copyImage',
              label: t('menu.copyImage'),
              icon: <ImagePlus size={15} aria-hidden="true" />,
              run: () => void state().copySelectionImage(),
            },
            {
              key: 'exportSvg',
              label: t('menu.exportSvg'),
              icon: <FileCode2 size={15} aria-hidden="true" />,
              run: () => void state().exportSelection('svg'),
            },
            {
              key: 'exportPng',
              label: t('menu.exportPng'),
              icon: <FileImage size={15} aria-hidden="true" />,
              run: () => void state().exportSelection('png'),
            },
          ],
        },
        {
          key: 'transfer',
          items: [
            {
              key: 'transfer',
              label: t('menu.moveToBoard'),
              icon: <ArrowRightFromLine size={15} aria-hidden="true" />,
              run: () => state().openDialog('transfer'),
              disabled: (state().scenes.length ?? 0) < 2,
            },
          ],
        },
        {
          key: 'lock',
          items: [
            {
              key: 'lock',
              label: lockState ? t('common.unlock') : t('common.lock'),
              icon: lockState ? (
                <LockOpen size={15} aria-hidden="true" />
              ) : (
                <Lock size={15} aria-hidden="true" />
              ),
              run: () => state().toggleLockSelected(),
            },
          ],
        },
        {
          key: 'delete',
          items: [
            {
              key: 'delete',
              label: t('common.delete'),
              shortcut: 'Del',
              icon: <Trash2 size={15} aria-hidden="true" />,
              run: () => state().deleteSelection(),
              danger: true,
            },
          ],
        },
      ]
    : [
        {
          key: 'paste',
          items: [
            {
              key: 'paste',
              label: t('menu.paste'),
              shortcut: 'Ctrl V',
              icon: <ClipboardPaste size={15} aria-hidden="true" />,
              run: () => state().paste(),
              disabled: clipboard.length === 0,
            },
            {
              key: 'image',
              label: t('image.insert'),
              icon: <ImagePlus size={15} aria-hidden="true" />,
              run: () => imageInput.current?.click(),
            },
          ],
        },
        {
          key: 'select',
          items: [
            {
              key: 'selectAll',
              label: t('menu.selectAll'),
              shortcut: 'Ctrl A',
              icon: <MousePointerSquareDashed size={15} aria-hidden="true" />,
              run: () => state().selectAll(),
            },
          ],
        },
        {
          key: 'view',
          items: [
            {
              key: 'fit',
              label: t('menu.fit'),
              shortcut: 'Ctrl 0',
              icon: <Scan size={15} aria-hidden="true" />,
              run: () => state().fitToContent('smooth'),
            },
            {
              key: 'actual',
              label: t('common.actualSize'),
              shortcut: 'Ctrl 1',
              icon: <Maximize size={15} aria-hidden="true" />,
              run: () => state().actualSize(),
            },
          ],
        },
      ];

  const flat = groups.flatMap((group) => group.items);

  // Keep the menu inside the canvas.
  const width = 228;
  const estimatedHeight = 24 + flat.length * 32 + groups.length * 9;
  const left = Math.max(8, Math.min(x, canvasSize.w - width - 8));
  const top = Math.max(8, Math.min(y, canvasSize.h - estimatedHeight - 8));

  useEffect(() => {
    const node = menuRef.current;
    const firstEnabled = flat.findIndex((item) => !item.disabled);
    setActive(firstEnabled >= 0 ? firstEnabled : 0);
    const target =
      firstEnabled >= 0
        ? node?.querySelector<HTMLButtonElement>(`[data-index="${firstEnabled}"]`)
        : node;
    target?.focus({ preventScroll: true });

    const onPointerDown = (event: PointerEvent) => {
      if (node && event.target instanceof Node && node.contains(event.target)) return;
      onClose();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    const onBlur = () => onClose();
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('resize', onBlur);
    window.addEventListener('wheel', onBlur, { passive: true, capture: true });
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('resize', onBlur);
      window.removeEventListener('wheel', onBlur, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onClose]);

  const move = (delta: number) => {
    if (flat.length === 0) return;
    let next = active;
    for (let i = 0; i < flat.length; i++) {
      next = (next + delta + flat.length) % flat.length;
      if (!flat[next]?.disabled) break;
    }
    setActive(next);
    const node = menuRef.current?.querySelector<HTMLButtonElement>(`[data-index="${next}"]`);
    node?.focus({ preventScroll: true });
  };

  const activate = (item: MenuItem) => {
    if (item.disabled) return;
    close();
    item.run();
  };

  let index = -1;

  return (
    <div
      ref={menuRef}
      className="context-menu"
      role="menu"
      aria-label={hasTarget ? t('menu.selection') : t('menu.canvas')}
      tabIndex={-1}
      style={{ left, top, width }}
      onPointerDown={(event) => event.stopPropagation()}
      onContextMenu={(event) => {
        event.preventDefault();
        event.stopPropagation();
      }}
      onKeyDown={(event) => {
        if (event.key === 'ArrowDown') {
          event.preventDefault();
          move(1);
        } else if (event.key === 'ArrowUp') {
          event.preventDefault();
          move(-1);
        } else if (event.key === 'Tab') {
          event.preventDefault();
          move(event.shiftKey ? -1 : 1);
        }
      }}
    >
      <input
        ref={imageInput}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif,image/avif,image/bmp,image/svg+xml"
        multiple
        hidden
        aria-hidden="true"
        tabIndex={-1}
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          event.target.value = '';
          close();
          void files.reduce<Promise<unknown>>(
            (chain, file) => chain.then(() => insertImageFile(file)),
            Promise.resolve(),
          );
        }}
      />
      {groups.map((group, groupIndex) => (
        <div
          key={group.key}
          className={`context-group ${groupIndex > 0 ? 'context-group-divided' : ''}`}
          role="group"
        >
          {group.items.map((item) => {
            index += 1;
            const itemIndex = index;
            return (
              <button
                key={item.key}
                type="button"
                role="menuitem"
                data-index={itemIndex}
                tabIndex={-1}
                className={`context-item ${item.danger ? 'is-danger' : ''} ${itemIndex === active ? 'is-active' : ''}`}
                disabled={item.disabled}
                onPointerEnter={() => setActive(itemIndex)}
                onClick={() => activate(item)}
              >
                <span className="context-icon" aria-hidden="true">
                  {item.icon}
                </span>
                <span className="context-label">{item.label}</span>
                {item.shortcut ? (
                  <span className="context-shortcut">{shortcutLabel(item.shortcut)}</span>
                ) : null}
              </button>
            );
          })}
        </div>
      ))}
      <span className="visually-hidden" aria-live="polite">
        {selection.length > 0 ? t('menu.selectionCount', { count: selection.length }) : ''}
      </span>
    </div>
  );
}
