import { test } from "@playwright/test";
test.use({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2 });
test("diag: big previews", async ({ page }) => {
  await page.goto("/");
  await page.waitForSelector(".board-title-text", { timeout: 20000 });
  const open = page.getByRole("button", { name: /Templates|Şablonlar/i });
  if ((await open.count()) > 0) await open.first().click();
  await page.waitForTimeout(1200);
  const items = await page.evaluate(() =>
    [...document.querySelectorAll(".template-card")].map((c) => ({
      name: c.querySelector(".template-name")?.textContent ?? "",
      src: (c.querySelector(".template-thumb img") as HTMLImageElement | null)?.src ?? "",
    })),
  );
  await page.setContent(
    `<body style="margin:0;background:#fff;display:grid;grid-template-columns:repeat(3,600px);gap:8px;padding:8px">` +
      items.map((i) => `<figure style="margin:0"><img src="${i.src}" style="width:600px;display:block;border:1px solid #ddd"><figcaption style="font:12px sans-serif;padding:3px 4px">${i.name}</figcaption></figure>`).join("") +
      `</body>`,
  );
  await page.waitForTimeout(900);
  await page.setViewportSize({ width: 1840, height: 1200 });
  const total = await page.evaluate(() => document.body.scrollHeight);
  const shots = Math.ceil(total / 1400);
  for (let s = 0; s < shots; s += 1) {
    await page.evaluate((y) => window.scrollTo(0, y), s * 1400);
    await page.waitForTimeout(250);
    await page.screenshot({ path: `tmp-diag/big-${s}.png`, clip: { x: 0, y: s * 1400, width: 1840, height: Math.min(1400, total - s * 1400) }, fullPage: true });
  }
  console.log("SHOTS=" + shots + " H=" + total);
});
