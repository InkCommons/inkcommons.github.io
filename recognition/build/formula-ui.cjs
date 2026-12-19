// The demo's Formula type without any model (runs in CI): the option, the
// type=formula deep link in English and French, the early-preview notice and
// its links, and the capture page opened on the maths list. Reading formulas
// needs the local models: see formula.cjs.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");

const CARD = "https://huggingface.co/InkCommons/inkcommons-recognition-preview/blob/m8.11-math-preview/math/README.md";

async function check(browser) {
  const root = process.argv[2] || "http://127.0.0.1:8000/";
  const page = await browser.newPage({ locale: "en-US", viewport: { width: 1152, height: 900 } });
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const maths = [];
  page.context().on("request", request => {
    const path = new URL(request.url()).pathname;
    if (path.endsWith("/math.wasm") || path.includes("/model/math/")) maths.push(path);
  });

  // Without the type, the notice is hidden and nothing of the maths module loads.
  await page.goto(new URL("recognition/demo/?local&lang=en", root).href);
  assert.equal(await page.inputValue("#output-type"), "auto");
  assert(await page.isHidden("#formula-note"));
  assert.equal(await page.locator('#output-type option[value="formula"]').innerText(), "Formula (maths)");
  await page.selectOption("#output-type", "formula");
  assert(await page.isVisible("#formula-note"));
  assert.match(page.url(), /[?&]type=formula\b/);
  await page.selectOption("#output-type", "auto");
  assert(await page.isHidden("#formula-note"));
  assert.doesNotMatch(page.url(), /type=/);

  // The deep link opens the type with its notice.
  await page.goto(new URL("recognition/demo/?local&lang=en&type=formula", root).href);
  assert.equal(await page.inputValue("#output-type"), "formula");
  const note = page.locator("#formula-note");
  assert(await note.isVisible());
  assert.match(await note.innerText(), /^Preview\. .*synthetic ink only\. It is still often wrong on real handwriting: on 40 real formulas, it read 4 exactly \(10%\) and 9 with at most two errors \(22\.5%\)\./);
  assert.equal(await note.locator("a").first().getAttribute("href"), CARD);
  assert.equal(await note.locator("a").nth(1).getAttribute("href"), "../capture/?list=math");
  assert.deepEqual(maths, [], "the maths module loads only for a formula reading");

  // The capture link opens the maths list, ready to start.
  await note.locator("a").nth(1).click();
  await page.waitForURL(/\/recognition\/capture\/\?list=math$/);
  assert.equal(await page.inputValue("#list"), "math");
  assert(await page.isVisible("#math-note"));
  assert.equal(await page.innerText("#preview"), "40 formulas");
  assert.deepEqual(errors, []);
  await page.close();

  // French labels and notice.
  const fr = await browser.newPage({ locale: "fr-FR", viewport: { width: 1152, height: 900 } });
  fr.setDefaultTimeout(15000);
  await fr.goto(new URL("recognition/demo/?local&lang=fr&type=formula", root).href);
  // The interface follows the browser language.
  assert.equal(await fr.locator('#output-type option[value="formula"]').innerText(), "Formule (maths)");
  assert.match(await fr.innerText("#formula-note"), /^Aperçu\. .*encre synthétique\. Il se trompe encore souvent .*il en a lu 4 exactement/);
  await fr.close();
  console.log("Formula type: option, deep link, notice and capture link in English and French.");
}

(async () => {
  const browser = await chromium.launch();
  try { await check(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
