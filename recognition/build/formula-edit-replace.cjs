// Writing over a symbol in the Formula demo's Edit mode (ADR 0036 of
// InkCommons Recognition, phase 3) without any model (runs in CI), in
// English and French. A stand-in worker reads synthetic « 1 + 2 » with
// symbol ink (maths result v1): strokes whose boxes overlap across are one
// symbol, read by shape. Checks: outside the mode a stroke over a symbol
// is ink; in it, a stroke over a symbol replaces it, and a stroke over the
// same box right after joins it, a bar too (the | of a +), as one Undo
// step; the ink is read again and the MathField follows. A pause or Esc
// ends the replacement; a scratch-out never joins it; a bar in no gap
// replaces; an open insertion takes a stroke over a symbol; the second
// stroke of a symbol just written is ink. The thresholds themselves are
// checked in Node by formula-gestures.test.cjs. Synthetic ink only.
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
  self.postMessage({ revision, result: { kind: "math", version: 1, vocabulary: "inkcommons-math/1", partial: false, model, candidates }, ms: 1, model,
    decoding: { maxCandidates: 5, latexPrior: false, priorWeight: null } });
};`;

// Synthetic « 1 + 2 », in CSS px from the pad's corner: symbol heights 60, 40, 60 (h = 60).
// Boxes: the 1 at x 60, the + at 120–160, the 2 at 200–240 × 60–120.
const FORMULA = [
  [[60, 60], [60, 90], [60, 120]],
  [[120, 90], [140, 90], [160, 90]],
  [[140, 70], [140, 90], [140, 110]],
  [[200, 70], [230, 60], [240, 80], [220, 100], [200, 120], [240, 120]],
];
// Over the 2: a dash (inside its box), and a bar 50 px tall (over 0.6 h, in no gap).
const DASH = [[205, 90], [220, 90], [235, 90]];
const BAR = [[220, 65], [220, 90], [220, 115]];
// A vertical bar at x, 70 px tall: in a gap it opens an insertion point.
const bar = x => [[x, 55], [x, 90], [x, 125]];
// A horizontal zigzag of `runs` passes `width` px wide from (x, y), dropping `rise` px a pass.
const zigzag = (runs, x, y, width, rise) => {
  const points = [];
  for (let i = 0; i < runs; i++) {
    const [from, to] = i % 2 ? [x + width, x] : [x, x + width];
    for (let k = 0; k <= 8; k++) points.push([from + (to - from) * k / 8, y + rise * (i + k / 8)]);
  }
  return points;
};
// The pause after which a replacement ends, and the age of ink a stroke may replace (ms).
const FOLLOW = 1500, SETTLE = 1500;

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
  const readingIs = latex => page.waitForFunction(latex => !document.querySelector("#formula-best").hidden &&
    document.querySelector("#formula-latex").textContent === latex, latex);
  const fieldIs = latex => page.waitForFunction(latex => document.querySelector("#formula-field math-field")?.value === latex, latex);
  const result = () => status.getAttribute("data-result");
  const count = async () => (await traces(page)).length;
  // Back to the first ink, one Undo step at a time.
  const undo = async (...readings) => {
    for (const latex of readings) {
      await page.click("#undo");
      await readingIs(latex);
    }
  };

  await page.goto(new URL(`recognition/demo/?local&lang=${lang}&type=formula`, root).href);
  await draw(page, FORMULA);
  const written = Date.now();
  await readingIs("1 + 2");

  // Outside Edit mode, a dash over the 2 is ink.
  await draw(page, [DASH]);
  await readingIs("1 + +");
  assert.equal(await count(), 5);
  await undo("1 + 2");

  // In it, the second stroke of a symbol just written continues it: begun
  // less than 1.5 s after the first, it is ink although it lies over it.
  await toggle.click();
  await draw(page, [[[300, 60], [340, 120]]]);
  const lifted = Date.now();
  await readingIs("1 + 2 2");
  await draw(page, [[[340, 60], [300, 120]]]);
  assert(Date.now() - lifted < SETTLE, `the second stroke came ${Date.now() - lifted} ms after the first`);
  await readingIs("1 + 2 +");
  assert.equal(await count(), 6);
  assert.equal(await result(), "hint");
  await undo("1 + 2 2", "1 + 2");

  // Older ink is replaced: the dash takes the place of the 2, never next to it.
  await page.waitForTimeout(Math.max(0, SETTLE + 100 - (Date.now() - written)));
  await draw(page, [DASH]);
  const replaced = Date.now();
  assert.equal(await result(), "replaced");
  assert.equal(await status.getAttribute("data-replaced"), "1");
  assert.equal(await status.innerText(), labels.replaced);
  assert.equal(await count(), 4);
  // A bar over the same box right after joins it, as the | of a +: it opens no insertion.
  await draw(page, [BAR]);
  assert(Date.now() - replaced < FOLLOW, `the bar came ${Date.now() - replaced} ms after the dash`);
  assert.equal(await status.getAttribute("data-replaced"), "2");
  assert.equal(await count(), 5);
  await readingIs("1 + +");
  await fieldIs("1 + +");
  assert.equal(await page.evaluate(() => document.activeElement?.closest("math-field")), null, "the focus stays off the field");
  // After the pause, the replacement is one Undo step.
  await page.waitForTimeout(FOLLOW + 200);
  await page.keyboard.press("Control+z");
  await readingIs("1 + 2");
  assert.equal(await count(), 4);
  await fieldIs("1 + 2");
  await page.keyboard.press("Control+Shift+z");
  await readingIs("1 + +");
  await undo("1 + 2");

  // A pause ends the replacement: a bar after it is a new stroke. Over the
  // dash it shares no area, so it is ink, its own Undo step.
  await draw(page, [DASH]);
  await readingIs("1 + -");
  await page.waitForTimeout(FOLLOW + 200);
  await draw(page, [BAR]);
  await readingIs("1 + +");
  assert.equal(await status.getAttribute("data-replaced"), "1");
  await undo("1 + -", "1 + 2");

  // Esc ends it too.
  await draw(page, [DASH]);
  await page.keyboard.press("Escape");
  await readingIs("1 + -");
  await draw(page, [BAR]);
  await readingIs("1 + +");
  await undo("1 + -", "1 + 2");

  // A scratch-out never joins it: it ends the replacement and deletes.
  await draw(page, [DASH]);
  await readingIs("1 + -");
  await draw(page, [zigzag(4, 205, 84, 30, 3)]);
  assert.equal(await result(), "deleted");
  await readingIs("1 +");
  assert.equal(await count(), 3);
  await undo("1 + -", "1 + 2");

  // A bar over a symbol, in no gap, replaces it.
  await draw(page, [bar(220)]);
  assert.equal(await result(), "replaced");
  await readingIs("1 + 1");
  assert.equal(await count(), 4);
  await undo("1 + 2");

  // An open insertion takes a stroke over a symbol: the 1 stays.
  await draw(page, [bar(90), [[50, 90], [60, 90], [70, 90]]]);
  assert.equal(await result(), "insert");
  await readingIs("+ + 2");
  assert.equal(await count(), 5);
  await page.keyboard.press("Escape");
  assert.equal(await result(), "inserted");
  await undo("1 + 2");

  // Undo during a replacement ends it.
  await draw(page, [DASH]);
  await page.click("#undo");
  assert.equal(await result(), "hint");
  await readingIs("1 + 2");
  assert.equal(await count(), 4);

  assert.deepEqual(external, [], "nothing requested outside this site");
  assert.deepEqual(errors, []);
  await context.close();
}

(async () => {
  const root = process.argv[2] || "http://127.0.0.1:8000/";
  const browser = await chromium.launch();
  try {
    await check(browser, root, "en", {
      replaced: "Symbol replaced: strokes written over it right away join it. Undo restores it.",
    });
    await check(browser, root, "fr", {
      replaced: "Symbole remplacé\u202f: les traits écrits aussitôt dessus le complètent. Annuler le rétablit.",
    });
    console.log("Formula Edit mode replacement: writing over a symbol, the strokes that join it, its ends, one Undo step, the order against the other gestures, reading again and the MathField following, in English and French.");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
