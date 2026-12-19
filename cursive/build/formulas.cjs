// The handwritten formulas page (cursive/formulas/) in English and French:
// it loads MathLive and the formula engine from this site only, writes a
// fixture formula as animated ink, gives the same ink for the same seed,
// hand and formula, reports formulas it can't write, downloads SVG and
// InkML, and links to the Formula demo with the formula and the pen.
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { chromium } = require("playwright");

const FIXTURE = "a^2+b^2=c^2";
const CANONICAL = "a ^ { 2 } + b ^ { 2 } = c ^ { 2 }";

// The ink the page drew, from its exported SVG (one path per stroke).
async function svgOf(page) {
  const [download] = await Promise.all([page.waitForEvent("download"), page.click("#svg")]);
  return { name: download.suggestedFilename(), text: readFileSync(await download.path(), "utf8") };
}

async function check(browser, root, lang, labels) {
  const context = await browser.newContext({ locale: lang === "fr" ? "fr-FR" : "en-US", viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  const errors = [];
  const external = [];
  page.on("pageerror", error => errors.push(error.message));
  context.on("request", request => {
    if (!request.url().startsWith(root.origin) && !request.url().startsWith("data:") && !request.url().startsWith("blob:")) external.push(request.url());
  });
  const url = path => new URL(path, root).href;
  const ready = async address => {
    await page.goto(url(address));
    await page.locator("html[data-formulas-ready]").waitFor();
    await page.waitForFunction(() => !document.querySelector("#ink").dataset.playing && Number(document.querySelector("#ink").dataset.drawn) > 0);
  };

  // The page loads, in the visitor's language, with its first example written.
  await ready("cursive/formulas/");
  assert.equal(await page.locator("h1").innerText(), labels.h1);
  assert.equal(await page.locator("#hand option").first().innerText(), labels.hand);
  assert.equal(await page.locator("#hand option").count(), 10);
  assert.equal(await page.locator("button.example").count(), 7);
  assert.equal(await page.locator("math-field").evaluate(field => field.value), "x^2+1");
  assert.equal(await page.innerText("#status"), labels.written(4));

  // A fixture formula from the address: ink, symbols in reading order.
  await ready(`cursive/formulas/?latex=${encodeURIComponent(FIXTURE)}&hand=connected&seed=7&size=48`);
  assert.equal(await page.locator("math-field").evaluate(field => field.value), FIXTURE);
  assert.equal(await page.locator("#ink").getAttribute("data-symbols"), "8");
  const drawn = Number(await page.locator("#ink").getAttribute("data-drawn"));
  assert(drawn > 200, `${lang}: ${drawn} points drawn`);
  // Pixels: the canvas has ink.
  const inked = await page.locator("#ink").evaluate(canvas => {
    const data = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
    let count = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i] > 0) count++;
    return count;
  });
  assert(inked > 500, `${lang}: ${inked} inked pixels`);
  const first = await svgOf(page);
  assert.equal(first.name, "inkcommons-formula-connected-7.svg");
  assert.match(first.text, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 [\d.]+ [\d.]+"/);
  assert(first.text.includes(`<title>${CANONICAL}</title>`));
  const paths = first.text.match(/<path /g).length;
  assert(paths >= 8, `${paths} strokes`);

  // Deterministic: the same formula, seed and hand give the same ink, after
  // a reload and after other settings.
  await page.selectOption("#hand", "2");
  await page.waitForFunction(() => !document.querySelector("#ink").dataset.playing);
  assert.notEqual((await svgOf(page)).text, first.text, "another hand writes other ink");
  await page.selectOption("#hand", "0");
  await page.waitForFunction(() => !document.querySelector("#ink").dataset.playing);
  assert.equal((await svgOf(page)).text, first.text, "the same hand and seed write the same ink");
  await ready(`cursive/formulas/?latex=${encodeURIComponent(FIXTURE)}&hand=connected&seed=7&size=48`);
  assert.equal((await svgOf(page)).text, first.text, "the same ink after a reload");
  // Variants from the seed: one seed always gives one ink.
  await page.check("#variants");
  await page.fill("#seed", "42");
  await page.locator("#seed").dispatchEvent("change");
  await page.waitForFunction(() => !document.querySelector("#ink").dataset.playing);
  const seeded = (await svgOf(page)).text;
  assert.match(page.url(), /seed=42.*variants=1|variants=1.*seed=42/);
  await ready(`cursive/formulas/?latex=${encodeURIComponent(FIXTURE)}&hand=connected&seed=42&size=48&variants=1`);
  assert.equal((await svgOf(page)).text, seeded, "the same seed gives the same variants");

  // InkML: the site's capture profile, the canonical LaTeX as its truth.
  const [download] = await Promise.all([page.waitForEvent("download"), page.click("#inkml")]);
  assert.equal(download.suggestedFilename(), "inkcommons-formula-connected-42.inkml");
  const inkml = readFileSync(await download.path(), "utf8");
  assert.match(inkml, /<ink xmlns="http:\/\/www\.w3\.org\/2003\/InkML">/);
  assert(inkml.includes(`<annotation type="truth">${CANONICAL}</annotation>`));
  assert.equal(inkml.match(/<trace[\s>]/g).length, seeded.match(/<path /g).length, "one trace per stroke");

  // The demo link carries the formula and the pen.
  const demo = new URL(await page.locator("#open-demo").getAttribute("href"), page.url());
  assert.equal(demo.pathname, "/recognition/demo/");
  assert.deepEqual(Object.fromEntries(demo.searchParams), { type: "formula", latex: FIXTURE, hand: "connected", seed: "42", variants: "1" });
  assert.equal(await page.locator("#open-demo").innerText(), labels.demo);

  // An example button; then formulas the pen can't write say why.
  await page.locator(`button.example[data-latex="${"\\\\sqrt{x^2+1}>x"}"]`).click();
  await page.waitForFunction(() => document.querySelector("#latex").textContent === "\\sqrt{x^2+1}>x");
  await page.locator("math-field").evaluate(field => {
    field.value = "x+\\aleph";
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page.waitForFunction(() => document.querySelector("#status").classList.contains("error"));
  assert.equal(await page.innerText("#status"), labels.unsupported);
  assert(await page.isDisabled("#svg"));
  assert.deepEqual(external, [], "nothing requested outside this site");
  assert.deepEqual(errors, []);
  await context.close();
}

(async () => {
  // The suite runner passes the cursive page; the formulas page is below it.
  const root = new URL("../", new URL(process.argv[2] || "http://127.0.0.1:8000/cursive/"));
  const browser = await chromium.launch();
  try {
    await check(browser, root, "en", {
      h1: "Formulas, by hand.", hand: "Connected", written: n => `${n} symbols written.`, demo: "Recognise and edit it in the Formula demo →",
      unsupported: "Character 3 is not in the maths vocabulary yet: letters, digits, 19 Greek letters, operators, relations, fractions, roots, sums, integrals and limits.",
    });
    await check(browser, root, "fr", {
      h1: "Des formules, à la main.", hand: "Liée", written: n => `${n} symboles écrits.`, demo: "La reconnaître et la modifier dans la démo Formule →",
      unsupported: "Le caractère 3 n’est pas encore dans le vocabulaire mathématique : lettres, chiffres, 19 lettres grecques, opérateurs, relations, fractions, racines, sommes, intégrales et limites.",
    });
    console.log("Formulas page: MathLive and engine from this site, fixture ink, same seed same ink, errors, SVG and InkML downloads, demo link, in English and French.");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
