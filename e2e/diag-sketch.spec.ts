import { test } from '@playwright/test';

test('diag: sketch on a fresh rectangle', async ({ page }) => {
  await page.goto('/');
  await page.waitForSelector('.board-title-text', { timeout: 20_000 });

  // Start from an empty board so only our rectangle exists.
  await page.getByRole('button', { name: /^Boards/ }).click();
  await page.getByRole('button', { name: 'New board', exact: true }).click();
  await page.waitForTimeout(600);

  const stage = page.locator('.stage');
  const box = await stage.boundingBox();
  const o = { x: box!.x, y: box!.y };

  await page.getByRole('button', { name: 'Rectangle (R)' }).click();
  await page.mouse.move(o.x + 300, o.y + 240);
  await page.mouse.down();
  await page.mouse.move(o.x + 620, o.y + 430, { steps: 10 });
  await page.mouse.up();
  await page.waitForTimeout(300);

  await page.getByRole('button', { name: 'Select (V)' }).click();
  await page.mouse.click(o.x + 460, o.y + 335);
  await page.waitForTimeout(400);

  const readShapePaths = async (label: string) => {
    const r = await page.evaluate(() => {
      const svg = document.querySelector('.stage svg');
      if (!svg) return { error: 'no svg' };
      // The shape layer paths are the ones with a fill or a stroke but no icon size.
      const paths = [...svg.querySelectorAll('path')]
        .filter((p) => {
          const d = p.getAttribute('d') ?? '';
          return d.length > 40 && !d.includes('a1 1 0 0 0');
        })
        .map((p) => ({
          d: (p.getAttribute('d') ?? '').slice(0, 90),
          fill: p.getAttribute('fill'),
          stroke: p.getAttribute('stroke'),
          len: (p.getAttribute('d') ?? '').length,
        }));
      return { count: paths.length, paths: paths.slice(0, 4) };
    });
    console.log(`--- ${label} --- count=${r.count}`);
    console.log(JSON.stringify(r.paths, null, 1));
    return r;
  };

  await readShapePaths('CLEAN');

  const sketchBtn = page.getByRole('button', { name: /^Sketch$|^Eskiz$/ });
  await sketchBtn.click();
  await page.waitForTimeout(500);

  const pressed = await page.evaluate(() => {
    const btns = [...document.querySelectorAll('.seg-btn')].filter((b) =>
      /Sketch|Eskiz/.test(b.textContent ?? ''),
    );
    return btns.map((b) => b.getAttribute('aria-pressed'));
  });
  console.log('SKETCH aria-pressed =', JSON.stringify(pressed));

  await readShapePaths('SKETCH');

  const stageEl = await stage.boundingBox();
  await page.screenshot({
    path: 'tmp-diag/sketch-fresh.png',
    clip: { x: stageEl!.x + 250, y: stageEl!.y + 190, width: 440, height: 300 },
  });
});
