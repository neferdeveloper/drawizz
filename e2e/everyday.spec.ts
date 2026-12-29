import { expect, test, type Page } from '@playwright/test';

/** Everyday use with a mouse, including the slips people make. */
async function board(page: Page) {
  await page.goto('/');
  await page.locator('.boards-btn').click();
  await page.locator('.boards-new').click();
  await expect(page.locator('.board-title-text')).toHaveText('Untitled board');
}
const drag = async (page: Page, from: [number, number], to: [number, number]) => {
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move(...to, { steps: 8 });
  await page.mouse.up();
};
const ink = (page: Page) => page.locator('#board-ink > *');
const select = (page: Page) => page.getByRole('button', { name: 'Select (V)', exact: true });
const font = (page: Page, name: string) =>
  page.getByRole('group', { name: 'Typeface', exact: true }).getByRole('button', { name });
const handle = async (page: Page, name: string): Promise<[number, number]> => {
  const box = (await page.locator('.handle-' + name).boundingBox())!;
  return [box.x + box.width / 2, box.y + box.height / 2];
};

test('double clicks never leave an arrow behind', async ({ page }) => {
  await board(page);
  await page.keyboard.press('r');
  await drag(page, [500, 300], [700, 420]);
  await expect(select(page)).toHaveAttribute('aria-pressed', 'true');
  await page.mouse.click(900, 640);
  // On every side, next to the edge, with the hand slipping in between.
  for (const [x, y] of [
    [712, 360],
    [488, 360],
    [600, 288],
    [600, 432],
  ] as const) {
    await page.mouse.move(x - 5, y - 3);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 4, y + 2);
    await page.mouse.up();
    await page.mouse.down({ clickCount: 2 });
    await page.mouse.move(x + 24, y + 9, { steps: 3 });
    await page.mouse.up({ clickCount: 2 });
    await page.keyboard.press('Escape');
    await page.mouse.click(900, 640);
    await expect(ink(page)).toHaveCount(1);
  }
  // Clicking with the arrow in hand draws nothing; dragging draws one and hands back the pointer.
  await page.keyboard.press('a');
  await page.mouse.dblclick(860, 200);
  await expect(ink(page)).toHaveCount(1);
  await drag(page, [820, 200], [960, 260]);
  await expect(ink(page)).toHaveCount(2);
  await page.mouse.dblclick(300, 640);
  await page.keyboard.press('Escape');
  await expect(ink(page)).toHaveCount(2);
});

test('a group is visible on the board and in the layer list', async ({ page }) => {
  await board(page);
  for (const x of [300, 480, 660]) {
    await page.keyboard.press('r');
    await drag(page, [x, 300], [x + 120, 380]);
  }
  await page.mouse.click(900, 640);
  await drag(page, [280, 280], [620, 400]);
  // Each selected shape glows, not just the space around them.
  await expect(page.locator('.selection-ink > *')).toHaveCount(2);
  await page.getByRole('group', { name: 'Selection actions' }).getByText('Group').click();
  await expect(page.locator('.selection-kind')).toHaveText('Group · 2');
  await expect(page.locator('.group-frame')).toHaveText('Group 1');
  await page.mouse.click(900, 640);
  await expect(page.locator('.group-frame')).toHaveCount(0);
  await page.mouse.move(303, 340);
  await expect(page.locator('.group-frame')).toHaveText('Group 1');

  // A double click reaches one member, one more click takes the group again.
  await page.mouse.dblclick(302, 340);
  await page.keyboard.press('Escape');
  await expect(page.locator('.selection-kind')).toHaveText('Rectangle');
  await page.waitForTimeout(550);
  await page.mouse.click(304, 319);
  await expect(page.locator('.selection-kind')).toHaveText('Group · 2');

  const group = page.locator('.layer-group');
  await expect(group).toContainText('Group 1');
  await expect(page.locator('.layer-row[data-grouped]')).toHaveCount(2);
  await group.getByRole('button', { name: 'Hide the items' }).click();
  await expect(page.locator('.layer-row')).toHaveCount(1);
  await group.locator('.layer-group-main').click();
  await expect(page.locator('.selection-kind')).toHaveText('Group · 2');
});

test('a side breaks the lines of a text, a corner makes it larger', async ({ page }) => {
  await board(page);
  await page.keyboard.press('t');
  await page.mouse.click(400, 300);
  await page.keyboard.type('Notes about the second chapter');
  await page.keyboard.press('Escape');
  const lines = page.locator('#board-ink tspan');
  const size = () => page.locator('#board-ink text').evaluate((node) => Number(node.getAttribute('font-size')));
  await expect(lines).toHaveCount(1);
  const [x, y] = await handle(page, 'w');
  await drag(page, [x, y], [x + 150, y]);
  await expect(lines).not.toHaveCount(1);
  expect(await size()).toBe(20);
  await page.keyboard.press('Control+z');
  await expect(lines).toHaveCount(1);
  const [cx, cy] = await handle(page, 'se');
  await drag(page, [cx, cy], [cx + 280, cy + 30]);
  await expect(lines).toHaveCount(1);
  expect(await size()).toBeGreaterThan(32);
});

test('a font applies while typing, to labels, and to the next text', async ({ page }) => {
  await board(page);
  const drawn = (text: string) =>
    page
      .locator('#board-ink text', { hasText: text })
      .evaluate((node) => getComputedStyle(node).fontFamily);
  await page.keyboard.press('t');
  await page.mouse.click(400, 260);
  await page.keyboard.type('First');
  await font(page, 'Hand').click();
  const editor = page.locator('.inline-editor');
  await expect(editor).toBeFocused();
  await expect(editor).toHaveCSS('font-family', /Caveat/);
  await page.keyboard.type(' line');
  await page.mouse.click(900, 640);
  expect(await drawn('First line')).toContain('Caveat');

  await page.keyboard.press('t');
  await expect(font(page, 'Hand')).toHaveAttribute('aria-pressed', 'true');
  await font(page, 'Serif').click();
  await page.mouse.click(400, 340);
  await page.keyboard.type('Second');
  await page.mouse.click(900, 640);
  expect(await drawn('Second')).toContain('Source Serif');

  await page.keyboard.press('r');
  await drag(page, [400, 420], [640, 520]);
  await page.mouse.dblclick(520, 470);
  await page.keyboard.type('Inside');
  await font(page, 'Mono').click();
  await page.keyboard.press('Enter');
  expect(await drawn('Inside')).toContain('JetBrains');
});

test('a decision tree grows by its branch button and stays connected', async ({ page }) => {
  await board(page);
  await page.getByRole('button', { name: 'Templates' }).first().click();
  await page.locator('.template-card', { hasText: 'Decision tree' }).click();
  await expect(page.locator('#board-ink text', { hasText: /^Outcome/ })).toHaveCount(8);
  await page.keyboard.press('Escape');
  const at = async (text: string): Promise<[number, number]> => {
    const box = (await page.locator('#board-ink text', { hasText: text }).boundingBox())!;
    return [box.x + box.width / 2, box.y + box.height / 2];
  };
  await page.waitForTimeout(500);
  await page.mouse.click(...(await at('Outcome 1')));
  await page.getByRole('button', { name: 'Add a branch' }).click();
  await page.keyboard.type('Go on');
  await page.keyboard.press('Enter');
  await expect(page.locator('#board-ink text', { hasText: 'Go on' })).toBeInViewport();
  const lines = () =>
    page.locator('#board-ink polyline').evaluateAll((all) => all.map((n) => n.getAttribute('points')));
  const before = await lines();
  expect(before).toHaveLength(15);
  await page.mouse.click(1000, 90);
  const [x, y] = await at('Question 1?');
  await drag(page, [x, y], [x - 30, y - 30]);
  const after = await lines();
  expect(after.filter((line, index) => line !== before[index])).toHaveLength(3);
});
