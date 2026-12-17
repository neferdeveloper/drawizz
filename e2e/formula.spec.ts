import { expect, test, type Page } from '@playwright/test';

test.use({ locale: 'tr-TR' });

async function blankBoard(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: /^Panolar/ }).click();
  await page.getByRole('button', { name: 'Yeni pano', exact: true }).click();
}

test('insert, reload, correct and edit a spoken formula', async ({ page }) => {
  await blankBoard(page);
  await page.locator('[data-shortcut="M"]').click();
  await page.locator('.stage').click({ position: { x: 330, y: 230 } });
  const field = page.locator('.formula-input');
  await expect(field).toBeFocused();
  const phrase = "integral 0'dan 1'e kadar x kare dx";
  const source = '\\int_{0}^{1} x^{2}\\,dx';
  await field.fill(phrase);
  await expect(page.locator('.formula-source code')).toHaveText(source);
  await field.press('Enter');
  const formula = page.locator('.stage g[role="img"]');
  await expect(formula).toHaveAttribute('aria-label', source);
  await expect(page.locator('.save-chip')).toContainText(/kaydedildi/i, { timeout: 15000 });
  await page.reload();
  await expect(formula).toHaveAttribute('aria-label', source);
  const box = (await formula.boundingBox())!;
  await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2);
  await expect(field).toHaveValue(phrase);
  await page.getByRole('button', { name: 'LaTeX’i düzenle' }).click();
  await expect(field).toHaveValue(source);
  await field.fill('\\frac{');
  await expect(page.locator('.formula-issue')).toBeVisible();
  await expect(page.locator('.dialog-footer .btn-primary')).toBeDisabled();
  await field.selectText();
  await page.getByRole('button', { name: 'Belirli integral', exact: true }).click();
  await expect
    .poll(() =>
      field.evaluate((el: HTMLTextAreaElement) =>
        el.value.slice(el.selectionStart, el.selectionEnd),
      ),
    )
    .toBe('x^2');
  await page.keyboard.insertText('x^3');
  await field.press('Enter');
  await expect(formula).toHaveAttribute('aria-label', '\\int_{0}^{1} x^3\\,dx');
  await expect(formula).toHaveCount(1);
});

test('find a math template with a Turkish keyboard or ASCII and insert via the palette', async ({
  page,
}) => {
  await blankBoard(page);
  await page
    .getByRole('button', { name: /Şablonlar/ })
    .first()
    .click();
  await page.getByRole('tab', { name: /Matematik/ }).click();
  await expect(page.locator('.template-card')).toHaveCount(4);
  await page.getByRole('searchbox').fill('turev');
  await expect(page.locator('.template-card')).toHaveCount(1);
  await page.locator('.template-card').click();
  const formulas = page.locator('.stage g[role="img"]');
  await expect(formulas).toHaveCount(6);
  await page.keyboard.press('Control+z');
  await expect(formulas).toHaveCount(0);
  await page.keyboard.press('Control+k');
  await page.locator('.palette-input').fill('belirli integral');
  await page.locator('.palette-input').press('Enter');
  await expect(formulas).toHaveCount(4);
});
