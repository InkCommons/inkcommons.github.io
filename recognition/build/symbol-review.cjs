// Exercise writer confirmation using synthetic strokes only.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { createHash } = require("node:crypto");
const { readFile } = require("node:fs/promises");

async function check(browser) {
  const page = await browser.newPage({ viewport: { width: 720, height: 900 } });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(new URL("/recognition/capture/?lang=en", process.argv[2]).href);
  await page.context().setOffline(true);
  await page.selectOption("#list", "math");
  await page.selectOption("#set", "1");
  await page.getByRole("radio", { name: "Trackpad" }).check();
  await page.click("#start");
  const pad = page.locator("#pad");
  await pad.scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);
  const b = await pad.boundingBox();
  for (let i = 0; i < 7; i++) {
    await page.mouse.move(b.x + 30 + 22*i, b.y + 60);
    await page.mouse.down();
    if (i !== 6) await page.mouse.move(b.x + 40 + 22*i, b.y + 99, { steps: 4 });
    await page.mouse.up();
  }
  await page.check("#shown");
  await page.click("#confirm");
  await page.click("#review-panel summary");
  assert(await page.isVisible("#review-open"));
  await page.click("#review-open");
  const marks = page.locator("#review-traces button");
  assert.equal(await marks.count(), 7);
  assert(await page.isDisabled("#review-next"));
  await marks.nth(1).click();
  await page.click("#review-next");
  await page.click("#review-undo");
  assert.equal(await marks.nth(1).getAttribute("aria-pressed"), "true");
  await marks.nth(1).click();
  for (let i=0; i<6; i++) {
    if (i) assert(await marks.nth(i-1).isDisabled());
    await marks.nth(i).click();
    if (i===5) {
      assert(await page.isDisabled("#review-next"));
      await marks.nth(6).click();
    }
    await page.click("#review-next");
  }
  assert(await page.isHidden("#review-dialog"));
  assert(await page.isDisabled("#review-save"));
  const file = async id => {
    const [download] = await Promise.all([page.waitForEvent("download"),page.click(id)]);
    return readFile(await download.path());
  };
  const zip = await file("#export");
  const review = JSON.parse((await file("#review-save")).toString());
  assert.equal(review.zipSha256, createHash("sha256").update(zip).digest("hex"));
  assert.deepEqual(review.samples, [{id:"formula-0001",prompt:"m01",
    symbols: Array.from({length:6}, (_,symbol)=>({symbol,traces:symbol===5?["t5","t6"]:["t"+symbol]}))}]);
  await page.click("#review-open");
  await page.keyboard.press("Escape");
  assert(await page.isEnabled("#review-save"));
  await page.check("#licence");
  assert(await page.isDisabled("#review-save"));
  await page.check("#evaluation");
  const eligible = await file("#export");
  const attached = await file("#review-save");
  assert.notEqual(review.zipSha256, JSON.parse(attached).zipSha256);
  if (process.env.SYMBOL_REVIEW_DIR) {
    const {writeFile} = require("node:fs/promises");
    const {join} = require("node:path");
    for (const [file,bytes] of Object.entries({"personal.zip":zip,"personal.json":JSON.stringify(review),
      "capture.zip":eligible,"review.json":attached})) {
      await writeFile(join(process.env.SYMBOL_REVIEW_DIR,file),bytes,{flag:"wx",mode:0o600});
    }
  }
  await page.uncheck("#evaluation");
  assert(await page.isDisabled("#review-save"));
  page.once("dialog", dialog => dialog.accept());
  await page.click("#delete");
  assert(await page.isHidden("#review-open"));
  assert.equal(await marks.count(), 0);
  assert.deepEqual(errors, []);
  console.log("Writer review, dot, delayed stroke, undo, ZIP binding, reset and offline download passed.");
}
(async () => {
  const browser = await chromium.launch();
  try { await check(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
