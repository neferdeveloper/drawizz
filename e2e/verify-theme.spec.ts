import { test } from '@playwright/test';

test('theme + assets check', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await page.waitForSelector('.board-title-text', { timeout: 20_000 });
  await page.waitForTimeout(500);

  const theme = await page.evaluate(() => document.documentElement.dataset.theme);
  console.log('THEME =', theme);
  await page.screenshot({ path: 'screenshots/final-dark.png' });

  await page.getByRole('button', { name: /^Switch to (light|dark) theme$/ }).click();
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'screenshots/final-light.png' });
  console.log('THEME after =', await page.evaluate(() => document.documentElement.dataset.theme));

  // icon assets load
  const icons = await page.evaluate(async () => {
    const list = ['/icons/favicon-32.png', '/icons/favicon-192.png', '/manifest.webmanifest', '/favicon.svg', '/brand/icon-light.png'];
    const out: Record<string, number> = {};
    for (const url of list) {
      const r = await fetch(url);
      out[url] = r.status;
    }
    return out;
  });
  console.log('ASSET STATUS =', JSON.stringify(icons));
});
