// Resume a partial review offline using a synthetic ZIP and the site's writer.
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { readFile, writeFile } = require("node:fs/promises");
const { join } = require("node:path");
const { chromium } = require("playwright");

async function check(browser) {
  const page = await browser.newPage({ locale: "fr-FR", viewport: { width: 720, height: 900 } });
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(new URL("/recognition/capture/?list=math&lang=fr", process.argv[2]).href);
  const zip = Buffer.from(await page.evaluate(async () => {
    const { writeMathZip } = await import("/recognition/capture/math-export.mjs?v=10");
    const samples = [10, 8].map((length, i) => {
      const start = Date.UTC(2026, 0, 1, 0, 0, i);
      return {
        prompt: i ? "d02" : "d01", confirmed: true, lang: "fr",
        startedAt: new Date(start).toISOString(),
        endedAt: new Date(start + (length - 1) * 20 + 10).toISOString(),
        strokes: Array.from({ length }, (_, j) => ({
          pointerType: "pen",
          points: [
            { x: 10 * j, y: 10, t: 20 * j, pressure: 0.5 },
            { x: i === 1 && j === 7 ? 0 : 10 * j + 5,
              y: i === 1 && j === 7 ? 10 : 30, t: 20 * j + 10, pressure: 0 },
          ],
        })),
      };
    });
    const blob = writeMathZip({
      set: 2, licenceAccepted: true, samples,
      contributor: { credit: "anonymous", uses: { evaluation: true, training: false } },
    });
    return [...new Uint8Array(await blob.arrayBuffer())];
  }));
  await page.context().setOffline(true);
  const archive = { name: "original.zip", mimeType: "application/zip", buffer: zip };
  const selectFiles = async (buffer, suggestions) => {
    if (!await page.isVisible("#review-zip")) await page.click("#review-resume summary");
    await page.setInputFiles("#review-zip", archive);
    await page.setInputFiles("#review-json", buffer ?
      { name: "review.json", mimeType: "application/json", buffer } : []);
    if (suggestions) {
      await page.waitForSelector("#review-suggestions");
      await page.setInputFiles("#review-suggestions",
        { name: "suggestions.json", mimeType: "application/json", buffer: suggestions });
    }
  };
  const open = async (buffer, suggestions) => {
    await selectFiles(buffer, suggestions);
    await page.click("#review-load");
  };
  const save = async () => {
    const [download] = await Promise.all([page.waitForEvent("download"), page.click("#review-save")]);
    return readFile(await download.path());
  };
  const close = async () => {
    await page.click("#review-close");
    await page.waitForSelector("#setup");
    assert(await page.isHidden("#review-archive"));
    assert(await page.isHidden("#session"));
    assert.equal(await page.locator("#review-sample option").count(), 0);
    assert.equal(await page.locator("#review-traces button").count(), 0);
  };
  const marks = page.locator("#review-traces button");
  const symbols = groups => groups.map((group, symbol) => ({
    symbol, traces: [...group].sort((a, b) => a - b).map(i => "t" + i),
  }));
  const selected = () => marks.evaluateAll(buttons => buttons.flatMap((button, i) =>
    button.getAttribute("aria-pressed") === "true" ? [i] : []));
  const assign = async groups => {
    await page.click("#review-open");
    assert(await page.isHidden("#review-unconfirmed"));
    assert.deepEqual(await selected(), []);
    assert.equal(await marks.count(), groups.flat().length);
    for (const group of groups) {
      for (const stroke of group) await marks.nth(stroke).click();
      await page.click("#review-next");
    }
    await page.waitForSelector("#review-dialog", { state: "hidden" });
    return symbols(groups);
  };

  await open();
  await page.waitForSelector("#review-archive");
  assert(await page.isHidden("#setup"));
  assert(await page.isHidden("#session"));
  assert(await page.isDisabled("#review-save"));
  const first = await assign([[9, 0], [1], [2], [3], [4], [5], [6], [7], [8]]);
  const partial = await save();
  const expected = {
    format: "inkcommons-symbol-review/1",
    zipSha256: createHash("sha256").update(zip).digest("hex"),
    samples: [{ id: "formula-0001", prompt: "d01", symbols: first }],
  };
  assert.deepEqual(JSON.parse(partial), expected);
  await close();

  await open(Buffer.from(JSON.stringify({ ...expected, zipSha256: "0".repeat(64) })));
  await page.waitForSelector("#review-load-error");
  assert(await page.isVisible("#setup"));
  assert(await page.isHidden("#review-archive"));
  await open(partial);
  await page.waitForSelector("#review-archive");
  const picker = page.locator("#review-sample");
  assert.equal(await picker.evaluate(el => el.selectedIndex), 1);
  await picker.selectOption({ index: 0 });
  await page.click("#review-open");
  assert.equal(await marks.nth(0).getAttribute("aria-pressed"), "true");
  assert.equal(await marks.nth(9).getAttribute("aria-pressed"), "true");
  await marks.nth(9).click();
  await page.click("#review-cancel");
  assert.deepEqual(JSON.parse(await save()), expected);

  await picker.selectOption({ index: 1 });
  // The last pen stroke belongs to the first symbol, the fraction bar.
  const second = await assign([[7], [0], [1], [2, 3], [4], [5], [6]]);
  expected.samples.push({ id: "formula-0002", prompt: "d02", symbols: second });
  const complete = await save();
  assert.deepEqual(JSON.parse(complete), expected);
  await close();

  // Both proposals deliberately disagree with the human review.
  const suggestions = Buffer.from(JSON.stringify({
    format: "inkcommons-symbol-suggestions/1", zipSha256: expected.zipSha256,
    models: { pairs: "a".repeat(64), context: "b".repeat(64),
      pairsAlphabet: "c".repeat(64), contextAlphabet: "d".repeat(64) },
    samples: [
      { id: "formula-0001", prompt: "d01", symbols: symbols([[0], [1, 9], [2], [3], [4], [5], [6], [7], [8]]) },
      { id: "formula-0002", prompt: "d02", symbols: symbols([[0], [7], [1], [2, 3], [4], [5], [6]]) },
    ],
  }));
  await open(null, suggestions);
  await page.waitForSelector("#review-archive");
  assert(await page.isDisabled("#review-save"));
  await page.click("#review-open");
  assert(await page.isVisible("#review-unconfirmed"));
  assert.deepEqual(await selected(), [0]);
  await page.click("#review-next");
  assert.deepEqual(await selected(), [1, 9]);
  await page.click("#review-cancel");
  assert(await page.isDisabled("#review-save"));
  assert.doesNotMatch(await picker.textContent(), /✓/);
  await close();

  await open(partial, suggestions);
  await page.waitForSelector("#review-archive");
  assert.equal(await picker.evaluate(el => el.selectedIndex), 1);
  assert.deepEqual(JSON.parse(await save()), JSON.parse(partial));
  await picker.selectOption({ index: 0 });
  await page.click("#review-open");
  assert(await page.isHidden("#review-unconfirmed"));
  assert.deepEqual(await selected(), [0, 9]);
  await page.click("#review-cancel");

  // Correct the fraction bar. Its stroke must disappear from the next suggestion.
  await picker.selectOption({ index: 1 });
  await page.click("#review-open");
  assert(await page.isVisible("#review-unconfirmed"));
  assert.deepEqual(await selected(), [0]);
  await marks.nth(0).click();
  await marks.nth(7).click();
  await page.click("#review-next");
  assert.deepEqual(await selected(), []);
  assert(await marks.nth(7).isDisabled());
  assert(await page.isDisabled("#review-next"));
  await marks.nth(0).click();
  for (const { traces } of second.slice(1)) {
    assert(await page.isVisible("#review-unconfirmed"));
    assert.doesNotMatch(await picker.locator("option").nth(1).textContent(), /✓/);
    assert.deepEqual(await selected(), traces.map(id => Number(id.slice(1))));
    await page.click("#review-next");
  }
  assert(await page.isHidden("#review-dialog"));
  assert.deepEqual(JSON.parse(await save()), expected);
  await close();

  // Starting a recording discards even a preview that was never opened.
  await selectFiles(partial, suggestions);
  assert(await page.isEnabled("#review-load"));
  await page.check('input[name="input-method"][value="trackpad"]');
  await page.click("#start");
  assert(await page.isDisabled("#export"));
  assert(await page.isHidden("#review-panel"));
  assert.equal(await page.isChecked("#licence"), false);
  assert.equal(await page.isChecked("#evaluation"), false);
  assert(await page.isDisabled("#review-load"));
  page.once("dialog", dialog => dialog.accept());
  await page.click("#delete");
  await page.selectOption("#list", "math");
  if (!await page.isVisible("#review-zip")) await page.click("#review-resume summary");
  for (const id of ["zip", "json", "suggestions"]) {
    assert.equal(await page.locator("#review-" + id).evaluate(input => input.files.length), 0);
  }
  assert(await page.isHidden("#review-suggestions-label"));
  assert(await page.isHidden("#review-load-error"));
  assert(await page.isDisabled("#review-load"));
  assert.deepEqual(errors, []);

  if (process.env.SYMBOL_REVIEW_DIR) {
    for (const [file, bytes] of [["resume.zip", zip], ["resume.json", complete]]) {
      await writeFile(join(process.env.SYMBOL_REVIEW_DIR, file), bytes, { flag: "wx", mode: 0o600 });
    }
  }
  console.log("Offline resume, ZIP binding, cancellation, delayed fraction bar and editable suggestions passed.");
}

(async () => {
  const browser = await chromium.launch();
  try { await check(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
