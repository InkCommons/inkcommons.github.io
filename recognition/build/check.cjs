// Serve the ignored model directory as described in README.md.
const assert = require("node:assert/strict");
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
  const { x, y } = await pad.boundingBox();
  // Synthetic “hi” with separate pen lifts before the i and its dot.
  for (const stroke of [
    [[50, 30], [48, 80], [47, 125], [48, 90], [57, 76], [67, 74], [76, 85], [77, 118], [81, 124], [90, 123], [100, 115]],
    [[102, 78], [101, 113], [103, 122], [110, 126], [117, 122]],
    [[104, 52], [105, 51]],
  ]) {
    const [[startX, startY], ...rest] = stroke;
    await page.mouse.move(x + startX, y + startY);
    await page.mouse.down();
    for (const [dx, dy] of rest) await page.mouse.move(x + dx, y + dy);
    await page.mouse.up();
  }
  await recognise.click();
  await first.waitFor();
  const word = (await first.textContent()).trim();
  assert(word);
  const scores = (await page.locator("#candidates span").allTextContents()).map(Number);
  assert(scores.length > 1 && scores.length <= 5);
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
