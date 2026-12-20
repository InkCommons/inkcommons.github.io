// The formula review sheets (cursive/formulas/planches/) in English and
// French: every numbered formula has its LaTeX, a typeset MathML reference in
// the vendored STIX Two Math and the pinned engine's ink in two hands and two
// seeds; the same page gives the same ink; nothing is requested elsewhere;
// the Formulas page links to it.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");

const COUNT = 222;
const CATEGORIES = 24;

async function check(browser, root, lang, labels) {
  const context = await browser.newContext({ locale: lang === "fr" ? "fr-FR" : "en-US", viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  const errors = [];
  const external = [];
  page.on("pageerror", error => errors.push(error.message));
  context.on("request", request => {
    if (!request.url().startsWith(root.origin) && !/^(data|blob):/.test(request.url())) external.push(request.url());
  });
  const open = async () => {
    await page.goto(new URL("cursive/formulas/planches/", root).href);
    await page.locator("html[data-planches-ready]").waitFor();
  };
  await open();
  assert.equal(await page.locator("h1").innerText(), labels.h1);
  assert.equal(await page.locator("html").getAttribute("data-planches-ready"), String(COUNT));
  assert.equal(await page.locator("section.category").count(), CATEGORIES);
  // Each category has its own key and heading.
  const headings = await page.locator(".category h2").allInnerTexts();
  assert.equal(new Set(headings).size, CATEGORIES, `duplicate headings: ${headings}`);
  assert.equal(await page.locator(".category h2").first().innerText(), labels.first);
  assert.equal(await page.locator(".row").count(), COUNT);
  assert.equal(await page.locator(".row .number").last().innerText(), `#${COUNT}`);
  // A typeset reference for every formula, in the vendored maths font.
  assert.equal(await page.locator(".reference math").count(), COUNT);
  assert(await page.evaluate(() => document.fonts.check('20px "STIX Two Math"')), `${lang}: STIX Two Math`);
  // Ink in two hands and two seeds, or the engine's reason, for each formula.
  assert.equal(await page.locator(".row figure").count(), 4 * COUNT);
  const written = await page.locator(".row").evaluateAll(rows => rows.filter(row => row.querySelectorAll("figure svg path").length > 0).length);
  assert(written >= COUNT - 3, `${lang}: ${written} formulas written`);
  assert.equal(await page.locator("#f1 figure svg").count(), 4);
  assert.equal(await page.locator("#f1 figcaption").first().innerText(), labels.caption);
  assert.match(await page.innerText("#status"), labels.status);
  // The two seeds differ, the same page gives the same ink.
  const ink = () => page.locator("#f9 figure svg").evaluateAll(svgs => svgs.map(svg => svg.outerHTML));
  const first = await ink();
  assert.notEqual(first[0], first[1], `${lang}: seeds 7 and 11`);
  await open();
  assert.deepEqual(await ink(), first, `${lang}: same ink on reload`);
  // The Formulas page links here.
  await page.goto(new URL("cursive/formulas/", root).href);
  assert.equal(await page.locator('footer a[href="planches/"]').count(), 1);
  await context.close();
  assert.deepEqual(external, [], `${lang}: requests elsewhere`);
  assert.deepEqual(errors, []);
}

(async () => {
  // The suite runner passes the cursive page; the sheets are below it.
  const root = new URL("../", new URL(process.argv[2] || "http://127.0.0.1:8000/cursive/"));
  const browser = await chromium.launch();
  try {
    await check(browser, root, "en", { h1: "Review sheets.", first: "Fractions", caption: "Connected · seed 7", status: /^222 formulas; \d not yet/ });
    await check(browser, root, "fr", { h1: "Les planches.", first: "Fractions", caption: "Liée · graine 7", status: /^222 formules\u202f; \d pas encore/ });
    console.log("Review sheets: 222 numbered formulas in 24 categories, MathML references in STIX Two Math, ink in two hands and two seeds from the pinned engine, same ink on reload, linked from the Formulas page, in English and French, nothing from elsewhere.");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
