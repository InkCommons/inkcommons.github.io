// Full screen on the capture page (../demo/fullscreen.js, as on Evaluate),
// in every mode: the prompt, pad, actions, the "as shown" check and the
// settings stay on screen and usable; the session panel waits; Esc or the
// button leaves; the last prompt leaves. The ink keeps its frame: a stroke
// written before full screen is recorded as without it, with the same
// guides, and a stroke written in full screen on the baseline is recorded
// on the baseline. Desktop (Fullscreen API), no API (CSS fallback) and a
// touch tablet, in English and French. Synthetic strokes only.
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { chromium } = require("playwright");

const read = path => JSON.parse(execFileSync("python3", ["-c", `
import json, sys, zipfile
with zipfile.ZipFile(sys.argv[1]) as archive:
    print(json.dumps({f: archive.read(f).decode() for f in archive.namelist()}))
`, path], { encoding: "utf8" }));
const active = page => page.locator("#session").evaluate(s => s.classList.contains("is-fullscreen"));
const labels = { en: ["Full screen", "Leave full screen"], fr: ["Plein écran", "Quitter le plein écran"] };

async function open(page, root, lang, query) {
  await page.goto(new URL("recognition/capture/", root).href);
  await page.evaluate(lang => localStorage.setItem("inkcommons-language", lang), lang);
  await page.goto(new URL(`recognition/capture/${query}`, root).href);
}
async function start(page) {
  await page.locator("#input-method input[value=mouse]").check();
  if (!await page.isChecked("#input-confirm")) await page.check("#input-confirm");
  await page.click("#start");
}
// Every control the writer needs is visible, inside the screen once
// scrolled to (a tall text scrolls in full screen) and the top element at
// its centre (not covered).
async function reachable(page, selectors) {
  for (const selector of selectors) {
    await page.locator(selector).scrollIntoViewIfNeeded();
    const box = await page.locator(selector).boundingBox();
    assert(box, `${selector} is shown`);
    const { width, height } = page.viewportSize();
    assert(box.x >= 0 && box.y >= 0 && box.x + box.width <= width + 1 && box.y + box.height <= height + 1,
      `${selector} is on screen: ${JSON.stringify(box)}`);
    const hit = await page.evaluate(([s, x, y]) => {
      const target = document.querySelector(s), at = document.elementFromPoint(x, y);
      return target === at || target.contains(at) || at?.contains(target) || at?.control === target;
    }, [selector, box.x + box.width / 2, box.y + box.height / 2]);
    assert(hit, `${selector} is not covered`);
  }
}
async function stroke(page, points) {
  await page.locator("#pad").scrollIntoViewIfNeeded();
  const b = await page.locator("#pad").boundingBox();
  const at = ([x, y]) => [b.x + x * b.width, b.y + y * b.height];
  await page.mouse.move(...at(points[0]));
  await page.mouse.down();
  for (const point of points.slice(1)) await page.mouse.move(...at(point), { steps: 4 });
  await page.mouse.up();
}

async function maths(browser, root, lang) {
  const page = await browser.newPage({ locale: lang === "fr" ? "fr-FR" : "en-US", viewport: { width: 1280, height: 800 } });
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await open(page, root, lang, "?set=4");
  assert(await page.isHidden("#fullscreen"), "no toggle before the session starts");
  await start(page);
  const button = page.locator("#fullscreen");
  assert.equal(await button.innerText(), labels[lang][0]);
  assert.equal(await button.getAttribute("aria-pressed"), "false");

  // Formula 1 without full screen, formula 2 with the same stroke, then
  // full screen in the middle of the sample.
  const shape = [[0.2, 0.5], [0.35, 0.62], [0.5, 0.45]];
  await stroke(page, shape);
  await page.check("#shown");
  await page.click("#confirm");
  await stroke(page, shape);
  await button.click();
  await page.waitForFunction(() => document.fullscreenElement?.id === "session");
  assert(await active(page));
  assert.equal(await button.innerText(), labels[lang][1]);
  assert.equal(await button.getAttribute("aria-pressed"), "true");
  assert(await page.isHidden("#summary"), "the session panel waits");
  await reachable(page, ["#formula-math", "#pad", "#undo", "#clear", "#shown", "#skip", "#confirm", "#fullscreen", "#guide-paper"]);
  // A second stroke in full screen, then confirm there.
  await stroke(page, [[0.6, 0.5], [0.75, 0.5]]);
  await page.check("#shown");
  await page.click("#confirm");
  assert(await active(page), "full screen stays from one formula to the next");
  // The browser's Esc exits the API; the page follows.
  await page.evaluate(() => document.exitFullscreen());
  await page.waitForFunction(() => !document.querySelector("#session").classList.contains("is-fullscreen"));
  assert.equal(await button.innerText(), labels[lang][0]);
  assert(await page.isVisible("#summary"));

  const pending = page.waitForEvent("download");
  await page.click("#export");
  const files = read(await (await pending).path());
  const manifest = JSON.parse(files["manifest.json"]);
  const [plain, full] = manifest.samples;
  assert.deepEqual(full.guides, plain.guides, "the same guides with and without full screen");
  const traces = file => [...files[file].matchAll(/<trace[^>]*>([^<]*)<\/trace>/g)]
    .map(m => m[1].trim().split(/\s*,\s*/).map(p => p.split(/\s+/).slice(0, 2).map(Number)));
  const [before] = traces(plain.file), [again, inFull] = traces(full.file);
  assert.deepEqual(again, before, "a stroke written before full screen keeps its points");
  assert.equal(inFull.length > 1, true);
  assert.deepEqual(errors, []);
  await page.close();
}

// Words mode: a stroke drawn in full screen on the baseline of the paper is
// recorded on the baseline of its guides; the last word leaves full screen.
async function words(browser, root, lang) {
  const page = await browser.newPage({ locale: lang === "fr" ? "fr-FR" : "en-US", viewport: { width: 1280, height: 800 } });
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await open(page, root, lang, "?list=custom");
  await page.fill("#custom", "soc");
  await start(page);
  await page.click("#fullscreen");
  await page.waitForFunction(() => document.fullscreenElement?.id === "session");
  await reachable(page, ["#word", "#pad", "#reference", "#undo", "#clear", "#skip", "#confirm", "#cursive-toggle", "#fullscreen"]);
  const baseline = await page.locator("#pad").evaluate(pad => pad.getBoundingClientRect().height * 0.7);
  const b = await page.locator("#pad").boundingBox();
  await page.mouse.move(b.x + 60, b.y + baseline);
  await page.mouse.down();
  await page.mouse.move(b.x + 300, b.y + baseline, { steps: 6 });
  await page.mouse.up();
  await page.click("#confirm");
  await page.waitForFunction(() => !document.querySelector("#session").classList.contains("is-fullscreen"));
  assert.equal(await page.evaluate(() => document.fullscreenElement), null, "the last word leaves full screen");
  const pending = page.waitForEvent("download");
  await page.click("#export");
  const files = read(await (await pending).path());
  const [sample] = JSON.parse(files["manifest.json"]).samples;
  const ys = files[sample.file].match(/<trace[^>]*>([^<]*)<\/trace>/)[1].trim().split(/\s*,\s*/).map(p => Number(p.split(/\s+/)[1]));
  for (const y of ys) assert(Math.abs(y - sample.guides.baselineY) < 1.5, `y ${y} on the baseline ${sample.guides.baselineY}`);
  assert.deepEqual(errors, []);
  await page.close();
}

// No Fullscreen API (iPhone Safari): the fixed layout, left with Esc.
async function fallback(browser, root, lang) {
  const page = await browser.newPage({ locale: lang === "fr" ? "fr-FR" : "en-US", viewport: { width: 1024, height: 700 } });
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.addInitScript(() => {
    delete Element.prototype.requestFullscreen;
    delete Element.prototype.webkitRequestFullscreen;
  });
  await open(page, root, lang, "?set=multiline");
  await start(page);
  await page.click("#fullscreen");
  assert(await active(page));
  assert.equal(await page.locator("#session").evaluate(s => getComputedStyle(s).position), "fixed");
  assert.equal(await page.evaluate(() => getComputedStyle(document.body).overflow), "hidden");
  await reachable(page, ["#lines-prompt", "#pad", "#undo", "#clear", "#shown", "#skip", "#confirm", "#fullscreen"]);
  if (process.env.FULLSCREEN_SHOT) await page.screenshot({ path: `${process.env.FULLSCREEN_SHOT}-${lang}.png` });
  await page.keyboard.press("Escape");
  assert.equal(await active(page), false);
  assert.equal(await page.evaluate(() => getComputedStyle(document.body).overflow), "visible");
  assert.deepEqual(errors, []);
  await page.close();
}

// A touch tablet in portrait, held-out lines: a tap enters and a tap leaves.
async function tablet(browser, root, lang) {
  const context = await browser.newContext({ locale: lang === "fr" ? "fr-FR" : "en-US",
    viewport: { width: 820, height: 1180 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await open(page, root, lang, "?set=line-heldout");
  await start(page);
  await page.tap("#fullscreen");
  await page.waitForFunction(() => document.querySelector("#session").classList.contains("is-fullscreen"));
  await reachable(page, ["#word", "#pad", "#undo", "#clear", "#shown", "#skip", "#confirm", "#fullscreen"]);
  await page.tap("#fullscreen");
  await page.waitForFunction(() => !document.querySelector("#session").classList.contains("is-fullscreen"));
  assert.deepEqual(errors, []);
  await context.close();
}

(async () => {
  const root = process.argv[2] || "http://127.0.0.1:8000/";
  const browser = await chromium.launch();
  try {
    for (const lang of ["en", "fr"]) {
      await maths(browser, root, lang);
      await words(browser, root, lang);
      await fallback(browser, root, lang);
      await tablet(browser, root, lang);
    }
    console.log("Capture full screen: formulas, words, several lines and held-out lines; controls on screen, ink and guides kept, Esc, fallback and tablet, EN and FR.");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
