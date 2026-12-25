const assert = require("node:assert/strict");
const { chromium } = require("playwright");

(async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({
      permissions: ["clipboard-read", "clipboard-write"],
      reducedMotion: "no-preference",
    });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(process.argv[2] || "http://127.0.0.1:8000/cursive/");
    await page.locator("#play").waitFor();
    const input = page.locator("#text");
    const option = page.locator("#animate-paste");
    assert.ok(await option.isChecked());
    await page.selectOption("#speed", ".25");
    await page.uncheck("#animate-input");
    // Pastes replace selections here. eraser.cjs covers erasing first.
    await page.uncheck("#animate-erase");
    async function paste(value, from, to = from) {
      await input.focus();
      await input.evaluate(
        async (el, { from, to, value }) => {
          el.setSelectionRange(from, to);
          await navigator.clipboard.writeText(value);
        },
        { from, to, value },
      );
      await input.press("Control+v");
    }
    const queue = () =>
      page.evaluate(() =>
        typing
          ? [...typing.plans.values()][0].queue.filter((key) => key >= 0)
          : null,
      );
    await input.fill("Un mot ici");
    await paste("e\u0301te\u0301\nbleu", 3, 6);
    assert.equal(await input.inputValue(), "Un e\u0301te\u0301\nbleu ici");
    assert.deepEqual(await queue(), [3, 4, 5, 7, 8, 9, 10]);
    await input.press("Control+z");
    assert.equal(await input.inputValue(), "Un mot ici");
    assert.equal(await queue(), null);
    await page.check("#cursive-input");
    const opened = page.waitForEvent("popup");
    await page.click("#project");
    const popup = await opened;
    await page.bringToFront();
    await paste("Une\ndeux\ntrois\nquatre", 0, 10);
    assert.equal(await page.evaluate(() => activeLine), 0);
    const snapshot = () =>
      page.evaluate(() =>
        [paper, projection.canvas, document.querySelector("#writing")].map(
          (canvas) => canvas.toDataURL(),
        ),
      );
    const before = await snapshot();
    await page.waitForTimeout(300);
    const after = await snapshot();
    assert.ok(after.every((item, i) => item !== before[i]));
    await option.uncheck();
    assert.equal(await queue(), null);
    assert.equal(await page.evaluate(() => activeLine), 3);
    await popup.close();
    await page.check("#animate-input");
    await paste("Salut", 0, 128);
    assert.equal(await input.inputValue(), "Salut");
    assert.equal(await queue(), null);
    await input.press("a");
    assert.deepEqual(await queue(), [5]);
    await option.check();
    // The field's limit cuts a longer paste, which animates up to the limit.
    const limit = await page.evaluate(() => textLimit);
    assert.equal(limit, 5000);
    assert.equal(await input.getAttribute("maxlength"), String(limit));
    await paste("a".repeat(limit + 2), 0, 128);
    assert.equal((await input.inputValue()).length, limit);
    assert.equal((await queue()).at(-1), limit - 1);
    await input.fill("Salut");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await paste("Bonjour", 0, 128);
    assert.equal(await queue(), null);
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.selectOption("#speed", "2");
    await paste("oui", 0, 128);
    await page.waitForFunction(() => typing === null, null, { timeout: 3000 });
    assert.equal(await input.inputValue(), "oui");
    assert.deepEqual(errors, []);
    console.log(
      "Clipboard, selection, undo, motion, projection and cursive field passed.",
    );
  } finally {
    await browser.close();
  }
})();
