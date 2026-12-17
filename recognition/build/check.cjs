// Serve the ignored model directory as described in README.md.
const assert = require("node:assert/strict");
const drawHi = require("./ink.cjs");
const { chromium } = require("playwright");

async function check(browser) {
  const root = process.argv[2] || "http://127.0.0.1:8000/";
  const page = await browser.newPage({ viewport: { width: 1152, height: 840 } });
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
  await context.route("**/en-4.lm", route => route.abort(), { times: 1 });
  await page.goto(new URL("recognition/demo/?local", root).href);
  await page.locator("#retry").waitFor();
  assert.match(await page.getByRole("status").innerText(), /model couldn’t load/);
  assert(await recognise.isDisabled());
  await page.click("#retry");
  await page.getByText(/Readings update/).waitFor();

  const requests = [];
  context.on("request", request => requests.push(request.url()));
  await context.setOffline(true);
  await drawHi(page);
  await recognise.click();
  await first.waitFor();
  const word = (await first.textContent()).trim();
  assert.equal(word, "hi");
  const scores = (await page.locator("#candidates span").allTextContents()).map(Number);
  // The preview beam returns these four alternatives for the fixture.
  assert.deepEqual(await page.locator("#candidates bdi").allTextContents(), ["hi", "ni", "mi", "ho"]);
  assert.equal(scores[0], 0.704);
  assert(scores.every((s, i) => s >= 0 && s <= (i ? scores[i - 1] : 1)));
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
  assert.deepEqual(errors, []);
  console.log("Offline handwriting recognition passed. Top candidate:", word);
}

(async () => {
  const browser = await chromium.launch();
  try { await check(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
