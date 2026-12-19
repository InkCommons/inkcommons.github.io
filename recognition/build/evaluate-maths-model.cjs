// The "Math formulas" set of Evaluate recognition with the real M8.11 maths
// model (`just fetch-model`). Synthetic ink only: the demo's Formula example
// (« x ^ { 2 } + 1 » from the Cursive engine) is written for the first
// prompt, read by the model, rendered as MathML with its candidates, and
// scored on LaTeX tokens. The score itself does not matter here. Only the
// maths model loads, never the line model, and the ZIP records the reading
// with the model's revision and the LaTeX prior setting.
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { chromium } = require("playwright");

const demo = readFileSync(join(__dirname, "../demo/demo.js"), "utf8");
const example = JSON.parse(/const FORMULA_EXAMPLE = (\[.*\]);/.exec(demo)[1]);

async function check(browser) {
  const root = process.argv[2] || "http://127.0.0.1:8000/";
  const context = await browser.newContext({ viewport: { width: 1152, height: 900 }, locale: "en-US" });
  context.setDefaultTimeout(120000);
  const errors = [];
  const requests = [];
  context.on("request", request => requests.push(request.url()));
  const page = await context.newPage();
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(new URL("recognition/evaluate/?local&lang=en&set=maths&size=10&seed=5&adapt=1", root).href);
  await page.getByText("Model ready.").waitFor();
  await page.check("#input-confirm");
  await page.click("#start");
  const pad = page.locator("#pad");
  await pad.scrollIntoViewIfNeeded();
  const box = await pad.boundingBox();
  for (const [[x0, y0], ...rest] of example) {
    await page.mouse.move(box.x + x0, box.y + y0);
    await page.mouse.down();
    for (const [x, y] of rest) await page.mouse.move(box.x + x, box.y + y);
    await page.mouse.up();
  }
  await page.click("#read");
  await page.waitForFunction(() => document.querySelector("#counts").textContent.startsWith("1"));
  await page.click("#finish");
  await page.locator("#results").waitFor();
  assert.match(await page.innerText("#summary"), /^[01] of 1 read exactly · token error rate [\d.]+%$/);
  // The model's best reading, as MathML with its canonical LaTeX, and its candidates.
  const reading = await page.innerText("#table tbody tr:first-child td:nth-child(4) .formula-reading code >> nth=0");
  assert.match(reading, /^\S+( \S+)*$/, "LaTeX tokens");
  assert(await page.locator("#table tbody tr:first-child td:nth-child(4) math").count() >= 1);
  const count = await page.locator("#table tbody tr:first-child .formula-candidates li").count();
  assert(count >= 1 && count <= 5, String(count));
  // The adapt step stays off for formulas, even from an Adapt link.
  assert(await page.isHidden("#adaptation"));
  assert(await page.isVisible("#adapt-maths"));
  // Only the maths model was loaded: no line model weights, no language model.
  assert(requests.some(r => r.endsWith("/model/math/pairs.safetensors")));
  assert(!requests.some(r => /\/model\/(model\.safetensors|lm\/)/.test(r)), requests.filter(r => r.includes("/model/")).join("\n"));
  // The ZIP keeps the reading, with the model and the LaTeX prior setting.
  await page.$eval("#help", details => { details.open = true; });
  await page.check("#evaluation");
  await page.check("#licence");
  const pending = page.waitForEvent("download");
  await page.click("#export");
  const zip = await (await pending).path();
  const manifest = JSON.parse(execFileSync("python3", ["-c",
    "import sys, zipfile; print(zipfile.ZipFile(sys.argv[1]).read('manifest.json').decode())", zip], { encoding: "utf8" }));
  const read = manifest.samples[0].reading;
  assert.equal(read.latex, reading);
  assert.deepEqual(read.model, { id: "InkCommons/inkcommons-recognition-preview", revision: "local" });
  assert.equal(read.outputType, "formula");
  // The M8.11c LaTeX prior is on, at the weight the demo loads.
  assert.deepEqual(read.decoding, { maxCandidates: 5, latexPrior: true, priorWeight: 0.25 });
  assert.deepEqual(errors, []);
  await context.close();
  console.log(`Evaluate maths with the M8.11d model: « ${reading} » read, rendered and scored.`);
}

(async () => {
  const browser = await chromium.launch();
  try { await check(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
