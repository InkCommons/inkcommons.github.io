const assert = require("node:assert/strict");
const { chromium } = require("playwright");

(async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 1200, height: 900 },
      reducedMotion: "no-preference",
      permissions: ["clipboard-read", "clipboard-write"],
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const base = process.argv[2] || "http://127.0.0.1:8000/";
    await page.goto(new URL("cursive/writing-systems/", base).href);
    const sample = page.locator("#sample");
    const play = page.locator("#player button");
    await sample.waitFor({ timeout: 10000 });
    const snapshot = async (name) => {
      if (process.env.STUDY_IMAGES)
        await page.screenshot({
          path: process.env.STUDY_IMAGES + "/" + name + ".png",
          fullPage: true,
        });
    };
    await snapshot("study");
    assert.equal(await sample.locator("option").count(), 16);
    const painted = () =>
      page.locator("canvas").evaluate((canvas) =>
        canvas
          .getContext("2d")
          .getImageData(0, 0, canvas.width, canvas.height)
          .data.some((x) => x),
      );
    for (let index = 0; index < 16; index++) {
      await sample.selectOption({ index });
      assert.equal(await page.locator("#message").textContent(), "");
      assert.ok(await painted(), "No strokes for sample " + index);
      assert.ok(await play.isEnabled());
    }
    await play.click();
    await page.waitForFunction(
      () => document.querySelector("[type=range]").valueAsNumber < 1000,
    );
    await play.click();
    assert.equal(await play.textContent(), "Play");
    await page.locator("[type=range]").press("Home");
    assert.equal(await painted(), false);
    await page.locator("[type=range]").press("End");
    assert.ok(await painted());
    await page.fill("#source", "🙂");
    assert.ok(await play.isDisabled());
    assert.match(await page.locator("#message").textContent(), /1F642/);
    await page.setViewportSize({ width: 370, height: 720 });
    await page.emulateMedia({ colorScheme: "dark" });
    await sample.selectOption({ index: 14 });
    await snapshot("study-mobile");
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    assert.ok(await painted());
    await sample.selectOption({ index: 2 });
    const paste = async () => {
      await page.focus("#source");
      await page.evaluate(async () => {
        document.querySelector("#source").select();
        await navigator.clipboard.writeText("مرحبا InkCommons 2026");
      });
      await page.keyboard.press("Control+v");
    };
    await paste();
    assert.equal(await play.textContent(), "Pause");
    await page.uncheck("#animate");
    await paste();
    assert.equal(await play.textContent(), "Replay");
    assert.ok(await painted());
    await page.check("#animate");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await paste();
    assert.equal(await play.textContent(), "Replay");
    assert.deepEqual(errors, []);
    console.log(
      "16 examples, replay, seek, unsupported text, narrow screen, clipboard and reduced motion passed.",
    );
  } finally {
    await browser.close();
  }
})();
