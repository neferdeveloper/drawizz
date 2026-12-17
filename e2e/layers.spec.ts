import { test, expect, type Page } from '@playwright/test';

const tab = (page: Page, name: string) =>
  page.locator('.studio-tabs').getByRole('button', { name, exact: true });
const rows = (page: Page) => page.locator('.layer-row');

test('the layer list slides into place, keeps its search, and respects motion preferences', async ({
  page,
}) => {
  await page.goto('/');
  const design = page.locator('.panel-design');
  await expect(design).toBeVisible();
  const timing = await tab(page, 'Layers').evaluate(async (button) => {
    const panel = document.querySelector('.panel-design') as HTMLElement;
    const expanded = panel.offsetHeight;
    (button as HTMLButtonElement).click();
    await new Promise(requestAnimationFrame);
    const transition = panel
      .getAnimations()
      .find((a) => a instanceof CSSTransition && a.transitionProperty === 'grid-template-rows');
    if (!transition) return null;
    transition.pause();
    transition.currentTime = 100;
    const between = panel.offsetHeight;
    transition.finish();
    return { between, expanded };
  });
  expect(timing?.between).toBeGreaterThan(0);
  expect(timing!.between).toBeLessThan(timing!.expanded);
  await expect(design).toBeHidden();
  const query = page.getByPlaceholder('Find a layer');
  await query.fill('missing');
  await tab(page, 'Settings').click();
  await page.getByRole('switch', { name: 'Reduce motion' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduced');
  await tab(page, 'Layers').click();
  await expect(query).toHaveValue('missing');
  await expect(rows(page)).toHaveCount(0);
  await tab(page, 'Design').click();
  await tab(page, 'Layers').click();
  await expect(design).toBeHidden();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduced');
  await tab(page, 'Layers').click();
  await expect(design).toBeHidden();
  expect(
    await design.evaluate((node) => parseFloat(getComputedStyle(node).transitionDuration)),
  ).toBeLessThan(0.01);
});

test('rename, hide, persist, reveal, lock and undo without changing the actual text', async ({
  page,
}) => {
  await page.goto('/');
  await tab(page, 'Layers').click();
  const first = rows(page).first();
  const title = first.locator('.layer-main');
  const original = await title.innerText();
  await title.dblclick();
  const rename = page.getByRole('textbox', { name: 'Layer name' });
  await rename.fill('My layer');
  await rename.press('Enter');
  await expect(title).toHaveText('My layer');
  await expect(page.locator('#board-ink')).toContainText(original);
  await first.getByRole('button', { name: 'Hide My layer' }).click();
  await expect(page.locator('#board-ink')).not.toContainText(original);
  await page.getByLabel('Filter by visibility').selectOption('hidden');
  await expect(rows(page)).toHaveCount(1);
  await expect(page.locator('.save-chip')).toContainText('Saved');
  await page.reload();
  await tab(page, 'Layers').click();
  await first.getByRole('button', { name: 'Show My layer' }).click();
  await expect(page.locator('#board-ink')).toContainText(original);
  await title.click();
  await expect(page.locator('.selection-tools')).toBeVisible();
  await first.getByRole('button', { name: 'Lock My layer', exact: true }).click();
  await page.keyboard.press('Delete');
  await expect(title).toHaveText('My layer');
  await page.keyboard.press('Control+z');
  await expect(first.locator('.layer-lock')).toHaveAttribute('aria-pressed', 'false');
});

test('drag, keyboard reordering and undo agree on topmost-first order', async ({ page }) => {
  await page.goto('/');
  await tab(page, 'Layers').click();
  await expect(page.locator('.panel-design')).toBeHidden();
  const list = rows(page);
  const names = await list.locator('.layer-name').allInnerTexts();
  const handle = list.first().locator('.layer-grip');
  const target = (await list.nth(2).boundingBox())!;
  await handle.hover();
  await page.mouse.down();
  await page.mouse.move(target.x + 40, target.y + target.height - 5, { steps: 9 });
  await expect(list.nth(2)).toHaveAttribute('data-drop', 'below');
  await page.mouse.up();
  await expect(list.nth(2).locator('.layer-name')).toHaveText(names[0]!);
  await list.nth(2).locator('.layer-grip').press('ArrowUp');
  await expect(list.nth(1).locator('.layer-name')).toHaveText(names[0]!);
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+z');
  await expect(list.locator('.layer-name')).toHaveText(names);
});

test.describe('touch', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });
  test('locating a layer uncovers the canvas on a phone', async ({ page }) => {
    await page.goto('/');
    const panel = page.locator('.inspector-space');
    await expect(panel).toBeAttached();
    if ((await panel.getAttribute('data-open')) === 'false')
      await page.getByRole('button', { name: 'Show inspector' }).tap();
    await tab(page, 'Layers').tap();
    const item = rows(page).first();
    await item.locator('.layer-main').tap();
    await item.getByRole('button', { name: /^Zoom to / }).tap();
    await expect(panel).toHaveAttribute('data-open', 'false');
    await expect(page.locator('.inspector')).toBeHidden();
    await expect(page.locator('.zoom-value')).toHaveText(/%/);
  });
});
