import { test, expect, type Page } from '@playwright/test';

async function openGallery(page: Page) {
  await page.goto('/');
  await page.locator('.studio-templates').click();
  await expect(page.locator('.template-card')).toHaveCount(43);
}

test('switching tabs animates without moving the dialog or losing the final selection', async ({
  page,
}) => {
  await openGallery(page);
  const list = page.locator('.template-results');
  const tabs = page.getByRole('tab');
  await expect(page.locator('.dialog')).toBeVisible();
  const firstHeight = await page.locator('.dialog').evaluate((el) => el.clientHeight);
  await list.evaluate((node) => (node.scrollTop = 900));
  await tabs.nth(1).click();
  await expect(page.locator('.template-card')).toHaveCount(9);
  expect(await list.evaluate((node) => node.scrollTop)).toBe(0);
  expect(
    await page
      .locator('.template-page')
      .evaluate((el) => parseFloat(getComputedStyle(el).animationDuration)),
  ).toBeGreaterThan(0.2);
  await tabs.nth(1).press('ArrowRight');
  await tabs.nth(2).press('End');
  await expect(tabs.last()).toBeFocused();
  await expect(page.locator('.template-card')).toHaveCount(3);
  await expect(list).toHaveAttribute('aria-busy', 'false');
  expect(await page.locator('.dialog').evaluate((el) => el.clientHeight)).toBe(firstHeight);
  await page.getByRole('dialog').getByRole('searchbox').fill('integral');
  await expect(page.locator('.template-empty')).toBeVisible();
  await tabs.nth(5).click();
  await expect(page.getByRole('dialog').getByRole('searchbox')).toHaveValue('integral');
  await expect(page.locator('.template-card')).toHaveCount(1);
});

test('preview restores scroll and focus without adding anything until Insert', async ({ page }) => {
  await openGallery(page);
  const list = page.locator('.template-results');
  const before = await page.locator('#board-ink').innerHTML();
  const expand = page.getByRole('button', { name: 'Preview Venn diagram' });
  await expand.scrollIntoViewIfNeeded();
  await expand.click();
  await expect(page.locator('.preview-footer h3')).toHaveText('Venn diagram');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.preview-footer h3')).toHaveText('Fishbone');
  await page.keyboard.press('Escape');
  await expect(expand).toBeFocused();
  expect(await list.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  expect(await page.locator('#board-ink').innerHTML()).toEqual(before);
  await expand.click();
  await page.locator('.preview-footer').getByRole('button', { name: 'Insert' }).click();
  await expect(page.locator('#board-ink')).toContainText('A ∩ B ∩ C');
  await page.keyboard.press('Control+z');
  await expect(page.locator('#board-ink')).not.toContainText('A ∩ B ∩ C');
});

test.describe('small touch screens', () => {
  test.use({
    hasTouch: true,
    viewport: { width: 360, height: 740 },
    locale: 'tr-TR',
    reducedMotion: 'reduce',
  });
  test('all categories fit and large diagrams zoom without widening the dialog', async ({
    page,
  }) => {
    await openGallery(page);
    const tabs = page.getByRole('tab');
    for (const tab of await tabs.all()) await expect(tab).toBeInViewport({ ratio: 1 });
    await tabs.last().tap();
    await expect(page.locator('.template-card')).toHaveCount(3);
    expect(
      await page
        .locator('.template-page')
        .evaluate((el) => parseFloat(getComputedStyle(el).animationDuration)),
    ).toBeLessThan(0.01);
    await page.locator('.template-expand').nth(1).tap();
    await page.locator('.preview-zoom button').last().tap();
    await expect(page.locator('.preview-ratio')).toHaveText('150%');
    await expect
      .poll(() => page.locator('.preview-scroll').evaluate((el) => el.scrollWidth > el.clientWidth))
      .toBe(true);
    await expect(page.locator('.dialog')).toBeInViewport({ ratio: 1 });
    await page.locator('.preview-ratio').tap();
    await expect(page.locator('.preview-ratio')).toHaveText('100%');
  });
});
