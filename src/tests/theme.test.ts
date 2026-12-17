import { describe, expect, it } from 'vitest';
import { useStore } from '../state/store';
import { getScene } from '../state/db';
import { createShape, INK } from '../domain/factory';

describe('theme readability', () => {
  it('keeps default ink readable when the theme switches', async () => {
    await useStore.getState().boot();
    await useStore.getState().createBoard('Theme test');
    const state = () => useStore.getState();

    const shape = { ...createShape('rectangle', 0, 0, 100, 60), id: 'theme_shape' };
    state().addElementsCommit([shape]);
    expect(state().theme).toBe('dark');
    expect(state().doc!.elements.theme_shape!.style.stroke).toBe(INK.dark);

    state().setTheme('light');
    expect(state().doc!.elements.theme_shape!.style.stroke).toBe(INK.light);

    state().setTheme('dark');
    expect(state().doc!.elements.theme_shape!.style.stroke).toBe(INK.dark);
  });

  /**
   * Colours are literal hex, so a board drawn in the dark theme keeps near-white strokes
   * when the app later runs light — it reads as washed out. Every stored board has to be
   * rewritten, not just the one that happens to be open.
   */
  it('re-inks boards that are not open too', async () => {
    const state = () => useStore.getState();
    await state().boot();
    await state().setTheme('dark');

    await state().createBoard('Kapalı pano');
    const closedId = state().doc!.id;
    state().addElementsCommit([{ ...createShape('rectangle', 0, 0, 80, 80), id: 'closed_a' }]);
    await state().flushSave();

    await state().createBoard('Açık pano');
    state().addElementsCommit([{ ...createShape('rectangle', 0, 0, 80, 80), id: 'open_a' }]);
    await state().flushSave();

    state().setTheme('light');
    // The background pass is fire-and-forget; give it a tick to finish.
    await new Promise((resolve) => setTimeout(resolve, 60));

    const closed = await getScene(closedId);
    expect(closed!.elements.closed_a!.style.stroke).toBe(INK.light);
    expect(state().doc!.elements.open_a!.style.stroke).toBe(INK.light);
  });

  it('leaves a colour the user picked by hand alone', async () => {
    const state = () => useStore.getState();
    await state().setTheme('dark');
    state().addElementsCommit([
      {
        ...createShape('rectangle', 0, 0, 60, 60),
        id: 'custom_a',
        style: { ...createShape('rectangle', 0, 0, 60, 60).style, stroke: '#123456' },
      },
    ]);
    state().setTheme('light');
    expect(state().doc!.elements.custom_a!.style.stroke).toBe('#123456');
  });

  it('rejects empty and overlong board names without renaming', async () => {
    const state = () => useStore.getState();
    const id = state().doc!.id;
    const original = state().doc!.name;

    const empty = await state().renameBoard(id, '   ');
    expect(empty).toBeTruthy();
    expect(state().doc!.name).toBe(original);

    const long = await state().renameBoard(id, 'x'.repeat(200));
    expect(long).toBeTruthy();
    expect(state().doc!.name).toBe(original);

    const fine = await state().renameBoard(id, '  Readable name  ');
    expect(fine).toBeNull();
    expect(state().doc!.name).toBe('Readable name');
  });
});
