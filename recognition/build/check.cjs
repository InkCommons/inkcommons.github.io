// Serve the ignored model directory as described in README.md.
const assert = require("node:assert/strict");
const { drawHi, drawEte } = require("./ink.cjs");
const { chromium } = require("playwright");

async function check(browser) {
  const { continuousRun, fuseLine } = await import("../demo/fusion.mjs");
  const fragment = (box, id) => ({ box, strokes: [id] });
  const a = fragment([0, 0, 10, 10], 0);
  assert(continuousRun([a, fragment([9, 4, 20, 14], 1)]));
  assert(!continuousRun([a, fragment([0, 12, 10, 22], 1)]));
  assert(!continuousRun([a, fragment([24, 4, 34, 14], 1)]));
  assert(!continuousRun([a, fragment([9, 4, 20, 14], 2)]));

  // Exercise reranking, hard alphabet constraints and review separately.
  const strokes = [[{ x: 1, y: 2, t: 99, pressure: 0.3 }]];
  // Auto routes the line using the first pen suggestion, even if the
  // character set includes units. A single uncertain glyph is insufficient.
  for (const [type, text, expected] of [
    ["auto", "s1ze", "text"], ["auto", "T2-3", "numbers"],
    ["text", "T2-3", "text"], ["number", "3", "numbers"],
  ]) {
    let selected;
    const read = (_, { mode }) => {
      selected = mode;
      return { candidates: [text], probabilities: [1] };
    };
    const result = { candidates: [{ text, score: 1 }] };
    assert.equal(fuseLine(read, strokes, "fr", type, result), "fusion");
    assert.equal(selected, expected);
  }
  const pen = { candidates: [{ text: "1", score: 1, spans: [0] }] };
  const proposal = (xml, { mode }) => {
    assert.equal(mode, "numbers");
    assert.match(xml, /<trace>1 2<\/trace>/);
    return { candidates: ["1", "l"], probabilities: [0.2, 0.8] };
  };
  const constrained = structuredClone(pen);
  assert.equal(fuseLine(proposal, strokes, "en", "number", constrained), "fusion");
  assert.deepEqual(constrained.candidates, [{ text: "1", score: 0.2, spans: [0] }]);
  const decision = { candidates: ["1", "l"], probabilities: [0.2, 0.8] };
  const open = structuredClone(pen);
  assert.equal(fuseLine(() => decision, strokes, "fr", "auto", open), "fusion");
  assert.deepEqual(open.candidates.map(c => c.text), ["l", "1"]);
  assert.equal(fuseLine(() => ({ ...decision, review: true }), strokes, "en", "auto", pen), "review");
  assert.equal(fuseLine(() => ({ candidates: ["l"] }), strokes, "fr", "number", pen), "mask");
  assert.equal(fuseLine(() => { throw new RangeError(); }, strokes, "en", "auto", pen), "limit");
  assert.deepEqual(pen.candidates, [{ text: "1", score: 1, spans: [0] }]);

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
  assert.equal(downloads.filter(name => name === "reader.wasm").length, 1);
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
  // The combined reader reranks the last two pen candidates.
  assert.equal(await page.locator("#reading-method").getAttribute("data-method"), "fusion");
  assert.deepEqual(await page.locator("#candidates bdi").allTextContents(), ["hi", "ni", "Mi", "vi"]);
  assert.equal(scores[0], 0.855);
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
  // Corrupted bytes must not execute. Keep a visible pen-only result
  // and allow the next explicit reading to retry the verified module.
  await canadian.route("**/model/fusion/reader.wasm", route => route.fulfill({ body: "bad bytes" }), { times: 1 });
  await drawHi(french);
  await french.locator('#reading-method[data-method="offline"]').waitFor();
  assert.equal(await french.locator("#candidates bdi").first().textContent(), "hi");
  await french.click("#recognise");
  await french.locator('#reading-method[data-method="fusion"]').waitFor();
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
