const assert = require("node:assert/strict");
const { chromium } = require("playwright");

async function check(browser) {
  const page = await browser.newPage({
    viewport: { width: 1120, height: 840 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(7500);
  await page.goto(process.argv[2] || "http://127.0.0.1:8000/cursive/");
  const text = page.locator("#text");
  const launch = page.waitForEvent("popup");
  await page.click("#project");
  const popup = await launch;
  await page.uncheck("#animate-input");
  await page.check("#cursive-input");
  const metrics = () =>
    page.evaluate(() => {
      const glyph = scene.points.filter((p) => p[5] === 0);
      return [paper, projection.canvas].map((c) => {
        const css = c.getBoundingClientRect();
        return [
          css.width / c.width,
          // Browsers round the auto height to a fraction of a CSS pixel.
          Math.round(1000 * css.height / c.height),
          scene.scale,
          scene.baselines[0],
          glyph.map((p) => p.slice(0, 3)),
        ];
      });
    });
  await text.fill("La ");
  const start = await metrics();
  for (const char of "plume") {
    await text.press(char);
    assert.deepEqual(await metrics(), start);
  }
  await text.fill(
    "La plume à l’école. Émilie joue du piano.\nUne nouvelle ligne.",
  );
  assert.deepEqual(await metrics(), start);
  assert.ok(await page.evaluate(() => scene.rows.length >= 3));
  assert.ok(
    await page.locator("#preview-window").evaluate((e) => e.scrollTop > 0),
  );
  for (const width of [375, 1120]) {
    await page.setViewportSize({ width, height: 840 });
    await text.fill("é".repeat(128));
    for (const button of await page.locator("#hands button").all()) {
      await button.click();
      const bounds = await page.evaluate(() => ({
        inside: scene.points.every(
          (p) =>
            p[0] >= 0 &&
            p[0] <= paper.width &&
            p[1] >= 0 &&
            p[1] <= scene.pixelsHigh,
        ),
        count: new Set(scene.points.map((p) => p[5])).size,
        height: paper.height,
      }));
      assert.ok(bounds.inside);
      assert.equal(bounds.count, 128);
      assert.ok(bounds.height <= 3000);
    }
    await text.fill("a" + "\n".repeat(126) + "b");
    assert.ok(
      await page.evaluate(
        () => scene.rows.length === 127 && paper.height <= 3000,
      ),
    );
    await text.press("Control+End");
    await text.press("Backspace");
    await text.press("b");
    assert.ok(await page.evaluate(() => activeLine === 126));
    await page.locator("#time").fill("500");
    await page.locator("#time").fill("1000");
    assert.ok(await page.evaluate(() => activeLine === 126));
    await page.locator("#time").fill("0");
    assert.equal(
      await page.locator("#preview-window").evaluate((e) => e.scrollTop),
      0,
    );
  }
  await popup.close();
  assert.deepEqual(errors, []);
}

(async () => {
  const browser = await chromium.launch();
  try {
    await check(browser);
    console.log(
      "Fixed writing scale, line breaks, scrolling and both viewports passed",
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
