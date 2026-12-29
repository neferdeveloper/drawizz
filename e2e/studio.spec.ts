import { expect, test } from '@playwright/test';

test('pins survive reload, layer search and sticky note editing', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 760 });
  await page.goto('/');
  await page.locator('.boards-btn').click();
  await page.getByRole('button', { name: /^Pin Sample/ }).click();
  await page.locator('.boards-new').click();
  await expect(page.locator('.canvas-empty-actions')).toBeVisible();
  await expect.poll(async () => (await page.locator('.topbar').boundingBox())?.y).toBe(0);
  await page.locator('.canvas-empty-actions').getByText('Sticky note').click();
  await page.locator('.inline-editor').fill('Ideas for Friday');
  await page.locator('.inline-editor').press('Enter');
  await expect(page.locator('#board-ink text tspan')).toHaveText(['Ideas for', 'Friday']);
  await expect(page.locator('#board-ink text')).toHaveAttribute('font-family', /Caveat/);
  await page.getByRole('button', { name: 'Layers', exact: true }).click();
  const filter = page.getByPlaceholder('Find a layer');
  await filter.fill('missing');
  await expect(page.locator('.layer-row')).toHaveCount(0);
  await filter.fill('friday');
  await expect(page.locator('.layer-row')).toHaveCount(1);
  await expect(page.locator('.save-chip')).toContainText('Saved');
  await page.reload();
  await page.locator('.boards-btn').click();
  await expect(page.locator('.board-row-name').first()).toContainText('Sample');
  await page.getByPlaceholder('Search boards').fill('unit');
  await expect(page.locator('.board-row')).toHaveCount(0);
  await page.getByPlaceholder('Search boards').fill('Untitled');
  await expect(page.locator('.board-row')).toHaveCount(1);
});

test('pen presets, align, undo, minimap, focus mode', async ({ page }) => {
  await page.goto('/');
  await page.locator('.boards-btn').click();
  await page.locator('.boards-new').click();
  await page.locator('.studio-colors button').nth(2).click();
  await page.locator('.studio-weights button').nth(2).click();
  await page.locator('.studio-brush .icon-btn').click();
  for (const [x, y] of [
    [210, 210],
    [520, 430],
  ]) {
    // One shape at a time: after drawing, the pointer selects again.
    await page.keyboard.press('r');
    await page.mouse.move(x!, y!);
    await page.mouse.down();
    await page.mouse.move(x! + 100, y! + 80, { steps: 6 });
    await page.mouse.up();
  }
  const paths = page.locator('#board-ink path');
  await expect(paths).toHaveCount(2);
  await expect(paths.first()).toHaveAttribute('stroke', '#9156de');
  await expect(paths.first()).toHaveAttribute('stroke-width', '4');
  await expect(paths.first()).not.toHaveAttribute('fill', 'none');
  const original = await paths.last().boundingBox();
  await page.keyboard.press('v');
  await page.keyboard.press('Control+a');
  await page.locator('.studio-align').getByRole('button', { name: 'Align left' }).click();
  await expect
    .poll(async () => (await paths.last().boundingBox())?.x)
    .toEqual((await paths.first().boundingBox())?.x);
  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await paths.last().boundingBox())?.x).toEqual(original?.x);
  await page.keyboard.press('Escape');
  await page.locator('.studio-map').click({ position: { x: 14, y: 53 } });
  await expect.poll(async () => (await paths.last().boundingBox())?.x).not.toEqual(original?.x);
  await page.keyboard.press('f');
  await expect(page.locator('.topbar')).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(page.locator('.topbar')).toBeVisible();
});

test('compact actions and new board on a small screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.locator('.board-title-text')).toBeVisible();
  await page.locator('.studio-more').click();
  await expect(page.getByRole('menuitem', { name: /Insert image/ })).toBeVisible();
  await page.getByRole('menuitem', { name: /Focus mode/ }).click();
  await page.locator('.studio-return').click();
  await page.locator('.boards-btn').click();
  await page.locator('.boards-new').click();
  await expect(page.locator('.canvas-empty-actions')).toBeInViewport({ ratio: 1 });
});

test('weekly study plan fits a narrow canvas and can be undone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.locator('.boards-btn').click();
  await page.locator('.boards-new').click();
  await page.locator('.studio-templates').click();
  await page.getByRole('tab', { name: /Study/ }).click();
  await expect(page.locator('.template-card')).toHaveCount(3);
  await page.getByText('Weekly study plan', { exact: true }).click();
  await expect(page.locator('#board-ink')).toContainText('Morning');
  await expect(page.locator('.selection-frame').first()).toBeInViewport({ ratio: 1 });
  await page.keyboard.press('Control+z');
  await expect(page.locator('.canvas-empty')).toBeVisible();
});

test('inserting a template avoids existing work and undo restores the view', async ({ page }) => {
  await page.goto('/');
  const title = page.locator('#board-ink text').filter({ hasText: 'The journey of an idea' });
  await expect(title).toBeInViewport();
  const original = await title.boundingBox();
  await page.locator('.studio-templates').click();
  await page.getByText('Cornell notes', { exact: true }).click();
  const notes = page.locator('#board-ink text').filter({ hasText: 'Questions' });
  await expect(notes).toBeInViewport();
  const noteBox = await notes.boundingBox();
  const end = await page
    .locator('#board-ink text')
    .filter({ hasText: 'Try again with feedback' })
    .boundingBox();
  expect(noteBox!.y).toBeGreaterThan(end!.y + end!.height);
  await page.keyboard.press('Control+z');
  await expect(notes).toHaveCount(0);
  await expect.poll(() => title.boundingBox()).toEqual(original);
  await page.keyboard.press('Control+Shift+z');
  await expect(notes).toBeInViewport();
});
