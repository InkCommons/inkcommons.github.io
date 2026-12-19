// Evaluate's maths view, in English and French, with a stand-in for the
// demo worker (offline, as in CI): "Your run" renders the prompt and the
// reading as MathML inline, the LaTeX on hover; a reading that isn't valid
// LaTeX shows its tokens with an "unreadable" note, there and in the table;
// the prompt header never overlaps a tall rendered prompt, in light and dark
// themes. Full screen, for every set: on and off, the pad at its own height, writing,
// reading and the next prompt inside, "3 / 40", the folding run panel, and
// the run and ink kept after leaving. Synthetic ink only.
const assert = require("node:assert/strict");
const { mkdirSync } = require("node:fs");
const { join } = require("node:path");
const { chromium } = require("playwright");
const { assertMathFont } = require("./math-font.cjs");

// Set EVALUATE_SHOTS to a directory to keep screenshots.
const shots = process.env.EVALUATE_SHOTS;
if (shots) mkdirSync(shots, { recursive: true });
const shot = (page, name) => shots && page.screenshot({ path: join(shots, name + ".png") });

const INVALID = "\\sqrt { x ) = 0 }";
// One stroke at x = 20 + 10·i reads prompt i exactly; two strokes read an
// unbalanced formula, with no MathML. Other types read "ok".
const fakeWorker = (latex, mathml) => `
const latex = ${JSON.stringify(latex)}, mathml = ${JSON.stringify(mathml)};
const model = { id: "InkCommons/inkcommons-recognition-preview", revision: "local" };
self.onmessage = ({ data }) => {
  if ("local" in data) { self.postMessage({ ready: true }); return; }
  const { revision, strokes, outputType } = data;
  if (outputType !== "formula") {
    self.postMessage({ revision, result: { candidates: [{ text: "ok", score: 1 }] }, model, decoding: {} });
    return;
  }
  const i = Math.round((strokes[0][0].x - 20) / 10);
  const candidates = strokes.length === 1 ? [{ latex: latex[i], mathml: mathml[i], score: 0.9 }]
    : [{ latex: ${JSON.stringify(INVALID)}, mathml: null, score: 0.5 }];
  self.postMessage({ revision, result: { kind: "math", version: 1, candidates }, ms: 1, model,
    decoding: { maxCandidates: 5, latexPrior: false, priorWeight: null } });
};`;

async function write(page, x, strokes = 1) {
  let box;
  for (let last = null; ; last = box.y) {
    box = await page.locator("#pad").boundingBox();
    if (box.y === last && box.y >= 0) break;
    if (box.y === last) await page.locator("#pad").scrollIntoViewIfNeeded();
    await page.waitForTimeout(150);
  }
  for (let s = 0; s < strokes; s++) {
    await page.mouse.move(box.x + x + 30 * s, box.y + 40);
    await page.mouse.down();
    await page.mouse.move(box.x + x + 30 * s + 8, box.y + 100, { steps: 4 });
    await page.mouse.up();
  }
}

// The rendered prompt stays one MathML line: no taller than a fraction.
const oneLine = page => page.$eval("#word math", math =>
  math.getBoundingClientRect().height < 2.6 * parseFloat(getComputedStyle(math).fontSize));

// The lowest edge of the header text and the highest ink of the prompt,
// over every rendered element (superscripts included).
const gap = page => page.evaluate(() => {
  const header = document.querySelector("#position").getBoundingClientRect();
  const parts = [...document.querySelectorAll("#word *")].map(e => e.getBoundingClientRect()).filter(r => r.height);
  return Math.min(...parts.map(r => r.top)) - header.bottom;
});

async function check(browser, locale, colorScheme) {
  const root = process.argv[2] || "http://127.0.0.1:8000/";
  const fr = locale.startsWith("fr");
  const url = path => new URL(path, root).href;
  const context = await browser.newContext({ viewport: { width: 1152, height: 900 }, locale, colorScheme });
  context.setDefaultTimeout(15000);
  const errors = [];
  const draw = await context.newPage();
  await draw.goto(url("recognition/capture/"));
  const run = await draw.evaluate(async () => (await import("/recognition/evaluate/maths.mjs")).drawMaths({ count: 40, seed: 11 }));
  await draw.close();
  await context.route(/\/recognition\/demo\/worker\.js/, route => route.fulfill({ contentType: "text/javascript",
    body: fakeWorker(run.map(p => p.text), run.map(p => p.mathml)) }));
  const page = await context.newPage();
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(url(`recognition/evaluate/?lang=${fr ? "fr" : "en"}&set=maths&size=40&seed=11`));
  await page.locator("#start:enabled").or(page.locator("#input-confirm")).first().waitFor();
  if (await page.locator("#input-confirm").count()) await page.check("#input-confirm");
  await page.click("#start");

  // Prompt 1 read exactly: both sides rendered, inline, the LaTeX on hover.
  await write(page, 20);
  await page.click("#read");
  await page.locator("#last math").nth(1).waitFor();
  const last = page.locator("#last");
  assert.equal(await last.locator("math").count(), 2);
  assert.equal(await last.locator("code").count(), 0, "no raw LaTeX in the sentence");
  assert.deepEqual(await last.locator(".formula-reading").evaluateAll(b => b.map(e => e.title)), [run[0].text, run[0].text]);
  assert.match(await last.innerText(), fr ? /a été lu/ : /was read as/);
  await assertMathFont(page, `${locale}: prompt and "Your run"`);

  // Prompt 2 read as unbalanced LaTeX: tokens in monospace, never thrown.
  await write(page, 30, 2);
  await page.click("#read");
  await page.locator("#last .unreadable").waitFor();
  assert.equal(await last.locator("math").count(), 1);
  assert.equal(await last.locator(".unreadable code").innerText(), INVALID);
  assert.equal(await last.locator(".unreadable .formula-note").innerText(), fr ? "illisible" : "unreadable");
  await shot(page, `run-${locale}`);

  // No overlap between the header and any prompt, tall ones included.
  const tall = run.findIndex((p, i) => i >= 2 && /\\frac|\^|\\sum|\\int|\\sqrt/.test(p.text));
  assert(tall >= 2, "the draw has a tall prompt");
  for (let i = 2; i <= tall; i++) {
    assert(await gap(page) >= 6, `prompt ${i + 1} (${run[i].text}) overlaps its header`);
    assert(await oneLine(page), `prompt ${i + 1} (${run[i].text}) is laid out on one line`);
    if (i < tall) await page.click("#skip");
  }

  // Full screen: a bigger pad, the prompt on top, "n / 40", the run panel.
  const before = await page.locator("#pad").boundingBox();
  await page.click("#fullscreen");
  const session = page.locator("#session");
  await page.waitForFunction(() => document.querySelector("#session").classList.contains("is-fullscreen"));
  assert.equal(await page.getAttribute("#fullscreen", "aria-pressed"), "true");
  assert.equal(await page.innerText("#fullscreen"), fr ? "Quitter le plein écran" : "Leave full screen");
  await page.waitForTimeout(200);
  const inside = await page.locator("#pad").boundingBox();
  // The pad keeps its own height (it follows its content: pad-layout.cjs)
  // and is at least as wide.
  assert(inside.width >= before.width - 1 && Math.abs(inside.height - before.height) < 2, JSON.stringify([before, inside]));
  assert.equal(await page.innerText("#fs-progress"), `${tall + 1} / 40`);
  assert(await page.isHidden("#position"));
  const word = await page.locator("#word").boundingBox();
  assert(word.y + word.height <= inside.y + 1, "the prompt sits above the pad");
  await shot(page, `fullscreen-${locale}`);
  // Write, read and go on, all inside.
  await write(page, 20 + 10 * tall);
  await page.click("#read");
  await page.waitForFunction(n => document.querySelector("#fs-progress").textContent === `${n} / 40`, tall + 2);
  assert(await session.evaluate(s => s.classList.contains("is-fullscreen")));
  assert.equal(await last.locator("math").count(), 2);
  // Fold "Your run" and back.
  await page.click("#run-toggle");
  assert(await page.isHidden("#run-panel"));
  assert.equal(await page.getAttribute("#run-toggle", "aria-expanded"), "false");
  assert.equal(await page.innerText("#run-toggle"), fr ? "Afficher votre série" : "Show your run");
  await page.click("#run-toggle");
  assert(await page.isVisible("#run-panel"));
  // Ink in progress, then leave: the ink, the prompt and the counts stay.
  await write(page, 60);
  const counts = await page.innerText("#counts");
  await page.click("#fullscreen");
  await page.waitForFunction(() => !document.querySelector("#session").classList.contains("is-fullscreen"));
  assert(await page.isHidden("#run-toggle"));
  assert.equal(await page.innerText("#counts"), counts);
  assert(await page.isEnabled("#undo"), "the ink is kept");
  assert.match(await page.innerText("#position"), new RegExp(`${tall + 2}`));
  // Enter again, Ctrl+Z still undoes, then leave.
  await page.click("#fullscreen");
  await page.waitForFunction(() => document.querySelector("#session").classList.contains("is-fullscreen"));
  await page.keyboard.press("Control+z");
  assert(await page.isDisabled("#undo"));
  await page.click("#fullscreen");

  // The table: the unreadable reading keeps its note; the exact one renders.
  await page.click("#finish");
  await page.locator("#results").waitFor();
  assert.equal(await page.locator("#table .unreadable code").first().innerText(), INVALID);
  assert(await page.locator("#table tbody tr").first().locator("math").count() >= 2);
  await assertMathFont(page, `${locale}: results table`, "#table");
  assert.deepEqual(errors, []);
  await context.close();
}

// A word set has full screen too.
async function words(browser) {
  const root = process.argv[2] || "http://127.0.0.1:8000/";
  const context = await browser.newContext({ viewport: { width: 900, height: 1100 }, locale: "en-US" });
  await context.route(/\/recognition\/demo\/worker\.js/, route => route.fulfill({ contentType: "text/javascript", body: fakeWorker([], []) }));
  const page = await context.newPage();
  await page.goto(new URL("recognition/evaluate/?lang=en&set=words&size=10&seed=3", root).href);
  if (await page.locator("#input-confirm").count()) await page.check("#input-confirm");
  await page.click("#start");
  await page.click("#fullscreen");
  await page.waitForFunction(() => document.querySelector("#session").classList.contains("is-fullscreen"));
  assert.equal(await page.innerText("#fs-progress"), "1 / 10");
  // Portrait: the run panel goes under the pad.
  const pad = await page.locator("#pad").boundingBox();
  const panel = await page.locator("#run-panel").boundingBox();
  await shot(page, "fullscreen-portrait");
  assert(panel.y >= pad.y + pad.height, "run panel under the pad in portrait");
  await write(page, 40);
  await page.click("#read");
  await page.waitForFunction(() => document.querySelector("#fs-progress").textContent === "2 / 10");
  await page.click("#fullscreen");
  await context.close();
}

(async () => {
  const browser = await chromium.launch();
  try {
    await check(browser, "en-US", "light");
    await check(browser, "fr-FR", "dark");
    await words(browser);
  } finally {
    await browser.close();
  }
  console.log("Evaluate maths view: rendered feedback, unreadable LaTeX, no header overlap and full screen passed in English and French.");
})().catch(error => {
  console.error(error);
  process.exit(1);
});
