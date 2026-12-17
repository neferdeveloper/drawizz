import { test } from '@playwright/test';

test('visual verification', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await page.waitForSelector('.board-title-text', { timeout: 20000 });
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'screenshots/verify-main.png' });

  // Text tool: click text button, then click on stage
  const stage = page.locator('.stage');
  const box = await stage.boundingBox();
  await page.getByRole('button', { name: /Text \(T\)/ }).click();
  await page.mouse.click(box!.x + 300, box!.y + 200);
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'screenshots/verify-text.png' });
  const editor = page.locator('.inline-editor');
  console.log('text editor count:', await editor.count());

  // Open templates panel
  await page.keyboard.press('Escape');
  const tplBtn = page.getByRole('button', { name: /Templates/i }).first();
  if (await tplBtn.count()) {
    await tplBtn.click();
    await page.waitForTimeout(500);
    await page.screenshot({ path: 'screenshots/verify-templates.png' });
  }

  // Inspector font controls
  await page.keyboard.press('Escape');
  await page.mouse.click(box!.x + 340, box!.y + 270);
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'screenshots/verify-inspector.png' });
});
