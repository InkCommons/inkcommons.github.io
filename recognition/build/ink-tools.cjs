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

// Feed the same coordinates to all pad pages without using real handwriting.
async function gestures(page, demo) {
  const pad = page.locator("#pad");
  const pixels = () => pad.evaluate(c => c.toDataURL());
  const write = (points, cancel = false) => pad.evaluate((canvas, { points, cancel }) => {
    const { left, top } = canvas.getBoundingClientRect();
    for (const [i, [x, y]] of [...points, points.at(-1)].entries()) {
      const type = !i ? "pointerdown" : i < points.length ? "pointermove" : cancel ? "pointercancel" : "pointerup";
      canvas.dispatchEvent(new PointerEvent(type, { pointerType: "pen", pointerId: 99,
        clientX: left + x, clientY: top + y, button: 0, buttons: i < points.length ? 1 : 0 }));
    }
  }, { points, cancel });
  const loop = Array.from({length: 33}, (_, i) =>
    [80 + 45 * Math.cos(i * Math.PI / 16), 80 + 50 * Math.sin(i * Math.PI / 16)]);
  const scratch = Array.from({length: 8}, (_, i) => [i % 2 ? 120 : 40, 60 + i * 6]);
  const undo = () => page.keyboard.press("Control+z");
  const selected = () => page.isVisible("#selection-actions");
  const empty = await pixels();
  await page.click("#gestures");
  assert.match(await page.innerText("#gesture-help"), /Raturer/);
  // Capture and Evaluate forbid fetch, even from this site.
  await page.selectOption("#gesture-help select", "vertical");
  assert.ok(await page.isVisible("#gesture-help .gesture-path"));
  assert.ok(await page.isEnabled("#gesture-help .gesture-player button"));
  assert.equal(await page.isVisible("#gesture-move"), demo);
  await page.keyboard.press("Escape");
  await write(scratch);
  assert.ok(await pixels() !== empty, "scratch in empty space is ink");
  await undo();
  await write([[200, 50], [200, 110]]);
  const right = await pixels();
  await write([[80, 50], [80, 110]]);
  const both = await pixels();
  await write(scratch);
  assert.ok(await pixels() === right, "erase only touched strokes");
  await undo();
  assert.ok(await pixels() === both);
  await write(loop);
  assert.ok(await selected());
  await undo();
  assert.ok(!await selected() && await pixels() !== both, "recover a misread loop as ink");
  await undo();
  assert.ok(await pixels() === both);
  await write(loop);
  await write([[180, 90], [240, 110]]);
  assert.ok(!await selected() && await pixels() === both, "outside contact only deselects");
  await write(loop);
  const marked = await pixels();
  await write([[80, 80], [125, 80]], true);
  assert.ok(await pixels() === marked, "cancel rolls back");
  await write([[80, 80], [125, 80]]);
  await write([[255, 80]]);
  assert.ok((await pixels() !== both) === demo, "only the demo can translate recorded points");
  if (demo) await undo();
  assert.ok(await pixels() === both);
  await write(loop);
  await pad.scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  const box = await pad.boundingBox();
  for (let i = 0; i < 2; i++) await page.touchscreen.tap(box.x + 80, box.y + 80);
  assert.ok(await page.isVisible("#selection-menu"));
  await page.locator("#selection-delete").tap();
  assert.ok(!await page.isVisible("#selection-menu"));
  assert.ok(await pixels() === right);
  await undo();
  assert.ok(await pixels() === both, "undo after menu deletion " + page.url());
  await write(loop);
  assert.ok(await selected(), "lasso before eraser " + page.url());
  await page.locator("#eraser").tap();
  assert.ok(!await selected(), "eraser did not dismiss selection " + page.url());
  assert.ok(await pixels() === right, "remaining ink after erase " + page.url());
  await undo();
  await page.click("#gestures");
  await page.uncheck("#gesture-scratch");
  await page.uncheck("#gesture-lasso");
  await page.click("#gestures-done");
  await write(loop);
  assert.ok(!await selected());
  await undo();
  await write(scratch);
  assert.ok(await pixels() !== right);
  await page.click("#gestures");
  await page.check("#gesture-scratch");
  await page.check("#gesture-lasso");
  await page.click("#gestures-done");
  await page.click("#clear");
  assert.ok(await pixels() === empty && await page.isDisabled("#undo"));
}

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
    await gestures(page, path.startsWith("demo"));
  }
  assert.deepEqual(errors, []);
  console.log("Gestures, pen, eraser, atomic undo, reset and reading controls passed");
}
(async () => {
  const browser = await chromium.launch();
  try { await check(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
