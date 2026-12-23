// Deep links on the recognition demo: lang, type and debug. The model is
// blocked, so this runs offline and in CI.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");

(async () => {
  const browser = await chromium.launch();
  const root = new URL(process.argv[2] || "http://127.0.0.1:8000/");
  const errors = [];
  const context = await browser.newContext({ permissions: ["clipboard-read", "clipboard-write"], locale: "en-GB" });
  // Keep the model and its language models out of this check.
  await context.route(/huggingface\.co|\/model\//, (route) => route.abort());
  async function open(query) {
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(new URL("recognition/demo/" + query, root).href);
    await page.locator("#copy-link").waitFor();
    return page;
  }
  const values = (page) =>
    page.evaluate(() => [document.querySelector("#language").value, document.querySelector("#output-type").value]);
  try {
    let page = await open("?lang=fr&type=number&debug=1");
    assert.deepEqual(await values(page), ["fr", "number"]);
    // debug=1 shows the panel for this visit without changing the saved choice.
    assert.ok(await page.isChecked("#debug-mode"));
    assert.ok(await page.locator("#debug").isVisible());
    const saved = () => page.evaluate(() => localStorage.getItem("inkcommons-recognition-debug"));
    assert.equal(await saved(), null);
    await page.selectOption("#output-type", "inline-math");
    let query = new URLSearchParams(await page.evaluate(() => location.search));
    assert.equal(query.get("type"), "inline-math");
    assert.equal(query.get("lang"), "fr");
    await page.selectOption("#output-type", "auto");
    query = new URLSearchParams(await page.evaluate(() => location.search));
    assert.equal(query.get("type"), null);
    await page.click("#copy-link");
    await page.waitForFunction(() => document.querySelector("#link-status").textContent);
    const copied = new URL(await page.evaluate(() => navigator.clipboard.readText()));
    assert.equal(copied.pathname, new URL("recognition/demo/", root).pathname);
    assert.equal(copied.searchParams.get("lang"), "fr");
    await page.close();
    page = await open("?type=formula&reader=279&lang=fr&debug=1");
    await page.selectOption("#formula-reader", "classic");
    await page.click("#copy-link");
    await page.waitForFunction(() => document.querySelector("#link-status").textContent);
    const classic = new URL(await page.evaluate(() => navigator.clipboard.readText()));
    assert.equal(classic.searchParams.get("reader"), "classic");
    assert.equal(classic.searchParams.get("type"), "formula");
    assert.equal(classic.searchParams.get("lang"), "fr");
    assert.equal(classic.searchParams.get("debug"), "1");
    await page.close();
    // debug=0 hides the panel even when it was turned on before.
    page = await open("?lang=fr&debug=1");
    await page.uncheck("#debug-mode");
    await page.check("#debug-mode");
    assert.equal(await page.evaluate(() => localStorage.getItem("inkcommons-recognition-debug")), "on");
    assert.equal(new URLSearchParams(await page.evaluate(() => location.search)).get("debug"), "1");
    await page.close();
    page = await open("?debug=0");
    assert.ok(!(await page.isChecked("#debug-mode")));
    assert.ok(await page.locator("#debug").isHidden());
    await page.close();
    // Without lang in the address, choosing a language stays out of it.
    page = await open("");
    await page.selectOption("#language", "fr");
    await page.selectOption("#output-type", "text");
    query = new URLSearchParams(await page.evaluate(() => location.search));
    assert.equal(query.get("lang"), null);
    assert.equal(query.get("type"), "text");
    await page.close();
    // Invalid values fall back to the interface language and automatic reading.
    page = await open("?lang=de&type=zzz&debug=maybe");
    assert.deepEqual(await values(page), ["en", "auto"]);
    // An invalid debug value keeps the remembered choice.
    assert.ok(await page.isChecked("#debug-mode"));
    assert.equal(await page.evaluate(() => location.search), "?lang=de&type=zzz&debug=maybe");
    await page.close();
    assert.deepEqual(errors, []);
    console.log("Demo language, output type, debug and copied link passed.");
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
