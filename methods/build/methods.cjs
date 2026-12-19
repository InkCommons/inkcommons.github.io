// Check the "How it works" page (methods/) with a local server: it renders in
// English and French, the intake inbox walkthrough works with the keyboard and
// the mouse, nothing overflows at 360 px, the page makes no request outside
// its own origin, and neither the page nor its sources contain an internal
// name, a private path or an e-mail address.
const assert = require("node:assert/strict");
const { readFileSync, readdirSync } = require("node:fs");
const { join } = require("node:path");
const { chromium } = require("playwright");

const site = join(__dirname, "../..");
const UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;

// What the page must never contain, rendered or in its sources.
const DENYLIST = [
  /intra/i,
  /\blocalhost\b/i,
  /\b127\.0\.0\.1\b/,
  /\b(?:\d{1,3}\.){3}\d{1,3}\b/,
  /\.(?:local|lan|internal|corp|home\.arpa)\b/i,
  /inkcommons-private/i,
  /inkinbox/i,
  /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/,
];

function denied(text, where) {
  for (const pattern of DENYLIST) {
    const match = text.match(pattern);
    assert(!match, `${where} contains ${pattern}: ${match && match[0]}`);
  }
}

const sources = [
  ...readdirSync(join(site, "methods")).filter(name => /\.(html|js|css)$/.test(name)).map(name => join("methods", name)),
  "i18n/methods.js",
];

async function check(browser) {
  const root = new URL(process.argv[2] || "http://127.0.0.1:8000/");
  const url = new URL("methods/", root).href;
  for (const file of sources) denied(readFileSync(join(site, file), "utf8"), file);

  const errors = [];
  for (const [lang, locale, scheme] of [["en", "en-US", "light"], ["fr", "fr-FR", "dark"]]) {
    const context = await browser.newContext({ locale, colorScheme: scheme, viewport: { width: 1152, height: 840 } });
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    page.on("pageerror", e => errors.push(e.message));
    const outside = [];
    page.on("request", request => {
      const target = new URL(request.url());
      if (target.protocol !== "data:" && target.origin !== root.origin) outside.push(request.url());
    });
    page.on("response", r => { if (r.status() >= 400) errors.push(r.status() + " " + r.url()); });
    await page.goto(url);
    await page.locator('#walk[data-ink="ready"]').waitFor({ state: "attached" });

    // Renders in the language, with the demonstration label.
    assert.equal(await page.evaluate(() => document.documentElement.lang), lang);
    assert.equal(await page.locator("h1").innerText(), lang === "fr" ? "Nos méthodes." : "How it works.");
    assert.equal(await page.locator(".demo-badge").textContent(), lang === "fr" ? "Données de démonstration" : "Demonstration data");
    for (const id of ["capture", "recognition", "evaluation", "generation", "intake"]) {
      assert.equal(await page.locator("h2#" + id).count(), 1, id);
    }
    for (const svg of await page.locator(".diagram svg").all()) {
      assert.equal(await svg.getAttribute("role"), "img");
      assert((await svg.locator("title").textContent()).length > 20);
    }

    // Step 1: the upload, dated in UTC.
    const current = () => page.locator("#walk .steps button[aria-current=step]").getAttribute("data-step");
    assert.equal(await current(), "0");
    await page.click("#upload");
    await page.locator("#files li").nth(1).waitFor();
    for (const time of await page.locator("#files time").all()) assert.match(await time.getAttribute("datetime"), UTC);

    // Step 2 by keyboard: Next keeps the focus in the walkthrough.
    await page.locator("#next").focus();
    await page.keyboard.press("Enter");
    assert.equal(await current(), "1");
    assert.equal(await page.evaluate(() => document.activeElement.id), "s2-title");
    assert.equal(await page.locator('[data-zip="demo-capture-a.zip"]').getAttribute("data-result"), "filed");
    assert.equal(await page.locator('[data-zip="demo-capture-b.zip"]').getAttribute("data-result"), "set-aside");
    assert.equal(await page.locator('[data-zip="demo-capture-b.zip"] [data-ok="false"]').count(), 2);

    // Step 3: the viewer replays the ink.
    await page.click('#walk .steps button[data-step="2"]');
    const samples = page.locator("#viewer .sample");
    assert.equal(await samples.count(), 4);
    for (const sample of await samples.all()) assert(await sample.locator("path.stroke").count() > 2);
    await samples.first().locator(".replay").click();
    await page.locator('#viewer .sample svg[data-state="done"]').first().waitFor();

    // Step 4: readings, errors and line boxes.
    await page.click("#next");
    assert.deepEqual(await page.locator("#analysis .sample").evaluateAll(nodes => nodes.map(n => n.dataset.errors)), ["0", "1", "1", "1"]);
    assert.equal(await page.locator('#analysis [data-sample="demo-l-0001"] rect.line-box').count(), 2);
    assert.equal(await page.locator('#analysis [data-sample="demo-f-0001"] math').count(), 1);
    await page.click("#boxes");
    assert.equal(await page.locator("#analysis rect.line-box").count(), 0);

    // Step 5: the test sample is locked, the others can be routed.
    await page.click("#next");
    const formula = page.locator("#routing select#route-demo-f-0001");
    assert(await formula.isDisabled());
    assert.equal(await formula.inputValue(), "eval");
    await page.selectOption("#route-demo-w-0002", "exclude");
    await page.click("#record");

    // Step 6: an append-only registry in UTC; the latest decision wins.
    await page.click("#next");
    assert.equal(await current(), "5");
    assert.equal(await page.locator("#registry tbody tr").count(), 4);
    await page.click("#prev");
    await page.selectOption("#route-demo-w-0002", "train");
    await page.click("#record");
    await page.click("#next");
    const rows = page.locator("#registry tbody tr");
    assert.equal(await rows.count(), 8);
    assert.equal(await page.locator('#registry tr[data-current="false"]').count(), 4);
    for (const time of await page.locator("#registry time").all()) assert.match(await time.getAttribute("datetime"), UTC);
    const splits = await rows.evaluateAll(nodes => nodes.map(n => n.cells[3].textContent));
    assert.deepEqual(splits.slice(4), ["eval-private", "—", "test", "eval-private"]);

    // Step 7: erasure, the last step; its proof lines carry no ink, name or address.
    await page.click("#next");
    assert.equal(await current(), "6");
    assert(await page.locator("#next").isDisabled());
    assert.equal(await page.locator("#erasures tbody tr").count(), 2);
    for (const time of await page.locator("#erasures time").all()) assert.match(await time.getAttribute("datetime"), UTC);

    // No horizontal scroll at 360 px, on every step.
    await page.setViewportSize({ width: 360, height: 740 });
    for (let step = 0; step < 7; step++) {
      await page.click(`#walk .steps button[data-step="${step}"]`);
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${lang} step ${step + 1} overflows at 360 px`);
    }

    // The rendered page, after the whole walkthrough, has nothing denied.
    denied(await page.content(), lang + " page");
    denied(await page.locator("body").innerText(), lang + " text");
    assert.deepEqual(outside, [], lang + " requests outside the site");
    await context.close();
  }
  assert.deepEqual(errors, []);
  console.log("How it works: English and French, seven walkthrough steps, 360 px and denylist checked.");
}

(async () => {
  const browser = await chromium.launch();
  try { await check(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error.message.slice(0, 1200)); process.exitCode = 1; });
