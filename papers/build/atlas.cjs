// The notebook atlas (papers/): the vendored rulings bundle, the ways in
// (country, script, level), one ruling's page in English and French, light
// and dark, the PDF download (page size, orientation, blank by default), the
// shared Paper picker, keyboard access, no external requests and no brand
// or trademarked names.
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { chromium } = require("playwright");

const root = join(__dirname, "../..");
const PT = 72 / 25.4;

// The vendored bundle is the core's dist/rulings.js, unchanged.
const vendored = readFileSync(join(root, "recognition/vendor/inkcommons-core-rulings.js"), "utf8");
const header = vendored.match(/^(?:\/\/.*\n){4}/)[0];
const sha = header.match(/SHA-256 of that code: ([0-9a-f]{64})/)[1];
assert.match(header, /commit\n\/\/ [0-9a-f]{40} /, "the header names the core commit");
assert.equal(createHash("sha256").update(vendored.slice(header.length)).digest("hex"), sha, "the vendored rulings match their SHA-256");

// The world map: small, generated from the pinned Natural Earth file, credited.
const world = readFileSync(join(root, "papers/world.svg"), "utf8");
const generator = readFileSync(join(__dirname, "world-map.mjs"), "utf8");
assert(world.length < 64 * 1024, `world.svg stays small (${world.length} bytes)`);
for (const key of ["commit", "sha256"]) {
  const value = generator.match(new RegExp(`${key}: "([0-9a-f]+)"`))[1];
  assert(world.includes(value), `world.svg names the Natural Earth ${key} its generator pins`);
  assert(readFileSync(join(root, "papers/CREDITS.md"), "utf8").includes(value), `papers/CREDITS.md records the Natural Earth ${key}`);
}
assert(!/<(script|image|a|foreignObject)\b|href=/.test(world), "world.svg is plain shapes");

// Brand and trademarked names, hashed (copied from inkcommons-core tests/fixtures).
const deny = JSON.parse(readFileSync(join(__dirname, "trademark-denylist.json"), "utf8"));
const hashes = new Set(deny.hashes);
const words = s => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
function brands(text) {
  const w = words(text.replace(/https?:\/\/\S+/g, " "));
  const hits = [];
  for (let n = 1; n <= deny.ngrams; n++) for (let k = 0; k + n <= w.length; k++) {
    if (hashes.has(createHash("sha256").update(w.slice(k, k + n).join(" ")).digest("hex"))) hits.push(k);
  }
  return hits;
}
assert.equal(brands("a denylist canary").length, 1, "the brand check works");

function pdfInfo(bytes) {
  const text = Buffer.from(bytes).toString("latin1");
  assert(text.startsWith("%PDF-1.") && text.trimEnd().endsWith("%%EOF"), "a PDF");
  assert.match(text, /\/PrintScaling \/None/);
  const boxes = [...text.matchAll(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g)].map(m => [Number(m[1]) / PT, Number(m[2]) / PT]);
  return { text, boxes, texts: [...text.matchAll(/\(((?:\\.|[^\\)])*)\) Tj/g)].map(m => m[1]) };
}

async function check(browser, base, lang) {
  const context = await browser.newContext({ locale: lang === "fr" ? "fr-FR" : "en-US", viewport: { width: 1200, height: 900 }, acceptDownloads: true });
  const external = [];
  await context.route(/^(?!https?:\/\/127\.0\.0\.1)(?!data:)(?!blob:)/, route => { external.push(route.request().url()); route.abort(); });
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const url = path => new URL(path, base).href;

  // Catalogue: ways in.
  await page.goto(url("papers/"));
  await page.waitForSelector("#regions .card");
  const count = await page.evaluate(async () => (await import("../recognition/vendor/inkcommons-core-rulings.js")).RULINGS.length);
  assert.equal(await page.locator("#regions .card").count(), count, "every ruling under its country");
  assert.equal(await page.locator("#scripts li a").count(), count, "every ruling under its script");
  // World map: hand-drawn coasts behind the dots, one projection for both,
  // and the regions that belong to no country in a labelled strip under it.
  const map = await page.evaluate(async () => {
    const { PLACES, WIDTH, HEIGHT, project } = await import("./map.mjs");
    const { REGIONS } = await import("../recognition/vendor/inkcommons-core-rulings.js");
    const frame = document.querySelector("#region-map .map-frame").getBoundingClientRect();
    const land = document.querySelector("#region-map .map-land");
    const dots = [...document.querySelectorAll("#region-map .map-frame a")].map(a => {
      const box = a.querySelector(".dot").getBoundingClientRect();
      const [x, y] = project(...PLACES[a.dataset.region].at);
      return { id: a.dataset.region, name: a.getAttribute("aria-label"), dx: box.x + box.width / 2 - (frame.x + 1 + (x / WIDTH) * (frame.width - 2)), dy: box.y + box.height / 2 - (frame.y + 1 + (y / HEIGHT) * (frame.height - 2)) };
    });
    return {
      regions: REGIONS.map(r => r.id), dots,
      legend: [...document.querySelectorAll("#region-map .map-legend a")].map(a => a.dataset.region),
      legendLabel: document.querySelector("#region-map .map-legend ul").getAttribute("aria-labelledby"),
      ratio: frame.width / frame.height, expectedRatio: WIDTH / HEIGHT,
      landHidden: land.getAttribute("aria-hidden"), mask: getComputedStyle(land).maskImage || getComputedStyle(land).webkitMaskImage,
    };
  });
  assert.equal(map.landHidden, "true", "the map drawing is decorative");
  assert.match(map.mask, /world\.svg/, "the coasts come from world.svg");
  assert(Math.abs(map.ratio - map.expectedRatio) < 0.02, "the frame keeps the projection's proportions");
  assert(map.dots.length >= 9, "the map links each country");
  for (const dot of map.dots) {
    assert(dot.name, `${dot.id} has a name`);
    assert(Math.hypot(dot.dx, dot.dy) < 1.5, `${dot.id} sits on its projected place (${dot.dx.toFixed(2)}, ${dot.dy.toFixed(2)})`);
  }
  assert.deepEqual([...map.dots.map(d => d.id), ...map.legend].sort(), [...map.regions].sort(), "every region is on the map or in the strip, once");
  assert.deepEqual(map.legend.sort(), ["CAL", "INT"], "International pedagogy and Calligraphy are off the map");
  assert(map.legendLabel, "the strip has a label");
  assert(await page.locator("#timelines .timeline").count() >= 6, "a school progression per country");
  const france = await page.locator(".timeline", { hasText: lang === "fr" ? "France et francophonie" : "France and French-speaking countries" }).first().locator("li a").evaluateAll(links => links.map(a => a.getAttribute("href")));
  assert.deepEqual(france, ["?r=fr-seyes-3", "?r=fr-seyes-2.5", "?r=fr-seyes-2", "?r=fr-petits-carreaux-5"], "France: 3 mm → 2.5 mm → 2 mm Seyès → 5 mm squares");
  const germany = await page.locator(".timeline", { hasText: lang === "fr" ? "Allemagne" : "Germany" }).first().locator("li a").evaluateAll(links => links.map(a => a.getAttribute("href")));
  assert.deepEqual(germany.slice(0, 4), ["?r=de-lineatur-1", "?r=de-lineatur-2", "?r=de-lineatur-3", "?r=de-lineatur-4"], "Germany: Lineatur 1 → 4");
  assert.equal(await page.locator("#compare-pair svg").count(), 2, "two rulings side by side");
  await page.waitForSelector("#word-strip svg text", { timeout: 30000 });
  assert(await page.locator("#word-strip figure").count() >= 8, "the same word on several rulings");
  assert.equal(await page.locator("h1").innerText(), lang === "fr" ? "Atlas des cahiers." : "Notebook atlas.");
  // Keyboard: the ways in come right after the skip link and the header.
  await page.keyboard.press("Tab");
  assert.equal(await page.evaluate(() => document.activeElement.className), "skip");
  const reached = [];
  for (let i = 0; i < 14; i++) { await page.keyboard.press("Tab"); reached.push(await page.evaluate(() => document.activeElement.closest(".ways") ? "ways" : document.activeElement.tagName)); }
  assert(reached.includes("ways"), "the ways in are reachable from the keyboard");
  assert.deepEqual(brands(await page.locator("body").innerText()), [], "no brand names on the catalogue");

  // One ruling: renders in light and dark, dimensions, zones, pad, sources.
  for (const id of ["fr-seyes-2", "de-lineatur-1", "ru-kosaya-lineyka", "us-primary-5-8"]) {
    await page.goto(url(`papers/?r=${id}`));
    await page.waitForSelector("#ruling:not([hidden]) .renders svg");
    assert.equal(await page.locator("#catalogue").isHidden(), true);
    const renders = await page.locator(".renders svg .ic-ruling").evaluateAll(gs => gs.map(g => g.dataset.ruling));
    assert.deepEqual(renders, [id, id], `${id}: a light and a dark render`);
    const sheets = await page.locator(".renders svg .ic-ruling-sheet").evaluateAll(rs => rs.map(r => r.getAttribute("fill")));
    assert.notEqual(sheets[0], sheets[1], `${id}: two themes`);
    assert(await page.locator(".renders .scale-bar").count() === 2, `${id}: a scale bar`);
    assert(await page.locator("#ruling table tr").count() >= 4, `${id}: dimensions`);
    assert(await page.locator("#ruling .zone").count() === 3, `${id}: the letter-zone diagram`);
    assert(await page.locator("#ruling .source-list li").count() >= 1, `${id}: sources`);
    assert.equal(await page.locator(".try-sheet canvas").count(), 1, `${id}: a pad to write on`);
    assert.equal(await page.locator("#ruling a.button.primary").getAttribute("href"), `../recognition/demo/?paper=${id}`, `${id}: use it in the demo`);
    assert.deepEqual(brands(await page.locator("body").innerText()), [], `${id}: no brand names`);
  }

  // Writing on the pad.
  await page.locator(".try-sheet canvas").scrollIntoViewIfNeeded();
  const box = await page.locator(".try-sheet canvas").boundingBox();
  await page.mouse.move(box.x + 40, box.y + 60); await page.mouse.down(); await page.mouse.move(box.x + 140, box.y + 90, { steps: 8 }); await page.mouse.up();
  const inked = await page.locator(".try-sheet canvas").evaluate(c => { const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) n += d[i] > 0; return n; });
  assert(inked > 50, "the pad takes ink");

  // The shared picker: every ruling, grouped; changing it opens that ruling.
  const groups = await page.locator("#other-ruling optgroup").count();
  assert(groups >= 9, "the picker groups the rulings by region");
  await page.selectOption("#other-ruling", "fr-seyes-3");
  await page.waitForURL(/r=fr-seyes-3/);

  // PDF: blank A4 by default; Letter landscape; footer only when ticked.
  const download = async () => {
    const [file] = await Promise.all([page.waitForEvent("download"), page.click("#pdf button[name=download]")]);
    return { name: file.suggestedFilename(), info: pdfInfo(readFileSync(await file.path())) };
  };
  let { name, info } = await download();
  assert.equal(name, "fr-seyes-3-a4.pdf");
  assert(Math.abs(info.boxes[0][0] - 210) < 0.01 && Math.abs(info.boxes[0][1] - 297) < 0.01, "A4 portrait");
  assert.deepEqual(info.texts, [], "blank by default: no footer, name or address");
  await page.selectOption("#pdf select[name=variant]", "fr-seyes-2");
  await page.selectOption("#pdf select[name=page]", "Letter");
  await page.selectOption("#pdf select[name=orientation]", "landscape");
  await page.fill("#pdf input[name=pages]", "2");
  await page.check("#pdf input[name=footer]");
  await page.check("#pdf input[name=scaleBar]");
  ({ name, info } = await download());
  assert.equal(name, "fr-seyes-2-letter-landscape.pdf");
  assert.equal(info.boxes.length, 2, "two pages");
  assert(Math.abs(info.boxes[0][0] - 279.4) < 0.01 && Math.abs(info.boxes[0][1] - 215.9) < 0.01, "Letter landscape");
  assert(info.texts.some(t => t.startsWith("Sey")), "the footer names the ruling");
  assert(info.texts.includes("10 cm"), "the scale bar");
  assert(!info.text.includes("inkcommons"), "no address unless ticked");
  assert.deepEqual(brands(info.text), [], "no brand names in the PDF");

  // Calligraphy: adjustable slant and a tracing model on the pad and in the PDF.
  await page.goto(url("papers/?r=cal-copperplate-5"));
  await page.waitForSelector("#try-slant");
  await page.locator("#try-slant").fill("60");
  await page.fill("#try-model", "lune");
  await page.waitForSelector(".try-sheet svg text.trace", { timeout: 30000 });
  assert(await page.locator(".try-sheet svg text.trace").count() >= 2, "the model on every writing line of the pad");
  ({ name, info } = await download());
  assert.match(info.text, /\/ImageMask true/, "the tracing model in the PDF");
  assert(/\/Trace Do/.test(info.text), "placed on the writing lines");
  // A historical copybook: the model line set apart at the top.
  await page.goto(url("papers/?r=hist-copybook-roundhand"));
  await page.waitForSelector("#pdf");
  ({ name, info } = await download());
  assert.match(info.text, /0\.5 w \[\] 0 d [\d. ]+ RG [\d.]+ [\d.]+ m [\d.]+ [\d.]+ l S/, "the rule under the model line");

  // Character grids, Devanagari and Arabic.
  for (const id of ["cn-tianzige-14", "jp-genkoyoshi-20x20", "in-devanagari-four-line", "ar-school-four-line"]) {
    await page.goto(url(`papers/?r=${id}`));
    await page.waitForSelector("#ruling:not([hidden]) .renders svg");
    assert.equal(await page.locator(".renders svg .ic-ruling").count(), 2, `${id}: light and dark renders`);
    assert.equal(await page.locator(".try-sheet canvas").count(), 1, `${id}: a pad`);
    assert.deepEqual(brands(await page.locator("body").innerText()), [], `${id}: no brand names`);
  }
  await page.goto(url("papers/?r=cn-tianzige-14"));
  await page.waitForSelector(".renders svg .ic-ruling-cell");
  assert(await page.locator(".renders svg .ic-ruling-cell-guide").count() === 2, "cells with their cross guides");
  assert.equal(await page.locator("#try-model").count(), 0, "no Latin tracing model on a character grid");
  // Manuscript paper prints landscape by default, as a 20 × 20 grid.
  await page.goto(url("papers/?r=jp-genkoyoshi-20x20"));
  await page.waitForSelector("#pdf");
  assert.equal(await page.locator("#pdf select[name=orientation]").inputValue(), "landscape");
  ({ name, info } = await download());
  assert.equal(name, "jp-genkoyoshi-20x20-a4-landscape.pdf");
  assert(Math.abs(info.boxes[0][0] - 297) < 0.01, "A4 landscape");
  // Arabic: the margin on the right of the printed page.
  await page.goto(url("papers/?r=ar-school-four-line"));
  await page.waitForSelector("#pdf");
  assert.equal(await page.locator("#ruling .native").getAttribute("dir"), "auto");
  ({ name, info } = await download());
  const margin = info.text.match(/0\.871 0\.435 0\.482 RG\n([\d.]+) /);
  assert(margin && Math.abs(Number(margin[1]) / PT - 190) < 0.01, "margin 20 mm from the right edge");

  // Ruling pages fit a phone screen.
  await page.setViewportSize({ width: 360, height: 800 });
  for (const id of ["fr-seyes-2", "ar-school-four-line", "jp-genkoyoshi-20x20"]) {
    await page.goto(url(`papers/?r=${id}`));
    await page.waitForSelector("#pdf");
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${id}: no sideways scrolling at 360 px`);
  }
  await page.setViewportSize({ width: 1200, height: 900 });

  // Light and dark site themes both work on the catalogue.
  await page.goto(url("papers/"));
  await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; window.dispatchEvent(new Event("inkcommons-theme")); });
  await page.waitForSelector("#regions .card");
  assert.equal(await page.locator("#regions .card svg .ic-ruling-sheet").first().getAttribute("fill"), "#222528", "dark previews on a dark site");

  assert.deepEqual(errors, []);
  assert.deepEqual(external, [], "no external requests");
  await context.close();
}

(async () => {
  const base = process.argv[2] || "http://127.0.0.1:8000/";
  const browser = await chromium.launch();
  try {
    await check(browser, base, "en");
    await check(browser, base, "fr");
    console.log("Notebook atlas: vendored rulings, ways in, ruling pages, pad, picker, PDF, keyboard, no brand names, in English and French.");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
