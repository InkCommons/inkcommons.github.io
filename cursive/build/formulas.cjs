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
  // The empty sheet says why, above the ink, and links the symbol coverage.
  const set = latex => page.locator("math-field").evaluate((field, value) => {
    field.value = value;
    field.dispatchEvent(new Event("input", { bubbles: true }));
  }, latex);
  await set("\\overrightarrow{OM}");
  await page.waitForFunction(() => !document.querySelector("#ink-message").hidden &&
    document.querySelector("#ink-message").textContent.includes("overrightarrow"));
  assert.equal(await page.innerText("#ink-message"), labels.vector);
  const coverage = page.locator("#ink-message a");
  assert.equal(await coverage.getAttribute("href"),
    "https://github.com/InkCommons/inkcommons-recognition/blob/main/docs/maths-symbol-coverage.md");
  assert.equal(await coverage.getAttribute("rel"), "noopener");
  await set("x^2+1");
  await page.waitForFunction(() => document.querySelector("#ink-message").hidden);
  // While typing, an empty numerator is an empty box: the formula is still
  // written, the bar over the denominator.
  for (const latex of ["f\\left(x\\right)=\\frac{}{\\sin\\left(x\\right)-1}",
    "f\\left(x\\right)=\\frac{\\placeholder{}}{\\sin\\left(x\\right)-1}"]) {
    await set("x");
    await page.waitForFunction(() => document.querySelector("#status").textContent.startsWith("1 "));
    await set(latex);
    await page.waitForFunction(() => document.querySelector("#status").textContent.startsWith("12 "));
    assert.equal(await page.innerText("#status"), labels.written(12), latex);
    assert(await page.locator("#ink-message").isHidden());
    assert(await page.isEnabled("#svg"));
  }
  assert.deepEqual(external, [], "nothing requested outside this site");
  assert.deepEqual(errors, []);
  await context.close();
}

// The player's pen settings on the formulas page: animation on or off (off
// under reduced motion), the shared paper choice, stroke weight, ornate
// capitals, speed and pen tip, in the address with the player's link keys.
async function penSettings(browser, root) {
  const errors = [];
  const open = async (options, address) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true, ...options });
    const page = await context.newPage();
    page.setDefaultTimeout(20000);
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(new URL(address, root).href);
    await page.locator("html[data-formulas-ready]").waitFor();
    return { context, page };
  };
  const settled = page => page.waitForFunction(() => !document.querySelector("#ink").dataset.playing && Number(document.querySelector("#ink").dataset.drawn) > 0);
  const formula = `cursive/formulas/?latex=${encodeURIComponent("U=RI")}&hand=connected&seed=7&size=48`;

  // Reduced motion: static at once, and the address says nothing more.
  let { context, page } = await open({ reducedMotion: "reduce" }, formula);
  assert.equal(await page.isChecked("#animate"), false);
  assert.equal(await page.locator("#ink").getAttribute("data-playing"), null, "no animation under reduced motion");
  assert(Number(await page.locator("#ink").getAttribute("data-drawn")) > 0);
  assert(!new URL(page.url()).searchParams.has("animate"));
  // Replay stays an explicit action.
  await page.click("#replay");
  await settled(page);
  await context.close();

  ({ context, page } = await open({}, formula));
  assert.equal(await page.isChecked("#animate"), true);
  await settled(page);
  // Animation off: static, and kept in the address.
  await page.uncheck("#animate");
  assert.equal(new URL(page.url()).searchParams.get("animate"), "0");
  await page.locator("math-field").evaluate(field => {
    field.value = "x^2+y^2=1";
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page.waitForFunction(() => document.querySelector("#latex").textContent === "x^2+y^2=1" && new URL(location.href).searchParams.get("latex") === "x^2+y^2=1");
  assert.equal(await page.locator("#ink").getAttribute("data-playing"), null, "a static rewrite");
  // The paper: the pads' Paper control in its formula mode, saved for the
  // Formula demo too, and in the address. Seyès: the main row's baseline on
  // a main line, lowercase one interline high.
  assert.equal(await page.inputValue("#guide-paper"), "baseline", "the formula default");
  await page.selectOption("#guide-paper", "seyes");
  assert.equal(await page.locator(".page").getAttribute("data-paper"), "seyes");
  assert.equal(await page.evaluate(() => localStorage.getItem("inkcommons-paper-formula")), "seyes");
  assert.equal(new URL(page.url()).searchParams.get("paper"), "seyes");
  const ruled = await page.evaluate(() => {
    const svg = document.querySelector(".page > .pad-paper");
    return { lines: svg.querySelectorAll("line, path, rect").length, html: svg.innerHTML.length };
  });
  assert(ruled.html > 200, `Seyès drawn: ${JSON.stringify(ruled)}`);
  // A saved paper comes back; a link's paper applies once.
  await page.goto(new URL(formula, root).href);
  await page.locator("html[data-formulas-ready]").waitFor();
  assert.equal(await page.inputValue("#guide-paper"), "seyes");
  await page.goto(new URL(`${formula}&paper=grid`, root).href);
  await page.locator("html[data-formulas-ready]").waitFor();
  assert.equal(await page.inputValue("#guide-paper"), "grid");
  await context.close();

  // Weight, capitals, speed and pen tip from the address, kept on rewrite.
  ({ context, page } = await open({ reducedMotion: "reduce" }, `${formula}&weight=2&capitals=always&speed=0.5&nib=0`));
  assert.equal(await page.inputValue("#weight"), "2");
  assert.equal(await page.inputValue("#capitals"), "always");
  assert.equal(await page.inputValue("#speed"), ".5");
  assert.equal(await page.isChecked("#nib"), false);
  const query = new URL(page.url()).searchParams;
  assert.deepEqual(["weight", "capitals", "speed", "nib"].map(key => query.get(key)), ["2", "always", "0.5", "0"]);
  const svg = async () => {
    const [download] = await Promise.all([page.waitForEvent("download"), page.click("#svg")]);
    return readFileSync(await download.path(), "utf8");
  };
  const ornate = await svg();
  assert.match(ornate, /stroke-width="4\.4"/);
  await page.selectOption("#capitals", "never");
  await settled(page);
  assert.notEqual(await svg(), ornate, "ornate capitals change the U, R and I");
  await context.close();
  assert.deepEqual(errors, []);
}

(async () => {
  // The suite runner passes the cursive page; the formulas page is below it.
  const root = new URL("../", new URL(process.argv[2] || "http://127.0.0.1:8000/cursive/"));
  const browser = await chromium.launch();
  try {
    await check(browser, root, "en", {
      h1: "Formulas, by hand.", hand: "Connected", written: n => `${n} symbols written.`, demo: "Recognise and edit it in the Formula demo →",
      vector: "\\overrightarrow (vectors) isn’t supported by the formula generator yet. It is planned: see the symbol coverage.",
      unsupported: "\\aleph (character 3) isn’t supported yet. The maths vocabulary has letters, digits, 24 Greek letters (six with a second form), operators, relations, fractions, roots, sums, integrals and limits.",
    });
    await check(browser, root, "fr", {
      h1: "Des formules, à la main.", hand: "Liée", written: n => `${n} symboles écrits.`, demo: "La reconnaître et la modifier dans la démo Formule →",
      vector: "\\overrightarrow (vecteurs) n’est pas encore pris en charge par le générateur de formules. C’est prévu\u202f: voir la couverture des symboles.",
      unsupported: "\\aleph (caractère 3) n’est pas encore pris en charge. Le vocabulaire mathématique comprend les lettres, les chiffres, 24 lettres grecques (dont six avec une seconde forme), les opérateurs, les relations, les fractions, les racines, les sommes, les intégrales et les limites.",
    });
    await penSettings(browser, root);
    console.log("Formulas page: MathLive and engine from this site, fixture ink, same seed same ink, errors, SVG and InkML downloads, demo link, in English and French; pen settings: animation (static under reduced motion), paper, weight, capitals, speed, pen tip.");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
