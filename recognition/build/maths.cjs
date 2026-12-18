// Serve the ignored model directory as described in README.md, with lm/math-5.lm.
// Synthetic « x + 1 » from the Cursive engine: inline maths and alphanumeric
// download the maths LM once, on first use, and decode with it (ADR 0032).
// Automatic keeps the prose LM and Number reads without an LM.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");

const TEXT = "x + 1";

async function check(browser) {
  const root = process.argv[2] || "http://127.0.0.1:8000/";
  const page = await browser.newPage({ locale: "en-US", viewport: { width: 1152, height: 840 } });
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const downloads = [];
  page.context().on("request", request => {
    const path = new URL(request.url()).pathname;
    if (path.includes("/model/")) downloads.push(path.split("/").pop());
  });
  const settings = page.locator("#debug-model");
  // Wait until the debug panel describes a read of this type, then return it.
  const readAs = async type => {
    await page.waitForFunction(type => {
      const text = document.querySelector("#debug-model").innerText;
      return new RegExp(`Read as\\s+${type}\\b`).test(text);
    }, type);
    await page.locator("#candidates bdi").first().waitFor();
    return settings.innerText();
  };

  await page.goto(new URL("recognition/demo/?local&lang=en&debug=1", root).href);
  await page.getByText(/Readings update/).waitFor();
  assert.equal(await page.inputValue("#output-type"), "auto");

  // The engine's connected hand is held out from training. No personal ink.
  const strokes = await page.evaluate(async text => {
    const { createSchoolReplay } = await import("../school/school-replay.mjs");
    const wasm = await (await fetch("../school/school-replay.wasm")).arrayBuffer();
    const engine = await createSchoolReplay(wasm);
    const { inkml } = await engine.replay({ text, hand: "connected" });
    const doc = new DOMParser().parseFromString(inkml, "application/xml");
    return [...doc.getElementsByTagName("trace")].map(trace => trace.textContent.trim()
      .split(",").map(point => point.trim().split(/\s+/).slice(0, 2).map(Number)));
  }, TEXT);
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

  // Automatic uses the English LM at order 4. Number uses no LM. Neither
  // downloads the maths LM.
  assert.match(await readAs("auto"), /Language model\s+Order 4, weight 0\.35/);
  await page.selectOption("#output-type", "number");
  assert.match(await readAs("number"), /Language model\s+None/);
  assert(!downloads.includes("math-5.lm"), `maths LM downloaded early: ${downloads}`);

  // Inline maths downloads the maths LM once and decodes with its defaults.
  await page.selectOption("#output-type", "inline-math");
  const inline = await readAs("inline-math");
  assert.match(inline, /Language model\s+Order 5, weight 0\.35/);
  assert.match(inline, /Bonuses\s+Word 0\.00, letter 0\.50/);
  assert.equal((await page.locator("#candidates bdi").allTextContents())[0], TEXT);
  assert.deepEqual(downloads.filter(name => name === "math-5.lm"), ["math-5.lm"]);

  // Alphanumeric reuses it without downloading it again.
  await page.selectOption("#output-type", "alphanumeric");
  assert.match(await readAs("alphanumeric"), /Language model\s+Order 5, weight 0\.35/);
  const codes = await page.locator("#candidates bdi").allTextContents();
  assert(codes.every(text => /^[A-Za-z0-9 ./-]*$/.test(text)), `Alphanumeric emitted ${codes}`);
  assert.deepEqual(downloads.filter(name => name === "math-5.lm"), ["math-5.lm"]);

  // Back to automatic: the prose LM again.
  await page.selectOption("#output-type", "auto");
  assert.match(await readAs("auto"), /Language model\s+Order 4, weight 0\.35/);
  assert.deepEqual(errors, []);
  console.log(`Synthetic « ${TEXT} » read in Inline maths with the maths LM, downloaded once.`);
}

(async () => {
  const browser = await chromium.launch();
  try { await check(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
