// Exercise all live pads without a model or contributor data.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const root = process.argv[2];
const worker = `
onmessage = ({ data }) => {
  if ("local" in data) return postMessage({ready: true});
  const candidates = Array.from({length: 12}, (_, i) => ({
    latex: "x + " + i, mathml: '<math xmlns="http://www.w3.org/1998/Math/MathML"><mi>x</mi></math>', score: 1 / (i + 1)
  }));
  postMessage({revision: data.revision, result: {kind: "math", candidates}});
};`;

async function check(browser) {
  const page = await browser.newPage({ viewport: {width: 390, height: 844}, hasTouch: true, locale: "fr-FR" });
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.route(/\/recognition\/demo\/worker\.js/, route => route.fulfill({ contentType: "text/javascript", body: worker }));
  for (const path of ["demo/?type=formula", "capture/", "evaluate/?set=numbers&size=10&seed=3"]) {
    await page.goto(new URL("recognition/" + path, root).href);
    if (path.startsWith("capture")) await page.locator("#input-method input[type=radio]").first().check();
    if (!path.startsWith("demo")) {
      await page.locator("#start:enabled").or(page.locator("#input-confirm")).first().waitFor();
      if (await page.locator("#input-confirm").count()) await page.check("#input-confirm");
      await page.click("#start");
    }
    const pad = page.locator("#pad");
    await pad.scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    const pixels = () => pad.evaluate(c => c.toDataURL());
    const empty = await pixels();
    const box = await pad.boundingBox();
    const y = box.y + box.height / 2;
    await page.touchscreen.tap(box.x + 55, y);
    await page.touchscreen.tap(box.x + 130, y);
    const ink = await pixels();
    assert.ok(ink !== empty);
    await page.locator("#eraser").tap();
    assert.equal(await page.getAttribute("#eraser", "aria-pressed"), "true");
    const now = await pad.boundingBox();
    await page.mouse.move(now.x + 25, now.y + now.height / 2);
    await page.mouse.down();
    await page.mouse.move(now.x + 150, now.y + now.height / 2);
    await page.mouse.up();
    assert.ok(await pixels() === empty, path + " swept erasure");
    assert.ok(await page.isEnabled("#undo"));
    await page.keyboard.press("Control+z");
    assert.ok(await pixels() === ink, path + " atomic undo");
    await page.locator("#eraser-options").tap();
    await page.locator("#erase-once").tap();
    const next = await pad.boundingBox();
    await page.touchscreen.tap(next.x + 55, next.y + next.height / 2);
    assert.equal(await page.getAttribute("#pen", "aria-pressed"), "true");
    const part = await pixels();
    assert.ok(part !== ink && part !== empty);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    if (path.startsWith("demo")) {
      const strip = page.locator("#suggestions");
      await strip.locator("math").first().waitFor();
      assert.equal(await strip.locator("button").count(), 12);
      const aboveSettings = () => page.evaluate(() => document.querySelector("#suggestions").getBoundingClientRect().bottom
        <= document.querySelector("#pad-settings").getBoundingClientRect().top);
      assert.ok(await aboveSettings(), "choices must precede paper settings on a phone");
      await strip.locator("button").nth(1).tap();
      assert.equal(await page.inputValue("#selected-reading"), "x + 1");
      const size = () => strip.locator("math").first().evaluate(m => parseFloat(getComputedStyle(m).fontSize));
      const normal = await size();
      await page.selectOption("#suggestion-size", "large");
      const large = await size();
      await page.selectOption("#suggestion-size", "extra-large");
      assert.ok(normal < large && large < await size());
      await page.uncheck("#render-formulas");
      assert.equal(await strip.locator("math").count(), 0);
      assert.equal(await strip.locator("button").first().innerText(), "x + 0");
      await page.check("#render-formulas");
      await page.setViewportSize({width: 1024, height: 768});
      await page.waitForSelector("#results #suggestions");
      assert.equal(await page.inputValue("#selected-reading"), "x + 1");
      await page.setViewportSize({width: 390, height: 844});
      await page.waitForSelector("#input #suggestions");
      assert.ok(await aboveSettings());
    }
    await page.click("#clear");
    assert.ok(await page.isDisabled("#undo"));
    assert.ok(await pixels() === empty);
  }
  assert.deepEqual(errors, []);
  console.log("Pen, eraser, atomic undo, reset and reading controls passed");
}
(async () => {
  const browser = await chromium.launch();
  try { await check(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
