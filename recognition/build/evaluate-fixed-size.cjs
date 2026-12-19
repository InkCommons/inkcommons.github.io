// "How many" on Evaluate recognition for a set with a fixed count ("Several
// lines": always the same 8 dev texts), in English and French: the control
// shows that count, disabled, with aria-disabled and the reason as its
// description, the link has no size, and the writer's choice comes back on
// another set. The maths set, 40 formulas, keeps 10, 20 and 40. A worker
// that never answers stands in for the model: no model is loaded.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");

async function check(browser) {
  const root = process.argv[2] || "http://127.0.0.1:8000/";
  const url = path => new URL(path, root).href;
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await context.route(/\/recognition\/demo\/worker\.js/, r => r.fulfill({ contentType: "text/javascript", body: "self.onmessage = () => {};" }));
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const query = () => new URL(page.url()).searchParams;
  const state = () => page.$eval("#size", select => ({
    value: select.value, shown: select.selectedOptions[0].textContent, disabled: select.disabled,
    ariaDisabled: select.getAttribute("aria-disabled"), describedBy: select.getAttribute("aria-describedby"),
    options: [...select.options].map(o => o.value),
    description: select.getAttribute("aria-describedby") ?
      document.getElementById(select.getAttribute("aria-describedby")).textContent : null,
  }));
  const texts = {
    en: { fixed: "This set always has the same 8 texts, so their number can’t be changed.",
      preview: "The same 8 texts on several lines every time, in the chosen language." },
    fr: { fixed: "Cette série a toujours les mêmes 8 textes, leur nombre ne peut pas changer.",
      preview: "Les mêmes 8 textes sur plusieurs lignes à chaque fois, dans la langue choisie." },
  };
  for (const lang of ["en", "fr"]) {
    await page.goto(url("recognition/"));
    await page.evaluate(l => localStorage.setItem("inkcommons-language", l), lang);
    await page.goto(url(`recognition/evaluate/?lang=${lang}&set=words&size=40`));
    assert.deepEqual(await state(), { value: "40", shown: "40", disabled: false, ariaDisabled: null, describedBy: null,
      options: ["10", "20", "40"], description: null });

    await page.selectOption("#set", "multiline");
    assert.deepEqual(await state(), { value: "8", shown: "8", disabled: true, ariaDisabled: "true", describedBy: "size-fixed",
      options: ["10", "20", "40", "8"], description: texts[lang].fixed });
    assert.equal(await page.innerText("#preview"), texts[lang].preview);
    assert.equal(query().get("set"), "multiline");
    assert(!query().has("size"), "No size in the link of a fixed set");
    const label = await page.getByRole("combobox", { name: lang === "fr" ? "Combien" : "How many" });
    assert(await label.isDisabled());

    // Back to another set: the writer's 40 again, and in the link.
    await page.selectOption("#set", "words");
    assert.deepEqual(await state(), { value: "40", shown: "40", disabled: false, ariaDisabled: null, describedBy: null,
      options: ["10", "20", "40"], description: null });
    assert.equal(query().get("size"), "40");
    // The maths set has 40 formulas: every size applies.
    await page.selectOption("#set", "maths");
    assert.deepEqual((await state()).options, ["10", "20", "40"]);
    assert(!(await state()).disabled);
    await page.selectOption("#size", "10");
    await page.selectOption("#set", "multiline");
    assert.equal((await state()).value, "8");
    await page.selectOption("#set", "mixed");
    assert.equal((await state()).value, "10");
    assert.equal(query().get("size"), "10");

    // A deep link to the fixed set with a size and a seed: 8 shown, the size
    // dropped from the link, the seed kept, the linked size back on another set.
    await page.goto(url(`recognition/evaluate/?lang=${lang}&set=multiline&size=20&seed=7`));
    assert.equal((await state()).value, "8");
    assert(!query().has("size"));
    assert.equal(query().get("seed"), "7");
    await page.selectOption("#set", "words");
    assert.equal((await state()).value, "20");
  }
  assert.deepEqual(errors, []);
  await context.close();
  console.log("Evaluate fixed-size set: How many shows 8, disabled with its reason, no size in the link, and the choice restored passed in English and French.");
}

(async () => {
  const browser = await chromium.launch();
  try { await check(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
