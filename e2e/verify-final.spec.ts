import { expect, test } from '@playwright/test';

test('final: templates, fonts, text tool', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(page.locator('.board-title-text')).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(600);

  const stage = page.locator('.stage');
  const box = (await stage.boundingBox())!;
  const o = { x: box.x, y: box.y };

  // Text tool once more, then type through the keyboard (real user path).
  await page.getByRole('button', { name: 'Text (T)' }).click();
  await page.mouse.click(o.x + 320, o.y + 210);
  const editor = page.locator('.inline-editor');
  await expect(editor).toBeFocused();
  await page.keyboard.type('Yazarak yazıldı');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  const typed = await page.evaluate(() =>
    [...document.querySelectorAll('svg text')].map((t) => ({
      t: t.textContent,
      s: t.getAttribute('font-size'),
    })),
  );
  console.log('TYPED =', JSON.stringify(typed));
  expect(typed.some((n) => n.t?.includes('Yazarak'))).toBe(true);

  // Templates dialog screenshot
  const tplBtn = page.getByRole('button', { name: /Templates/i }).first();
  await tplBtn.click();
  await page.waitForTimeout(700);
  await page.screenshot({ path: 'screenshots/final-templates.png' });
  const cards = await page.locator('[class*="template"]').count();
  console.log('TEMPLATE nodes =', cards);
  await page.keyboard.press('Escape');

  // Inspector font controls on the text element
  await page.getByRole('button', { name: 'Select (V)' }).click();
  await page.mouse.click(o.x + 330, o.y + 220);
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'screenshots/final-inspector-text.png' });
  const typefaces = await page.getByRole('button', { name: /^(Sans|Serif|Hand|Mono)$/ }).count();
  console.log('TYPEFACE buttons =', typefaces);
  expect(typefaces).toBe(4);
});
