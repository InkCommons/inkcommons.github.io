// The Formula demo's MathField round trip without any model (runs in CI),
// with a stand-in worker that always reads "x ^ { 2 } + 1": a reading goes
// into the MathLive field (vendored, from this site), the edited formula is
// rewritten in cursive on the pad in place of the ink or beside it, the
// panel says whether the new ink reads back as the field's formula, errors
// are explained, and ?latex= from the Formulas page writes a formula on
// the pad, the same ink every time. In English and French. The real round
// trip through the maths model is formula-roundtrip.cjs.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");

const READ = "x ^ { 2 } + 1";
const fakeWorker = `
const model = { id: "InkCommons/inkcommons-recognition-preview", revision: "local" };
self.onmessage = ({ data }) => {
  if ("local" in data) { self.postMessage({ ready: true }); return; }
  const { revision, outputType } = data;
  if (outputType !== "formula") { self.postMessage({ revision, error: true }); return; }
  const candidates = [${JSON.stringify(READ)}, "x ^ { 2 } + 7", "x 2 + 1"].map((latex, n) => ({
    latex, mathml: '<math xmlns="http://www.w3.org/1998/Math/MathML"><mi>x</mi></math>', score: 0.9 - n / 5,
  }));
  self.postMessage({ revision, result: { kind: "math", version: 1, candidates }, ms: 1, model,
    decoding: { maxCandidates: 5, latexPrior: false, priorWeight: null } });
};`;

// The pad's strokes after a rewrite, as the panel counts them.
const count = page => page.locator("#formula-edit").getAttribute("data-strokes").then(Number);
// The pad's ink, read through Save my ink's InkML (timed ink only).
const strokes = page => page.evaluate(async () => {
  const traces = await new Promise((resolve, reject) => {
    setTimeout(() => reject(new Error("Save my ink gave no file")), 5000);
    const original = URL.createObjectURL;
    URL.createObjectURL = blob => {
      URL.createObjectURL = original;
      blob.text().then(resolve);
      return original.call(URL, blob);
    };
    document.querySelector("#save-ink").click();
  });
  return traces.match(/<trace[\s>][^<]*<\/trace>/g);
});

async function check(browser, root, lang, labels) {
  const context = await browser.newContext({ locale: lang === "fr" ? "fr-FR" : "en-US", viewport: { width: 1280, height: 1000 } });
  await context.route(/\/recognition\/demo\/worker\.js/, route => route.fulfill({ contentType: "text/javascript", body: fakeWorker }));
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  const errors = [];
  const external = [];
  page.on("pageerror", error => errors.push(error.message));
  context.on("request", request => {
    if (!/^(http:\/\/127\.0\.0\.1|data:|blob:)/.test(request.url())) external.push(request.url());
  });
  const panel = page.locator("#formula-edit");
  const field = page.locator("#formula-field math-field");
  const type = async latex => field.evaluate((element, value) => {
    element.value = value;
    element.dispatchEvent(new Event("input", { bubbles: true }));
  }, latex);

  await page.goto(new URL(`recognition/demo/?local&lang=${lang}&type=formula`, root).href);
  assert(await panel.isHidden(), "no panel before a reading");
  // MathLive loads only on demand.
  assert.equal(await page.evaluate(() => !!customElements.get("math-field")), false);
  await page.click("#sample");
  const edit = page.locator("#candidates .formula-use");
  await edit.first().waitFor();
  assert.equal(await edit.count(), 3, "every reading can be edited");
  assert(await page.isDisabled("#save-ink"), "the untimed sample cannot be exported");
  assert.equal(await edit.first().innerText(), labels.edit);
  assert.equal(await edit.first().getAttribute("aria-label"), labels.editLabel);
  await edit.first().click();
  await field.waitFor();
  assert.equal(await field.evaluate(element => element.value), READ);
  assert.equal(await page.locator("#formula-edit h3").innerText(), labels.title);
  assert.equal(await page.locator("#rewrite").innerText(), labels.rewrite);
  // Another reading goes into the same field.
  await edit.nth(1).click();
  assert.equal(await field.evaluate(element => element.value), "x ^ { 2 } + 7");

  // Replace: the pad holds the cursive formula alone, which reads back.
  const sample = 6; // The example's strokes.
  await type("x^2+1");
  await page.click("#rewrite");
  await page.waitForFunction(() => document.querySelector("#formula-edit").dataset.readBack !== undefined);
  assert.equal(await panel.getAttribute("data-rewritten"), READ);
  assert.equal(await page.innerText("#formula-roundtrip"), labels.same);
  const rewritten = await strokes(page);
  assert.equal(rewritten.length, await count(page));
  assert(rewritten.length >= 4, `${rewritten.length} strokes`);
  assert(await page.isEnabled("#undo"), "the rewritten ink is pad ink");

  // Compare timed, generated ink before and after the full return trip.
  const replay = page.locator("#formula-replay");
  assert.equal(await replay.innerText(), lang === "fr" ? "Rejouer en cursive ↗" : "Replay in cursive ↗");
  const [writer] = await Promise.all([page.waitForEvent("popup"), replay.click()]);
  await writer.waitForFunction(() => document.querySelector("#open-demo")?.hash.startsWith("#latex="));
  assert.equal(new URL(writer.url()).pathname, new URL("cursive/formulas/", root).pathname);
  assert.equal(new URLSearchParams(new URL(writer.url()).hash.slice(1)).get("latex").replace(/[ {}]/g, ""), "x^2+1");
  assert(!new URL(writer.url()).searchParams.has("latex"));
  const back = new URL(await writer.locator("#open-demo").evaluate(a => a.href));
  assert(!back.searchParams.has("latex"));
  assert.equal(new URLSearchParams(back.hash.slice(1)).get("latex").replace(/[ {}]/g, ""), "x^2+1");
  await writer.click("#open-demo");
  await writer.waitForFunction(() => document.querySelector("#formula-edit")?.dataset.rewritten);
  assert.equal(new URL(writer.url()).pathname, back.pathname);
  assert(!new URL(writer.url()).searchParams.has("latex"));
  assert.equal(await writer.locator("#formula-edit").getAttribute("data-rewritten"), READ);
  assert((await strokes(writer)).length >= 4);
  await writer.close();
  assert.deepEqual(await strokes(page), rewritten);

  // A formula the stand-in reads otherwise: the panel says what it read.
  await type("x^2+2");
  await page.click("#rewrite");
  await page.waitForFunction(r => document.querySelector("#formula-edit").dataset.readBack === r &&
    document.querySelector("#formula-edit").dataset.rewritten === "x ^ { 2 } + 2", READ);
  assert.equal(await page.innerText("#formula-roundtrip"), labels.different);

  // Beside: the writer's ink stays, the formula follows it.
  await page.click("#clear");
  await page.click("#sample");
  await page.check('input[name="rewrite-mode"][value="beside"]');
  await type("\\frac{a}{b}");
  await page.click("#rewrite");
  await page.waitForFunction(() => document.querySelector("#formula-edit").dataset.rewritten === "\\frac { a } { b }");
  const beside = await count(page);
  assert(beside >= sample + 3, `${beside} strokes beside ${sample}`);
  await page.check('input[name="rewrite-mode"][value="replace"]');

  // What the pen can't write is named, and the ink stays.
  await type("x+\\aleph");
  await page.click("#rewrite");
  assert.equal(await page.innerText("#formula-roundtrip"), labels.other("\\aleph"));
  assert.equal(await count(page), beside);
  await type("a\\not\\equiv b");
  await page.click("#rewrite");
  assert.equal(await page.innerText("#formula-roundtrip"), labels.sets("\\not"));
  // While typing, an empty slot of the editor is an empty box: the rest of
  // the formula is written.
  await type("f\\left(x\\right)=\\frac{\\placeholder{}}{\\sin\\left(x\\right)-1}");
  await page.click("#rewrite");
  await page.waitForFunction(() => document.querySelector("#formula-edit").dataset.rewritten ===
    "f ( x ) = \\frac { } { \\sin ( x ) - 1 }");
  assert((await count(page)) >= 8, "the formula is written around its empty numerator");

  // ?latex= from the Formulas page: the formula is written on the pad and
  // loaded in the field, the same ink every time.
  const linked = async () => {
    await page.goto(new URL(`recognition/demo/?local&lang=${lang}&type=formula&latex=${encodeURIComponent("\\frac{a}{b}")}&hand=connected&seed=7`, root).href);
    await page.waitForFunction(() => document.querySelector("#formula-edit").dataset.rewritten);
    return strokes(page);
  };
  const once = await linked();
  assert.equal(await field.evaluate(element => element.value), "\\frac{a}{b}");
  assert.deepEqual(await linked(), once);
  // Generated ink is ruled to the pad's paper (paper.js, alignment()): the
  // main row's baseline on a main line, lowercase the paper's height. On
  // Seyès, a main line every square, lowercase one interline (a quarter).
  const lim = "\\lim_{x\\to0}f\\left(x\\right)";
  for (const [paper, latex] of [["seyes", lim], ["seyes", "\\frac{1}{T}\\int_{0}^{T}\\sin\\omega t\\,\\mathrm{d}t"], ["grid", lim], ["lines", lim], ["fr-seyes-3", lim], ["de-lineatur-1", lim]]) {
    await page.goto(new URL(`recognition/demo/?local&lang=${lang}&type=formula&latex=${encodeURIComponent(latex)}&hand=ecole&seed=42&paper=${paper}`, root).href);
    await page.waitForFunction(() => document.querySelector("#formula-edit").dataset.rewritten);
    const placed = await page.locator("#formula-edit").evaluate(panel => ({ ...panel.dataset }));
    const lines = (placed.inkBaseline - placed.paperHome) / placed.paperPitch;
    assert(Math.abs(lines - Math.round(lines)) < 0.02, `${paper}: baseline ${placed.inkBaseline} on a line (${JSON.stringify(placed)})`);
    if (paper === "seyes") assert(Math.abs(placed.inkXHeight * 4 - placed.paperPitch) < 0.05, `Seyès lowercase one interline: ${JSON.stringify(placed)}`);
    assert(+placed.inkXHeight <= +placed.paperXHeight + 0.01, `${paper}: never larger than the paper's lowercase`);
  }
  assert.deepEqual(external, [], "nothing requested outside this site");
  assert.deepEqual(errors, []);
  await context.close();
}

(async () => {
  const root = process.argv[2] || "http://127.0.0.1:8000/";
  const browser = await chromium.launch();
  try {
    await check(browser, root, "en", {
      edit: "Edit", editLabel: `Edit this reading: ${READ}`, title: "Edit the formula", rewrite: "Rewrite in cursive",
      same: "Read back as the same formula.", different: `Read back differently: ${READ}`,
      other: token => `${token} isn’t supported by the formula generator yet: see the symbol coverage.`,
      sets: token => `${token} (sets) isn’t supported by the formula generator yet. It is planned: see the symbol coverage.`,
    });
    await check(browser, root, "fr", {
      edit: "Modifier", editLabel: `Modifier cette lecture : ${READ}`, title: "Modifier la formule", rewrite: "Réécrire en cursive",
      same: "Relue comme la même formule.", different: `Relue autrement : ${READ}`,
      other: token => `${token} n’est pas encore pris en charge par le générateur de formules\u202f: voir la couverture des symboles.`,
      sets: token => `${token} (ensembles) n’est pas encore pris en charge par le générateur de formules. C’est prévu\u202f: voir la couverture des symboles.`,
    });
    console.log("Formula MathField: readings to the field, rewrite in cursive replacing or beside the ink, read-back status, errors, ?latex= deep link, in English and French.");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
