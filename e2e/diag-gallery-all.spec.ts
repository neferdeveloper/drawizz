import { test } from '@playwright/test';

test('diag: every template card renders a non-empty thumbnail', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/');
  await page.waitForSelector('.board-title-text', { timeout: 20_000 });
  await page.getByRole('button', { name: /Templates/i }).first().click();
  await page.waitForTimeout(1800);

  const rows = await page.evaluate(() =>
    [...document.querySelectorAll('.template-card')].map((card) => {
      const img = card.querySelector('.template-thumb img') as HTMLImageElement | null;
      const thumb = card.querySelector('.template-thumb') as HTMLElement | null;
      if (!img || !thumb) return null;
      const ir = img.getBoundingClientRect();
      const tr = thumb.getBoundingClientRect();
      return {
        name: card.querySelector('.template-name')?.textContent ?? '?',
        desc: (card.querySelector('.template-desc')?.textContent ?? '').slice(0, 40),
        natural: `${img.naturalWidth}x${img.naturalHeight}`,
        truncated: card.querySelector('.template-name')?.textContent?.includes('templates.t.') ?? false,
        overflowX: Math.round(ir.width - tr.width),
        overflowY: Math.round(ir.height - tr.height),
      };
    }),
  );

  const valid = rows.filter(Boolean) as NonNullable<(typeof rows)[number]>[];
  const zero = valid.filter((r) => r.natural.startsWith('0x') || r.natural === '');
  const missingKey = valid.filter((r) => r.truncated);
  console.log('CARDS =', valid.length, 'ZERO_SIZE =', zero.length, 'RAW_KEYS =', missingKey.length);
  for (const r of valid) {
    console.log(`- ${r.name} :: ${r.natural} | ${r.desc} | dx=${r.overflowX} dy=${r.overflowY}`);
  }

  await page.screenshot({ path: 'tmp-diag/gallery-all.png', fullPage: false });

  // Scroll the dialog body to see the remaining cards.
  await page.evaluate(() => {
    const list = document.querySelector('.template-grid');
    list?.scrollIntoView({ block: 'end' });
    const dlg = document.querySelector('.dialog-body, .dialog');
    if (dlg) dlg.scrollTop = dlg.scrollHeight;
  });
  await page.waitForTimeout(600);
  await page.screenshot({ path: 'tmp-diag/gallery-all-bottom.png', fullPage: false });
});
