// Serve the ignored model directory as described in README.md.
// Synthetic digits from the Cursive engine, read back in Number mode.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");

const NUMBER = "2318";

async function check(browser) {
  const root = process.argv[2] || "http://127.0.0.1:8000/";
  const page = await browser.newPage({ locale: "en-US", viewport: { width: 1152, height: 840 } });
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(new URL("recognition/demo/?local", root).href);
  await page.getByText(/Readings update/).waitFor();
  assert.equal(await page.inputValue("#output-type"), "auto");
  assert.deepEqual(await page.locator("#output-type option").allTextContents(),
    ["Automatic", "Text", "Number", "Alphanumeric", "Inline maths", "Formula (maths)"]);
  await page.selectOption("#output-type", "number");

  // The engine's connected hand is held out from training. No personal ink.
  const strokes = await page.evaluate(async text => {
    const { createSchoolReplay } = await import("../school/school-replay.mjs");
    const wasm = await (await fetch("../school/school-replay.wasm")).arrayBuffer();
    const engine = await createSchoolReplay(wasm);
    const { inkml } = await engine.replay({ text, hand: "connected" });
    const doc = new DOMParser().parseFromString(inkml, "application/xml");
    return [...doc.getElementsByTagName("trace")].map(trace => trace.textContent.trim()
      .split(",").map(point => point.trim().split(/\s+/).slice(0, 2).map(Number)));
  }, NUMBER);
  assert(strokes.length > 0);

  // Fit the line into the pad, keeping its proportions, with y pointing down.
  const pad = page.locator("#pad");
  await pad.scrollIntoViewIfNeeded();
  const box = await pad.boundingBox();
  const all = strokes.flat();
  const [minX, maxX] = [Math.min(...all.map(p => p[0])), Math.max(...all.map(p => p[0]))];
  const [minY, maxY] = [Math.min(...all.map(p => p[1])), Math.max(...all.map(p => p[1]))];
  const scale = Math.min(0.8 * box.width / (maxX - minX), 0.5 * box.height / (maxY - minY));
  const at = ([x, y]) => [box.x + 0.1 * box.width + (x - minX) * scale, box.y + 0.25 * box.height + (y - minY) * scale];
  for (const stroke of strokes) {
    const [first, ...rest] = stroke.map(at);
    await page.mouse.move(...first);
    await page.mouse.down();
    for (const point of rest) await page.mouse.move(...point);
    await page.mouse.up();
  }

  const first = page.locator("#candidates bdi").first();
  await first.waitFor();
  const readings = await page.locator("#candidates bdi").allTextContents();
  assert(readings.every(text => /^[0-9 ,.+-]*$/.test(text)), `Number mode emitted ${readings}`);
  assert.equal(readings[0], NUMBER);
  assert.equal(await page.locator("#reading-method").getAttribute("data-method"), "fusion");

  // Switching back to automatic re-reads the same ink.
  await page.selectOption("#output-type", "auto");
  await page.locator("#candidates bdi").first().waitFor();
  assert.deepEqual(errors, []);
  console.log(`Synthetic « ${NUMBER} » read back in Number mode.`);
}

(async () => {
  const browser = await chromium.launch();
  try { await check(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
