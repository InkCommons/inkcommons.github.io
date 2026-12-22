// The Formula demo's round trip with the pinned preview model (CI's
// model-checks job): a reading goes into the MathLive field, a fixture
// formula is typed there, rewritten in cursive on the pad by the
// InkCommons Cursive formula layout, and the maths model reads the new ink
// back as the same LaTeX. In English and French. The fixtures are formulas
// this model reads back exactly from the connected hand, seed 7.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");

const FIXTURES = [
  ["x^2+y^2=1", "x ^ { 2 } + y ^ { 2 } = 1"],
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
  // Lasso the x² in the demo's six-stroke x² + 1 and wrap only that
  // selection. The preview model also proposes a radical covering + 1.
  await page.click("#clear");
  await page.click("#sample");
  await page.locator("#pad").evaluate(canvas => {
    const rect = canvas.getBoundingClientRect(), scale = rect.height / 180;
    const corners = [[20,32], [112,32], [112,105], [20,105], [20,32]];
    const points = corners.slice(1).flatMap(([x,y], i) => Array.from({length: 10}, (_, k) => [
      corners[i][0] + (x - corners[i][0]) * k / 10, corners[i][1] + (y - corners[i][1]) * k / 10,
    ]));
    points.push(corners[0]);
    points.forEach(([x, y], i) => {
      const up = i === points.length - 1;
      canvas.dispatchEvent(new PointerEvent(up ? "pointerup" : i ? "pointermove" : "pointerdown", {
        pointerType: "pen", pointerId: 7, button: 0, buttons: up ? 0 : 1,
        clientX: rect.left + x * scale, clientY: rect.top + y * scale,
      }));
    });
  });
  const waitFor = latex => page.waitForFunction(value =>
    document.querySelector("#selected-reading").value === value, latex);
  await waitFor("x ^ { 2 }");
  await page.click("#selection-open");
  await page.click("#selection-edit");
  await page.click("#wrap-root");
  await page.click("#rewrite");
  const wrapped = "\\sqrt { x ^ { 2 } } + 1";
  // Replay must follow the displayed correction even if it is ranked second.
  const checkReplay = async latex => {
    await waitFor(latex);
    assert.equal(await page.innerText("#formula-latex"), latex);
    const url = new URL(await page.locator("#formula-replay").evaluate(link => link.href));
    assert(!url.searchParams.has("latex"));
    assert.equal(new URLSearchParams(url.hash.slice(1)).get("latex"), latex);
  };
  await checkReplay(wrapped);
  await page.click("#undo");
  await checkReplay("x ^ { 2 } + 1");
  await page.click("#redo-ink");
  await checkReplay(wrapped);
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
