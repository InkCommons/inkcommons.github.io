// Serve the ignored model directory as described in README.md, with the
// M8.11 maths models in model/math/ (`just fetch-model`). Synthetic formula
// ink from the Cursive engine (formulas.json): « x ^ { 2 } + 1 » and « \frac { 1 } { 2 } » are read
// by the M8 maths module in the Formula type, which downloads the classic math.wasm
// by default, its
// models and the M8.11c LaTeX prior once, on first use, rejects a file with
// the wrong SHA-256, and shows the prior in the debug view.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { formulas } = require("./formulas.json");

const MATH_FILES = ["math.wasm", "pairs.safetensors", "pairs.alphabet.txt", "context.safetensors", "context.alphabet.txt", "latex-prior.tsv"];

// Fit the ink into the pad, keeping its proportions, with y pointing down.
async function write(page, strokes) {
  const pad = page.locator("#pad");
  await pad.scrollIntoViewIfNeeded();
  const box = await pad.boundingBox();
  const all = strokes.flat();
  const [minX, maxX] = [Math.min(...all.map(p => p[0])), Math.max(...all.map(p => p[0]))];
  const [minY, maxY] = [Math.min(...all.map(p => p[1])), Math.max(...all.map(p => p[1]))];
  const scale = Math.min(0.6 * box.width / (maxX - minX), 0.6 * box.height / (maxY - minY));
  const at = ([x, y]) => [box.x + 0.15 * box.width + (x - minX) * scale, box.y + 0.2 * box.height + (y - minY) * scale];
  for (const stroke of strokes) {
    const [first, ...rest] = stroke.map(at);
    await page.mouse.move(...first);
    await page.mouse.down();
    for (const point of rest) await page.mouse.move(...point);
    await page.mouse.up();
  }
}

async function check(browser) {
  const root = process.argv[2] || "http://127.0.0.1:8000/";
  const page = await browser.newPage({ locale: "en-US", viewport: { width: 1152, height: 900 } });
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const downloads = [];
  page.context().on("request", request => {
    const name = new URL(request.url()).pathname.split("/").pop();
    if (name === "math-279.wasm" || MATH_FILES.includes(name)) downloads.push(name);
  });

  await page.goto(new URL("recognition/demo/?local&lang=en&debug=1", root).href);
  await page.getByText(/Readings update/).waitFor();
  assert(await page.isHidden("#formula-note"));
  // Auto does not download the maths module for an ordinary line.
  await write(page, formulas[0].strokes);
  await page.locator("#candidates bdi").first().waitFor();
  assert.deepEqual(downloads, []);

  await page.selectOption("#output-type", "formula");
  assert(await page.isVisible("#formula-note"));
  assert.match(page.url(), /[?&]type=formula\b/);
  const latex = page.locator("#formula-latex");
  await page.waitForFunction(() => document.querySelector("#formula-latex").textContent !== "");
  assert.equal(await latex.innerText(), "x ^ { 2 } + 1");
  // Without a choice, the classic reader reads and the answer says so.
  assert.equal(await page.inputValue("#formula-reader"), "classic");
  assert.equal(await page.innerText("#formula-reader-used"), "Read by the classic reader.");
  // The best reading is native MathML: x with a superscript 2.
  assert.equal(await page.locator("#formula-math math msup mi").textContent(), "x");
  assert.equal(await page.locator("#formula-math math msup mn").textContent(), "2");
  const box = await page.locator("#formula-math math").boundingBox();
  assert(box.width > 40 && box.height > 20, JSON.stringify(box));
  // n best, each with LaTeX and a score, best first.
  const rows = page.locator("#candidates li");
  assert(await rows.count() >= 2);
  assert.equal(await rows.first().locator("code").innerText(), "x ^ { 2 } + 1");
  const scores = (await rows.locator(".formula-score").allInnerTexts()).map(Number);
  assert(scores.every((s, i) => s >= 0 && s <= 1 && (i === 0 || s <= scores[i - 1])), `${scores}`);
  assert(await page.isHidden("#confirm"));

  // Debug: symbols with their boxes and relations instead of the line view.
  assert(await page.isVisible("#debug-math"));
  assert(await page.isHidden("#debug-content"));
  assert.deepEqual(await page.locator("#debug-symbol-chips button").allInnerTexts(), ["x", "2", "+", "1"]);
  const relations = await page.locator("#debug-relations li").allInnerTexts();
  assert(relations.includes("2: superscript of x"), relations.join(" | "));
  assert(relations.includes("+: right of x"), relations.join(" | "));
  assert.equal(await page.locator("#debug-symbols tbody tr").count(), 4);
  assert.match(await page.innerText("#debug-math-model"), /inkcommons-math-stroke-model m8\.17b-2026-12-26/);
  assert.match(await page.innerText("#debug-math-model"), /LaTeX prior\s+on \(weight 0\.25\)/);
  // The boxes are drawn on the overlay above the pad.
  const painted = await page.evaluate(() => {
    const canvas = document.querySelector("#debug-overlay");
    const data = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
    let n = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i]) n++;
    return n;
  });
  assert(painted > 500, `overlay pixels ${painted}`);
  // As for letters, a mouse previews on hover; a key press toggles.
  await page.locator("#debug-symbol-chips button").nth(1).focus();
  await page.keyboard.press("Enter");
  assert.equal(await page.getAttribute("#debug-symbol-chips button >> nth=1", "aria-pressed"), "true");

  // A stacked fraction.
  await page.click("#clear");
  await write(page, formulas[1].strokes);
  await page.waitForFunction(() => document.querySelector("#formula-latex").textContent === "\\frac { 1 } { 2 }");
  assert.equal(await page.locator("#formula-math math mfrac mn").count(), 2);
  const fraction = await page.locator("#debug-relations li").allInnerTexts();
  assert(fraction.includes("1: above -"), fraction.join(" | "));
  assert(fraction.includes("2: below -"), fraction.join(" | "));
  assert.deepEqual([...downloads].sort(), [...MATH_FILES].sort());

  // Auto keeps the scored line reader separate and offers the complete
  // fraction first for copying, with inline delimiters.
  await page.selectOption("#output-type", "auto");
  await page.waitForFunction(() => document.querySelector("#selected-reading").value.replace(/\s/g, "") === "$\\frac{1}{2}$");
  assert(await page.locator("#suggestions button").count() > 1);
  assert(await page.locator("#suggestions button").first().locator("mfrac").count());

  // The module and each model downloaded once; reader 279 never loaded.
  assert.deepEqual([...downloads].sort(), [...MATH_FILES].sort());
  assert.deepEqual(errors, []);
  await page.close();

  // A deep link in French opens the type directly, with the French labels.
  const fr = await browser.newPage({ locale: "fr-FR", viewport: { width: 1152, height: 900 } });
  fr.setDefaultTimeout(20000);
  await fr.goto(new URL("recognition/demo/?local&lang=fr&type=formula&debug=1", root).href);
  await fr.locator("#message").filter({ hasText: /\S/ }).waitFor();
  await fr.click("#sample");
  await fr.waitForFunction(() => document.querySelector("#formula-latex").textContent !== "");
  assert.equal(await fr.innerText("#formula-latex"), "x ^ { 2 } + 1");
  assert.match(await fr.innerText("#debug-math-model"), /A priori LaTeX\s+activé \(poids 0,25\)/);
  assert.equal(await fr.innerText("#formula-reader-used"), "Lu par le lecteur historique.");
  await fr.close();

  const preview = await browser.newPage({ locale: "en-US", viewport: { width: 1152, height: 900 } });
  preview.setDefaultTimeout(15000);
  const modules = [];
  preview.context().on("request", request => {
    const name = new URL(request.url()).pathname.split("/").pop();
    if (/^math.*\.wasm$/.test(name)) modules.push(name);
  });
  await preview.goto(new URL("recognition/demo/?local&type=formula&reader=279", root).href);
  await preview.getByText(/Readings update/).waitFor();
  const reader = preview.locator("#formula-reader");
  assert.equal(await reader.inputValue(), "279");
  assert.deepEqual(modules, []);
  await preview.click("#sample");
  await preview.locator("#formula-latex").filter({ hasText: "x ^ { 2 } + 1" }).waitFor();
  assert.deepEqual(modules, ["math-279.wasm"]);
  assert.equal(await preview.innerText("#formula-reader-used"), "Read by preview reader 279.");
  await reader.selectOption("classic");
  await preview.getByText("Read by the classic reader.").waitFor();
  assert.equal(new URL(preview.url()).searchParams.get("reader"), "classic");
  assert.deepEqual(modules, ["math-279.wasm", "math.wasm"]);
  await reader.selectOption("279");
  await preview.getByText("Read by preview reader 279.").waitFor();
  assert.equal(await preview.innerText("#formula-latex"), "x ^ { 2 } + 1");
  assert.equal(new URL(preview.url()).searchParams.get("reader"), "279");
  await preview.click("#clear");
  const brace = [[10,0],[5,10],[5,40],[0,50],[5,60],[5,90],[10,100]];
  const equation = y => [[[23,y],[30,y+23]],[[31,y],[22,y+23]],[[39,y+9],[53,y+9]],
    [[39,y+14],[53,y+14]],[[57,y+7],[65,y],[65,y+23]]];
  await write(preview, [...equation(10), ...equation(65), brace]);
  await preview.locator("#formula-equations").waitFor();
  // The two straight strokes of each "x" are as tall as the "1": the M8.17b
  // model may read them as a capital, which these system checks do not judge.
  const equationRows = async () =>
    (await preview.locator("#formula-equations code").allTextContents()).map(row => row.toLowerCase());
  assert.deepEqual(await equationRows(), ["x = 1", "x = 1"]);
  assert.equal(await preview.locator("#formula-equations math").count(), 2);
  assert.equal(await preview.innerText("#formula-reader-used"), "Read by preview reader 279.");
  await preview.click("#clear");
  assert(await preview.isHidden("#formula-equations"));
  // One hook can stop at the shoulder, in either writing direction.
  const short = [...brace.slice(0, -1), [5,100]];
  for (const path of [short, short.slice().reverse()]) {
    await write(preview, [...equation(10), ...equation(65), path]);
    await preview.locator("#formula-equations").waitFor();
    assert.deepEqual(await equationRows(), ["x = 1", "x = 1"]);
    await preview.click("#clear");
  }
  // A rounded brace drawn last, with the bottom curl left of the cusp.
  const curly = [[16,0],[4,12],[2,22],[12,34],[15,39],[3,52],[9,68],[10,75],[1,90],[0,95],[5,100]];
  const second = equation(65);
  second[4] = [[56,70],[59,66],[64,65],[69,67],[70,71],[68,75],[56,88],[70,88]];
  // The lower curl can be narrower and the upper shoulder can lie near the middle.
  const uneven = [[20,0],[6,10],[0,20],[8,32],[15,39],[20,46],[10,54],[16,65],[16,74],[13,90],[20,100]];
  for (const path of [curly, uneven]) {
    await write(preview, [...equation(10), ...second, path]);
    await preview.locator("#formula-equations").waitFor();
    assert.deepEqual(await equationRows(), ["x = 1", "x = 2"]);
    await preview.click("#clear");
  }
  for (const n of [3, 6]) {
    const tall = brace.map(([x, y]) => [x * n / 2, y * n / 2]);
    const lines = Array.from({ length: n }, (_, i) =>
      equation(12 + 50 * i).map(path => path.map(([x, y]) => [x + 5 * n, y])));
    await write(preview, [...lines.reverse().flat(), tall]);
    await preview.locator("#formula-equations").waitFor();
    assert.deepEqual(await equationRows(), Array(n).fill("x = 1"));
    assert.equal(await preview.locator("#formula-equations math").count(), n);
    await preview.click("#clear");
    assert(await preview.isHidden("#formula-equations"));
  }
  // Sloped rows overlap vertically. Use the actual preview Wasm and
  // browser pointer events, not just projected boxes and a stub reader.
  const inclined = [2,0,1].flatMap(i => equation(0).map(path => path.map(([x, y]) => {
    const left = 27 + (x - 22) * 1.85;
    return [left, 4 + 50 * i + y * 1.85 + left * 0.16];
  })));
  await write(preview, [brace.map(([x, y]) => [x * 1.5, y * 1.5]), ...inclined]);
  await preview.locator("#formula-equations").waitFor();
  assert.deepEqual(await equationRows(), Array(3).fill("x = 1"));
  await preview.click("#clear");
  // The generic page reader also finds both equations next to this curve.
  // A rounded parenthesis must stay on the ordinary Formula path.
  const round = brace.map(([, y]) => [10 - 10 * Math.sin(Math.PI * y / 100), y]);
  await write(preview, [...equation(10), ...equation(65), round]);
  await preview.locator("#formula-latex").filter({ hasText: /\S/ }).waitFor();
  assert(await preview.isHidden("#formula-equations"));
  assert.deepEqual(modules, ["math-279.wasm", "math.wasm"]);
  await preview.close();

  // A model that does not match its SHA-256 is refused.
  const bad = await browser.newPage({ locale: "en-US" });
  bad.setDefaultTimeout(20000);
  await bad.route("**/model/math/context.safetensors", async route => {
    const response = await route.fetch();
    const body = Buffer.from(await response.body());
    body[body.length - 1] ^= 1;
    await route.fulfill({ response, body });
  });
  await bad.goto(new URL("recognition/demo/?local&lang=en&type=formula", root).href);
  await bad.getByText(/Readings update/).waitFor();
  await bad.click("#sample");
  await bad.getByText(/formula model couldn’t load/).waitFor();
  assert.equal(await bad.innerText("#formula-latex"), "");
  await bad.close();

  // So is a LaTeX prior that does not match its SHA-256.
  const badPrior = await browser.newPage({ locale: "en-US" });
  badPrior.setDefaultTimeout(20000);
  await badPrior.route("**/model/math/latex-prior.tsv", async route => {
    const response = await route.fetch();
    await route.fulfill({ response, body: Buffer.concat([Buffer.from(await response.body()), Buffer.from("1\tx\n")]) });
  });
  await badPrior.goto(new URL("recognition/demo/?local&lang=en&type=formula", root).href);
  await badPrior.getByText(/Readings update/).waitFor();
  await badPrior.click("#sample");
  await badPrior.getByText(/formula model couldn’t load/).waitFor();
  await badPrior.close();
  console.log("Synthetic « x ^ { 2 } + 1 » and « \\frac { 1 } { 2 } » read in Formula with the M8 maths module and the M8.11c LaTeX prior, downloaded once.");
}

(async () => {
  const browser = await chromium.launch();
  try { await check(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
