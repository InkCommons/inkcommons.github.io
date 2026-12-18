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
    const debug = page.locator("#debug-mode");
    if (await debug.count()) await page.waitForFunction(() => document.querySelector("#debug-mode").checked);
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
    // Invalid values fall back to the interface language and automatic reading.
    page = await open("?lang=de&type=zzz&debug=maybe");
    assert.deepEqual(await values(page), ["en", "auto"]);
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
