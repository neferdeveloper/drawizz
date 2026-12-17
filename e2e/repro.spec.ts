import { expect, test } from '@playwright/test';

test('repro: text tool + shape label font size', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: /^Boards/ })).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: /^Boards/ }).click();
  await page.getByRole('button', { name: 'New board', exact: true }).click();
  await expect(page.locator('.board-title-text')).toHaveText('Untitled board');

  const stage = page.locator('.stage');
  const box = await stage.boundingBox();
  const origin = { x: box!.x, y: box!.y };

  // ---- 1) Text tool ----
  await page.getByRole('button', { name: 'Text (T)' }).click();
  await page.mouse.click(origin.x + 300, origin.y + 200);
  await page.waitForTimeout(400);
  const editorCount = await page.locator('.inline-editor').count();
  console.log('TEXT: inline editor count after click =', editorCount);
  console.log('TEXT: focused element =', await page.evaluate(() => document.activeElement?.className));
  if (editorCount > 0) {
    await page.locator('.inline-editor').fill('Hello world');
    await page.locator('.inline-editor').press('Escape');
    await page.waitForTimeout(200);
  }
  console.log('TEXT layers text =', await page.locator('.layers-list').innerText());

  // ---- 2) Rectangle with label ----
  await page.getByRole('button', { name: 'Rectangle (R)' }).click();
  await page.mouse.move(origin.x + 500, origin.y + 250);
  await page.mouse.down();
  await page.mouse.move(origin.x + 700, origin.y + 380, { steps: 8 });
  await page.mouse.up();
  await page.mouse.dblclick(origin.x + 600, origin.y + 300);
  await page.waitForTimeout(400);
  if ((await page.locator('.inline-editor').count()) > 0) {
    await page.locator('.inline-editor').fill('Box label');
    await page.locator('.inline-editor').press('Enter');
    await page.waitForTimeout(300);
  }
  await page.getByRole('button', { name: 'Select (V)' }).click();
  await page.mouse.click(origin.x + 600, origin.y + 300);
  await page.waitForTimeout(300);

  const fontInput = page.locator('input.number-input[aria-label="Font size"]');
  console.log('FONT: input visible =', await fontInput.count());

  // preset click
  const before = await page.evaluate(() => {
    const w = window as unknown as { __store?: unknown };
    return w.__store ? 'has-store' : 'no-store';
  });
  console.log('STORE:', before);

  if ((await fontInput.count()) > 0) {
    await fontInput.click();
    await fontInput.press('Control+a');
    await fontInput.type('32', { delay: 120 });
    await page.waitForTimeout(300);
    console.log('FONT: input value after typing 32 =', await fontInput.inputValue());
  }

  const preset = page.getByRole('button', { name: /Large 32/ });
  if ((await preset.count()) > 0) {
    await preset.click();
    await page.waitForTimeout(300);
    console.log('FONT: input value after Large preset =', await fontInput.inputValue());
  }

  // read actual rendered label font size from SVG
  const svgFont = await page.evaluate(() => {
    const texts = [...document.querySelectorAll('svg text')];
    return texts.map((t) => ({ text: t.textContent, size: t.getAttribute('font-size') }));
  });
  console.log('SVG TEXT:', JSON.stringify(svgFont));
});
