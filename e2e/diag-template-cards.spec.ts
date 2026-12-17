import { test } from '@playwright/test';

test.use({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2 });

test('diag: capture every template card at 2x', async ({ page }) => {
  await page.goto('/');
  await page.waitForSelector('.board-title-text', { timeout: 20_000 });
  const open = page.getByRole('button', { name: /Templates|Şablonlar/i });
  if ((await open.count()) > 0) await open.first().click();
  await page.waitForTimeout(1200);

  const cards = page.locator('.template-card');
  const count = await cards.count();
  console.log('CARDS =', count);
  for (let i = 0; i < count; i += 1) {
    const card = cards.nth(i);
    const name = (await card.locator('.template-name').textContent()) ?? `card-${i}`;
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    await card.locator('.template-thumb').screenshot({
      path: `tmp-diag/cards/${String(i).padStart(2, '0')}-${slug}.png`,
    });
  }
});
