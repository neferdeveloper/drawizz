import { test, expect } from '@playwright/test';

test.use({ viewport: { width: 1440, height: 1000 } });

test('every pyramid band focuses its own level', async ({ page }) => {
  await page.goto('/');
  await page.waitForSelector('.board-title-text', { timeout: 20_000 });

  // Start from an empty board so nothing overlaps the pyramid we are about to insert.
  await page.keyboard.press('Control+A');
  await page.keyboard.press('Delete');
  await page.waitForTimeout(400);

  await page.getByRole('button', { name: /Templates/i }).first().click();
  await page.waitForTimeout(1200);
  await page
    .locator('.template-card')
    .filter({ has: page.locator('.template-name', { hasText: /^Pyramid$/ }) })
    .first()
    .click();
  await page.waitForTimeout(1200);

  // The selection frame wraps the whole element; a single band path would not.
  const frame = page.locator('.selection-frame').first();
  const box = await frame.boundingBox();
  expect(box).not.toBeNull();
  const cx = box!.x + box!.width / 2;

  const inputs = page.locator('.pyramid-row-input');
  const count = await inputs.count();
  expect(count).toBe(5);

  // Bands are deliberately not equal height, so walk the centre line and record which
  // level owns each y. The hit test has to agree with the drawn bands at every step, and
  // it must only ever move downwards.
  const visited: number[] = [];
  for (let step = 1; step <= 16; step += 1) {
    const y = box!.y + (box!.height * step) / 16;
    await page.mouse.dblclick(cx, Math.min(y, box!.y + box!.height - 3));
    await page.waitForTimeout(120);
    const focused = await page.evaluate(() => {
      const all = [...document.querySelectorAll<HTMLInputElement>('.pyramid-row-input')];
      return all.findIndex((input) => input === document.activeElement);
    });
    expect(focused, `y step ${step} should land on a level`).toBeGreaterThanOrEqual(0);
    visited.push(focused);
  }

  console.log('LEVEL SEQUENCE =', visited.join(','));  // Never jumps backwards or skips a level, and reaches the base.
  for (let i = 1; i < visited.length; i += 1) {
    expect(visited[i]! - visited[i - 1]!, `step ${i}`).toBeGreaterThanOrEqual(0);
    expect(visited[i]! - visited[i - 1]!, `step ${i}`).toBeLessThanOrEqual(1);
  }
  expect(new Set(visited).size).toBe(count);
});
