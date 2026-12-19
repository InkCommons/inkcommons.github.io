// The guides recorded with each sample are in exactly the InkML X/Y frame
// (pad.js): a synthetic letter written one interline high on a Seyès main
// line, then exported after the pad changed size (window resize or full
// screen, so the ink's frame and the screen differ), sits on a recorded main
// line (baselineY + k · paperSize) and is one recorded x-height tall, within
// 1 unit. Capture and Evaluate, words, maths and texts on several lines, in
// English and French. Evaluate uses a stand-in worker. Synthetic ink only.
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { chromium } = require("playwright");

const fakeWorker = `
self.onmessage = ({ data }) => {
  if ("local" in data) { self.postMessage({ ready: true }); return; }
  const model = { id: "InkCommons/inkcommons-recognition-preview", revision: "local" };
  if (data.outputType === "formula") {
    self.postMessage({ revision: data.revision, result: { kind: "math", version: 1, candidates: [{ latex: "x", mathml: "<math><mi>x</mi></math>", score: 1 }] },
      ms: 1, model, decoding: { maxCandidates: 5, latexPrior: false, priorWeight: null } });
    return;
  }
  self.postMessage({ revision: data.revision, result: { candidates: [{ text: "ok", score: 1 }] }, model,
    decoding: { languages: ["en"], maxCandidates: 5, outputType: "text" } });
};`;

function unzip(path) {
  return JSON.parse(execFileSync("python3", ["-c", `
import json, sys, zipfile
with zipfile.ZipFile(sys.argv[1]) as archive:
    print(json.dumps({f: archive.read(f).decode() for f in archive.namelist()}))
`, path], { encoding: "utf8" }));
}

// The Seyès ruling as paper.js drew it, in pad px: main lines at shift + k · s.
const ruling = page => page.evaluate(() => {
  const svg = document.querySelector("#pad").closest(".sheet").querySelector(".pad-paper");
  const shift = Number(svg.querySelector("g[transform]").getAttribute("transform").match(/translate\(0 ([-\d.]+)\)/)[1]);
  const s = Number(svg.querySelector("pattern").getAttribute("width"));
  return { shift, s, height: document.querySelector("#pad").getBoundingClientRect().height };
});

// A letter one interline (s / 4) high, its foot on the main line nearest the
// pad's middle: up, across, down, in one stroke.
async function letter(page) {
  await page.locator("#pad").scrollIntoViewIfNeeded();
  await page.waitForTimeout(200);
  const { shift, s, height } = await ruling(page);
  const k = Math.round((height * 0.6 - shift) / s);
  const foot = shift + k * s, x = s * 2.5, h = s / 4;
  const box = await page.locator("#pad").boundingBox();
  await page.mouse.move(box.x + x, box.y + foot);
  await page.mouse.down();
  for (const [dx, dy] of [[0, -h], [h, -h], [h, 0]]) await page.mouse.move(box.x + x + dx, box.y + foot + dy, { steps: 6 });
  await page.mouse.up();
}

function inFrame(files, name) {
  const manifest = JSON.parse(files["manifest.json"]);
  const sample = manifest.samples.find(s => s.confirmed !== false && files[s.file]);
  assert(sample, `${name}: a written sample`);
  const g = sample.guides;
  assert(g, `${name}: guides recorded`);
  assert.equal(g.unit, "CSS px");
  assert.equal(manifest.units.X, "CSS px");
  assert.equal(g.paper, "seyes", name);
  const ys = [...files[sample.file].matchAll(/<trace[^>]*>([^<]*)<\/trace>/g)]
    .flatMap(m => m[1].split(",").map(p => Number(p.trim().split(/\s+/)[1])));
  const top = Math.min(...ys), foot = Math.max(...ys);
  // The foot on a main line of the ruling, the letter one x-height tall.
  const k = Math.round((foot - g.baselineY) / g.paperSize);
  assert(Math.abs(foot - (g.baselineY + k * g.paperSize)) <= 1,
    `${name}: foot ${foot} on a main line (baseline ${g.baselineY}, spacing ${g.paperSize})`);
  assert(Math.abs(foot - top - g.xHeight) <= 1, `${name}: letter ${foot - top} tall, x-height ${g.xHeight}`);
  assert(Math.abs(g.xHeight - g.paperSize / 4) <= 0.02, `${name}: a Seyès x-height is one interline`);
  return { scale: g.paperSize };
}

async function download(page) {
  const pending = page.waitForEvent("download");
  await page.click("#export");
  return unzip(await (await pending).path());
}

async function capture(browser, root, { list, lang, set }) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: lang === "fr" ? "fr-FR" : "en-US" });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(new URL(`recognition/capture/?lang=${lang}${set ? "&set=" + set : ""}`, root).href);
  if (list) await page.selectOption("#list", list);
  await page.locator("#input-method input[value=trackpad]").check();
  if (!await page.isChecked("#input-confirm")) await page.check("#input-confirm");
  await page.click("#start");
  await page.selectOption("#guide-paper", "seyes");
  const before = await ruling(page);
  await letter(page);
  // The pad follows the window: the ink keeps its frame, the screen changes.
  await page.setViewportSize({ width: 1000, height: 640 });
  await page.waitForTimeout(200);
  const after = await ruling(page);
  assert(Math.abs(after.height - before.height) > 5, `capture ${list || set}: the pad changed size`);
  if (await page.locator("#shown").isVisible()) await page.check("#shown");
  await page.click("#confirm");
  await page.check("#licence");
  await page.check("#evaluation");
  inFrame(await download(page), `capture ${list || set} ${lang}`);
  assert.deepEqual(errors, []);
  await context.close();
}

async function evaluate(browser, root, { set, lang }) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: lang === "fr" ? "fr-FR" : "en-US" });
  await context.route(/\/recognition\/demo\/worker\.js/, route => route.fulfill({ contentType: "text/javascript", body: fakeWorker }));
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(new URL(`recognition/evaluate/?lang=${lang}&set=${set}&size=10&seed=5`, root).href);
  await page.check("#input-confirm");
  await page.locator("#start:enabled").waitFor();
  await page.click("#start");
  await page.selectOption("#guide-paper", "seyes");
  await letter(page);
  // Full screen changes the pad; the ink keeps its frame.
  await page.click("#fullscreen");
  await page.waitForFunction(() => document.querySelector("#session").classList.contains("is-fullscreen"));
  await page.waitForTimeout(200);
  await page.click("#read");
  await page.waitForFunction(() => /^[1-9]/.test(document.querySelector("#counts").textContent.match(/\d+/)[0]));
  await page.click("#fullscreen");
  await page.click("#finish");
  await page.locator("#results").waitFor();
  // The credit and uses sit in the "Contribute" fold, as in evaluate-multiline.cjs.
  await page.$eval("#help", details => { details.open = true; });
  await page.check("#evaluation");
  await page.check("#licence");
  inFrame(await download(page), `evaluate ${set} ${lang}`);
  assert.deepEqual(errors, []);
  await context.close();
}

(async () => {
  const root = process.argv[2] || "http://127.0.0.1:8000/";
  const browser = await chromium.launch();
  try {
    await capture(browser, root, { list: "fr", lang: "fr" });
    await capture(browser, root, { list: "math", lang: "en" });
    await capture(browser, root, { set: "multiline", lang: "fr" });
    await evaluate(browser, root, { set: "words", lang: "en" });
    await evaluate(browser, root, { set: "maths", lang: "fr" });
    await evaluate(browser, root, { set: "multiline", lang: "en" });
    console.log("Guides in the ink's frame: a letter on a Seyès line sits on a recorded main line and is one recorded x-height tall after resizes, Capture and Evaluate, words, maths and several lines, in English and French.");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
