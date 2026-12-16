const assert = require("node:assert/strict");
const { chromium } = require("playwright");

async function check(browser) {
  const page = await browser.newPage({ viewport: { width: 1920, height: 980 } });
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  const url = process.argv[2] || "http://127.0.0.1:8000/cursive/";
  await page.goto(new URL("#a4", url).href);
  await page.locator("#guide").waitFor();
  assert.ok(await page.locator("main").evaluate(el => el.clientWidth >= 1600));
  assert.equal(await page.inputValue("#format"), "a4");
  assert.ok(await page.isChecked("#seyes"));
  const text = page.locator("#text");
  await text.fill("la maison est\njolie mais");
  for (const [format, width, height] of [["a4", 2100, 2970], ["notebook", 1700, 2200]]) {
    await page.selectOption("#format", format);
    assert.deepEqual(await page.evaluate(() => [
      paper.width, paper.height, scene.pixelsHigh, scene.baselines,
    ]), [width, height, height, [200, 280]]);
    const points = await page.evaluate(() => scene.points);
    await page.selectOption("#zoom", "width");
    assert.ok(await page.evaluate(() => paper.clientWidth >= 1500));
    assert.deepEqual(await page.evaluate(() => scene.points), points);
    await page.selectOption("#zoom", "page");
    await page.check('[name=paper][value=squares]');
    assert.deepEqual(await page.evaluate(() => scene.baselines), [200, 300]);
    await page.check("#seyes");
  }

  const popup = page.waitForEvent("popup");
  await page.click("#separate");
  const display = await popup;
  assert.ok(await page.locator("#preview-window").isHidden());
  const output = display.locator("canvas");
  const snapshot = () => output.evaluate(c => c.toDataURL());
  const before = await snapshot();
  await text.fill("Une nouvelle phrase.");
  assert.notEqual(await snapshot(), before);
  await page.click("#project");
  assert.ok(await page.locator("#preview-window").isVisible());
  assert.equal(page.context().pages().length, 2);
  await text.fill("a" + "\n".repeat(24) + "b");
  assert.ok(await page.evaluate(() =>
    scene.pixelsHigh > paper.height && scene.baselines.at(-1) > sheet.height &&
    [paper, projection.canvas].every(c => c.parentNode.parentNode.scrollTop > 0),
  ));
  await page.locator("#time").fill("0");
  assert.ok(await page.evaluate(() =>
    [paper, projection.canvas].every(c => c.parentNode.parentNode.scrollTop === 0),
  ));
  await page.click("#separate");
  await display.close();
  await page.waitForSelector("#preview-window");
  assert.equal(await page.getAttribute("#here", "aria-pressed"), "true");
  await page.setViewportSize({ width: 320, height: 700 });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.selectOption("#format", "");
  assert.ok(await page.locator("#zoom").isHidden());
  assert.deepEqual(errors, []);
  console.log("Notebook formats, line spacing, zoom, projection and page breaks passed.");
}

(async () => {
  const browser = await chromium.launch();
  try { await check(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
