// The shared Paper control (recognition/paper.js), without any model (runs in
// CI), in English and French, light and dark themes. Every Read-as mode of
// the demo (normal and full screen) and every Evaluate set, maths included,
// shows the same control at the same place: None, Baseline, Writing lines,
// Grid and Seyès, a margin for Seyès, then the size, hidden for None. Each
// paper is drawn from the core renderer at the size setting, with a line on
// the baseline. The defaults are writing lines for the text types and a
// baseline for formulas; the choice and the margin are kept per mode. Seyès
// main lines stand out from the thin lines, and its margin starts one square
// from the left edge. The capture pages show it too, with their earlier
// fixed guides (writing lines) by default.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");

const MODES = ["auto", "text", "number", "alphanumeric", "inline-math", "formula"];
const PAPERS = ["none", "baseline", "lines", "grid", "seyes"];

// What is drawn behind a pad.
const drawn = (page, sheet = "#input .sheet") => page.locator(sheet).evaluate(element => {
  const svg = element.querySelector(":scope > svg.pad-paper");
  const canvas = element.querySelector("canvas");
  const group = svg?.querySelector(".ic-paper");
  const base = {
    data: element.dataset.paper, theme: svg?.dataset.theme, height: canvas.clientHeight,
    before: getComputedStyle(element, "::before").display,
  };
  if (!group) return { ...base, kind: null };
  const y = name => Number(group.querySelector(".ic-paper-" + name)?.getAttribute("d").match(/^M0 ([\d.]+)/)[1]);
  const pattern = group.querySelector("pattern");
  const stroke = name => {
    const path = group.querySelector(".ic-paper-" + name);
    return path && { colour: getComputedStyle(path).stroke, width: Number(path.getAttribute("stroke-width")) };
  };
  return {
    ...base,
    kind: group.dataset.paper,
    baseline: y("baseline"), midline: y("midline"),
    spacing: pattern && Number(pattern.getAttribute("width")),
    shift: Number(svg.querySelector(":scope > g")?.getAttribute("transform")?.match(/translate\(0 ([\d.]+)\)/)?.[1] ?? 0),
    thin: pattern?.querySelector(".ic-paper-line")?.getAttribute("d"),
    vertical: pattern?.querySelector(".ic-paper-vertical")?.getAttribute("d"),
    major: pattern?.querySelector(".ic-paper-major")?.getAttribute("d"),
    marginX: Number(group.querySelector(".ic-paper-margin")?.getAttribute("d").match(/^M([\d.]+)/)[1] ?? NaN),
    stroke: Object.fromEntries(["line", "vertical", "major", "margin"].map(name => [name, stroke(name)])),
  };
});

// The ruling is redrawn when the pad resizes (a ResizeObserver): wait for it.
async function settled(page, sheet = "#input .sheet") {
  await page.locator(sheet).evaluate(element => new Promise((resolve, reject) => {
    const started = performance.now();
    (function poll() {
      const svg = element.querySelector(":scope > svg.pad-paper");
      const box = svg?.getAttribute("viewBox")?.split(" ").map(Number);
      const canvas = element.querySelector("canvas");
      if (element.dataset.paper === "none" || (box && Math.abs(box[3] - canvas.clientHeight) < 0.5 && Math.abs(box[2] - canvas.clientWidth) < 0.5)) resolve();
      else if (performance.now() - started > 5000) reject(new Error("the paper was not redrawn"));
      else requestAnimationFrame(poll);
    })();
  }));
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
const near = (a, b, label) => assert(Math.abs(a - b) < 0.02, `${label}: ${a} against ${b}`);
const onLine = (paper, y, s, label) => {
  const offset = (y - paper.shift) % s;
  assert(Math.min(offset, s - offset) < 0.02, `${label}: a line on the baseline`);
};

// Check one paper as drawn: `size` is the lowercase height, `ratio` where
// the baseline sits, `margin` the Seyès margin in squares.
function paper(p, kind, { size, ratio, theme, margin = 1 }, label) {
  label = `${label} ${kind}`;
  assert.equal(p.data, kind, `${label}: the sheet says its paper`);
  assert.equal(p.before, "none", `${label}: no fixed guides under the paper`);
  if (kind === "none") return assert.equal(p.kind, null, `${label}: a blank pad`);
  assert.equal(p.kind, kind, `${label}: drawn`);
  assert.equal(p.theme, theme, `${label}: drawn for the ${theme} theme`);
  const baseline = p.height * ratio;
  if (kind === "baseline" || kind === "lines") {
    near(p.baseline, baseline, `${label}: the baseline`);
    if (kind === "lines") near(p.midline, baseline - size, `${label}: the x-height line one lowercase height above`);
    else assert(Number.isNaN(p.midline), `${label}: no x-height line`);
    return;
  }
  near(p.spacing, size, `${label}: one square is the lowercase height`);
  onLine(p, baseline, p.spacing, label);
  if (kind === "grid") return;
  const s = p.spacing, q = s / 4, n = v => String(Math.round(v * 1000) / 1000);
  assert.equal(p.thin, `M0 ${n(q)}H${n(s)}M0 ${n(2 * q)}H${n(s)}M0 ${n(3 * q)}H${n(s)}`, `${label}: three thin lines a quarter apart`);
  assert.match(p.major, new RegExp(`^M0 0H${n(s)}`), `${label}: a main line every square`);
  assert.match(p.vertical, new RegExp(`^M0 0V${n(s)}`), `${label}: vertical lines every square`);
  if (margin) near(p.marginX, margin * s, `${label}: the margin ${margin} square(s) from the left edge`);
  else assert(Number.isNaN(p.marginX), `${label}: no margin`);
  // The main lines stand out from the thin ones in both themes: stronger in
  // colour and about 1.5 times thicker. The verticals weigh like the thin
  // lines, and the margin is red or pink.
  const { line, vertical, major } = p.stroke;
  const sheet = theme === "dark" ? "rgb(25, 27, 29)" : "rgb(248, 245, 237)";
  assert(contrast(major.colour, sheet) > 1.6 * contrast(line.colour, sheet), `${label}: main lines (${major.colour}) clearly stronger than thin lines (${line.colour})`);
  assert(major.width >= 1.4 * line.width, `${label}: main lines about 1.5 times thicker`);
  assert.equal(vertical.width, line.width, `${label}: verticals at the thin-line weight`);
  if (margin) {
    const [r, g, b] = p.stroke.margin.colour.match(/\d+/g).map(Number);
    assert(r > 180 && r > g + 60 && r > b + 40, `${label}: a red or pink margin (${p.stroke.margin.colour})`);
  }
}

// The control as shown: its options, where it sits, what is visible.
const control = page => page.evaluate(() => {
  const menu = document.querySelector("#guide-paper");
  const group = menu?.closest(".paper-control");
  return menu && {
    value: menu.value,
    options: [...menu.options].map(o => o.textContent).join("|"),
    margins: [...document.querySelector("#guide-margin").options].map(o => o.textContent).join("|"),
    label: group.querySelector("label").textContent,
    // First in the settings row under the actions (pad-layout.cjs).
    afterClear: group.parentElement.id === "pad-settings" && !group.previousElementSibling,
    sizeNext: group.nextElementSibling?.classList.contains("guide-size"),
    visible: !!group.offsetParent,
    margin: !document.querySelector("#guide-margin").hidden,
    size: !document.querySelector(".guide-size").hidden && !!document.querySelector(".guide-size").offsetParent,
  };
});

// The five papers, then "More rulings…" (the core catalogue), except on the
// capture pages, which keep the five.
function sameControl(shown, labels, label, catalogue = true) {
  assert(shown, `${label}: a Paper control`);
  assert.equal(shown.label, labels.label, label);
  assert.equal(shown.options, labels.papers + (catalogue ? "|" + labels.more : ""), `${label}: the same papers`);
  assert.equal(shown.margins, labels.margins, `${label}: the same margins`);
  assert(shown.afterClear && shown.sizeNext && shown.visible, `${label}: first in the settings row, before the size`);
  if (PAPERS.includes(shown.value)) assert.equal(shown.margin, shown.value === "seyes", `${label}: a margin for Seyès only`);
  assert.equal(shown.size, shown.value !== "none", `${label}: a size except for None`);
}

async function check(browser, root, lang, labels, theme) {
  const context = await browser.newContext({ locale: lang === "fr" ? "fr-FR" : "en-US", viewport: { width: 1152, height: 900 } });
  await context.addInitScript(theme => {
    if (!sessionStorage.getItem("paper-check")) {
      sessionStorage.setItem("paper-check", "1");
      localStorage.setItem("inkcommons-theme", theme);
    }
  }, theme);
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
  const xHeight = (divisor = 1) => page.locator("#pad").evaluate((pad, d) => pad.getBoundingClientRect().height * 0.26 / d, divisor);
  const where = mode => mode === "formula" ? { ratio: 0.62, divisor: 1.5 } : { ratio: 0.7, divisor: 1 };
  const tag = `${lang} ${theme}`;

  // Demo: the same control in every Read-as mode, with its default.
  await page.goto(url(`recognition/demo/?local&lang=${lang}`));
  for (const mode of MODES) {
    await page.selectOption("#output-type", mode);
    const shown = await control(page);
    sameControl(shown, labels, `${tag} demo ${mode}`);
    assert.equal(shown.value, mode === "formula" ? "baseline" : "lines", `${tag} demo ${mode}: the default paper`);
    await settled(page);
    const { ratio, divisor } = where(mode);
    paper(await drawn(page), shown.value, { size: await xHeight(divisor), ratio, theme }, `${tag} demo ${mode}`);
  }

  // Every paper renders, on a text and on a formula pad, at the size setting.
  for (const mode of ["text", "formula"]) {
    await page.selectOption("#output-type", mode);
    const { ratio, divisor } = where(mode);
    for (const kind of PAPERS) {
      await page.selectOption("#guide-paper", kind);
      await settled(page);
      sameControl(await control(page), labels, `${tag} demo ${mode} ${kind}`);
      paper(await drawn(page), kind, { size: await xHeight(divisor), ratio, theme }, `${tag} demo ${mode}`);
    }
    // A larger size scales the paper.
    await page.click("#guide-larger");
    await page.click("#guide-larger");
    await settled(page);
    paper(await drawn(page), "seyes", { size: await xHeight(divisor), ratio, theme }, `${tag} demo ${mode} larger`);
    await page.selectOption("#guide-preset", "default");
  }

  // The Seyès margin: one square by default, 0 to 3, kept per mode.
  await page.selectOption("#output-type", "text");
  assert.equal(await page.inputValue("#guide-margin"), "1");
  for (const margin of [0, 3, 2]) {
    await page.selectOption("#guide-margin", String(margin));
    await settled(page);
    paper(await drawn(page), "seyes", { size: await xHeight(), ratio: 0.7, theme, margin }, `${tag} margin`);
  }

  // Switching the theme redraws the paper in the other palette.
  const other = theme === "dark" ? "light" : "dark";
  const swap = value => page.evaluate(value => {
    localStorage.setItem("inkcommons-theme", value);
    window.dispatchEvent(new StorageEvent("storage", { key: "inkcommons-theme" }));
  }, value);
  await swap(other);
  paper(await drawn(page), "seyes", { size: await xHeight(), ratio: 0.7, theme: other, margin: 2 }, `${tag} switched to ${other}`);
  await swap(theme);

  // Kept per mode: text Seyès with 2 squares, formula Seyès with 1 (set
  // above), number grid; the other modes keep their defaults.
  await page.selectOption("#output-type", "number");
  await page.selectOption("#guide-paper", "grid");
  await page.reload();
  const kept = { auto: "lines", text: "seyes", number: "grid", alphanumeric: "lines", "inline-math": "lines", formula: "seyes" };
  for (const mode of MODES) {
    await page.selectOption("#output-type", mode);
    assert.equal(await page.inputValue("#guide-paper"), kept[mode], `${tag} demo ${mode}: kept`);
  }
  await page.selectOption("#output-type", "text");
  assert.equal(await page.inputValue("#guide-margin"), "2", `${tag}: the margin is kept`);
  await settled(page);
  paper(await drawn(page), "seyes", { size: await xHeight(), ratio: 0.7, theme, margin: 2 }, `${tag} text again`);

  // Full screen (Formula): the same control in the pad's toolbar.
  await page.selectOption("#output-type", "formula");
  await page.click("#fullscreen");
  await page.locator(".demo.is-fullscreen").waitFor();
  sameControl(await control(page), labels, `${tag} full screen`);
  await page.selectOption("#guide-paper", "grid");
  await settled(page);
  paper(await drawn(page), "grid", { size: await xHeight(1.5), ratio: 0.62, theme }, `${tag} full screen`);
  await page.click("#fullscreen");
  await page.waitForFunction(() => !document.querySelector(".demo").classList.contains("is-fullscreen"));

  // More rulings: the core catalogue, drawn at the size setting with its
  // baseline on the pad's; manifests get the closest paper and the id.
  await page.selectOption("#output-type", "text");
  await page.selectOption("#guide-paper", "more");
  assert(await page.locator("#guide-paper optgroup").count() >= 9, `${tag}: the catalogue grouped by region`);
  await page.selectOption("#guide-paper", "de-lineatur-1");
  const ruled = await page.locator("#input .sheet").evaluate(async sheet => {
    const { paperOf } = await import("/recognition/paper.js");
    const svg = sheet.querySelector(":scope > svg.pad-paper");
    const view = paperOf(sheet);
    const base = [...svg.querySelectorAll(".ic-ruling-baseline, .ic-ruling-major")].flatMap(p => [...p.getAttribute("d").matchAll(/M[\d.-]+ ([\d.-]+)L/g)].map(m => Number(m[1])));
    return { id: svg.querySelector(".ic-ruling")?.dataset.ruling, paper: view.paper, ruling: view.ruling, base, height: sheet.querySelector("canvas").clientHeight };
  });
  assert.equal(ruled.id, "de-lineatur-1", `${tag}: the chosen ruling is drawn`);
  assert.deepEqual([ruled.paper, ruled.ruling], ["lines", "de-lineatur-1"], `${tag}: closest paper and ruling id`);
  assert(ruled.base.some(y => Math.abs(y - ruled.height * 0.7) < 0.6), `${tag}: a baseline of the ruling on the pad's baseline`);
  await page.goto(url(`recognition/demo/?local&lang=${lang}&type=text`));
  assert.equal(await page.inputValue("#guide-paper"), "de-lineatur-1", `${tag}: the ruling is kept`);
  // A page address presets the paper, as the notebook atlas links do.
  await page.goto(url(`recognition/demo/?local&lang=${lang}&type=text&paper=cn-tianzige-14`));
  assert.equal(await page.inputValue("#guide-paper"), "cn-tianzige-14", `${tag}: ?paper= presets a ruling`);
  assert(await page.locator("#input .sheet svg.pad-paper .ic-ruling-cell").count() > 0, `${tag}: character cells`);
  await page.goto(url(`recognition/demo/?local&lang=${lang}&type=text&paper=nonsense`));
  assert.equal(await page.inputValue("#guide-paper"), "de-lineatur-1", `${tag}: an unknown ?paper= is ignored`);
  await page.selectOption("#guide-paper", "seyes");

  // Evaluate: the same control; its sets share the demo's choice per mode.
  const startEvaluate = async (set = "") => {
    await page.goto(url(`recognition/evaluate/?local&lang=${lang}${set && "&set=" + set}`));
    await page.check("#input-confirm");
    await page.click("#start");
    await page.locator("#pad").waitFor();
  };
  const evaluateSheet = "#pad >> xpath=..";
  await startEvaluate("words");
  let shown = await control(page);
  sameControl(shown, labels, `${tag} evaluate words`);
  assert.equal(shown.value, "seyes", `${tag} evaluate words: the text paper`);
  await settled(page, evaluateSheet);
  paper(await drawn(page, evaluateSheet), "seyes", { size: await xHeight(), ratio: 0.7, theme, margin: 2 }, `${tag} evaluate words`);
  await startEvaluate("numbers");
  assert.equal((await control(page)).value, "grid", `${tag} evaluate numbers: the number paper`);
  await startEvaluate("maths");
  shown = await control(page);
  sameControl(shown, labels, `${tag} evaluate maths`);
  assert.equal(shown.value, "grid", `${tag} evaluate maths: the formula paper`);
  await page.selectOption("#guide-paper", "baseline");
  await settled(page, evaluateSheet);
  paper(await drawn(page, evaluateSheet), "baseline", { size: await xHeight(1.5), ratio: 0.62, theme }, `${tag} evaluate maths`);
  await page.goto(url(`recognition/demo/?local&lang=${lang}&type=formula`));
  assert.equal(await page.inputValue("#guide-paper"), "baseline", `${tag}: one choice per mode across pages`);

  // The capture pages (maths sets 1, 2 and 3, word lists): the same control,
  // remembered for capture apart from the Read-as modes. By default, the
  // writing lines at 44 % and 70 % of the pad, the fixed guides of the
  // earlier series. capture.cjs and math-capture.cjs check that each sample
  // records its paper in the exported ZIP.
  const addresses = ["recognition/capture/?set=1", "recognition/capture/?set=2", "recognition/capture/?set=3",
    "recognition/capture/?set=4", "recognition/capture/?set=5",
    "recognition/capture/?list=fr", "recognition/capture/?list=en"];
  for (const [i, address] of addresses.entries()) {
    await page.goto(url(`${address}&lang=${lang}`));
    await page.check("#input-confirm");
    await page.click("#start");
    await page.locator("#pad").waitFor();
    const capture = "#pad >> xpath=..";
    shown = await control(page);
    sameControl(shown, labels, `${tag} ${address}`, false);
    assert.equal(shown.value, i ? "seyes" : "lines", `${tag} ${address}: ${i ? "kept from the first page" : "the earlier guides by default"}`);
    await settled(page, capture);
    if (!i) {
      const lines = await drawn(page, capture);
      paper(lines, "lines", { size: await xHeight(), ratio: 0.7, theme }, `${tag} ${address}`);
      near(lines.midline, lines.height * 0.44, `${tag} ${address}: the midline at 44 %, as before`);
      await page.selectOption("#guide-paper", "seyes");
      await settled(page, capture);
    }
    paper(await drawn(page, capture), "seyes", { size: await xHeight(), ratio: 0.7, theme }, `${tag} ${address}`);
  }
  // Capture keeps its own choice: the demo's text types keep theirs.
  await page.goto(url(`recognition/demo/?local&lang=${lang}&type=text`));
  assert.equal(await page.inputValue("#guide-paper"), "seyes");
  assert.equal(await page.inputValue("#guide-margin"), "2");
  await page.goto(url(`recognition/demo/?local&lang=${lang}&type=auto`));
  assert.equal(await page.inputValue("#guide-paper"), "lines");
  assert.deepEqual(errors, []);
  await context.close();
}

(async () => {
  const root = process.argv[2] || "http://127.0.0.1:8000/";
  const browser = await chromium.launch();
  try {
    const en = { label: "Paper", papers: "None|Baseline|Writing lines|Grid|Seyès", more: "More rulings…", margins: "No margin|1 square|2 squares|3 squares" };
    const fr = { label: "Papier", papers: "Aucun|Ligne de base|Lignes d’écriture|Quadrillage|Seyès", more: "Plus de réglures…", margins: "Sans marge|1 carreau|2 carreaux|3 carreaux" };
    for (const theme of ["light", "dark"]) {
      await check(browser, root, "en", en, theme);
      await check(browser, root, "fr", fr, theme);
    }
    console.log("Paper control: the same control in every Read-as mode of the demo, full screen and Evaluate; core catalogue rulings under More rulings and from ?paper=; every paper drawn at the size setting; defaults, margin and choice kept per mode; Seyès main lines and margin; capture pages with their earlier guides by default; English and French, light and dark.");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
