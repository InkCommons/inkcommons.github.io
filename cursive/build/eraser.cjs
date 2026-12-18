// Run with Playwright against the local server or the published site.
// Set ERASER_SHOTS to a directory to save mid-animation screenshots.
const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium } = require("playwright");

(async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({
      reducedMotion: "no-preference",
      viewport: { width: 1280, height: 900 },
    });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.setDefaultTimeout(10000);
    await page.goto(process.argv[2] || "http://127.0.0.1:8000/cursive/");
    await page.locator("#play").waitFor();
    const input = page.locator("#text");
    assert.ok(await page.isChecked("#animate-erase"));
    // Count the eraser on screen, both by its drawing call and by its pixels.
    await page.evaluate(() => {
      window.eraserCalls = 0;
      const draw = drawEraser;
      drawEraser = (ctx, plan, side, unit, alpha) => {
        if (alpha > 0) window.eraserCalls++;
        return draw(ctx, plan, side, unit, alpha);
      };
      window.pinkOnSheet = () => {
        const { data } = paper
          .getContext("2d")
          .getImageData(0, 0, paper.width, paper.height);
        for (let i = 0; i < data.length; i += 4)
          if (Math.abs(data[i] - 0xec) < 6 && Math.abs(data[i + 1] - 0x9a) < 6 && Math.abs(data[i + 2] - 0xa9) < 6)
            return true;
        return false;
      };
    });
    const idle = () =>
      page.waitForFunction(() => !erasing && !typing, null, { timeout: 4000 });
    const shots = process.env.ERASER_SHOTS;
    async function shot(name, fraction) {
      await page.waitForFunction(
        (f) => erasing && [...erasing.sides.values()].every((p) => p.front >= f * p.total),
        fraction,
      );
      if (shots)
        await page
          .locator("#preview-window")
          .screenshot({ path: path.join(shots, "eraser-" + name + ".png") });
    }
    // The final sheet must equal a fresh, unanimated layout of the same text.
    async function settled(expected) {
      await idle();
      assert.equal(await input.inputValue(), expected);
      const label = await page.getAttribute("#preview", "aria-label");
      assert.ok(expected ? label.startsWith(expected + " ") : label === "Blank sheet", label);
      const animated = await page.evaluate(() => paper.toDataURL());
      const fresh = await page.evaluate(() => {
        update();
        return paper.toDataURL();
      });
      assert.ok(animated === fresh, "The erased sheet differs from the layout of " + expected);
    }

    await input.fill("maison");
    await idle();
    await input.press("End");

    // Backspace: right to left over the last letter.
    await page.evaluate(() => (eraserCalls = 0));
    await input.press("Backspace");
    assert.deepEqual(
      await page.evaluate(() => erasing && [erasing.from, erasing.to, erasing.direction]),
      [5, 6, -1],
    );
    await shot("backspace", 0.4);
    assert.ok(await page.waitForFunction(() => !erasing || pinkOnSheet()).then((h) => h.jsonValue()));
    await settled("maiso");
    assert.ok((await page.evaluate(() => eraserCalls)) > 2);

    // Delete over a selection: left to right over several letters.
    await page.evaluate(() => (eraserCalls = 0));
    await input.evaluate((el) => el.setSelectionRange(1, 4));
    await input.press("Delete");
    assert.deepEqual(
      await page.evaluate(() => erasing && [erasing.from, erasing.to, erasing.direction]),
      [1, 4, 1],
    );
    await shot("delete", 0.5);
    assert.ok(await page.evaluate(() => pinkOnSheet() || !erasing));
    await settled("mo");
    assert.ok((await page.evaluate(() => eraserCalls)) > 2);

    // Repeated Backspace extends one erasure instead of restarting it.
    await page.uncheck("#animate-input");
    await input.fill("bonjour");
    await idle();
    await input.press("End");
    await input.press("Backspace");
    const first = await page.evaluate(() => erasing.start);
    await input.press("Backspace");
    await input.press("Backspace");
    assert.deepEqual(
      await page.evaluate(() => [erasing.start, erasing.from, erasing.to]),
      [first, 4, 7],
    );
    await shot("chain", 0.5);
    await settled("bonj");

    // Typing over a selection erases first, then writes.
    await page.check("#animate-input");
    await input.evaluate((el) => el.setSelectionRange(0, 3));
    await input.press("x");
    assert.deepEqual(
      await page.evaluate(() => [erasing?.from, erasing?.to, typing?.plans.get(0).queue[0]]),
      [0, 3, 0],
    );
    // A new keystroke finishes the erasure at once.
    await input.press("y");
    assert.equal(await page.evaluate(() => erasing), null);
    await settled("xyj");

    // Compare mode erases both hands.
    await page.click('[data-view="both"]');
    await input.fill("petite");
    await idle();
    await input.press("End");
    await input.press("Control+Backspace");
    assert.equal(await page.evaluate(() => erasing.sides.size), 2);
    await shot("compare", 0.5);
    await settled("");
    await page.click('[data-view="right"]');

    // Neither the option off nor reduced motion shows the eraser.
    await input.fill("lettre");
    await idle();
    await input.press("End");
    await page.uncheck("#animate-erase");
    await page.evaluate(() => (eraserCalls = 0));
    await input.press("Backspace");
    assert.equal(await page.evaluate(() => erasing), null);
    await page.check("#animate-erase");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await input.press("Backspace");
    assert.equal(await page.evaluate(() => erasing), null);
    await page.waitForTimeout(400);
    assert.equal(await page.evaluate(() => eraserCalls), 0);
    assert.equal(await input.inputValue(), "lett");

    assert.deepEqual(errors, []);
    console.log("Backspace, Delete, chaining, replacement, comparison and motion settings passed.");
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
