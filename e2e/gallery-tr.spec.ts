import { test, expect } from '@playwright/test';

test.use({ viewport: { width: 1440, height: 1000 }, locale: 'tr-TR' });

test('turkish template gallery: every card is translated and uniform', async ({ page }, testInfo) => {
  await page.goto('/');
  await page.waitForSelector('.board-title-text', { timeout: 20_000 });

  await page.getByRole('button', { name: /Şablonlar/ }).first().click();
  await expect(page.locator('.template-card')).toHaveCount(43);
  await page.evaluate(() => document.fonts.ready);

  const rows = await page.evaluate(() => {
    const cards = [...document.querySelectorAll('.template-card')];
    const heights = cards.map((c) => Math.round(c.getBoundingClientRect().height));
    const names = cards.map((c) => c.querySelector('.template-name')?.textContent ?? '');
    const descs = cards.map((c) => c.querySelector('.template-desc')?.textContent ?? '');
    return {
      count: cards.length,
      heights,
      untranslatedKeys: [...names, ...descs].filter((text) => /templates\.t\./.test(text)).length,
      emptyNames: names.filter((n) => !n.trim()).length,
      emptyDescs: descs.filter((d) => !d.trim()).length,
      uniqueHeights: [...new Set(heights)],
    };
  });

  console.log('CARDS =', rows.count);
  console.log('UNIQUE HEIGHTS =', JSON.stringify(rows.uniqueHeights));
  console.log('RAW KEYS =', rows.untranslatedKeys, 'EMPTY NAMES =', rows.emptyNames);
  await page.screenshot({ path: testInfo.outputPath('gallery-tr.png') });

  expect(rows.count).toBe(43);
  expect(rows.untranslatedKeys).toBe(0);
  expect(rows.emptyNames).toBe(0);
  expect(rows.emptyDescs).toBe(0);
  expect(rows.uniqueHeights.length).toBe(1);
});
