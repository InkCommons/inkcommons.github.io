// Model-free. Gesture settings panel, deep links and storage on the school page.
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { chromium } = require("playwright");

async function check(browser) {
  const root = process.argv[2] || "http://127.0.0.1:8000/";
  // The CI loop passes / or /cursive/. The site is served from the origin root.
  const school = query => new URL("/recognition/school/" + query, root).href;
  const page = await browser.newPage({ locale: "fr-FR", reducedMotion: "reduce", viewport: { width: 1200, height: 900 } });
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const ready = () => page.waitForSelector(".viewer:not([hidden]) .play");
  const settled = async () => {
    await page.waitForFunction(() => !document.querySelector(".school .error").textContent);
    await ready();
  };
  const choose = async (name, value) => {
    await page.selectOption(`.settings [name="${name}"]`, value);
    await settled();
  };
  // Stroke labels in drawing order, for example "i · trait 2 sur 2".
  const order = async () => {
    const seen = [];
    while (!(await page.isDisabled(".step"))) {
      await page.click(".step");
      seen.push(await page.innerText(".position"));
    }
    return seen;
  };
  // Direction of the bar of a lone t, read from the downloaded model.
  const bar = async () => {
    const pending = page.waitForEvent("download");
    await page.click(".download");
    const xml = readFileSync(await (await pending).path(), "utf8");
    const samples = xml.match(/<trace xml:id="t1">([^<]*)</)[1].split(",").map(s => Number(s.trim().split(/\s+/)[0]));
    return Math.sign(samples.at(-1) - samples[0]);
  };

  await page.goto(school("?text=il"));
  await ready();
  assert.equal(await page.inputValue("#reference"), "il");
  assert.equal(await page.locator(".settings").getAttribute("open"), null);
  await page.click(".settings summary");
  assert.match(await page.innerText(".settings .note"), /Préconisation pour l’école/);
  assert.equal(await page.inputValue('[name="dots"]'), "word");
  assert.equal(await page.inputValue('[name="crossbar"]'), "auto");
  const href = await page.getAttribute(".settings .sources a", "href");
  assert.equal(href, "https://github.com/InkCommons/inkcommons-recognition");
  // Dots after the word, then right after the letter.
  assert.deepEqual(await order(), ["i · trait 1 sur 2", "l · trait 1 sur 1", "i · trait 2 sur 2"]);
  await choose("dots", "letter");
  assert.deepEqual(await order(), ["i · trait 1 sur 2", "i · trait 2 sur 2", "l · trait 1 sur 1"]);
  assert.match(page.url(), /[?&]dots=letter(&|$)/);

  // Left-handed: the same t bar by default, right to left only when chosen.
  await page.fill("#reference", "t");
  await page.press("#reference", "Enter");
  await settled();
  assert.equal(await bar(), 1);
  await choose("handedness", "left");
  assert.match(await page.innerText(".settings .note"), /Gaucher/);
  assert.equal(await bar(), 1);
  await choose("crossbar", "right-to-left");
  assert.equal(await bar(), -1);
  assert.match(page.url(), /\?text=t&hand=ecole&handedness=left&dots=letter&crossbar=rtl$/);
  await choose("paperRotation", "20");
  assert.match(page.url(), /&paper=20$/);

  // A new hand applies its recommendations and keeps the writer.
  await page.selectOption("#hand", "traditionnelle");
  await settled();
  assert.equal(await page.inputValue('[name="dots"]'), "lift");
  assert.equal(await page.inputValue('[name="crossbar"]'), "auto");
  assert.equal(await page.inputValue('[name="handedness"]'), "left");
  assert.equal(await page.inputValue('[name="paperRotation"]'), "20");
  assert.match(await page.innerText(".settings .note"), /Modèle ancien/);
  await choose("tBars", "letter");
  await page.click(".settings .reset");
  await settled();
  assert.equal(await page.inputValue('[name="tBars"]'), "lift");
  assert.equal(await page.inputValue('[name="paperRotation"]'), "0");
  assert.equal(await page.inputValue('[name="handedness"]'), "left");
  assert.equal(new URL(page.url()).search, "?text=t&hand=traditionnelle&handedness=left");

  // Without a link the page restores this device's settings.
  await page.goto(school(""));
  await ready();
  assert.equal(await page.inputValue("#hand"), "traditionnelle");
  assert.equal(await page.inputValue('[name="handedness"]'), "left");

  // A link wins over storage. Invalid values are ignored.
  await page.goto(school("?text=%C3%A9t%C3%A9%20t&hand=nope&handedness=up&dots=soon&crossbar=rtl&paper=abc&speed=9&zzz=1"));
  await ready();
  assert.equal(await page.inputValue("#reference"), "été t");
  assert.equal(await page.inputValue("#hand"), "ecole");
  assert.equal(await page.inputValue('[name="handedness"]'), "right");
  assert.equal(await page.inputValue('[name="dots"]'), "word");
  assert.equal(await page.inputValue('[name="crossbar"]'), "right-to-left");
  assert.equal(await page.inputValue('[name="paperRotation"]'), "0");
  assert.equal(await page.inputValue(".speed select"), "0.5");
  await page.goto(school("?text=t&hand=eduscol-2013-a&paper=-45&speed=2&tbars=letter&position=above"));
  await ready();
  await page.click(".settings summary");
  assert.equal(await page.inputValue('[name="paperRotation"]'), "-45");
  assert.equal(await page.inputValue('[name="tBars"]'), "letter");
  assert.equal(await page.inputValue('[name="position"]'), "above");
  assert.equal(await page.inputValue(".speed select"), "2");
  await page.setViewportSize({ width: 360, height: 800 });
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.deepEqual(errors, []);
  console.log("Gesture settings, deep links and storage passed.");
}

(async () => {
  const browser = await chromium.launch();
  try { await check(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
