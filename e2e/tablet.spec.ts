import { expect, test, type Page } from '@playwright/test';

/**
 * A tablet with a pen: the pen draws and picks, fingers pan and tap. Pen and touch input
 * come from the DevTools protocol, which only Chromium offers.
 */
test.use({
  viewport: { width: 1280, height: 800 },
  hasTouch: true,
  isMobile: true,
  colorScheme: 'dark',
});
test.skip(({ browserName }) => browserName !== 'chromium');

type At = [x: number, y: number];

async function hands(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  const pen = (type: 'mousePressed' | 'mouseMoved' | 'mouseReleased', [x, y]: At) =>
    cdp.send('Input.dispatchMouseEvent', {
      type,
      x,
      y,
      button: type === 'mouseMoved' ? 'none' : 'left',
      buttons: type === 'mouseReleased' ? 0 : 1,
      clickCount: type === 'mouseMoved' ? 0 : 1,
      pointerType: 'pen',
    });
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', at?: At, radius = 12) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: at ? [{ x: at[0], y: at[1], radiusX: radius, radiusY: radius }] : [],
    });
  return {
    async draw(points: At[]) {
      await pen('mousePressed', points[0]!);
      for (const point of points.slice(1)) await pen('mouseMoved', point);
      await pen('mouseReleased', points.at(-1)!);
    },
    async penTap(at: At) {
      await pen('mousePressed', at);
      await pen('mouseReleased', at);
    },
    async tap(at: At, { hold = 30, radius = 12 } = {}) {
      await touch('touchStart', at, radius);
      await page.waitForTimeout(hold);
      await touch('touchEnd');
    },
    async slide(points: At[]) {
      await touch('touchStart', points[0]);
      for (const point of points.slice(1)) await touch('touchMove', point);
      await touch('touchEnd');
    },
  };
}

const tool = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const picked = (page: Page) => page.locator('.selection-kind');
const row = (page: Page, index: number) => page.locator('.layer-main').nth(index);

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /^Boards/ }).click();
  await page.getByRole('button', { name: 'New board', exact: true }).click();
  await expect(page.locator('.board-title-text')).toHaveText('Untitled board');
});

test('after drawing with the pen, a finger tap selects without a trip to the toolbar', async ({
  page,
}) => {
  const hand = await hands(page);
  const pen = tool(page, 'Freehand (P)');
  const select = tool(page, 'Select (V)');
  await pen.click();
  await hand.draw([
    [300, 250],
    [340, 300],
    [420, 280],
    [500, 340],
  ]);
  // The hand that leaves the glass together with the pen, or lies on it, is not a tap.
  await hand.tap([700, 550]);
  await page.waitForTimeout(950);
  await hand.tap([700, 550], { radius: 60 });
  await hand.slide([
    [700, 550],
    [740, 570],
    [780, 590],
  ]);
  await expect(pen).toHaveAttribute('aria-pressed', 'true');

  await hand.tap([700, 600]);
  await expect(select).toHaveAttribute('aria-pressed', 'true');
  await expect(picked(page)).toHaveCount(0);
  const line = (await page.locator('#board-ink path').boundingBox())!;
  await hand.tap([line.x + 2, line.y + 3]);
  await expect(picked(page)).toBeVisible();
  await hand.tap([700, 650]);
  await expect(picked(page)).toHaveCount(0);

  // An impatient double tap puts the pen away just the same and opens nothing.
  await pen.click();
  await page.waitForTimeout(300);
  await hand.tap([700, 600]);
  await hand.tap([700, 600]);
  await expect(select).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('textarea')).toHaveCount(0);

  // Whoever prefers the old way can switch it off.
  await page.locator('.studio-tabs').getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('switch', { name: 'A finger tap selects' }).click();
  await pen.click();
  await hand.tap([700, 600]);
  await expect(pen).toHaveAttribute('aria-pressed', 'true');
});

test('a box around two of four close lines selects two', async ({ page }) => {
  const hand = await hands(page);
  await tool(page, 'Freehand (P)').click();
  for (let line = 0; line < 4; line += 1) {
    const x = 300 + line * 16;
    await hand.draw(
      Array.from({ length: 14 }, (_, i): At => [x + i * 14, 220 + i * 14 + Math.sin(i) * 1.5]),
    );
  }
  await expect(page.locator('#board-ink > *')).toHaveCount(4);
  await tool(page, 'Select (V)').click();
  await hand.draw([
    [288, 208],
    [400, 320],
    [506, 414],
  ]);
  await expect(picked(page)).toHaveText('2 selected');
  // Tapping one of them singles it out.
  await hand.penTap([340, 260]);
  await expect(picked(page)).not.toHaveText('2 selected');
});

test('several layers can be picked by touch, in the list and on the board', async ({ page }) => {
  const hand = await hands(page);
  for (const [x, key] of [
    [260, 'r'],
    [460, 'o'],
    [660, 'd'],
  ] as const) {
    await page.keyboard.press(key);
    await hand.draw([
      [x, 240],
      [x + 60, 300],
      [x + 140, 340],
    ]);
  }
  await page.keyboard.press('v');
  await page.locator('.studio-tabs').getByRole('button', { name: 'Layers' }).click();
  const count = page.locator('.layer-batch b');
  const several = page.locator('.layer-multi');

  await several.tap();
  await row(page, 0).tap();
  await row(page, 2).tap();
  await expect(count).toHaveText('2 selected');
  await expect(picked(page)).toHaveText('2 selected');
  await row(page, 0).tap();
  await expect(count).toHaveText('1 selected');
  await several.tap();

  // Holding a layer starts it as well, and the release does not undo the first pick.
  await page.waitForTimeout(300);
  await hand.tap([700, 620]);
  await expect(picked(page)).toHaveCount(0);
  const box = (await row(page, 1).boundingBox())!;
  await hand.tap([box.x + 40, box.y + box.height / 2], { hold: 600 });
  await expect(count).toHaveText('1 selected');
  await row(page, 2).tap();
  await expect(count).toHaveText('2 selected');
  await page.locator('.layer-batch').getByRole('button', { name: 'Group' }).tap();
  await expect(count).toHaveCount(0);
  await page.keyboard.press('Control+z');
  await hand.tap([700, 620]);

  await hand.penTap([330, 290]);
  await page.locator('.selection-tools').getByRole('button', { name: 'Select several' }).tap();
  await hand.penTap([530, 290]);
  await hand.penTap([730, 290]);
  await expect(picked(page)).toHaveText('Everything · 3');
  await hand.penTap([530, 290]);
  await expect(picked(page)).toHaveText('2 selected');
  await hand.penTap([900, 620]);
  await expect(picked(page)).toHaveCount(0);
  await hand.penTap([330, 290]);
  await hand.penTap([530, 290]);
  await expect(picked(page)).not.toContainText('selected');
});

test('a colour mixed for the pen is on offer everywhere else', async ({ page }) => {
  const hand = await hands(page);
  const panel = page.locator('.cp-panel');
  await page.locator('.studio-mix').tap();
  await expect(panel).toBeInViewport({ ratio: 1 });
  const hue = (await panel.getByRole('slider', { name: 'Hue' }).boundingBox())!;
  const shade = (await panel.getByRole('slider', { name: 'Shade' }).boundingBox())!;
  // Fingers need room: nothing to drag or tap here is thinner than a fingertip.
  expect(hue.height).toBeGreaterThanOrEqual(30);
  await hand.slide([
    [hue.x + 40, hue.y + 14],
    [hue.x + 60, hue.y + 14],
    [hue.x + 90, hue.y + 14],
  ]);
  await hand.slide([
    [shade.x + 60, shade.y + 40],
    [shade.x + 150, shade.y + 50],
    [shade.x + 230, shade.y + 40],
  ]);
  const mixed = await panel.getByRole('textbox', { name: 'Hex value' }).inputValue();
  await hand.tap([450, 650]);
  await expect(panel).toHaveCount(0);
  await expect(page.locator('.studio-recent .cp-swatch')).toHaveAttribute('aria-label', mixed);

  await page.keyboard.press('r');
  await hand.draw([
    [300, 260],
    [380, 320],
    [520, 420],
  ]);
  await page.keyboard.press('v');
  await hand.penTap([400, 340]);
  await page.getByRole('button', { name: 'Fill', exact: true }).tap();
  await panel.getByRole('button', { name: mixed }).tap();
  await expect(page.locator('#board-ink path')).toHaveAttribute('fill', mixed);
  // The colour in the toolbar follows the selection and works without the side panel.
  await page.getByRole('button', { name: 'Colour of the selection' }).tap();
  await expect(panel).toBeInViewport({ ratio: 1 });
  await panel.getByRole('button', { name: '#ff6b6b' }).tap();
  await expect(page.locator('#board-ink path')).toHaveAttribute('stroke', '#ff6b6b');
});

test('the board turns white for documents while the interface stays dark', async ({ page }) => {
  const hand = await hands(page);
  await page.keyboard.press('r');
  await hand.draw([
    [300, 260],
    [380, 320],
    [520, 420],
  ]);
  const ink = page.locator('#board-ink path');
  const colour = (selector: string) =>
    page.locator(selector).evaluate((node) => getComputedStyle(node).backgroundColor);
  await expect(ink).toHaveAttribute('stroke', '#e9ebef');
  const chrome = await colour('.topbar');

  await page.locator('.zoom-pill').getByRole('button', { name: 'White board' }).tap();
  expect(await colour('.stage')).toBe('rgb(255, 255, 255)');
  expect(await colour('.topbar')).toBe(chrome);
  await expect(ink).toHaveAttribute('stroke', '#1b1a17');

  await expect(page.locator('.save-chip')).toContainText('Saved');
  await page.reload();
  await expect(ink).toHaveAttribute('stroke', '#1b1a17');
  await page.locator('.zoom-pill').getByRole('button', { name: 'White board' }).tap();
  await expect(ink).toHaveAttribute('stroke', '#e9ebef');
});
