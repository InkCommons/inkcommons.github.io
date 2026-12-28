// The Formula demo's Edit mode (ADR 0036 of InkCommons Recognition, phase 1)
// without any model (runs in CI), in English and French. A stand-in worker
// reads synthetic « 1 + 2 » with symbol ink (maths result v1): one symbol
// per column of strokes. Checks: the toggle next to the pad, Formula only;
// outside the mode a scratch-out is ink; in it, a scratch-out deletes the
// symbols it covers, as one Undo step (Ctrl+Z, Ctrl+Shift+Z, Undo stroke);
// the ink is read again and the MathField follows the best reading; a
// scratch-out over no symbol, or before the reading, is dropped and is not
// ink; a zigzag with too few reversals is ink, also with the pad's own
// gestures on, which Edit mode suspends. The thresholds themselves
// are checked in Node by formula-gestures.test.cjs. Synthetic ink only.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");

// Columns of the pad (CSS px from its left edge) and the symbol each holds.
const fakeWorker = `
const model = { id: "InkCommons/inkcommons-recognition-preview", revision: "local" };
const COLUMNS = [[0, 100, "1"], [100, 180, "+"], [180, 280, "2"], [280, 1e9, "x"]];
self.onmessage = ({ data }) => {
  if ("local" in data) { self.postMessage({ ready: true }); return; }
  const { revision, outputType, strokes } = data;
  if (outputType !== "formula") { self.postMessage({ revision, error: true }); return; }
  const groups = COLUMNS.map(() => []);
  strokes.forEach((points, stroke) => {
    const xs = points.map(p => p.x), cx = (Math.min(...xs) + Math.max(...xs)) / 2;
    groups[COLUMNS.findIndex(([a, b]) => cx >= a && cx < b)].push({ stroke, start: 0, end: points.length });
  });
  const symbols = groups.flatMap((ink, i) => ink.length ? [{ label: COLUMNS[i][2], score: 0.9, ink, alternatives: [] }] : []);
  const candidates = symbols.length ? [{
    latex: symbols.map(s => s.label).join(" "), score: 0.9, symbols, unassigned: [],
    relations: symbols.slice(1).map((_, i) => ({ parent: i, child: i + 1, relation: "Right" })),
    mathml: '<math xmlns="http://www.w3.org/1998/Math/MathML">' + symbols.map((s, i) => '<mi data-symbol="' + i + '">' + s.label + '</mi>').join("") + '</math>',
  }] : [];
  // Ink in the last column reads slowly, so a gesture can come before its reading.
  setTimeout(() => self.postMessage({ revision, result: { kind: "math", version: 1, vocabulary: "inkcommons-math/1", partial: false, model, candidates }, ms: 1, model,
    decoding: { maxCandidates: 5, latexPrior: false, priorWeight: null } }), groups[3].length ? 1500 : 0);
};`;

// Synthetic « 1 + 2 », in CSS px from the pad's corner: symbol heights 60, 40, 60 (h = 60).
const FORMULA = [
  [[60, 60], [60, 90], [60, 120]],
  [[120, 90], [140, 90], [160, 90]],
  [[140, 70], [140, 90], [140, 110]],
  [[200, 70], [230, 60], [240, 80], [220, 100], [200, 120], [240, 120]],
];
// A horizontal zigzag of `runs` passes `width` px wide from (x, y), dropping `rise` px a pass.
const zigzag = (runs, x, y, width, rise) => {
  const points = [];
  for (let i = 0; i < runs; i++) {
    const [from, to] = i % 2 ? [x + width, x] : [x, x + width];
    for (let k = 0; k <= 8; k++) points.push([from + (to - from) * k / 8, y + rise * (i + k / 8)]);
  }
  return points;
};
// Over the + (box 120–160 × 70–110): four passes, three reversals.
const OVER_PLUS = zigzag(4, 115, 76, 50, 7);

async function draw(page, strokes) {
  const pad = page.locator("#pad");
  await pad.scrollIntoViewIfNeeded();
  const { x, y } = await pad.boundingBox();
  for (const stroke of strokes) {
    const [[startX, startY], ...rest] = stroke;
    await page.mouse.move(x + startX, y + startY);
    await page.mouse.down();
    for (const [dx, dy] of rest) await page.mouse.move(x + dx, y + dy);
    await page.mouse.up();
  }
}

// The pad's strokes, read through Save my ink's InkML (mouse ink is timed).
const strokeCount = page => page.evaluate(async () => {
  if (document.querySelector("#save-ink").disabled) return 0;
  const xml = await new Promise((resolve, reject) => {
    setTimeout(() => reject(new Error("Save my ink gave no file")), 5000);
    const original = URL.createObjectURL;
    URL.createObjectURL = blob => {
      URL.createObjectURL = original;
      blob.text().then(resolve);
      return original.call(URL, blob);
    };
    document.querySelector("#save-ink").click();
  });
  return (xml.match(/<trace[\s>]/g) ?? []).length;
});

async function check(browser, root, lang, labels) {
  const context = await browser.newContext({ locale: lang === "fr" ? "fr-FR" : "en-US", viewport: { width: 1280, height: 1000 } });
  await context.route(/\/recognition\/demo\/worker\.js/, route => route.fulfill({ contentType: "text/javascript", body: fakeWorker }));
  // The pad's own stroke gestures (Gestures dialog) are off, so that
  // outside Edit mode a zigzag is plain ink.
  await context.addInitScript(() => {
    for (const key of ["scratch", "lasso"]) localStorage.setItem("inkcommons-gesture-" + key, "false");
  });
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  const errors = [], external = [];
  page.on("pageerror", error => errors.push(error.message));
  context.on("request", request => {
    if (!/^(http:\/\/127\.0\.0\.1|data:|blob:)/.test(request.url())) external.push(request.url());
  });
  const toggle = page.locator("#edit-mode");
  const status = page.locator("#edit-status");
  const field = page.locator("#formula-field math-field");
  // The best reading on screen, once the pad's current ink is read.
  const readingIs = latex => page.waitForFunction(latex => !document.querySelector("#formula-best").hidden &&
    document.querySelector("#formula-latex").textContent === latex, latex);
  const fieldIs = latex => page.waitForFunction(latex => document.querySelector("#formula-field math-field")?.value === latex, latex);

  // The toggle sits next to the pad, in its heading, for Formula only.
  await page.goto(new URL(`recognition/demo/?local&lang=${lang}`, root).href);
  assert(await toggle.isHidden(), "no Edit mode outside Formula");
  await page.selectOption("#output-type", "formula");
  assert(await toggle.isVisible());
  assert.equal(await toggle.innerText(), labels.mode);
  assert.equal(await toggle.getAttribute("title"), labels.title);
  assert.equal(await toggle.getAttribute("aria-pressed"), "false");
  assert.equal(await toggle.evaluate(button => button.closest("#input .heading") !== null), true);
  assert(await status.isHidden());

  // Outside the mode, every stroke is ink: a scratch-out too.
  await draw(page, FORMULA);
  await readingIs("1 + 2");
  assert.equal(await strokeCount(page), 4);
  await draw(page, [OVER_PLUS]);
  await readingIs("1 + 2");
  assert.equal(await strokeCount(page), 5, "outside Edit mode a scratch-out is ink");
  await page.click("#undo");
  assert.equal(await strokeCount(page), 4);
  await readingIs("1 + 2");

  // Edit mode on: the hint, the pressed toggle, the framed pad.
  await toggle.click();
  assert.equal(await toggle.getAttribute("aria-pressed"), "true");
  assert(await page.locator("#pad.editing").isVisible());
  assert.equal(await status.innerText(), labels.hint);

  // A scratch-out over the + deletes its two strokes and is not ink.
  await draw(page, [OVER_PLUS]);
  assert.equal(await status.getAttribute("data-deleted"), "1");
  assert.equal(await status.innerText(), labels.deleted(1));
  assert.equal(await strokeCount(page), 2);
  // The ink is read again, and the MathField follows the best reading.
  await readingIs("1 2");
  await fieldIs("1 2");
  assert(await page.locator("#formula-edit").isVisible());
  assert.equal(await page.evaluate(() => document.activeElement?.closest("math-field")), null, "the focus stays off the field");

  // One edit is one Undo step: Ctrl+Z restores the ink from before, Ctrl+Shift+Z redoes it.
  await page.keyboard.press("Control+z");
  assert.equal(await strokeCount(page), 4);
  await readingIs("1 + 2");
  await fieldIs("1 + 2");
  await page.keyboard.press("Control+Shift+z");
  assert.equal(await strokeCount(page), 2);
  await readingIs("1 2");
  await fieldIs("1 2");
  // So is Undo stroke.
  await page.click("#undo");
  assert.equal(await strokeCount(page), 4);
  await readingIs("1 + 2");
  await fieldIs("1 + 2");

  // A scratch-out over no symbol deletes nothing and is not ink.
  await draw(page, [zigzag(4, 330, 70, 60, 6)]);
  assert.equal(await status.getAttribute("data-result"), "none");
  assert.equal(await status.innerText(), labels.none);
  assert.equal(await strokeCount(page), 4);
  await readingIs("1 + 2");

  // Two reversals are not a scratch-out: the zigzag is ink, in the mode too.
  // It is over no symbol: over one, it would replace it (formula-edit-replace.cjs).
  await draw(page, [zigzag(3, 300, 85, 30, 6)]);
  await readingIs("1 + 2 x");
  assert.equal(await strokeCount(page), 5, "a zigzag with two reversals is ink");
  await page.click("#undo");
  await readingIs("1 + 2");

  // One scratch-out over the 1 and the +: two symbols, one Undo step.
  await draw(page, [zigzag(4, 50, 76, 120, 7)]);
  assert.equal(await status.getAttribute("data-deleted"), "2");
  assert.equal(await status.innerText(), labels.deleted(2));
  await readingIs("2");
  await fieldIs("2");
  assert.equal(await strokeCount(page), 1);
  await page.keyboard.press("Control+z");
  await readingIs("1 + 2");
  assert.equal(await strokeCount(page), 4);

  // Gestures resolve against the reading of this exact ink: a scratch-out
  // written before the new stroke is read (the stand-in takes 1.5 s for
  // it) deletes nothing and is not ink. The stroke is slanted: a bar there
  // would open an insertion point (formula-edit-insert.cjs).
  await draw(page, [[[280, 60], [320, 120]], OVER_PLUS]);
  assert.equal(await status.getAttribute("data-result"), "wait");
  assert.equal(await status.innerText(), labels.wait);
  await readingIs("1 + 2 x");
  assert.equal(await strokeCount(page), 5);
  await page.click("#undo");
  await readingIs("1 + 2");

  // Off: strokes are ink again, and the field stops following.
  await toggle.click();
  assert.equal(await toggle.getAttribute("aria-pressed"), "false");
  assert(await status.isHidden());
  assert.equal(await page.locator("#pad.editing").count(), 0);
  await draw(page, [[[300, 60], [300, 120]]]);
  await readingIs("1 + 2 x");
  assert.equal(await field.evaluate(element => element.value), "1 + 2");
  await draw(page, [OVER_PLUS]);
  await readingIs("1 + 2 x");
  assert.equal(await strokeCount(page), 6);

  // Another type turns the mode off and hides the toggle.
  await toggle.click();
  await page.selectOption("#output-type", "auto");
  assert(await toggle.isHidden());
  await page.selectOption("#output-type", "formula");
  assert.equal(await toggle.getAttribute("aria-pressed"), "false");

  assert.deepEqual(external, [], "nothing requested outside this site");
  assert.deepEqual(errors, []);
  await context.close();
  await padGestures(browser, root, lang);
}

// With the pad's own gestures on (the default), Edit mode suspends them: a
// flat zigzag with two reversals, which the pad's scratch-out takes outside
// the mode, is ink in it. Turning the mode off brings them back, and the
// stored choice never changes.
async function padGestures(browser, root, lang) {
  const context = await browser.newContext({ locale: lang === "fr" ? "fr-FR" : "en-US", viewport: { width: 1280, height: 1000 } });
  await context.route(/\/recognition\/demo\/worker\.js/, route => route.fulfill({ contentType: "text/javascript", body: fakeWorker }));
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const readingIs = latex => page.waitForFunction(latex => !document.querySelector("#formula-best").hidden &&
    document.querySelector("#formula-latex").textContent === latex, latex);
  const stored = () => page.evaluate(() => ["scratch", "lasso"].map(key => localStorage.getItem("inkcommons-gesture-" + key)));
  await page.goto(new URL(`recognition/demo/?local&lang=${lang}&type=formula`, root).href);
  assert.deepEqual(await stored(), [null, null], "the default: no stored choice");
  assert(await page.locator("#gesture-scratch").isChecked(), "the pad's scratch-out is on by default");
  // Three passes, flat, crossing the 2's stroke. It is wide: over 60 % of
  // the 2's box, it would replace the 2 in Edit mode (formula-edit-replace.cjs).
  const flat = zigzag(3, 205, 89, 90, 2);
  await draw(page, FORMULA);
  await readingIs("1 + 2");
  await draw(page, [flat]);
  await readingIs("1 +");
  assert.equal(await strokeCount(page), 3, "outside Edit mode the pad's scratch-out erases the 2");
  await page.click("#undo");
  await readingIs("1 + 2");

  await page.click("#edit-mode");
  await draw(page, [flat]);
  await readingIs("1 + 2");
  assert.equal(await strokeCount(page), 5, "in Edit mode a zigzag that misses the ADR rules erases nothing");
  assert.equal(await page.locator("#edit-status").getAttribute("data-result"), "hint");
  await page.click("#undo");
  await readingIs("1 + 2");
  assert(await page.locator("#gesture-scratch").isChecked());
  assert.deepEqual(await stored(), [null, null], "Edit mode leaves the stored choice alone");

  await page.click("#edit-mode");
  await draw(page, [flat]);
  await readingIs("1 +");
  assert.equal(await strokeCount(page), 3, "off again, the pad's scratch-out is back");
  assert.deepEqual(errors, []);
  await context.close();
}

(async () => {
  const root = process.argv[2] || "http://127.0.0.1:8000/";
  const browser = await chromium.launch();
  try {
    await check(browser, root, "en", {
      mode: "Edit mode",
      title: "Turn strokes into editing gestures: scratch out symbols to delete them, draw a caret or a bar between them to insert, write over a symbol to replace it",
      hint: "Edit mode: scratch out symbols to delete them, draw a caret or a vertical bar between symbols to insert there, or write over a symbol to replace it. Undo restores the ink. Other strokes are ink.",
      deleted: n => n === 1 ? "1 symbol deleted. Undo restores it." : `${n} symbols deleted. Undo restores them.`,
      none: "The scratch-out touches no symbol: nothing was deleted.",
      wait: "Wait for the reading, then scratch out again.",
    });
    await check(browser, root, "fr", {
      mode: "Mode édition",
      title: "Les traits deviennent des gestes d’édition\u202f: raturez des symboles pour les supprimer, tracez un chevron ou une barre entre eux pour insérer, écrivez sur un symbole pour le remplacer",
      hint: "Mode édition\u202f: raturez des symboles pour les supprimer, tracez un chevron ou une barre verticale entre deux symboles pour insérer à cet endroit, ou écrivez sur un symbole pour le remplacer. Annuler rétablit l’encre. Les autres traits restent de l’encre.",
      deleted: n => n === 1 ? "1 symbole supprimé. Annuler le rétablit." : `${n} symboles supprimés. Annuler les rétablit.`,
      none: "La rature ne touche aucun symbole\u202f: rien n’a été supprimé.",
      wait: "Attendez la lecture, puis raturez à nouveau.",
    });
    console.log("Formula Edit mode: toggle, scratch-out delete with one Undo step, reading again and the MathField following, ignored scratch-outs, in English and French.");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
