import { test } from '@playwright/test';

test('diag: template thumbnail fit', async ({ page }) => {
  await page.goto('/');
  await page.waitForSelector('.board-title-text', { timeout: 20_000 });
  const open = page.getByRole('button', { name: /Templates|Şablonlar/i });
  if ((await open.count()) > 0) await open.first().click();
  await page.waitForTimeout(1500);

  const rows = await page.evaluate(() =>
    [...document.querySelectorAll('.template-card')].map((card) => {
      const img = card.querySelector('.template-thumb img') as HTMLImageElement | null;
      const thumb = card.querySelector('.template-thumb') as HTMLElement | null;
      if (!img || !thumb) return null;
      const ir = img.getBoundingClientRect();
      const tr = thumb.getBoundingClientRect();
      return {
        name: card.querySelector('.template-name')?.textContent ?? '?',
        natural: `${img.naturalWidth}x${img.naturalHeight}`,
        rendered: `${Math.round(ir.width)}x${Math.round(ir.height)}`,
        thumb: `${Math.round(tr.width)}x${Math.round(tr.height)}`,
        clipped: ir.height > tr.height + 1 || ir.width > tr.width + 1,
        complete: img.complete,
      };
    }),
  );

  const bad = rows.filter((r) => r && r.clipped);
  console.log('TOTAL =', rows.filter(Boolean).length, 'CLIPPED =', bad.length);
  for (const r of rows) {
    if (r) console.log(`${r.name}: natural=${r.natural} rendered=${r.rendered} thumb=${r.thumb} clipped=${r.clipped}`);
  }

  await page.screenshot({ path: 'tmp-diag/templates-fixed.png' });
});
