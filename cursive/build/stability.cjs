const assert = require("node:assert/strict");
const { chromium } = require("playwright");

(async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 525 },
      deviceScaleFactor: 2,
    });
    await page.goto(process.argv[2] || "http://127.0.0.1:8000/cursive/");
    await page.locator("#play").waitFor();
    const launch = page.waitForEvent("popup");
    await page.click("#project");
    const popup = await launch;
    await popup.setViewportSize({ width: 1153, height: 305 });
    await page.bringToFront();
    await page.fill("#text", "InkCommons\nDeuxième ligne\nEncore");
    await page.selectOption("#speed", ".25");
    // On a short screen the old follower alternated by 40 CSS pixels
    // between adjacent animation frames, even on a single active line.
    async function stable() {
      const readings = await page.evaluate(async () => {
        const positions = [];
        for (let i = 0; i < 10; i++) {
          await new Promise(requestAnimationFrame);
          positions.push(
            [paper, projection.canvas].map(
              (c) => c.parentElement.parentElement.scrollTop,
            ),
          );
        }
        return positions;
      });
      for (const pair of readings)
        assert.deepEqual(pair, readings[0], JSON.stringify(readings));
      return readings[0];
    }
    await page.click("#play");
    const first = await stable();
    assert.ok(await page.evaluate(() => elapsed > 0 && frame !== null));
    await page.evaluate(() => {
      slider.value = Math.ceil((1000 * scene.rows[1].start) / scene.end);
      slider.dispatchEvent(new Event("input"));
    });
    await page.click("#play");
    const second = await stable();
    assert.ok(second.every((y, i) => y > first[i]));
    await page.click("#play");
    await page.locator("#text").press("End");
    await page.locator("#text").press("a");
    await stable();
    await popup.close();
    console.log(
      "Stable line positions during replay and typing in both windows",
    );
  } finally {
    await browser.close();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
