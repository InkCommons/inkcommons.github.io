// Icons and result marks on the pad pages, in English and French, with a
// stand-in for the demo worker (offline, as in CI):
// - Evaluate marks each reading, in "Your run" and on each row of the
//   results table: a check when it is exact, a cross otherwise, named
//   "read correctly" / "reading error" (« lu correctement » / « erreur de
//   lecture »), for text prompts, formulas (exact LaTeX tokens) and texts
//   on several lines (exact with their breaks);
// - every pad button has a line icon (inline SVG, icons.js) and keeps a
//   non-empty accessible name, also at 360 px where some show their icon
//   only; full screen and Hide your run swap their icon with their state;
// - nothing is requested outside the site. Synthetic ink only.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");

const INVALID = "\\sqrt { x ) = 0 }";
// Text readings: one stroke reads what the test announced on the
// "pad-icons" channel (the prompt), two strokes read "zz". Formulas: one
// stroke at x = 20 + 10·i reads maths prompt i, two strokes an invalid formula.
const fakeWorker = latex => `
const latex = ${JSON.stringify(latex)};
const model = { id: "InkCommons/inkcommons-recognition-preview", revision: "local" };
let next = "";
new BroadcastChannel("pad-icons").onmessage = event => { next = event.data; };
self.onmessage = ({ data }) => {
  if ("local" in data) { self.postMessage({ ready: true }); return; }
  const { revision, strokes, outputType, multiline } = data;
  if (outputType === "formula") {
    const i = Math.round((strokes[0][0].x - 20) / 10);
    const candidates = [{ latex: strokes.length === 1 ? latex[i] : ${JSON.stringify(INVALID)}, mathml: null, score: 0.9 }];
    self.postMessage({ revision, result: { kind: "math", version: 1, candidates }, ms: 1, model, decoding: {} });
    return;
  }
  const text = strokes.length === 1 ? next : "zz";
  if (multiline) {
    const lines = text.split("\\n").map(line => ({ candidates: [{ text: line, score: 1 }] }));
    self.postMessage({ revision, result: { candidates: [{ text, score: 1 }], multiline: true }, lines, text, model, decoding: {} });
    return;
  }
  self.postMessage({ revision, outputType, result: { candidates: [{ text, score: 1 }] }, model, decoding: {} });
};`;

const words = {
  en: { ok: "read correctly", error: "reading error" },
  fr: { ok: "lu correctement", error: "erreur de lecture" },
};

async function write(page, x, strokes = 1) {
  let box;
  for (let last = null; ; last = box.y) {
    box = await page.locator("#pad").boundingBox();
    if (box.y === last && box.y >= 0) break;
    if (box.y === last) await page.locator("#pad").scrollIntoViewIfNeeded();
    await page.waitForTimeout(150);
  }
  for (let s = 0; s < strokes; s++) {
    await page.mouse.move(box.x + x + 30 * s, box.y + 40);
    await page.mouse.down();
    await page.mouse.move(box.x + x + 30 * s + 8, box.y + 100, { steps: 4 });
    await page.mouse.up();
  }
}

// Tell the stand-in what one stroke reads next.
async function announce(page, text) {
  await page.evaluate(text => new BroadcastChannel("pad-icons").postMessage(text), text);
  await page.waitForTimeout(100);
}

// Each button: an SVG icon, hidden from assistive technology, and an
// accessible name that resolves to that same button.
async function buttons(page, ids, where) {
  for (const id of ids) {
    const button = page.locator("#" + id);
    const info = await button.evaluate(el => ({
      svg: el.querySelectorAll("svg").length,
      hidden: [...el.querySelectorAll("svg")].every(svg => svg.closest("[aria-hidden=true]")),
      name: (el.getAttribute("aria-label") || el.textContent).trim(),
    }));
    assert(info.svg >= 1, `${where}: #${id} has an icon`);
    assert(info.hidden, `${where}: #${id}'s icon is hidden from screen readers`);
    assert(info.name, `${where}: #${id} has an accessible name`);
    const named = page.getByRole("button", { name: info.name, exact: true });
    assert(await named.evaluateAll((els, id) => els.some(el => el.id === id), id), `${where}: #${id} is named “${info.name}”`);
  }
}

// The marks inside `scope`: their kind and accessible name, in order.
const marks = (page, scope) => page.locator(scope + " .result-mark").evaluateAll(list => list.map(mark => ({
  kind: mark.classList.contains("is-ok") ? "ok" : "error", role: mark.getAttribute("role"),
  name: mark.getAttribute("aria-label"), svg: !!mark.querySelector("svg[aria-hidden=true]"),
})));

async function assertMark(page, scope, kind, lang, where) {
  const name = words[lang][kind];
  assert.deepEqual(await marks(page, scope), [{ kind, role: "img", name, svg: true }], where);
  assert.equal(await page.locator(scope).getByRole("img", { name, exact: true }).count(), 1, where);
}

async function startEvaluate(page, root, query) {
  await page.goto(new URL("recognition/evaluate/?" + query, root).href);
  await page.locator("#start:enabled").or(page.locator("#input-confirm")).first().waitFor();
  if (await page.locator("#input-confirm").count()) await page.check("#input-confirm");
  await page.click("#start");
}

async function evaluate(context, root, lang, latex) {
  const fr = lang === "fr";
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));

  // Text prompts: one exact, one wrong, then the results.
  await startEvaluate(page, root, `lang=${lang}&set=numbers&size=10&seed=3`);
  await buttons(page, ["undo", "redo-ink", "clear", "pen", "eraser", "eraser-options", "skip", "read", "redo", "finish", "fullscreen", "guide-smaller", "guide-larger"], `evaluate ${lang}`);
  assert.equal(await page.locator("#redo .label").innerText(), fr ? "Refaire la consigne précédente" : "Redo the previous prompt");
  assert.equal(await page.locator("#redo").evaluate(el => el.textContent.includes("←")), false, "no text arrow on Redo");
  assert.equal(await page.locator("#undo").innerText(), fr ? "Annuler le trait" : "Undo stroke");
  // The guide size: an icon before its label and before its preset menu;
  // the Paper control (paper.js): one before its label, one before the
  // margin menu, shown with it.
  assert.equal(await page.locator(".guide-size .guide-icon svg").count(), 2);
  assert.equal(await page.$eval(".paper-label", el => el.previousElementSibling.matches(".guide-icon[aria-hidden=true]")), true);
  assert.equal(await page.$eval("#guide-margin", el => el.previousElementSibling.matches(".guide-icon[aria-hidden=true]")), true);
  await page.selectOption("#guide-paper", "seyes");
  assert(await page.isVisible(".paper-control .guide-icon:has(+ #guide-margin)"), "the margin icon shows with the margin menu");
  await page.selectOption("#guide-paper", "lines");
  assert(await page.isHidden(".paper-control .guide-icon:has(+ #guide-margin)"), "and hides with it");
  // The reworded hint: the overall score at the end or when you stop.
  assert.equal(await page.innerText("#run-panel p:not([id])"), fr ?
    "Le modèle lit chaque consigne au fil de l’eau ; le score global s’affiche à la fin ou quand vous arrêtez." :
    "The model reads each prompt as you go; the overall score shows at the end or when you stop.");

  // Full screen: another icon and label, and the Your run toggle.
  await page.click("#fullscreen");
  await page.waitForFunction(() => document.querySelector("#session").classList.contains("is-fullscreen"));
  assert.equal(await page.getAttribute("#fullscreen svg", "data-icon"), "fullscreen-exit");
  assert.equal(await page.innerText("#fullscreen"), fr ? "Quitter le plein écran" : "Leave full screen");
  await buttons(page, ["fullscreen", "run-toggle"], `evaluate ${lang} full screen`);
  assert.equal(await page.getAttribute("#run-toggle svg", "data-icon"), "run-hide");
  await page.click("#run-toggle");
  assert.equal(await page.getAttribute("#run-toggle svg", "data-icon"), "run-show");
  assert.equal(await page.innerText("#run-toggle"), fr ? "Afficher votre série" : "Show your run");
  await page.click("#run-toggle");
  await page.click("#fullscreen");
  await page.waitForFunction(() => !document.querySelector("#session").classList.contains("is-fullscreen"));
  assert.equal(await page.getAttribute("#fullscreen svg", "data-icon"), "fullscreen-enter");

  const first = await page.innerText("#word");
  await announce(page, first);
  await write(page, 20);
  await page.click("#read");
  await page.locator("#last .result-mark").waitFor();
  await assertMark(page, "#last", "ok", lang, `${lang}: Your run, exact`);
  const sentence = fr ? `« ${first} » a été lu « ${first} ».` : `“${first}” was read as “${first}”.`;
  if (!fr) assert.equal(await page.innerText("#last"), sentence, "the mark adds no text");
  await write(page, 20, 2);
  await page.click("#read");
  await page.locator("#last .result-mark.is-error").waitFor();
  await assertMark(page, "#last", "error", lang, `${lang}: Your run, wrong`);
  await page.click("#finish");
  await page.locator("#results-title").waitFor();
  assert.deepEqual((await marks(page, "#table tbody")).map(m => [m.kind, m.name]), [["ok", words[lang].ok], ["error", words[lang].error]]);
  assert.equal(await page.locator("#table tbody").getByRole("img", { name: words[lang].ok, exact: true }).count(), 1);
  assert.equal(await page.locator("#table tbody tr.differs .result-mark.is-error").count(), 1);

  // Formulas: exact means the same LaTeX tokens.
  await startEvaluate(page, root, `lang=${lang}&set=maths&size=10&seed=11`);
  await write(page, 20);
  await page.click("#read");
  await page.locator("#last .result-mark").waitFor();
  await assertMark(page, "#last", "ok", lang, `${lang}: maths, exact`);
  await write(page, 30, 2);
  await page.click("#read");
  await page.locator("#last .result-mark.is-error").waitFor();
  await assertMark(page, "#last", "error", lang, `${lang}: maths, wrong`);
  await page.click("#finish");
  await page.locator("#results-title").waitFor();
  assert.deepEqual((await marks(page, "#table tbody")).map(m => m.kind), ["ok", "error"]);

  // Several lines: exact with the same lines and breaks.
  await startEvaluate(page, root, `lang=${lang}&set=multiline`);
  const text = await page.$$eval("#lines-prompt .prompt-line", rows => rows.map(row => row.textContent).join("\n"));
  await announce(page, text);
  await write(page, 20);
  await page.click("#read");
  await page.locator("#last .result-mark").waitFor();
  await assertMark(page, "#last", "ok", lang, `${lang}: lines, exact`);
  await write(page, 20, 2);
  await page.click("#read");
  await page.locator("#last .result-mark.is-error").waitFor();
  await assertMark(page, "#last", "error", lang, `${lang}: lines, wrong`);
  await page.click("#finish");
  await page.locator("#results-title").waitFor();
  assert.deepEqual((await marks(page, "#lines-table tbody")).map(m => [m.kind, m.name]), [["ok", words[lang].ok], ["error", words[lang].error]]);

  assert.deepEqual(errors, []);
  await page.close();
}

async function capture(context, root, lang) {
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  await page.goto(new URL("recognition/capture/?set=2", root).href);
  await page.locator(`.lang-switch input[value=${lang}]`).check();
  await page.check("#input-confirm");
  await page.click("#start");
  await buttons(page, ["undo", "redo-ink", "clear", "pen", "eraser", "eraser-options", "skip", "confirm", "guide-smaller", "guide-larger"], `capture ${lang}`);
  // The two folds keep their labels, closed, each with an icon.
  for (const id of ["formula-code", "formula-model"]) {
    await page.locator("#" + id).waitFor();
    assert.equal(await page.locator(`#${id} summary svg[aria-hidden=true], #${id} summary [aria-hidden=true] svg`).count(), 1, id);
    assert.equal(await page.locator("#" + id).evaluate(d => d.open), false, id);
  }
  assert.equal(await page.innerText("#formula-code summary"), lang === "fr" ? "Voir le code LaTeX" : "Show LaTeX code");
  await page.close();
}

async function demo(context, root, lang) {
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  await page.goto(new URL(`recognition/demo/?local&lang=${lang}&type=formula`, root).href);
  await page.locator(`.lang-switch input[value=${lang}]`).check();
  await buttons(page, ["undo", "redo-ink", "clear", "pen", "eraser", "eraser-options", "recognise", "fullscreen"], `demo ${lang}`);
  assert.equal(await page.innerText("#recognise"), lang === "fr" ? "Reconnaître" : "Recognise");
  await page.close();
}

// At 360 px Undo, Clear and the settings buttons may show their icon only:
// the name stays, with a tooltip, and nothing scrolls sideways.
async function narrow(context, root) {
  const page = await context.newPage();
  await page.setViewportSize({ width: 360, height: 740 });
  await startEvaluate(page, root, "lang=fr&set=numbers&size=10&seed=3");
  await buttons(page, ["undo", "redo-ink", "clear", "pen", "eraser", "eraser-options", "skip", "read", "fullscreen"], "evaluate at 360 px");
  for (const id of ["undo", "redo-ink", "clear", "fullscreen"]) assert(await page.getAttribute("#" + id, "title"), `#${id} has a tooltip`);
  assert(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 0, "no horizontal scroll at 360 px");
  await page.close();
}

(async () => {
  const root = process.argv[2] || "http://127.0.0.1:8000/";
  const browser = await chromium.launch();
  try {
    const origin = new URL(root).origin;
    for (const lang of ["en", "fr"]) {
      const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: lang === "fr" ? "fr-FR" : "en-US" });
      const requests = [];
      context.on("request", request => requests.push(request.url()));
      const draw = await context.newPage();
      await draw.goto(new URL("recognition/capture/", root).href);
      const run = await draw.evaluate(async () => (await import("/recognition/evaluate/maths.mjs")).drawMaths({ count: 10, seed: 11 }));
      await draw.close();
      await context.route(/\/recognition\/demo\/worker\.js/, route => route.fulfill({ contentType: "text/javascript",
        body: fakeWorker(run.map(p => p.text)) }));
      await evaluate(context, root, lang, run);
      await capture(context, root, lang);
      await demo(context, root, lang);
      if (lang === "fr") await narrow(context, root);
      assert.deepEqual(requests.filter(url => !url.startsWith(origin) && !/^(data|blob):/.test(url)), [], `${lang}: no request leaves the site`);
      await context.close();
    }
    console.log("Pad icons: every pad button has a line icon and a name; readings are marked exact or wrong, EN and FR, no external request.");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
