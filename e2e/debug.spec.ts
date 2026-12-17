import { expect, test } from '@playwright/test';

test('debug font size on shape label', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: /^Boards/ })).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: /^Boards/ }).click();
  await page.getByRole('button', { name: 'New board', exact: true }).click();
  const stage = page.locator('.stage');
  const box = await stage.boundingBox();
  const origin = { x: box!.x, y: box!.y };

  await page.getByRole('button', { name: 'Rectangle (R)' }).click();
  await page.mouse.move(origin.x + 400, origin.y + 200);
  await page.mouse.down();
  await page.mouse.move(origin.x + 640, origin.y + 360, { steps: 8 });
  await page.mouse.up();
  await page.getByRole('button', { name: 'Select (V)' }).click();
  await page.mouse.dblclick(origin.x + 520, origin.y + 280);
  await page.waitForTimeout(400);
  await page.locator('.inline-editor').fill('Box label');
  await page.locator('.inline-editor').press('Enter');
  await page.waitForTimeout(400);

  await page.mouse.click(origin.x + 520, origin.y + 250);
  await page.waitForTimeout(300);

  const fontInput = page.locator('input.number-input[aria-label="Font size"]');
  console.log('font input count =', await fontInput.count());
  console.log('initial =', await fontInput.inputValue().catch(() => 'n/a'));

  const svg = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('svg text')].map((t) => `${t.textContent}:${t.getAttribute('font-size')}`),
    );
  console.log('svg initial =', JSON.stringify(await svg()));

  // try typing 32 (this is where the clamp bug shows)
  await fontInput.click();
  await fontInput.press('Control+a');
  await page.keyboard.type('32', { delay: 150 });
  await page.keyboard.press('Enter');
  await page.waitForTimeout(400);
  console.log('after typing 32 -> input =', await fontInput.inputValue().catch(() => 'n/a'));
  console.log('after typing 32 -> svg =', JSON.stringify(await svg()));

  // preset
  await page.getByRole('button', { name: /^L 32$/ }).click();
  await page.waitForTimeout(300);
  console.log('after preset -> input =', await fontInput.inputValue().catch(() => 'n/a'));
  console.log('after preset -> svg =', JSON.stringify(await svg()));

  // resize box smaller and check text behaviour
  await page.mouse.move(origin.x + 640, origin.y + 360);
  await page.mouse.down();
  await page.mouse.move(origin.x + 470, origin.y + 265, { steps: 10 });
  await page.mouse.up();
  await page.waitForTimeout(400);
  console.log('after shrink -> svg =', JSON.stringify(await svg()));
});
