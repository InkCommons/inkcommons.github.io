// The Formula demo's round trip with the pinned preview model (CI's
// model-checks job): a reading goes into the MathLive field, a fixture
// formula is typed there, rewritten in cursive on the pad by the
// InkCommons Cursive formula layout, and the maths model reads the new ink
// back as the same LaTeX. In English and French. The fixtures are formulas
// this model reads back exactly from the connected hand, seed 7.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");

const FIXTURES = [
  ["a^2+b^2=c^2", "a ^ { 2 } + b ^ { 2 } = c ^ { 2 }"],
  ["\\frac{a}{b}", "\\frac { a } { b }"],
  ["\\sqrt{81}=9", "\\sqrt { 8 1 } = 9"],
];

async function check(browser, root, lang, same) {
  const page = await browser.newPage({ locale: lang === "fr" ? "fr-FR" : "en-US", viewport: { width: 1280, height: 1000 } });
  page.setDefaultTimeout(60000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(new URL(`recognition/demo/?local&lang=${lang}&type=formula`, root).href);
  // A reading of the example goes into the field.
  await page.click("#sample");
  const edit = page.locator("#candidates .formula-use").first();
  await edit.waitFor();
  const best = await page.locator("#formula-latex").innerText();
  await edit.click();
  const field = page.locator("#formula-field math-field");
  await field.waitFor();
  assert.equal(await field.evaluate(element => element.value), best);
  for (const [latex, canonical] of FIXTURES) {
    await field.evaluate((element, value) => {
      element.value = value;
      element.dispatchEvent(new Event("input", { bubbles: true }));
    }, latex);
    await page.click("#rewrite");
    await page.waitForFunction(expected => {
      const panel = document.querySelector("#formula-edit");
      return panel.dataset.rewritten === expected && panel.dataset.readBack !== undefined;
    }, canonical);
    assert.equal(await page.locator("#formula-edit").getAttribute("data-read-back"), canonical, `${lang}: ${latex} reads back`);
    assert.equal(await page.locator("#formula-latex").innerText(), canonical);
    assert.equal(await page.innerText("#formula-roundtrip"), same);
  }
  assert.deepEqual(errors, []);
  await page.close();
}

(async () => {
  const root = process.argv[2] || "http://127.0.0.1:8000/";
  const browser = await chromium.launch();
  try {
    await check(browser, root, "en", "Read back as the same formula.");
    await check(browser, root, "fr", "Relue comme la même formule.");
    console.log(`Formula round trip: ${FIXTURES.length} formulas, LaTeX → MathField → cursive ink → the same reading, in English and French.`);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
