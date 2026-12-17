import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

test('core loop: draw, resize, connect, label, autosave, reload, export, import', async ({ page }) => {
  await page.goto('/');

  await expect(page.getByRole('button', { name: /^Boards/ })).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('.board-title-text')).toContainText('Sample board');
  await expect(page.locator('.save-chip')).toContainText(/Saved|Unsaved/);

  await page.getByRole('button', { name: /^Boards/ }).click();
  await page.getByRole('button', { name: 'New board', exact: true }).click();
  await expect(page.locator('.board-title-text')).toHaveText('Untitled board');

  const stage = page.locator('.stage');
  await expect(stage).toBeVisible();
  const box = await stage.boundingBox();
  expect(box).not.toBeNull();
  const origin = { x: box!.x, y: box!.y };

  const drag = async (from: { x: number; y: number }, to: { x: number; y: number }) => {
    await page.mouse.move(origin.x + from.x, origin.y + from.y);
    await page.mouse.down();
    await page.mouse.move(origin.x + to.x, origin.y + to.y, { steps: 10 });
    await page.mouse.up();
  };

  await page.getByRole('button', { name: 'Rectangle (R)' }).click();
  await drag({ x: 260, y: 220 }, { x: 430, y: 330 });

  await page.getByRole('button', { name: 'Select (V)' }).click();
  await page.mouse.click(origin.x + 340, origin.y + 270);
  await drag({ x: 430, y: 330 }, { x: 480, y: 360 });

  await page.getByRole('button', { name: 'Ellipse (O)' }).click();
  await drag({ x: 620, y: 220 }, { x: 790, y: 330 });

  await expect(page.locator('.layers-list .layer-row')).toHaveCount(2);
  await expect(page.locator('.layers-list')).toContainText('Rectangle');
  await expect(page.locator('.layers-list')).toContainText('Ellipse');

  await page.getByRole('button', { name: 'Select (V)' }).click();
  await page.mouse.move(origin.x + 480, origin.y + 290);
  await expect(page.locator('.connect-dot-core').first()).toBeVisible();

  await page.mouse.move(origin.x + 492, origin.y + 290);
  await page.mouse.down();
  await page.mouse.move(origin.x + 705, origin.y + 274, { steps: 12 });
  await page.mouse.up();

  await expect(page.locator('.layers-list .layer-row')).toHaveCount(3);
  await expect(page.locator('.layers-list')).toContainText('Arrow');

  await page.mouse.dblclick(origin.x + 556, origin.y + 282);
  const editor = page.getByRole('textbox', { name: /Label this connector/ });
  await expect(editor).toBeVisible();
  await editor.fill('flows to');
  await editor.press('Enter');
  await expect(page.locator('.inline-editor')).toHaveCount(0);

  await expect(page.locator('.save-chip')).toContainText('Saved', { timeout: 15_000 });

  await page.reload();
  await expect(page.locator('.board-title-text')).toHaveText('Untitled board');
  await expect(page.locator('.layers-list .layer-row')).toHaveCount(3);
  await expect(page.locator('.save-chip')).toContainText('Saved', { timeout: 15_000 });

  const svgDownloadPromise = page.waitForEvent('download');
  await page.getByRole('banner').getByRole('button', { name: 'Export', exact: true }).click();
  await page.getByRole('button', { name: 'Export file' }).click();
  const svgDownload = await svgDownloadPromise;
  expect(svgDownload.suggestedFilename()).toMatch(/\.svg$/);
  const svgPath = await svgDownload.path();
  expect(svgPath).toBeTruthy();
  const svg = await readFile(svgPath!, 'utf8');
  expect(svg).toContain('<svg');
  expect(svg).toContain('flows to');

  const jsonDownloadPromise = page.waitForEvent('download');
  await page.getByRole('banner').getByRole('button', { name: 'Export', exact: true }).click();
  await page.getByRole('radio', { name: /Board file/ }).click();
  await page.getByRole('button', { name: 'Export file' }).click();
  const jsonDownload = await jsonDownloadPromise;
  expect(jsonDownload.suggestedFilename()).toMatch(/\.(drawizz|draviz)$/);
  const jsonPath = await jsonDownload.path();
  expect(jsonPath).toBeTruthy();
  const boardJson = await readFile(jsonPath!, 'utf8');

  await page.getByRole('button', { name: 'Import board' }).click();
  await page.locator('.dialog input[type="file"]').setInputFiles({
    name: 'exported-board.drawizz',
    mimeType: 'application/json',
    buffer: Buffer.from(boardJson, 'utf8'),
  });

  await expect(page.locator('.file-drop-name')).toBeVisible();
  await expect(page.locator('.dialog-error')).toHaveCount(0);
  await page.locator('.dialog').getByRole('button', { name: 'Import board' }).click();
  await expect(page.locator('.board-title-text')).toHaveText('Untitled board 2');
  await expect(page.locator('.layers-list .layer-row')).toHaveCount(3);

  await page.locator('.studio-more').click();
  await page.getByRole('menuitem', { name: 'Switch to Turkish' }).click();
  await expect(page.getByRole('button', { name: /^Panolar/ })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'tr');
  await expect(
    page.getByRole('banner').getByRole('button', { name: 'Dışa aktar' }),
  ).toBeVisible();

  await page.locator('.studio-more').click();
  await page.getByRole('menuitem', { name: 'İngilizceye geç' }).click();
  await expect(page.getByRole('button', { name: /^Boards/ })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');

  const excalidraw = {
    type: 'excalidraw',
    version: 2,
    source: 'e2e',
    elements: [
      {
        id: 'ex_rect',
        type: 'rectangle',
        x: 0,
        y: 0,
        width: 180,
        height: 90,
        angle: 0,
        strokeColor: '#1e1e1e',
        backgroundColor: 'transparent',
        strokeWidth: 2,
        strokeStyle: 'solid',
        roughness: 1,
        opacity: 100,
        seed: 1,
        versionNonce: 1,
        locked: false,
        boundElements: [{ type: 'text', id: 'ex_text' }],
      },
      {
        id: 'ex_text',
        type: 'text',
        x: 20,
        y: 30,
        width: 140,
        height: 25,
        text: 'Imported from Excalidraw',
        originalText: 'Imported from Excalidraw',
        fontSize: 16,
        fontFamily: 1,
        textAlign: 'center',
        verticalAlign: 'middle',
        containerId: 'ex_rect',
        angle: 0,
        strokeColor: '#1e1e1e',
        backgroundColor: 'transparent',
        strokeWidth: 2,
        strokeStyle: 'solid',
        roughness: 1,
        opacity: 100,
        seed: 2,
        versionNonce: 2,
        locked: false,
      },
      {
        id: 'ex_image',
        type: 'image',
        x: 0,
        y: 0,
        width: 100,
        height: 100,
        angle: 0,
        strokeColor: 'transparent',
        backgroundColor: 'transparent',
        strokeWidth: 2,
        strokeStyle: 'solid',
        roughness: 1,
        opacity: 100,
        seed: 3,
        versionNonce: 3,
        locked: false,
      },
    ],
    appState: {},
    files: {},
  };

  await page.getByRole('button', { name: 'Import board' }).click();
  await page.locator('.dialog input[type="file"]').setInputFiles({
    name: 'sketch-ideas.excalidraw',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(excalidraw), 'utf8'),
  });

  await expect(page.getByText('Excalidraw file · converted to a Drawizz board')).toBeVisible();
  await expect(page.locator('.import-warnings')).toBeVisible();
  await page.locator('.dialog').getByRole('button', { name: 'Import board' }).click();
  await expect(page.locator('.board-title-text')).toHaveText('sketch ideas');
  // The rectangle plus a placeholder for the image whose pixels are not in the file.
  await expect(page.locator('.layers-list .layer-row')).toHaveCount(2);
  await expect(page.locator('.layers-list')).toContainText('Imported from Excalidraw');
  await expect(page.locator('.layers-list')).toContainText('Image');

  const dropped = {
    type: 'excalidraw',
    version: 2,
    source: 'e2e-drop',
    elements: [
      {
        id: 'drop_rect',
        type: 'rectangle',
        x: 0,
        y: 0,
        width: 140,
        height: 70,
        angle: 0,
        strokeColor: '#1e1e1e',
        backgroundColor: 'transparent',
        strokeWidth: 2,
        strokeStyle: 'solid',
        roughness: 1,
        opacity: 100,
        seed: 11,
        versionNonce: 11,
        locked: false,
        boundElements: [{ type: 'text', id: 'drop_text' }],
      },
      {
        id: 'drop_text',
        type: 'text',
        x: 10,
        y: 22,
        width: 120,
        height: 25,
        text: 'Dropped file',
        originalText: 'Dropped file',
        fontSize: 16,
        fontFamily: 1,
        textAlign: 'center',
        verticalAlign: 'middle',
        containerId: 'drop_rect',
        angle: 0,
        strokeColor: '#1e1e1e',
        backgroundColor: 'transparent',
        strokeWidth: 2,
        strokeStyle: 'solid',
        roughness: 1,
        opacity: 100,
        seed: 12,
        versionNonce: 12,
        locked: false,
      },
    ],
    appState: {},
    files: {},
  };

  const dataTransfer = await page.evaluateHandle((content) => {
    const dt = new DataTransfer();
    dt.items.add(new File([content], 'dropped-board.excalidraw', { type: 'application/json' }));
    return dt;
  }, JSON.stringify(dropped));

  await page.dispatchEvent('body', 'dragenter', { dataTransfer });
  await expect(page.locator('.drop-overlay')).toBeVisible();
  await expect(page.getByText('Drop to open it in Drawizz')).toBeVisible();

  await page.dispatchEvent('body', 'drop', { dataTransfer });
  await expect(page.locator('.drop-overlay')).toHaveCount(0);
  await expect(page.locator('.dialog')).toBeVisible();
  await expect(page.locator('.file-drop-name')).toContainText('dropped-board.excalidraw');
  await expect(page.getByText('Excalidraw file · converted to a Drawizz board')).toBeVisible();

  await page.locator('.dialog').getByRole('button', { name: 'Import board' }).click();
  await expect(page.locator('.board-title-text')).toHaveText('dropped board');
});
