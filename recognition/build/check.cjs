// Serve the ignored model directory as described in README.md.
const assert = require("node:assert/strict");
const { drawHi, drawEte } = require("./ink.cjs");
const { chromium } = require("playwright");

async function check(browser) {
  const root = process.argv[2] || "http://127.0.0.1:8000/";
  const page = await browser.newPage({ locale: "en-US", viewport: { width: 1152, height: 840 } });
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const context = page.context();
  const pad = page.locator("#pad");
  const recognise = page.getByRole("button", { name: "Recognise" });
  const first = page.locator("#candidates bdi").first();
  const ink = () => pad.evaluate(canvas => {
    const ctx = canvas.getContext("2d");
    return ctx.getImageData(0, 0, canvas.width, canvas.height).data.some(value => value);
  });

  // Exercise an unreachable model and retry with the real local bundle.
  const downloads = [];
  context.on("request", request => {
    const path = new URL(request.url()).pathname;
    if (path.includes("/model/") || path.endsWith(".wasm")) downloads.push(path.split("/").pop());
  });
  await context.route("**/en-4.lm", route => route.abort(), { times: 1 });
  await page.goto(new URL("recognition/demo/?local", root).href);
  await page.locator("#retry").waitFor();
  assert.match(await page.getByRole("status").innerText(), /model couldn’t load/);
  assert(await recognise.isDisabled());
  await page.click("#retry");
  await page.getByText(/Readings update/).waitFor();
  assert.equal(await page.inputValue("#language"), "en");
  assert.deepEqual(downloads.sort(), ["en-4.lm", "en-4.lm", "model.alphabet.txt", "model.safetensors", "recognizer.wasm"]);

  // Re-decode the same strokes with each LM, without downloading the base twice.
  await drawEte(page);
  assert.equal(await first.textContent(), "été");
  downloads.length = 0;
  await page.selectOption("#language", "fr");
  assert.equal(await first.textContent(), "été");
  assert.deepEqual(downloads, ["fr-4.lm"]);

  const requests = [];
  context.on("request", request => requests.push(request.url()));
  await context.setOffline(true);
  await page.selectOption("#language", "en");
  assert.equal(await first.textContent(), "été");
  await page.click("#clear");
  await drawHi(page);
  await recognise.click();
  await first.waitFor();
  const word = (await first.textContent()).trim();
  assert.equal(word, "hi");
  const scores = (await page.locator("#candidates span").allTextContents()).map(Number);
  // The M2.10 preview beam returns these four alternatives for the fixture.
  assert.deepEqual(await page.locator("#candidates bdi").allTextContents(), ["hi", "ni", "vi", "Mi"]);
  assert.equal(scores[0], 0.973);
  assert(scores.every((s, i) => s >= 0 && s <= (i ? scores[i - 1] : 1)));
  // The guide size changes only the guides: the same ink reads the same,
  // whether the size changes under it or the ink is written at another size.
  const readings = async () => {
    await recognise.click();
    await first.waitFor();
    return [await page.locator("#candidates bdi").allTextContents(), await page.locator("#candidates span").allTextContents()];
  };
  const reference = await readings();
  for (const preset of ["small", "large"]) {
    await page.selectOption("#guide-preset", preset);
    assert.deepEqual(await readings(), reference, preset);
  }
  await page.locator("#guide-size").fill("40");
  await page.click("#clear");
  await drawHi(page);
  assert.deepEqual(await readings(), reference, "written with a 40 px x-height");
  await page.selectOption("#guide-preset", "default");
  await page.getByRole("radio", { name: "Dark" }).check();
  await page.setViewportSize({ width: 360, height: 800 });
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert(await ink());
  await page.click("#undo");
  await first.waitFor(); // Automatic recognition after editing.
  assert(await ink());
  await page.click("#clear");
  assert.equal(await ink(), false);
  assert.equal(await first.count(), 0);
  assert(await recognise.isDisabled());
  await page.locator("#sample").press("Enter");
  await first.waitFor();
  assert.deepEqual(requests, []);
  await context.setOffline(false);

  const canadian = await browser.newContext({ locale: "fr-CA" });
  const french = await canadian.newPage();
  await french.goto(page.url());
  await french.getByText(/La lecture se met à jour/).waitFor();
  assert.equal(await french.inputValue("#language"), "fr");
  await french.selectOption("#language", "en");
  await french.getByText(/La lecture se met à jour/).waitFor();
  await french.reload();
  await french.getByText(/La lecture se met à jour/).waitFor();
  assert.equal(await french.inputValue("#language"), "en");
  const fresh = await canadian.newPage();
  await fresh.goto(page.url());
  assert.equal(await fresh.inputValue("#language"), "fr");
  assert.deepEqual(errors, []);
  console.log("English and French recognition, session preference and offline switching passed.");
}

(async () => {
  const browser = await chromium.launch();
  try { await check(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
