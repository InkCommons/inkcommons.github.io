// Run with Playwright against the local server or the published site.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");

async function check(browser) {
  const page = await browser.newPage({ colorScheme: "dark" });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(10000);
  const root = process.argv[2] || "http://127.0.0.1:8000/";
  const theme = (name) =>
    page.locator('input[name="theme"][value="' + name + '"]');
  const resolved = () => page.getAttribute("html", "data-theme");
  await page.goto(root);
  assert.ok(await theme("system").isChecked());
  assert.equal(await resolved(), "dark");
  await page.emulateMedia({ colorScheme: "light" });
  await page.waitForFunction(
    () => document.documentElement.dataset.theme === "light",
  );
  await theme("dark").check();
  await page.goto(new URL("obsidian/", root).href);
  assert.equal(await resolved(), "dark");
  await theme("dark").press("ArrowRight");
  assert.ok(await theme("light").isChecked());
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto(new URL("cursive/", root).href);
  await page.locator("#player").waitFor();
  assert.equal(await resolved(), "light");
  await theme("system").check();
  assert.equal(await resolved(), "dark");
  const opened = page.waitForEvent("popup");
  await page.click("#project");
  const popup = await opened;
  const popupColor = () =>
    popup.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const sheetColor = () =>
    page
      .locator(".sheet")
      .evaluate((el) => getComputedStyle(el).backgroundColor);
  const dark = await popupColor();
  assert.equal(dark, await sheetColor());
  await theme("light").check();
  assert.notEqual(await popupColor(), dark);
  assert.equal(await popupColor(), await sheetColor());

  // Compare pixels in both windows during live typing, independently of replay.
  const input = page.locator("#text");
  assert.ok(await page.isChecked("#animate-input"));
  assert.ok(!(await page.isChecked("#cursive-input")));
  await page.selectOption("#speed", ".25");
  await input.fill("");
  await input.press("Z");
  await page.waitForFunction(() => typing?.plans.get(0)?.progress > 0.1);
  const pixels = () =>
    page.evaluate(() => {
      return [
        paper,
        projection.canvas,
        ...($("#cursive-input").checked ? [$("#writing")] : []),
      ].map((c) => {
        const data = c
          .getContext("2d")
          .getImageData(0, 0, c.width, c.height).data;
        let alpha = 0;
        for (let i = 3; i < data.length; i += 4) alpha += data[i];
        return alpha;
      });
    });
  const early = await pixels();
  assert.ok(early.every((v) => v > 0));
  await page.waitForFunction(() => !typing);
  const full = await pixels();
  assert.ok(full.every((v, i) => v > early[i]));
  assert.equal(await input.inputValue(), "Z");
  await page.check("#cursive-input");
  await page.check("#pen-input");
  await input.fill("La plume");
  await input.press("End");
  await input.press("A");
  await page.waitForFunction(() => typing?.plans.get(0)?.progress > 0.1);
  const partial = await pixels();
  await theme("dark").check();
  assert.equal(await popupColor(), dark);
  await page.waitForFunction(() => !typing);
  const complete = await pixels();
  assert.ok(complete.every((v, i) => v > partial[i]));
  assert.equal(await input.inputValue(), "La plumeA");
  await input.fill("Le\ntexte");
  await input.press("Control+End");
  await input.press("Home");
  await page.keyboard.type("abc");
  assert.ok(await page.evaluate(() => typing.plans.get(0).queue.length >= 2));
  await page.waitForFunction(() => !typing);
  assert.equal(await input.inputValue(), "Le\nabctexte");
  await page.uncheck("#animate-input");
  await input.press("Z");
  assert.ok(await page.evaluate(() => typing === null));
  await page.check("#animate-input");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.waitForFunction(() => reducedMotion.matches);
  await input.press("X");
  assert.ok(await page.evaluate(() => typing === null));
  await popup.close();
  for (const width of [320, 375, 640, 768, 1024]) {
    await page.setViewportSize({ width, height: 840 });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    assert.ok(await theme("system").isVisible());
  }
  assert.deepEqual(errors, []);
}

(async () => {
  const browser = await chromium.launch();
  try {
    await check(browser);
    console.log("Theme selection and live typing in both windows passed");
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
