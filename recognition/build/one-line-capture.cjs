// One-line prompts on the capture page (recognition/capture/one-line.mjs):
// a long prompt that may not fit the pad at the writing size is flagged
// next to it with its remedies (a smaller size that fits, full screen); ink
// written on two rows (a return to the left margin several x-heights lower)
// shows a non-blocking notice with "Clear and write again", while one row
// with an accent added afterwards does not; formulas and texts on several
// lines are left alone; nothing of it is recorded. English and French,
// synthetic mouse ink only. The prompt lists are not touched.
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { chromium } = require("playwright");

const read = path => JSON.parse(execFileSync("python3", ["-c", `
import json, sys, zipfile
with zipfile.ZipFile(sys.argv[1]) as archive:
    print(json.dumps({f: archive.read(f).decode() for f in archive.namelist()}))
`, path], { encoding: "utf8" }));
const L = {
  en: { fit: /may not fit on one row/, smaller: "Write smaller to fit", full: "Use full screen",
    rows: /should fit on one line/, redo: "Clear and write again" },
  fr: { fit: /risque de ne pas tenir sur une seule rangée/, smaller: "Écrire plus petit pour tenir", full: "Passer en plein écran",
    rows: /doit tenir sur une seule ligne/, redo: "Effacer et réécrire" },
};
const LONG = "Une abeille se pose sur une fleur jaune.";

async function open(browser, root, lang, query, { xheight = 80, paper = "seyes" } = {}) {
  const page = await browser.newPage({ locale: lang === "fr" ? "fr-FR" : "en-US", viewport: { width: 1152, height: 900 } });
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.addInitScript(([lang, xheight]) => {
    localStorage.setItem("inkcommons-language", lang);
    localStorage.setItem("inkcommons-pad-x-height", String(xheight));
  }, [lang, xheight]);
  await page.goto(new URL(`recognition/capture/${query}`, root).href);
  return { page, errors, paper };
}
async function start(page, paper) {
  await page.locator("#input-method input[value=mouse]").check();
  if (!await page.isChecked("#input-confirm")) await page.check("#input-confirm");
  await page.click("#start");
  if (paper) await page.selectOption("#guide-paper", paper);
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
}
// Strokes in pad px: each a list of [x, y].
async function write(page, strokes) {
  await page.locator("#pad").scrollIntoViewIfNeeded();
  const b = await page.locator("#pad").boundingBox();
  for (const points of strokes) {
    await page.mouse.move(b.x + points[0][0], b.y + points[0][1]);
    await page.mouse.down();
    for (const [x, y] of points.slice(1)) await page.mouse.move(b.x + x, b.y + y, { steps: 3 });
    await page.mouse.up();
  }
}
// A row of letter-like loops from x0 to x1 on the line at y, x-height 20.
const row = (x0, x1, y) => {
  const strokes = [];
  for (let x = x0; x < x1; x += 60) strokes.push([[x, y], [x + 10, y - 20], [x + 20, y], [x + 30, y - 20], [x + 40, y]]);
  return strokes;
};

async function words(browser, root, lang) {
  const l = L[lang];
  const { page, errors, paper } = await open(browser, root, lang, "?list=custom");
  await page.selectOption("#list", "custom");
  await page.fill("#custom", `soc\n${LONG}\nil`);
  await start(page, paper);
  // A short word fits: no note.
  assert(await page.isHidden("#fit-note"));
  // The pad's lowercase height is 20 px (Seyès 80) as in the finding.
  assert.equal(await page.inputValue("#guide-paper"), "seyes");

  // One row, with an accent added at the end (left and higher): no notice.
  const height = (await page.locator("#pad").boundingBox()).height;
  const y = Math.round(height * 0.45);
  await write(page, [...row(40, 400, y), [[100, y - 34], [110, y - 44]]]);
  assert(await page.isHidden("#rows-note"));
  await page.click("#clear");
  // Two rows: back to the margin, 4 x-heights lower. A notice, not a block.
  await write(page, [...row(40, 520, y), ...row(40, 200, y + 80)]);
  assert(await page.isVisible("#rows-note"));
  assert.equal(await page.getAttribute("#rows-note", "role"), "status");
  assert.match(await page.innerText("#rows-note"), l.rows);
  assert(await page.isEnabled("#confirm"), "Confirm stays available: the writer may keep it");
  // Clear and write again: the pad empties, the notice goes.
  assert.equal((await page.innerText("#rows-redo")).trim(), l.redo);
  await page.click("#rows-redo");
  assert(await page.isHidden("#rows-note"));
  assert(await page.isDisabled("#confirm"));
  // Kept as written: two rows confirmed.
  await write(page, [...row(40, 520, y), ...row(40, 200, y + 80)]);
  await page.click("#confirm");

  // The long prompt: flagged before writing, with its remedies.
  assert.equal(await page.innerText("#word"), LONG);
  assert(await page.isVisible("#fit-note"));
  assert.equal(await page.getAttribute("#fit-note", "role"), "status");
  assert.match(await page.innerText("#fit-note"), l.fit);
  assert.equal((await page.innerText("#fit-smaller")).trim(), l.smaller);
  assert.equal((await page.innerText("#fit-fullscreen")).trim(), l.full);
  const before = await page.evaluate(() => localStorage.getItem("inkcommons-pad-x-height"));
  await page.click("#fit-smaller");
  await page.waitForFunction(() => document.getElementById("fit-note").hidden);
  const after = Number(await page.evaluate(() => localStorage.getItem("inkcommons-pad-x-height")));
  assert(after < Number(before) && after >= 16, `smaller size ${after}`);
  // Larger again: the note comes back; full screen is the other remedy.
  await page.locator("#guide-size").fill("80");
  await page.waitForFunction(() => !document.getElementById("fit-note").hidden);
  await page.click("#fit-fullscreen");
  await page.waitForFunction(() => document.querySelector("#session").classList.contains("is-fullscreen"));
  await page.evaluate(() => document.exitFullscreen());
  await page.waitForFunction(() => !document.querySelector("#session").classList.contains("is-fullscreen"));
  await page.click("#skip");
  assert(await page.isHidden("#fit-note"), "a short prompt again");

  // Nothing about rows or fit in the export.
  await page.check("#licence");
  const pending = page.waitForEvent("download");
  await page.click("#export");
  const files = read(await (await pending).path());
  const manifest = JSON.parse(files["manifest.json"]);
  assert.equal(manifest.samples.length, 1);
  assert(!/rows|fit|wrap/i.test(JSON.stringify(Object.keys(manifest.samples[0]))), "no new sample field");
  assert.deepEqual(errors, []);
  await page.close();
}

// Held-out lines: the same notice; formulas and several lines: none.
async function others(browser, root, lang) {
  const l = L[lang];
  {
    const { page, errors, paper } = await open(browser, root, lang, "?set=line-heldout");
    await start(page, paper);
    const height = (await page.locator("#pad").boundingBox()).height;
    const y = Math.round(height * 0.45);
    await write(page, [...row(40, 520, y), ...row(40, 200, y + 80)]);
    assert.match(await page.innerText("#rows-note"), l.rows);
    assert.deepEqual(errors, []);
    await page.close();
  }
  for (const query of ["?set=4", "?set=multiline"]) {
    const { page, errors, paper } = await open(browser, root, lang, query);
    await start(page, paper);
    const height = (await page.locator("#pad").boundingBox()).height;
    const y = Math.round(height * 0.3);
    await write(page, [...row(40, 520, y), ...row(40, 200, y + 80)]);
    assert(await page.isHidden("#rows-note"), `${query}: no one-line notice`);
    assert(await page.isHidden("#fit-note"), `${query}: no fit note`);
    assert.deepEqual(errors, []);
    await page.close();
  }
}

// Evaluate, step 3 of the contributor path (words and sentences): the same
// two-row notice; Read and continue stays available.
const fakeWorker = `
self.onmessage = ({ data }) => {
  if ("local" in data) { self.postMessage({ ready: true }); return; }
  self.postMessage({ revision: data.revision, model: { id: "fake", revision: "local" }, decoding: {},
    result: { candidates: [{ text: "ok", score: 1 }] } });
};`;
async function evaluate(browser, root, lang) {
  const l = L[lang];
  const context = await browser.newContext({ locale: lang === "fr" ? "fr-FR" : "en-US", viewport: { width: 1152, height: 900 } });
  await context.route(/\/recognition\/demo\/worker\.js/, route => route.fulfill({ contentType: "text/javascript", body: fakeWorker }));
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.addInitScript(lang => {
    localStorage.setItem("inkcommons-language", lang);
    localStorage.setItem("inkcommons-pad-x-height", "80");
  }, lang);
  await page.goto(new URL("recognition/evaluate/?path=3&local", root).href);
  await page.locator("#start:enabled").or(page.locator("#input-confirm")).first().waitFor();
  if (await page.locator("#input-confirm").count() && !await page.isChecked("#input-confirm")) await page.check("#input-confirm");
  await page.click("#start");
  await page.selectOption("#guide-paper", "seyes");
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  const height = (await page.locator("#pad").boundingBox()).height;
  const y = Math.round(height * 0.45);
  await write(page, [...row(40, 520, y), ...row(40, 200, y + 80)]);
  assert.match(await page.innerText("#rows-note"), l.rows);
  assert(await page.isEnabled("#read"));
  await page.click("#rows-redo");
  assert(await page.isHidden("#rows-note"));
  assert.deepEqual(errors, []);
  await context.close();
}

(async () => {
  const root = process.argv[2] || "http://127.0.0.1:8000/";
  const browser = await chromium.launch();
  try {
    for (const lang of ["en", "fr"]) {
      await words(browser, root, lang);
      await others(browser, root, lang);
      await evaluate(browser, root, lang);
    }
    console.log("One-line capture: fit note and remedies, two-row notice (non-blocking, redo), one row with an accent, held-out lines, formulas and several lines untouched, nothing recorded, EN and FR.");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
