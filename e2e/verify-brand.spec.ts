import { test, expect } from '@playwright/test';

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
