// Seyès paper on the free-writing pads, without any model (runs in CI): the
// demo's text types (the Paper menu) and its Formula type (a fourth guide),
// and Evaluate. The ruling comes from the core paper renderer: a main square
// of one lowercase height, three thin lines a quarter apart, vertical lines
// every square and the margin line, with a main line on the baseline. The
// choice is kept per pad type. The capture series keep their fixed guides.
// In the light and dark themes the main lines stand out from the thin lines
// and the margin line sits one main square from the left edge.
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
    vertical: pattern.querySelector(".ic-paper-vertical").getAttribute("d"),
    margin: !!group.querySelector(".ic-paper-margin"),
    marginX: Number(group.querySelector(".ic-paper-margin")?.getAttribute("d").match(/^M([\d.]+)/)[1]),
    theme: svg.dataset.theme,
    stroke: Object.fromEntries(["line", "vertical", "major", "margin"].map(name => {
      const path = group.querySelector(".ic-paper-" + name);
      return [name, { colour: getComputedStyle(path).stroke, width: Number(path.getAttribute("stroke-width")) }];
    })),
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

// Relative luminance of an rgb() colour, and the contrast of two of them.
const luminance = colour => {
  const [r, g, b] = colour.match(/[\d.]+/g).slice(0, 3).map(v => {
    const c = Number(v) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

function seyes(paper, size, baseline, label, theme) {
  assert(paper, `${label}: Seyès is drawn`);
  assert.equal(paper.kind, "seyes");
  assert(Math.abs(paper.spacing - size) < 0.01, `${label}: one main interline is the lowercase height (${paper.spacing} against ${size} px)`);
  const s = paper.spacing, q = s / 4, n = v => String(Math.round(v * 1000) / 1000);
  assert.equal(paper.thin, `M0 ${n(q)}H${n(s)}M0 ${n(2 * q)}H${n(s)}M0 ${n(3 * q)}H${n(s)}`, `${label}: three thin lines a quarter apart`);
  assert.match(paper.major, new RegExp(`^M0 0H${n(s)}`), `${label}: a main line every main square`);
  assert.match(paper.vertical, new RegExp(`^M0 0V${n(s)}`), `${label}: vertical lines every main square`);
  assert(paper.margin, `${label}: the margin line`);
  assert(Math.abs(paper.marginX - s) < 0.01, `${label}: the margin one main square from the left edge (${paper.marginX} against ${s} px)`);
  // The main lines stand out from the thin ones in both themes: stronger in
  // colour and about 1.5 times thicker. The verticals weigh like the thin
  // lines, and the margin is red or pink.
  assert.equal(paper.theme, theme, `${label}: drawn for the ${theme} theme`);
  const { line, vertical, major, margin } = paper.stroke;
  const page = theme === "dark" ? "rgb(25, 27, 29)" : "rgb(248, 245, 237)";
  assert(contrast(major.colour, page) > 1.6 * contrast(line.colour, page), `${label}: main lines (${major.colour}) clearly stronger than thin lines (${line.colour})`);
  assert(major.width >= 1.4 * line.width, `${label}: main lines about 1.5 times thicker`);
  assert.equal(vertical.width, line.width, `${label}: verticals at the thin-line weight`);
  const [r, g, b] = margin.colour.match(/\d+/g).map(Number);
  assert(r > 180 && r > g + 60 && r > b + 40, `${label}: a red or pink margin (${margin.colour})`);
  const offset = (paper.height * baseline - paper.shift) % s;
  assert(Math.min(offset, s - offset) < 0.01, `${label}: a main line on the baseline`);
  assert.equal(paper.before, "none", `${label}: no midline or baseline over the paper`);
}

async function check(browser, root, lang, labels, theme) {
  const context = await browser.newContext({ locale: lang === "fr" ? "fr-FR" : "en-US", viewport: { width: 1152, height: 900 } });
  // A stand-in for the demo worker, so Evaluate can start without a model.
  await context.route(/\/recognition\/demo\/worker\.js/, route => route.fulfill({
    contentType: "text/javascript",
    body: "self.onmessage = ({ data }) => { if (\"local\" in data) self.postMessage({ ready: true }); };",
  }));
  await context.addInitScript(theme => localStorage.setItem("inkcommons-theme", theme), theme);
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
  seyes(await ruling(page), await xHeight(), 0.7, `${lang} demo`, theme);
  // Switching the theme redraws the paper in the other palette.
  const other = theme === "dark" ? "light" : "dark";
  const swap = value => page.evaluate(value => {
    localStorage.setItem("inkcommons-theme", value);
    window.dispatchEvent(new StorageEvent("storage", { key: "inkcommons-theme" }));
  }, value);
  await swap(other);
  seyes(await ruling(page), await xHeight(), 0.7, `${lang} demo, switched to ${other}`, other);
  await swap(theme);
  // It follows the size setting: a larger lowercase height, larger squares.
  await page.click("#guide-larger");
  await page.click("#guide-larger");
  await settled(page);
  seyes(await ruling(page), await xHeight(), 0.7, `${lang} demo, larger`, theme);
  await page.selectOption("#guide-preset", "default");
  await page.reload();
  assert.equal(await page.inputValue("#guide-paper"), "seyes", "kept for the next visit");
  await settled(page);
  seyes(await ruling(page), await xHeight(), 0.7, `${lang} demo, again`, theme);

  // Formula: a fourth guide, kept apart from the text types' choice.
  await page.selectOption("#output-type", "formula");
  assert.equal(await page.locator("#formula-guides option").allInnerTexts().then(t => t.join("|")), labels.formula);
  assert.equal(await page.inputValue("#formula-guides"), "baseline");
  assert.equal(await ruling(page), null, "the Formula pad keeps its own guide");
  await page.selectOption("#formula-guides", "seyes");
  await settled(page, 1.5);
  seyes(await ruling(page), await xHeight() / 1.5, 0.62, `${lang} formula`, theme);
  await page.reload();
  assert.equal(await page.inputValue("#formula-guides"), "seyes");
  await settled(page, 1.5);
  seyes(await ruling(page), await xHeight() / 1.5, 0.62, `${lang} formula, again`, theme);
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
  seyes(await ruling(page, evaluateSheet), evaluateX, 0.7, `${lang} evaluate`, theme);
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
  seyes(await ruling(page, evaluateSheet), formulaX, 0.62, `${lang} evaluate maths`, theme);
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
    const en = {
      paper: "Writing lines|Seyès ruling",
      formula: "One faint baseline|Light grid|No guides|Seyès ruling",
    };
    const fr = {
      paper: "Lignes d’écriture|Seyès (grands carreaux)",
      formula: "Une ligne de base discrète|Quadrillage léger|Sans guides|Seyès (grands carreaux)",
    };
    for (const theme of ["light", "dark"]) {
      await check(browser, root, "en", en, theme);
      await check(browser, root, "fr", fr, theme);
    }
    console.log("Seyès paper: demo text and Formula pads, Evaluate, size, baseline, main lines against thin lines, margin at one square, kept per pad type, not on capture, in English and French, light and dark.");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
