import { test, expect } from '@playwright/test';

test('brand logo renders as an opaque tile in both themes', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await page.waitForSelector('.board-title-text', { timeout: 20_000 });
  await page.waitForTimeout(400);

  // The stored preference can be either theme; normalise to dark first.
  const toggle = page.getByRole('button', { name: /^Switch to (light|dark) theme$/ });
  for (let i = 0; i < 2; i += 1) {
    const theme = await page.evaluate(() => document.documentElement.dataset.theme);
    if (theme === 'dark') break;
    await toggle.click();
    await page.waitForTimeout(300);
  }
  expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe('dark');

  const probe = async () =>
    page.locator('.brand-logo').evaluate(async (img: HTMLImageElement) => {
      await img.decode();
      const cs = getComputedStyle(img);
      const box = img.getBoundingClientRect();
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(img, 0, 0);
      const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
      let minAlpha = 255;
      let sumLuma = 0;
      for (let i = 0; i < data.length; i += 4) {
        const alpha = data[i + 3] ?? 255;
        if (alpha < minAlpha) minAlpha = alpha;
        sumLuma += ((data[i] ?? 0) + (data[i + 1] ?? 0) + (data[i + 2] ?? 0)) / 3;
      }
      return {
        theme: document.documentElement.dataset.theme,
        src: img.getAttribute('src'),
        natural: `${img.naturalWidth}x${img.naturalHeight}`,
        rendered: `${Math.round(box.width)}x${Math.round(box.height)}`,
        radius: cs.borderRadius,
        minAlpha,
        avgLuma: Math.round(sumLuma / (data.length / 4)),
      };
    });

  const dark = await probe();
  expect(dark.minAlpha).toBe(255);
  expect(dark.natural).toBe('256x256');
  expect(dark.rendered).toBe('26x26');
  expect(dark.src).toContain('icon-light');
  await page.screenshot({ path: 'screenshots/brand-dark.png', clip: { x: 0, y: 0, width: 220, height: 56 } });

  await toggle.click();
  await page.waitForTimeout(400);
  const light = await probe();
  expect(light.minAlpha).toBe(255);
  expect(light.src).toContain('icon-dark');
  expect(light.theme).toBe('light');
  await page.screenshot({ path: 'screenshots/brand-light.png', clip: { x: 0, y: 0, width: 220, height: 56 } });

  // The two variants must actually differ, otherwise the theme swap does nothing.
  expect(Math.abs(light.avgLuma - dark.avgLuma)).toBeGreaterThan(60);
});

test('wordmarks load as transparent tiling assets for both chromes', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');

  const probe = async (url: string) =>
    page.evaluate(async (src) => {
      const res = await fetch(src);
      const blob = await res.blob();
      const bitmap = await createImageBitmap(blob);
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(bitmap, 0, 0);
      const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
      let maxAlpha = 0;
      let transparent = 0;
      let inkR = 0;
      let inkG = 0;
      let inkB = 0;
      let ink = 0;
      for (let i = 0; i < data.length; i += 4) {
        const alpha = data[i + 3] ?? 0;
        if (alpha > maxAlpha) maxAlpha = alpha;
        if (alpha < 16) transparent += 1;
        if (alpha > 200) {
          ink += 1;
          inkR += data[i] ?? 0;
          inkG += data[i + 1] ?? 0;
          inkB += data[i + 2] ?? 0;
        }
      }
      return {
        status: res.status,
        width: bitmap.width,
        height: bitmap.height,
        maxAlpha,
        transparentRatio: transparent / (data.length / 4),
        inkLuma: ink ? ((inkR + inkG + inkB) / 3 / ink) : 0,
      };
    }, url);

  const light = await probe('/brand/wordmark-light.png');
  expect(light.status).toBe(200);
  expect(light.maxAlpha).toBe(255);
  expect(light.transparentRatio).toBeGreaterThan(0.3);
  expect(light.width).toBeGreaterThan(light.height * 3);
  expect(light.inkLuma).toBeGreaterThan(200);

  const dark = await probe('/brand/wordmark-dark.png');
  expect(dark.status).toBe(200);
  expect(dark.maxAlpha).toBe(255);
  expect(dark.inkLuma).toBeLessThan(60);

  // Same geometry from one source, so the two chrome variants swap cleanly.
  expect(dark.width).toBe(light.width);
  expect(dark.height).toBe(light.height);

  await page.screenshot({ path: 'screenshots/wordmark-assets.png' });
});
