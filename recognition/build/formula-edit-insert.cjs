// Insertion in the Formula demo's Edit mode (ADR 0036 of InkCommons
// Recognition, phase 2) without any model (runs in CI), in English and
// French. A stand-in worker reads synthetic « 1 + 2 » with symbol ink (maths
// result v1): strokes whose boxes overlap across are one symbol, read by
// shape. Checks: outside the mode a bar is ink; in it, a bar or a caret in
// a gap opens an insertion point with a marker; the strokes written next go
// in while the symbols to the right move over, a bar over the neighbours is
// ink; a pause, Esc, the toggle or another gesture ends the insertion; one
// Undo step removes it all; the ink is read again and the MathField follows.
// A caret before the reading, or a bar through a symbol, opens nothing. The
// thresholds themselves are checked in Node by formula-gestures.test.cjs.
// Synthetic ink only.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");

const fakeWorker = `
const model = { id: "InkCommons/inkcommons-recognition-preview", revision: "local" };
const boxOf = points => {
  const xs = points.map(p => p.x), ys = points.map(p => p.y);
  return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
};
// One stroke: tall is 1, flat is -, anything else 2. Two strokes are +.
const label = group => {
  if (group.length === 2) return "+";
  if (group.length > 2) return "#";
  const { box } = group[0], w = box.right - box.left, h = box.bottom - box.top;
  return h > 2 * w ? "1" : w > 2 * h ? "-" : "2";
};
self.onmessage = ({ data }) => {
  if ("local" in data) { self.postMessage({ ready: true }); return; }
  const { revision, outputType, strokes } = data;
  if (outputType !== "formula") { self.postMessage({ revision, error: true }); return; }
  const items = strokes.map((points, stroke) => ({ stroke, end: points.length, box: boxOf(points) }))
    .sort((a, b) => a.box.left - b.box.left);
  const groups = [];
  for (const item of items) {
    const last = groups.at(-1);
    if (last && item.box.left <= Math.max(...last.map(i => i.box.right)) + 2) last.push(item);
    else groups.push([item]);
  }
  const symbols = groups.map(group => ({ label: label(group), score: 0.9, alternatives: [],
    ink: group.map(({ stroke, end }) => ({ stroke, start: 0, end })).sort((a, b) => a.stroke - b.stroke) }));
  const candidates = symbols.length ? [{
    latex: symbols.map(s => s.label).join(" "), score: 0.9, symbols, unassigned: [],
    relations: symbols.slice(1).map((_, i) => ({ parent: i, child: i + 1, relation: "Right" })),
    mathml: '<math xmlns="http://www.w3.org/1998/Math/MathML">' + symbols.map((s, i) => '<mi data-symbol="' + i + '">' + s.label + '</mi>').join("") + '</math>',
  }] : [];
  // Ink far right reads slowly, so a gesture can come before its reading.
  const slow = items.some(({ box }) => box.left > 500);
  setTimeout(() => self.postMessage({ revision, result: { kind: "math", version: 1, vocabulary: "inkcommons-math/1", partial: false, model, candidates }, ms: 1, model,
    decoding: { maxCandidates: 5, latexPrior: false, priorWeight: null } }), slow ? 1500 : 0);
};`;

// Synthetic « 1 + 2 », in CSS px from the pad's corner: symbol heights 60, 40, 60 (h = 60).
// Boxes: the 1 at x 60, the + at 120–160, the 2 at 200–240.
const FORMULA = [
  [[60, 60], [60, 90], [60, 120]],
  [[120, 90], [140, 90], [160, 90]],
  [[140, 70], [140, 90], [140, 110]],
  [[200, 70], [230, 60], [240, 80], [220, 100], [200, 120], [240, 120]],
];
// A vertical bar at x, 70 px tall (over 0.6 h).
const bar = x => [[x, 55], [x, 90], [x, 125]];
// A caret with its apex at (x, 100): arms of 28 px, turning by 129°.
const caret = x => [[x - 12, 125], [x - 6, 112], [x, 100], [x + 6, 112], [x + 12, 125]];
// A 2 written from x 85 to 125: in the gap at 90, the + and the 2 move by 35.
const NEW_TWO = [[85, 70], [110, 60], [118, 80], [95, 100], [85, 120], [125, 120]];
const zigzag = (runs, x, y, width, rise) => {
  const points = [];
  for (let i = 0; i < runs; i++) {
    const [from, to] = i % 2 ? [x + width, x] : [x, x + width];
    for (let k = 0; k <= 8; k++) points.push([from + (to - from) * k / 8, y + rise * (i + k / 8)]);
  }
  return points;
};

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

// The pad's strokes as [x, y] lists, read through Save my ink's InkML.
const traces = page => page.evaluate(async () => {
  if (document.querySelector("#save-ink").disabled) return [];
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
  return Array.from(xml.matchAll(/<trace[^>]*>([^<]*)<\/trace>/g), ([, data]) => data.split(", ").map(point => point.split(" ").slice(0, 2).map(Number)));
});
const lefts = async page => (await traces(page)).map(points => Math.round(Math.min(...points.map(([x]) => x))));
const near = (actual, expected, what) => assert(Math.abs(actual - expected) <= 2, `${what}: ${actual}, expected ${expected}`);

async function check(browser, root, lang, labels) {
  const context = await browser.newContext({ locale: lang === "fr" ? "fr-FR" : "en-US", viewport: { width: 1280, height: 1000 } });
  await context.route(/\/recognition\/demo\/worker\.js/, route => route.fulfill({ contentType: "text/javascript", body: fakeWorker }));
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  const errors = [], external = [];
  page.on("pageerror", error => errors.push(error.message));
  context.on("request", request => {
    if (!/^(http:\/\/127\.0\.0\.1|data:|blob:)/.test(request.url())) external.push(request.url());
  });
  const toggle = page.locator("#edit-mode");
  const status = page.locator("#edit-status");
  const marker = page.locator("#insert-marker");
  const readingIs = latex => page.waitForFunction(latex => !document.querySelector("#formula-best").hidden &&
    document.querySelector("#formula-latex").textContent === latex, latex);
  const fieldIs = latex => page.waitForFunction(latex => document.querySelector("#formula-field math-field")?.value === latex, latex);
  const result = () => status.getAttribute("data-result");
  const count = async () => (await traces(page)).length;
  // The marker's middle and band, in CSS px from the pad's corner.
  const markerAt = async () => {
    const [m, p] = [await marker.boundingBox(), await page.locator("#pad").boundingBox()];
    return { x: m.x + m.width / 2 - p.x, top: m.y - p.y, height: m.height };
  };

  await page.goto(new URL(`recognition/demo/?local&lang=${lang}&type=formula`, root).href);
  await draw(page, FORMULA);
  await readingIs("1 + 2");
  assert(await marker.isHidden());

  // Outside Edit mode, a bar between two symbols is ink.
  await draw(page, [bar(90)]);
  await readingIs("1 1 + 2");
  assert.equal(await count(), 5);
  await page.click("#undo");
  await readingIs("1 + 2");

  // In it, the bar opens an insertion point in the gap and is not ink.
  await toggle.click();
  await draw(page, [bar(90)]);
  assert.equal(await result(), "insert");
  assert.equal(await status.getAttribute("data-gesture"), "bar");
  assert.equal(await status.innerText(), labels.insert);
  assert(await marker.isVisible());
  // Across the band of the 1 and the + (60 to 120, 0.25 h above and below).
  let at = await markerAt();
  near(at.x, 90, "marker");
  near(at.top, 45, "marker top");
  near(at.height, 90, "marker height");
  assert.equal(await count(), 4);
  await readingIs("1 + 2");

  // A 2 goes in: the + and the 2 move right by its width from the point.
  await draw(page, [NEW_TWO]);
  await readingIs("1 2 + 2");
  assert.deepEqual(await lefts(page), [60, 155, 175, 235, 85]);
  near((await markerAt()).x, 125, "the marker after the new ink");
  // A bar over the insertion's neighbours is ink: a 1. The + moves again.
  await draw(page, [bar(140)]);
  const lifted = Date.now();
  await readingIs("1 2 1 + 2");
  assert.deepEqual(await lefts(page), [60, 170, 190, 250, 85, 140]);
  assert.equal(await result(), "insert");
  // A pause of 1.5 s ends it. The MathField follows the new reading.
  await marker.waitFor({ state: "hidden" });
  assert(Date.now() - lifted >= 1300, `the insertion ended after ${Date.now() - lifted} ms`);
  assert.equal(await result(), "inserted");
  assert.equal(await status.getAttribute("data-inserted"), "2");
  assert.equal(await status.innerText(), labels.inserted(2));
  await fieldIs("1 2 1 + 2");
  assert.equal(await page.evaluate(() => document.activeElement?.closest("math-field")), null, "the focus stays off the field");

  // The insertion is one Undo step, with the ink that moved.
  await page.keyboard.press("Control+z");
  await readingIs("1 + 2");
  assert.deepEqual(await lefts(page), [60, 120, 140, 200]);
  await fieldIs("1 + 2");
  await page.keyboard.press("Control+Shift+z");
  await readingIs("1 2 1 + 2");
  assert.equal(await count(), 6);
  await page.click("#undo");
  await readingIs("1 + 2");
  assert.equal(await count(), 4);

  // A caret after the last symbol opens an insertion at the end; Esc closes it.
  await draw(page, [caret(300)]);
  assert.equal(await result(), "insert");
  assert.equal(await status.getAttribute("data-gesture"), "caret");
  near((await markerAt()).x, 300, "marker at the end");
  await page.keyboard.press("Escape");
  assert(await marker.isHidden());
  assert.equal(await result(), "closed");
  assert.equal(await status.innerText(), labels.closed);
  assert.equal(await count(), 4);

  // A caret between the + and the 2, then a dash: only the 2 moves. A bar
  // away from the insertion, after the last symbol, is a new gesture: it
  // ends this insertion and opens another.
  await draw(page, [caret(180)]);
  near((await markerAt()).x, 180, "marker between the + and the 2");
  await draw(page, [[[175, 90], [195, 90], [215, 90]]]);
  await readingIs("1 + - 2");
  assert.deepEqual(await lefts(page), [60, 120, 140, 235, 175]);
  await draw(page, [bar(400)]);
  assert.equal(await result(), "insert");
  assert.equal(await status.getAttribute("data-gesture"), "bar");
  near((await markerAt()).x, 400, "the new insertion point");
  assert.equal(await count(), 5);
  // The toggle ends it too.
  await toggle.click();
  assert(await marker.isHidden());
  await page.keyboard.press("Control+z");
  await readingIs("1 + 2");
  assert.equal(await count(), 4);
  await toggle.click();

  // A scratch-out is a new gesture too: it ends the insertion and deletes.
  await draw(page, [bar(90), zigzag(4, 195, 70, 50, 10)]);
  assert(await marker.isHidden());
  assert.equal(await result(), "deleted");
  await readingIs("1 +");
  await page.click("#undo");
  await readingIs("1 + 2");

  // Undo during an insertion removes its ink and ends it.
  await draw(page, [bar(90), NEW_TWO]);
  await readingIs("1 2 + 2");
  await page.click("#undo");
  assert(await marker.isHidden());
  assert.equal(await result(), "hint");
  await readingIs("1 + 2");
  assert.deepEqual(await lefts(page), [60, 120, 140, 200]);

  // Before the reading of the ink arrives (the stand-in takes 1.5 s for ink
  // far right), a caret opens nothing and is not ink.
  await draw(page, [[[520, 60], [560, 120]], caret(600)]);
  assert.equal(await result(), "waitInsert");
  assert.equal(await status.innerText(), labels.waitInsert);
  assert(await marker.isHidden());
  await readingIs("1 + 2 2");
  assert.equal(await count(), 5);
  await page.click("#undo");
  await readingIs("1 + 2");

  // A bar through a symbol is in no gap: it is ink.
  await draw(page, [bar(140)]);
  await readingIs("1 # 2");
  assert(await marker.isHidden());
  assert.equal(await count(), 5);

  assert.deepEqual(external, [], "nothing requested outside this site");
  assert.deepEqual(errors, []);
  await context.close();
}

(async () => {
  const root = process.argv[2] || "http://127.0.0.1:8000/";
  const browser = await chromium.launch();
  try {
    await check(browser, root, "en", {
      insert: "Insertion point open: write there, the symbols on the right make room. Esc, a pause or another gesture ends it.",
      inserted: n => n === 1 ? "1 stroke inserted. Undo removes it." : `${n} strokes inserted. Undo removes them.`,
      closed: "Insertion point closed: nothing was inserted.",
      waitInsert: "Wait for the reading, then draw the caret or the bar again.",
    });
    await check(browser, root, "fr", {
      insert: "Point d’insertion ouvert\u202f: écrivez à cet endroit, les symboles de droite se décalent. Échap, une pause ou un autre geste le ferme.",
      inserted: n => n === 1 ? "1 trait inséré. Annuler le retire." : `${n} traits insérés. Annuler les retire.`,
      closed: "Point d’insertion fermé\u202f: rien n’a été inséré.",
      waitInsert: "Attendez la lecture, puis tracez à nouveau le chevron ou la barre.",
    });
    console.log("Formula Edit mode insertion: caret and bar with a marker, ink moving over, the ends of an insertion, one Undo step, reading again and the MathField following, in English and French.");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
