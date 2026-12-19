// Seyès paper on the free-writing pads, without any model (runs in CI): the
// demo's text types (the Paper menu) and its Formula type (a fourth guide),
// and Evaluate. The ruling comes from the core paper renderer: a main square
// of one lowercase height, three thin lines a quarter apart, vertical lines
// every square and the margin line, with a main line on the baseline. The
// choice is kept per pad type. The capture series keep their fixed guides.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");

// The ruling drawn behind a pad: pattern size, line offsets and margin.
const ruling = (page, sheet = "#input .sheet") => page.locator(sheet).evaluate(element => {
  const svg = element.querySelector(":scope > svg.pad-paper");
  const group = svg?.querySelector(".ic-paper");
  if (!group) return null;
  const pattern = group.querySelector("pattern");
  const canvas = element.querySelector("canvas");
  const shift = Number(svg.querySelector("g").getAttribute("transform").match(/translate\(0 ([\d.]+)\)/)[1]);
  return {
    kind: group.dataset.paper,
    spacing: Number(pattern.getAttribute("width")),
    thin: pattern.querySelector(".ic-paper-line").getAttribute("d"),
    major: pattern.querySelector(".ic-paper-major").getAttribute("d"),
    margin: !!group.querySelector(".ic-paper-margin"),
    shift, height: canvas.clientHeight,
    before: getComputedStyle(element, "::before").display,
  };
});

// The ruling is redrawn when the pad resizes (a ResizeObserver): wait for it.
async function settled(page, divisor = 1, sheet = "#input .sheet") {
  await page.locator(sheet).evaluate((element, divisor) => new Promise((resolve, reject) => {
    const started = performance.now();
    (function poll() {
      const width = Number(element.querySelector(":scope > svg.pad-paper pattern")?.getAttribute("width"));
      const size = element.querySelector("canvas").getBoundingClientRect().height * 0.26 / divisor;
      if (Math.abs(width - size) < 0.01) resolve();
      else if (performance.now() - started > 5000) reject(new Error(`ruling ${width} px, lowercase height ${size} px`));
      else requestAnimationFrame(poll);
    })();
  }), divisor);
}

function seyes(paper, size, baseline, label) {
  assert(paper, `${label}: Seyès is drawn`);
  assert.equal(paper.kind, "seyes");
  assert(Math.abs(paper.spacing - size) < 0.01, `${label}: one main interline is the lowercase height (${paper.spacing} against ${size} px)`);
  const s = paper.spacing, q = s / 4, n = v => String(Math.round(v * 1000) / 1000);
  assert.equal(paper.thin, `M0 ${n(q)}H${n(s)}M0 ${n(2 * q)}H${n(s)}M0 ${n(3 * q)}H${n(s)}`, `${label}: three thin lines a quarter apart`);
  assert.match(paper.major, new RegExp(`M0 0V${n(s)}`), `${label}: vertical lines every main square`);
  assert(paper.margin, `${label}: the margin line`);
  const offset = (paper.height * baseline - paper.shift) % s;
  assert(Math.min(offset, s - offset) < 0.01, `${label}: a main line on the baseline`);
  assert.equal(paper.before, "none", `${label}: no midline or baseline over the paper`);
}

async function check(browser, root, lang, labels) {
  const context = await browser.newContext({ locale: lang === "fr" ? "fr-FR" : "en-US", viewport: { width: 1152, height: 900 } });
  // A stand-in for the demo worker, so Evaluate can start without a model.
  await context.route(/\/recognition\/demo\/worker\.js/, route => route.fulfill({
    contentType: "text/javascript",
    body: "self.onmessage = ({ data }) => { if (\"local\" in data) self.postMessage({ ready: true }); };",
  }));
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const url = path => new URL(path, root).href;
  const xHeight = () => page.locator("#pad").evaluate(pad => pad.getBoundingClientRect().height * 0.26);

  // Demo, text types: the Paper menu after the guide size.
  await page.goto(url(`recognition/demo/?local&lang=${lang}`));
  assert.equal(await page.locator("#guide-paper option").allInnerTexts().then(t => t.join("|")), labels.paper);
  assert.equal(await page.inputValue("#guide-paper"), "lines");
  assert.equal(await ruling(page), null, "writing lines by default");
  await page.selectOption("#guide-paper", "seyes");
  await settled(page);
  seyes(await ruling(page), await xHeight(), 0.7, `${lang} demo`);
  // It follows the size setting: a larger lowercase height, larger squares.
  await page.click("#guide-larger");
  await page.click("#guide-larger");
  await settled(page);
  seyes(await ruling(page), await xHeight(), 0.7, `${lang} demo, larger`);
  await page.selectOption("#guide-preset", "default");
  await page.reload();
  assert.equal(await page.inputValue("#guide-paper"), "seyes", "kept for the next visit");
  await settled(page);
  seyes(await ruling(page), await xHeight(), 0.7, `${lang} demo, again`);

  // Formula: a fourth guide, kept apart from the text types' choice.
  await page.selectOption("#output-type", "formula");
  assert.equal(await page.locator("#formula-guides option").allInnerTexts().then(t => t.join("|")), labels.formula);
  assert.equal(await page.inputValue("#formula-guides"), "baseline");
  assert.equal(await ruling(page), null, "the Formula pad keeps its own guide");
  await page.selectOption("#formula-guides", "seyes");
  await settled(page, 1.5);
  seyes(await ruling(page), await xHeight() / 1.5, 0.62, `${lang} formula`);
  await page.reload();
  assert.equal(await page.inputValue("#formula-guides"), "seyes");
  await settled(page, 1.5);
  seyes(await ruling(page), await xHeight() / 1.5, 0.62, `${lang} formula, again`);
  await page.selectOption("#formula-guides", "baseline");
  assert.equal(await ruling(page), null);
  await page.selectOption("#output-type", "auto");
  assert.equal(await page.inputValue("#guide-paper"), "seyes", "the text types keep theirs");
  assert((await ruling(page))?.kind === "seyes");

  // Evaluate: its own choice, kept.
  const startEvaluate = async (set = "") => {
    await page.goto(url(`recognition/evaluate/?local&lang=${lang}${set && "&set=" + set}`));
    await page.check("#input-confirm");
    await page.click("#start");
    await page.locator("#pad").waitFor();
  };
  await startEvaluate();
  assert.equal(await page.inputValue("#guide-paper"), "lines", "Evaluate remembers its own paper");
  await page.selectOption("#guide-paper", "seyes");
  const evaluateSheet = "#pad >> xpath=..";
  const evaluateX = await page.locator("#pad").evaluate(pad => pad.getBoundingClientRect().height * 0.26);
  await settled(page, 1, evaluateSheet);
  seyes(await ruling(page, evaluateSheet), evaluateX, 0.7, `${lang} evaluate`);
  await startEvaluate();
  assert.equal(await page.inputValue("#guide-paper"), "seyes");
  assert((await ruling(page, evaluateSheet))?.kind === "seyes");

  // Evaluate's Math formulas set writes on the shared formula pad: its
  // guides offer Seyès too, and the formula pads share their choice.
  await startEvaluate("maths");
  assert.equal(await page.inputValue("#formula-guides"), "baseline");
  await page.selectOption("#formula-guides", "seyes");
  await settled(page, 1.5, evaluateSheet);
  const formulaX = await page.locator("#pad").evaluate(pad => pad.getBoundingClientRect().height * 0.26 / 1.5);
  seyes(await ruling(page, evaluateSheet), formulaX, 0.62, `${lang} evaluate maths`);
  await page.goto(url(`recognition/demo/?local&lang=${lang}&type=formula`));
  assert.equal(await page.inputValue("#formula-guides"), "seyes", "one choice for every formula pad");
  await page.selectOption("#formula-guides", "baseline");

  // The capture series keep their fixed guides: no Paper menu, no ruling.
  for (const address of ["recognition/capture/?set=1", "recognition/capture/?list=words", "recognition/capture/?list=math"]) {
    await page.goto(url(`${address}&lang=${lang}`));
    assert.equal(await page.locator("#guide-paper").count(), 0, `${address}: no Paper menu`);
    assert.equal(await page.locator("svg.pad-paper").count(), 0, `${address}: no paper`);
  }
  assert.deepEqual(errors, []);
  await context.close();
}

(async () => {
  const root = process.argv[2] || "http://127.0.0.1:8000/";
  const browser = await chromium.launch();
  try {
    await check(browser, root, "en", {
      paper: "Writing lines|Seyès ruling",
      formula: "One faint baseline|Light grid|No guides|Seyès ruling",
    });
    await check(browser, root, "fr", {
      paper: "Lignes d’écriture|Seyès (grands carreaux)",
      formula: "Une ligne de base discrète|Quadrillage léger|Sans guides|Seyès (grands carreaux)",
    });
    console.log("Seyès paper: demo text and Formula pads, Evaluate, size, baseline, kept per pad type, not on capture, in English and French.");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
