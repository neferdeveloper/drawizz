import { test } from "@playwright/test";
test.use({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2 });
test("diag: templates dialog", async ({ page }) => {
  await page.goto("/");
  await page.waitForSelector(".board-title-text", { timeout: 20000 });
  const open = page.getByRole("button", { name: /Templates|Şablonlar/i });
  if ((await open.count()) > 0) await open.first().click();
  await page.waitForTimeout(1200);
  await page.screenshot({ path: "tmp-diag/dialog-now.png" });
  const meta = await page.evaluate(() => {
    const cards = [...document.querySelectorAll(".template-card")];
    return cards.map((c) => {
      const thumb = c.querySelector(".template-thumb");
      const svg = c.querySelector("svg");
      const r = thumb ? thumb.getBoundingClientRect() : null;
      const sr = svg ? svg.getBoundingClientRect() : null;
      const vb = svg ? svg.getAttribute("viewBox") : null;
      const vbScale = vb ? (() => { const p = vb.split(/[ ,]+/).map(Number); return (p[2] ?? 0) / (p[3] ?? 1); })() : null;
      return {
        name: c.querySelector(".template-name")?.textContent,
        w: Math.round(r?.width ?? 0), h: Math.round(r?.height ?? 0),
        sw: Math.round(sr?.width ?? 0), sh: Math.round(sr?.height ?? 0),
        vb, vbScale: vbScale ? +vbScale.toFixed(2) : null,
      };
    });
  });
  console.log("META=" + JSON.stringify(meta));
});
