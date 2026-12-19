// Check the Initials page and the endless wall in English and French with a
// local server: no script errors, no request outside the site, a generator
// that matches the engine's reference and repeats itself, downloads of the SVG
// and its InkML, and a wall that renders, grows, cancels and comes back to the
// same initials.
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { chromium } = require("playwright");

const root = new URL(process.argv[2] || "http://127.0.0.1:8000/");
const sha = text => createHash("sha256").update(text).digest("hex");
// The engine's own B azure, seed 42, from examples/ at the pinned revision.
const reference = readFileSync(join(__dirname, "../engine/B-azur-42.svg"), "utf8");

const words = {
  en: { done: /KB SVG/, title: "A capital that grows", azur: "Azure", copy: "Copy link", cell: /seed \d+\. Column/ },
  fr: { done: /Ko/, title: "Une capitale qui naît", azur: "Azur", copy: "Copier le lien", cell: /graine \d+\. Colonne/ },
};

async function settled(page) {
  await page.waitForFunction(() => document.getElementById("preview").getAttribute("aria-busy") === "false"
    && document.getElementById("download-svg").href.startsWith("blob:"), null, { timeout: 30000 });
}

async function current(page) {
  return page.evaluate(async () => {
    const read = async id => (await fetch(document.getElementById(id).href)).text();
    return {
      svg: await read("download-svg"),
      inkml: await read("download-inkml"),
      name: document.getElementById("preview").dataset.name,
      status: document.getElementById("status").textContent,
      strokes: Number(document.getElementById("gesture-overlay").dataset.strokes),
      animated: document.getElementById("gesture-overlay").classList.contains("animate"),
    };
  });
}

async function generator(page, lang) {
  const w = words[lang];
  await page.goto(new URL("initials/?letter=B&palette=azur&seed=42", root).href);
  assert.equal(await page.evaluate(() => document.documentElement.lang), lang);
  assert((await page.locator("h1").innerText()).startsWith(w.title), lang + " title");
  await settled(page);
  const first = await current(page);
  assert.match(first.status, w.done);
  assert.equal(first.name, "B-azur-42");
  assert(first.svg.startsWith("<svg "), "an SVG document");
  assert.equal(sha(first.svg), sha(reference), "B azur 42 matches the engine's reference SVG");
  assert(first.strokes > 0, "the gesture is drawn over the letter");
  assert.equal(first.animated, false, "reduced motion draws the gesture at once");
  assert.equal(await page.locator(".palette-option").first().innerText(), w.azur);

  // Another seed changes the drawing but not the gesture; back to 42 repeats it.
  await page.fill("#seed", "43");
  await page.waitForFunction(() => document.getElementById("preview").dataset.name === "B-azur-43");
  await settled(page);
  const other = await current(page);
  assert.notEqual(other.svg, first.svg);
  assert.equal(other.inkml, first.inkml, "the InkML does not depend on the seed");
  assert(new URL(page.url()).search.includes("seed=43"), "the address follows the seed");
  await page.fill("#seed", "42");
  await page.waitForFunction(() => document.getElementById("preview").dataset.name === "B-azur-42");
  await settled(page);
  const again = await current(page);
  assert.equal(again.svg, first.svg, "the same choices give the same SVG twice");

  // Downloads: the SVG and the exact InkML companion, under one base name.
  const [svgDownload] = await Promise.all([page.waitForEvent("download"), page.click("#download-svg")]);
  const [inkDownload] = await Promise.all([page.waitForEvent("download"), page.click("#download-inkml")]);
  assert.equal(svgDownload.suggestedFilename(), "B-azur-42.svg");
  assert.equal(inkDownload.suggestedFilename(), "B-azur-42.inkml");
  const svgFile = readFileSync(await svgDownload.path(), "utf8");
  const inkFile = readFileSync(await inkDownload.path(), "utf8");
  assert.equal(svgFile, first.svg);
  assert.match(inkFile, /^<\?xml[^>]*>\s*<ink xmlns="http:\/\/www\.w3\.org\/2003\/InkML">/);
  assert(svgFile.includes(`data-inkml-sha256="${sha(inkFile)}"`), "the SVG records the InkML's SHA-256");

  // Families: without the braid the frame has no strands.
  await page.locator('input[name="family"][value="braid"]').uncheck();
  await page.waitForFunction(() => location.search.includes("families=vines%2Cfiligree%2Cpoisson"));
  await settled(page);
  const unbraided = await current(page);
  assert.notEqual(unbraided.svg, first.svg);
  assert.equal(unbraided.inkml, first.inkml);
}

async function wall(page, context, lang) {
  const w = words[lang];
  await page.goto(new URL("initials/wall/?x=5&y=-3", root).href);
  const box = page.locator("#wall");
  const data = () => box.evaluate(el => ({ ...el.dataset }));
  await page.waitForFunction(() => Number(document.getElementById("wall").dataset.rendered) >= 12, null, { timeout: 30000 });
  let state = await data();
  assert.equal(state.x, "5");
  assert.equal(state.y, "-3");
  assert(Number(state.cells) >= 12, "cells around the view");
  const centre = page.locator('.cell[data-x="5"][data-y="-3"]');
  await centre.locator("img").evaluate(img => img.complete && img.naturalWidth || new Promise(r => img.onload = r));
  const before = await centre.evaluate(async el => ({
    seed: el.dataset.seed, letter: el.dataset.letter, palette: el.dataset.palette,
    svg: await (await fetch(el.querySelector("img").src)).text(),
  }));
  assert.match(before.svg, /^<svg /);
  assert.match(before.svg, new RegExp(`data-master="ductus-v1/lombardes/${before.letter}/`));
  assert(before.svg.includes(`data-seed="${before.seed}"`));

  // Scroll far to the right: new columns appear, the old cell leaves and
  // its queued render, if any, is cancelled.
  await box.hover();
  const far = 40;
  for (let i = 0; i < 8; i++) await page.mouse.wheel(far * 188 / 8, 0);
  await page.waitForFunction(x => Number(document.getElementById("wall").dataset.x) >= x, 5 + far - 2);
  await page.waitForFunction(() => document.getElementById("wall").dataset.pending === "0", null, { timeout: 30000 });
  state = await data();
  assert.equal(await centre.count(), 0, "the first cell left the DOM");
  assert(await page.locator(`.cell[data-x="${state.x}"]`).count() > 0, "new cells at the far column");
  assert(Number(state.cached) <= Number(state.cap), "the cache stays under its cap");
  assert(new URL(await page.locator("#share-link").getAttribute("href"), page.url()).searchParams.get("x") === state.x);

  // Back again: the same cell shows the same initial.
  for (let i = 0; i < 8; i++) await page.mouse.wheel(-far * 188 / 8, 0);
  await page.waitForFunction(() => document.getElementById("wall").dataset.x === "5");
  await centre.waitFor();
  await page.waitForFunction(() => document.querySelector('.cell[data-x="5"][data-y="-3"]')?.classList.contains("ready"), null, { timeout: 30000 });
  const after = await centre.evaluate(async el => ({
    seed: el.dataset.seed, letter: el.dataset.letter, palette: el.dataset.palette,
    svg: await (await fetch(el.querySelector("img").src)).text(),
  }));
  assert.deepEqual(after, before, "scrolling back shows the same initial");

  // A fresh page at the shared address renders the same initial from scratch.
  const fresh = await context.newPage();
  await fresh.goto(new URL("initials/wall/?x=5&y=-3", root).href);
  await fresh.waitForFunction(() => document.querySelector('.cell[data-x="5"][data-y="-3"]')?.classList.contains("ready"), null, { timeout: 30000 });
  const reopened = await fresh.locator('.cell[data-x="5"][data-y="-3"]').evaluate(async el => (await fetch(el.querySelector("img").src)).text());
  assert.equal(sha(reopened), sha(before.svg), "the share link reopens the same initials");
  await fresh.close();

  // Keyboard: arrows move the selection and announce it, Enter opens the
  // generator with the cell's letter, palette and seed.
  await box.focus();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowRight");
  await page.waitForFunction(() => document.querySelector(".cell.active")?.dataset.x === "6");
  const selected = await page.locator(".cell.active").evaluate(el => ({ ...el.dataset }));
  assert.equal(selected.y, "-2");
  assert.match(await page.locator("#announce").innerText(), w.cell);
  await Promise.all([page.waitForURL(/\/initials\/\?/), page.keyboard.press("Enter")]);
  const opened = new URL(page.url()).searchParams;
  assert.equal(opened.get("letter"), selected.letter);
  assert.equal(opened.get("palette"), selected.palette);
  assert.equal(opened.get("seed"), selected.seed);
  await settled(page);
  assert.equal(await page.inputValue("#seed"), selected.seed);
  assert.equal(await page.inputValue("#letter"), selected.letter);
  assert(await page.evaluate(() => document.getElementById("download-svg").download).then(n => n === `${selected.letter}-${selected.palette}-${selected.seed}.svg`));
  assert.equal(await page.innerText("#copy-link"), w.copy);
}

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  try {
    for (const [lang, locale] of [["en", "en-US"], ["fr", "fr-FR"]]) {
      const context = await browser.newContext({ locale, reducedMotion: "reduce", viewport: { width: 1200, height: 860 }, acceptDownloads: true });
      context.on("page", page => {
        page.setDefaultTimeout(15000);
        page.on("pageerror", e => errors.push(lang + " " + e.message));
        page.on("console", m => { if (m.type() === "error") errors.push(lang + " console " + m.text()); });
        page.on("worker", worker => worker.on("console", m => { if (m.type() === "error") errors.push(lang + " worker " + m.text()); }));
      });
      // Pure static hosting: nothing leaves the site.
      await context.route(url => url.origin !== root.origin && url.protocol.startsWith("http"), route => {
        errors.push(lang + " external request " + route.request().url());
        return route.abort();
      });
      const page = await context.newPage();
      await generator(page, lang);
      await wall(page, context, lang);
      await context.close();
    }
  } finally {
    await browser.close();
  }
  assert.deepEqual(errors, []);
  console.log("Initials generator and wall checked in English and French.");
})().catch(error => { console.error(error.message.slice(0, 1500)); process.exitCode = 1; });
