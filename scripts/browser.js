import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: process.env.CHANNEL || "chrome",
});
try {
  for (const width of [1280, 375]) {
    const page = await browser.newPage({ viewport: { width, height: 820 } });
    let polls = 0;
    page.on("request", (r) => {
      if (/\/jobs\/[a-f0-9-]+$/.test(r.url())) polls++;
    });
    await page.goto(process.env.BASE_URL || "http://127.0.0.1:8787");
    const input = page.locator("input");
    await input.fill("https://quotes.toscrape.com/page/999/");
    await page.getByRole("button", { name: "Собрать цитаты" }).click();
    await page.getByText(/нет цитат/).waitFor({ timeout: 110000 });
    await input.fill("https://quotes.toscrape.com/page/2/");
    await page.getByText("Повторить").click();
    await page.locator("figure").first().waitFor({ timeout: 110000 });
    assert.equal(await page.locator("figure").count(), 10);
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    const total = polls;
    await page.waitForTimeout(2300);
    assert.ok(total >= 2);
    assert.equal(total, polls);
    console.log(width, "failed → retry → done, polling stopped");
    await page.close();
  }
} finally {
  await browser.close();
}
