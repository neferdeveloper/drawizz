import { test } from '@playwright/test';

test('diag: card height consistency', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/');
  await page.waitForSelector('.board-title-text', { timeout: 20_000 });
  await page.getByRole('button', { name: /Templates/i }).first().click();
  await page.waitForTimeout(1500);

  const rows = await page.evaluate(() =>
    [...document.querySelectorAll('.template-card')].map((card) => {
      const r = card.getBoundingClientRect();
      const name = card.querySelector('.template-name') as HTMLElement | null;
      const desc = card.querySelector('.template-desc') as HTMLElement | null;
      const cta = card.querySelector('.template-cta') as HTMLElement | null;
      return {
        n: name?.textContent ?? '?',
        h: Math.round(r.height),
        w: Math.round(r.width),
        nameH: Math.round(name?.getBoundingClientRect().height ?? 0),
        descH: Math.round(desc?.getBoundingClientRect().height ?? 0),
        ctaH: Math.round(cta?.getBoundingClientRect().height ?? 0),
      };
    }),
  );
  const hs = [...new Set(rows.map((r) => r.h))].sort((a, b) => a - b);
  console.log('DISTINCT HEIGHTS =', hs.join(', '));
  console.log('DISTINCT NAME H =', [...new Set(rows.map((r) => r.nameH))].join(', '));
  console.log('DISTINCT DESC H =', [...new Set(rows.map((r) => r.descH))].join(', '));
  console.log('DISTINCT CTA  H =', [...new Set(rows.map((r) => r.ctaH))].join(', '));
  for (const r of rows) console.log(`${r.h} | ${r.w} | name=${r.nameH} desc=${r.descH} cta=${r.ctaH} | ${r.n}`);
});
