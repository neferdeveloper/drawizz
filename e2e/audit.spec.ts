import { expect, test } from '@playwright/test';

test('audit: text tool, shape label font size, frame shrink', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: /^Boards/ })).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: /^Boards/ }).click();
  await page.getByRole('button', { name: 'New board', exact: true }).click();
  await expect(page.locator('.board-title-text')).toHaveText('Untitled board');

  const stage = page.locator('.stage');
  const box = (await stage.boundingBox())!;
  const o = { x: box.x, y: box.y };

  // ---- 1) Normal text tool ----
  await page.getByRole('button', { name: 'Text (T)' }).click();
  await page.mouse.click(o.x + 300, o.y + 200);
  const editor = page.locator('.inline-editor');
  await expect(editor).toHaveCount(1);
  await expect(editor).toBeFocused();
  await editor.fill('Merhaba dünya');
  await editor.press('Escape');
  await page.waitForTimeout(300);
  const texts = await page.evaluate(() =>
    [...document.querySelectorAll('svg text')].map((t) => ({
      text: t.textContent,
      size: t.getAttribute('font-size'),
    })),
  );
  console.log('AUDIT text elements =', JSON.stringify(texts));
  expect(texts.some((t) => t.text?.includes('Merhaba'))).toBe(true);

  // ---- 2) Rectangle with label, then font size change ----
  await page.getByRole('button', { name: 'Rectangle (R)' }).click();
  await page.mouse.move(o.x + 500, o.y + 250);
  await page.mouse.down();
  await page.mouse.move(o.x + 720, o.y + 400, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(200);
  await page.getByRole('button', { name: 'Select (V)' }).click();
  await page.mouse.dblclick(o.x + 610, o.y + 325);
  await expect(editor).toHaveCount(1);
  await editor.fill('Kutu etiketi');
  await editor.press('Escape');
  await page.waitForTimeout(300);

  await page.getByRole('button', { name: 'Select (V)' }).click();
  await page.mouse.click(o.x + 610, o.y + 325);
  await page.waitForTimeout(300);

  const fontInput = page.locator('input.number-input[aria-label="Font size"]');
  await expect(fontInput).toHaveCount(1);
  console.log('AUDIT font input before =', await fontInput.inputValue());
  await fontInput.click();
  await fontInput.press('Control+a');
  await fontInput.type('32', { delay: 120 });
  await fontInput.press('Enter');
  await page.waitForTimeout(300);
  const afterType = await fontInput.inputValue();
  console.log('AUDIT font input after typing 32 =', afterType);
  expect(afterType).toBe('32');

  const labelSize = await page.evaluate(() =>
    [...document.querySelectorAll('svg text')].map((n) => ({
      text: n.textContent,
      size: n.getAttribute('font-size'),
    })),
  );
  console.log('AUDIT all svg text =', JSON.stringify(labelSize));

  // ---- 3) Shrink the frame: label must scale down, not overflow ----
  const before = await page.evaluate(() => {
    const t = [...document.querySelectorAll('svg text')].find((n) =>
      n.textContent?.includes('Kutu etiketi'),
    );
    return t?.getAttribute('font-size');
  });
  const handle = page.locator('.handle-se');
  await expect(handle).toHaveCount(1);
  const hb = await handle.boundingBox();
  console.log('AUDIT handle box =', JSON.stringify(hb));
  if (hb) {
    await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2);
    await page.mouse.down();
    await page.mouse.move(hb.x - 160, hb.y - 100, { steps: 10 });
    await page.mouse.up();
    await page.waitForTimeout(300);
  }
  const after = await page.evaluate(() => {
    const t = [...document.querySelectorAll('svg text')].find((n) =>
      n.textContent?.includes('Kutu'),
    );
    return t ? { size: t.getAttribute('font-size'), y: t.getAttribute('y'), x: t.getAttribute('x') } : null;
  });
  console.log('AUDIT label before shrink =', before, ' after shrink =', JSON.stringify(after));

  await page.screenshot({ path: 'screenshots/audit-final.png' });
});
