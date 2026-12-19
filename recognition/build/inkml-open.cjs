// Serve the ignored model directory as described in README.md.
// Open InkML and multi-line reading, in English and French: a synthetic
// three-line InkML file (fixtures/multiline.inkml, Cursive engine ink) opens
// on the demo pad with no upload, replays (pause, Space, speed), reads into
// three lines with line boxes in debug mode, and is scored against its truth
// annotation; generic InkML without times loads; malformed and oversized
// files are refused and leave the pad as it was; reduced motion shows the
// final ink. The Evaluate page reads the same file in its own panel.
// Set INKML_SHOTS to a directory to keep screenshots.
const assert = require("node:assert/strict");
const { mkdirSync, readFileSync } = require("node:fs");
const { join } = require("node:path");
const { chromium } = require("playwright");

const fixture = readFileSync(join(__dirname, "fixtures", "multiline.inkml"));
const shots = process.env.INKML_SHOTS;
if (shots) mkdirSync(shots, { recursive: true });
const shot = (page, name) => shots && page.screenshot({ path: join(shots, name + ".png"), fullPage: true });
// Opening reads the file asynchronously: wait for the text.
const until = (page, selector, re) => page.waitForFunction(([selector, source, flags]) =>
  new RegExp(source, flags).test(document.querySelector(selector)?.textContent ?? ""), [selector, re.source, re.flags]);
const file = (name, buffer) => ({ name, mimeType: "application/inkml+xml", buffer: Buffer.from(buffer) });
// Generic InkML: no trace format (X Y by default), no times, two lines of
// strokes far apart, in large device units.
const generic = `<ink xmlns="http://www.w3.org/2003/InkML">
  <annotation type="truth">il\nlit</annotation>
  <trace>1000 1000, 1000 3000</trace>
  <trace>1400 1000, 1400 3000, 1800 3000</trace>
  <trace>1000 9000, 1000 11000</trace>
  <trace>1400 9000, 1400 11000</trace>
  <trace>1800 8000, 1800 11000, 2200 11000</trace>
</ink>`;

async function demo(browser, locale) {
  const root = process.argv[2] || "http://127.0.0.1:8000/";
  const fr = locale.startsWith("fr");
  const context = await browser.newContext({ locale, viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  const errors = [], requests = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("request", request => requests.push(request.method()));

  await page.goto(new URL("recognition/demo/?local", root).href);
  await page.locator("#language:enabled").waitFor();
  await page.locator("#debug-mode").check();
  const open = page.locator("#open-inkml");
  assert.equal((await open.textContent()).trim(), fr ? "Ouvrir un InkML" : "Open InkML");

  // Open the synthetic three-line file: it replaces the pad and replays.
  await page.locator(".inkml-file").setInputFiles(file("multiline.inkml", fixture));
  await until(page, "#inkml-status", fr ? /multiline\.inkml ouvert\u202f: 21 traits/ : /Opened multiline\.inkml: 21 strokes/);
  const bar = page.locator("#inkml-replay");
  await bar.waitFor();
  assert.equal(await bar.getAttribute("data-state"), "playing");
  // Pause, then Space resumes; the speed goes to 4× for the rest.
  await bar.locator(".replay-toggle").click();
  assert.equal(await bar.getAttribute("data-state"), "paused");
  assert.equal((await bar.locator(".replay-toggle").textContent()).trim(), fr ? "▶ Rejouer" : "▶ Replay");
  await page.locator("h1").click();
  await page.keyboard.press("Space");
  assert.equal(await bar.getAttribute("data-state"), "playing");
  await bar.locator(".replay-speed").selectOption("4");
  await page.waitForFunction(() => document.querySelector("#inkml-replay").dataset.state === "done", null, { timeout: 60000 });

  // Three lines: the text with its line breaks, one candidate group per
  // line, three line boxes on the debug overlay and in the panel.
  await page.locator("#lines-best").waitFor();
  const text = await page.locator("#lines-text").textContent();
  assert.equal(text.split("\n").length, 3, text);
  assert.equal(await page.locator("#candidates > li.line-group").count(), 3);
  assert.equal((await page.locator("#candidates .line-title").first().textContent()).trim(), fr ? "Ligne 1" : "Line 1");
  assert.equal(await page.locator("#debug-overlay").getAttribute("data-lines"), "3");
  assert.equal(await page.locator("#debug-line-list li").count(), 3);
  assert(await page.locator("#debug-lines").isVisible());
  assert(await page.locator("#confirm").isHidden(), "the model gesture is for one word");

  // The truth annotation is the expected text, and the reading is scored.
  const truth = page.locator("#truth");
  assert(await truth.isVisible());
  assert.equal((await truth.locator("h3").textContent()).trim(), fr ? "Texte attendu (annoté)" : "Expected text (annotated)");
  assert.equal((await page.locator("#truth-text").textContent()).split("\n").length, 3);
  assert.match(await page.locator("#truth-score").textContent(), fr ? /CER|Lu exactement/ : /CER|Read exactly/);
  await shot(page, `demo-${locale}`);

  // Malformed, oversized and empty files are refused; the pad keeps its ink.
  for (const [name, body, message] of [
    ["bad.inkml", "<ink><trace>1 2, 3", fr ? /n’est pas un InkML valide/ : /isn’t valid InkML/],
    ["big.inkml", "<ink>" + " ".repeat(5 * 1024 * 1024) + "</ink>", fr ? /trop gros/ : /too large/],
    ["delta.inkml", `<ink xmlns="http://www.w3.org/2003/InkML"><trace>1 2, '1 '1</trace></ink>`, fr ? /codage/ : /encoding/],
    ["none.inkml", `<ink xmlns="http://www.w3.org/2003/InkML"><annotation type="truth">x</annotation></ink>`, fr ? /pas de tracé/ : /no ink/],
  ]) {
    await page.locator(".inkml-file").setInputFiles(file(name, body));
    await until(page, "#inkml-status", message);
    assert.equal(await page.locator("#debug-overlay").getAttribute("data-lines"), "3", name);
  }

  // Generic InkML without times: uniform replay, two lines read.
  await page.locator(".inkml-file").setInputFiles(file("generic.inkml", generic));
  await until(page, "#inkml-status", fr ? /Pas de canal de temps/ : /No time channel/);
  await page.waitForFunction(() => document.querySelector("#debug-overlay").dataset.lines === "2");
  assert.equal((await page.locator("#lines-text").textContent()).split("\n").length, 2);
  // Clear drops the opened file, its truth and the replay bar.
  await page.locator("#clear").click();
  assert(await bar.isHidden());
  assert(await truth.isHidden());

  assert.deepEqual(errors, []);
  assert(requests.every(method => method === "GET"), "nothing is uploaded");
  await context.close();
}

async function reduced(browser) {
  const root = process.argv[2] || "http://127.0.0.1:8000/";
  const context = await browser.newContext({ locale: "en-US", reducedMotion: "reduce" });
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  await page.goto(new URL("recognition/demo/?local", root).href);
  await page.locator(".inkml-file").setInputFiles(file("multiline.inkml", fixture));
  const bar = page.locator("#inkml-replay");
  await bar.waitFor();
  assert(await bar.locator(".replay-toggle").isDisabled());
  assert.match(await bar.textContent(), /reduced motion/);
  assert.notEqual(await bar.getAttribute("data-state"), "playing");
  await context.close();
}

async function evaluate(browser, locale) {
  const root = process.argv[2] || "http://127.0.0.1:8000/";
  const fr = locale.startsWith("fr");
  const context = await browser.newContext({ locale, viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(new URL("recognition/evaluate/?local", root).href);
  await page.locator(".inkml-file").setInputFiles(file("multiline.inkml", fixture));
  await page.locator("#inkml-replay").waitFor();
  await page.waitForFunction(() => document.querySelector("#inkml-view").dataset.lines, null, { timeout: 60000 });
  assert.equal(await page.locator("#inkml-view").getAttribute("data-lines"), "3");
  assert.equal((await page.locator("#inkml-reading").textContent()).split("\n").length, 3);
  assert.match(await page.locator("#inkml-lines").textContent(), fr ? /3 lignes/ : /3 lines/);
  assert.equal((await page.locator("#truth h3").textContent()).trim(), fr ? "Texte attendu (annoté)" : "Expected text (annotated)");
  assert.match(await page.locator("#truth-score").textContent(), /CER|exact/i);
  await shot(page, `evaluate-${locale}`);
  assert.deepEqual(errors, []);
  await context.close();
}

(async () => {
  const browser = await chromium.launch();
  try {
    for (const locale of ["en-US", "fr-FR"]) {
      await demo(browser, locale);
      await evaluate(browser, locale);
    }
    await reduced(browser);
  } finally {
    await browser.close();
  }
  console.log("Open InkML and multi-line reading checks passed.");
})().catch(error => {
  console.error(error);
  process.exit(1);
});
