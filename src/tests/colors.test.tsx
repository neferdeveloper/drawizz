import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useStore } from '../state/store';
import { ColorPicker } from '../components/ui/ColorPicker';
import { onPaper, paperInk } from '../domain/paper';
import { createShape, INK, PALETTE } from '../domain/factory';

const recents = () => useStore.getState().recentColors;

beforeEach(() => {
  localStorage.clear();
  useStore.setState({ recentColors: [], savedColors: [] });
});

describe('recently used colours', () => {
  it('lists the newest first, once each, and stores them', () => {
    const { rememberColor } = useStore.getState();
    for (const color of ['#112233', '#445566', '#112233']) rememberColor(color);
    expect(recents()).toEqual(['#112233', '#445566']);
    expect(JSON.parse(localStorage.getItem('drawizz-recent-colors')!)).toEqual(recents());
  });

  it('keeps two rows and skips the automatic inks, no colour and junk', () => {
    const { rememberColor } = useStore.getState();
    for (const color of [INK.dark, INK.light, 'transparent', 'url(x)']) rememberColor(color);
    expect(recents()).toEqual([]);
    for (let i = 10; i < 40; i += 1) rememberColor(`#0000${i}`);
    expect(recents()).toHaveLength(12);
    expect(recents()[0]).toBe('#000039');
  });
});

describe('colour picker', () => {
  const setup = (value: string, allowAlpha: boolean) => {
    const onChange = vi.fn();
    const props = { label: 'Fill', presets: ['transparent', ...PALETTE], allowAlpha, onChange };
    const view = render(<ColorPicker {...props} value={value} />);
    onChange.mockImplementation((next: string) =>
      view.rerender(<ColorPicker {...props} value={next} />),
    );
    return { onChange, user: userEvent.setup() };
  };

  it('offers a colour used elsewhere, and remembers only the one that was settled on', async () => {
    useStore.getState().rememberColor('#ff00aa');
    const { onChange, user } = setup('#123456', false);
    await user.click(screen.getByRole('button', { name: 'Fill' }));
    const panel = within(screen.getByRole('dialog', { name: 'Fill' }));
    await user.click(panel.getByRole('button', { name: '#ff00aa' }));
    expect(onChange).toHaveBeenLastCalledWith('#ff00aa');
    await user.click(panel.getByRole('button', { name: PALETTE[2]! }));
    await user.click(panel.getByRole('button', { name: PALETTE[3]! }));
    expect(recents()).toEqual(['#ff00aa']);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(recents()).toEqual([PALETTE[3], '#ff00aa']);
  });

  it('makes a colour picked for an empty fill visible', async () => {
    const { onChange, user } = setup('transparent', true);
    await user.click(screen.getByRole('button', { name: 'Fill' }));
    fireEvent.keyDown(screen.getByRole('slider', { name: 'Hue' }), { key: 'ArrowRight' });
    // It used to keep the opacity of "none", so nothing appeared on the board.
    expect(onChange.mock.lastCall![0]).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('shows a washed fill as its plain colour where only plain colours work', async () => {
    useStore.getState().rememberColor('rgba(90, 169, 255, 0.22)');
    const { onChange, user } = setup('#123456', false);
    await user.click(screen.getByRole('button', { name: 'Fill' }));
    const recent = screen.getByText('Recently used').closest('section')!;
    await user.click(within(recent).getByRole('button', { name: '#5aa9ff' }));
    expect(onChange).toHaveBeenLastCalledWith('#5aa9ff');
  });

  it('removes a saved colour without needing a mouse to hover', async () => {
    useStore.getState().setSavedColors(['#101010', '#202020']);
    const { user } = setup('#123456', false);
    await user.click(screen.getByRole('button', { name: 'Fill' }));
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    await user.click(screen.getByRole('button', { name: 'Remove #101010' }));
    expect(useStore.getState().savedColors).toEqual(['#202020']);
  });
});

describe('white board', () => {
  it('darkens the theme ink and strengthens washes, nothing else', () => {
    const base = createShape('rectangle', 0, 0, 10, 10);
    const el = { ...base, style: { ...base.style, fill: 'rgba(90, 169, 255, 0.22)' } };
    expect(onPaper(el).style.stroke).toBe(INK.light);
    expect(onPaper(el).style.fill).toBe('rgba(90, 169, 255, 0.6)');
    expect(onPaper(el)).toBe(onPaper(el));
    expect(paperInk('#ff6b6b')).toBe('#ff6b6b');
    expect(el.style.stroke).toBe(INK.dark);
  });

  it('is only a view: the board is neither edited nor marked as changed', async () => {
    const state = () => useStore.getState();
    await state().boot();
    await state().createBoard('Paper');
    state().addElementsCommit([createShape('rectangle', 0, 0, 40, 40)]);
    await state().flushSave();
    const { doc, revision, history } = state();
    state().toggleWhiteBoard();
    expect(state().whiteBoard).toBe(true);
    expect(document.documentElement.dataset.board).toBe('white');
    expect(state().doc).toBe(doc);
    expect(state().revision).toBe(revision);
    expect(state().history).toBe(history);
    expect(localStorage.getItem('drawizz-white-board')).toBe('1');
    state().toggleWhiteBoard();
    expect(document.documentElement.dataset.board).toBeUndefined();
  });
});
