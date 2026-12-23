import { expect, test, type Page } from '@playwright/test';

async function newBoard(page: Page) {
  await page.goto('/');
  await page.locator('.boards-btn').click();
  await page.locator('.boards-new').click();
  await expect(page.locator('.board-title-text')).toHaveText('Untitled board');
  const box = (await page.locator('.stage').boundingBox())!;
  const drag = async (from: [number, number], to: [number, number], release = true) => {
    await page.mouse.move(box.x + from[0], box.y + from[1]);
    await page.mouse.down();
    await page.mouse.move(box.x + to[0], box.y + to[1], { steps: 12 });
    if (release) await page.mouse.up();
  };
  const click = (x: number, y: number) => page.mouse.click(box.x + x, box.y + y);
  const rect = async (from: [number, number], to: [number, number]) => {
    await page.keyboard.press('r');
    await drag(from, to);
    await page.keyboard.press('v');
  };
  return { drag, click, rect };
}

const rows = (page: Page) => page.locator('.layers-list .layer-row');

test('a group moves as one, keeps its arrow, and can be cut, pasted and ungrouped', async ({
  page,
}) => {
  const { drag, click, rect } = await newBoard(page);
  await rect([200, 200], [320, 280]);
  await rect([520, 200], [640, 280]);
  await page.keyboard.press('a');
  await drag([260, 240], [580, 240]);
  await page.keyboard.press('v');
  await expect(rows(page)).toHaveCount(3);

  await page.keyboard.press('Control+a');
  await page.keyboard.press('Control+g');
  await click(420, 480);
  await click(210, 210);
  await expect(page.locator('.selection-kind')).toContainText('3');

  // The arrow has to follow one shape after the whole diagram was moved.
  await drag([210, 210], [210, 330]);
  await page.keyboard.press('Control+Shift+g');
  await click(420, 560);
  const before = await page.locator('#board-ink polyline').getAttribute('points');
  await drag([530, 330], [530, 500]);
  const after = await page.locator('#board-ink polyline').getAttribute('points');
  expect(after).not.toBe(before);

  await page.keyboard.press('Control+a');
  await page.keyboard.press('Control+x');
  await expect(rows(page)).toHaveCount(0);
  await page.keyboard.press('Control+v');
  await expect(rows(page)).toHaveCount(3);
});

test('guides line a dragged shape up with its neighbour, and Alt turns them off', async ({
  page,
}) => {
  const { drag, rect } = await newBoard(page);
  await rect([200, 160], [320, 240]);
  await rect([420, 380], [560, 460]);
  // 424 is where the grid puts the second left edge, so this stops 4 px short of 200.
  await drag([430, 390], [210, 390], false);
  await expect(page.locator('.smart-guide')).toHaveCount(1);
  await page.screenshot({ path: test.info().outputPath('guides.png') });
  await page.mouse.up();
  await expect(page.locator('.smart-guide')).toHaveCount(0);
  const lefts = await page
    .locator('#board-ink path')
    .evaluateAll((nodes) => nodes.map((node) => (node as SVGPathElement).getBBox().x));
  expect(lefts[0]).toBeCloseTo(lefts[1]!, 3);

  await page.keyboard.down('Alt');
  await drag([206, 390], [210, 420], false);
  await expect(page.locator('.smart-guide')).toHaveCount(0);
  await page.mouse.up();
  await page.keyboard.up('Alt');
});

test('dashed style is copied to another shape and survives a reload', async ({ page }) => {
  const { click, rect } = await newBoard(page);
  await rect([200, 200], [320, 280]);
  await rect([420, 200], [540, 280]);
  await click(202, 240);
  await page.locator('.panel-design').getByRole('button', { name: 'Dashed' }).click();
  await page.keyboard.press('Control+Alt+c');
  await click(422, 240);
  await page.keyboard.press('Control+Alt+v');
  await expect(page.locator('#board-ink path[stroke-dasharray]')).toHaveCount(2);
  await page.screenshot({ path: test.info().outputPath('dashed.png') });
  await expect(page.locator('.save-chip')).toContainText('Saved');
  await page.reload();
  await expect(page.locator('#board-ink path[stroke-dasharray]')).toHaveCount(2);
});

test('clicking a connect dot selects the shape instead of adding an empty arrow', async ({
  page,
}) => {
  const { click, rect } = await newBoard(page);
  await rect([200, 200], [320, 280]);
  await click(420, 480);
  await click(192, 240);
  await expect(page.locator('.selection-kind')).toHaveText('Rectangle');
  await expect(rows(page)).toHaveCount(1);
});

test('Ctrl+F finds text on the board and selects it', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#board-ink')).toBeAttached();
  await page.keyboard.press('Control+f');
  const search = page.getByPlaceholder(/Find text, labels/);
  await expect(search).toBeFocused();
  await expect(page.locator('.palette-item').first()).toBeVisible();
  const label = (await page.locator('.palette-item .palette-label').first().innerText()).trim();
  await search.fill(label.toUpperCase().slice(0, 5));
  await page.screenshot({ path: test.info().outputPath('find.png') });
  await search.press('Enter');
  await expect(page.locator('.selection-frame')).toBeVisible();
  await page.keyboard.press('Control+f');
  await search.fill('zzzz');
  await expect(page.locator('.palette-empty')).toBeVisible();
});

test('the selection menu fits a small window', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 560 });
  const { click, rect } = await newBoard(page);
  await rect([200, 120], [320, 200]);
  await rect([200, 260], [320, 340]);
  await click(202, 160);
  await page.keyboard.press('Control+a');
  const box = (await page.locator('.stage').boundingBox())!;
  await page.mouse.click(box.x + 202, box.y + 160, { button: 'right' });
  const menu = (await page.locator('.context-menu').boundingBox())!;
  expect(menu.y).toBeGreaterThanOrEqual(box.y);
  expect(menu.y + menu.height).toBeLessThanOrEqual(box.y + box.height);
  await page.screenshot({ path: test.info().outputPath('menu.png') });
  await page.getByRole('menuitem', { name: /^Group/ }).click();
  await expect(page.locator('.selection-tools')).toContainText('2');
});
