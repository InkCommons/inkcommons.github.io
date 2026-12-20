// Check the published generator assets under their site path.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");

(async () => {
  const root = new URL(process.argv[2] || "http://127.0.0.1:8000/");
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext();
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(root.href);
    await page.locator('a[href="generators/"]').click();
    await page.waitForURL(new URL("generators/", root).href);
    await page.waitForFunction(() => document.querySelector("#status").textContent === "Offline ready");
    await page.waitForFunction(() => document.querySelector("#stage").textContent.trim().length > 0);
    const scope = await page.evaluate(async () => (await navigator.serviceWorker.ready).scope);
    assert.equal(scope, new URL("generators/", root).href);
    const wasm = await context.request.get(new URL("generators/bindings_bg.wasm", root).href);
    assert.match(wasm.headers()["content-type"], /^application\/wasm/);
    await context.setOffline(true);
    await page.reload();
    await page.waitForFunction(() => document.querySelector("#stage").textContent.trim().length > 0);
    assert.deepEqual(errors, []);
    console.log("Generator link, WebAssembly, service worker scope and offline reload checked.");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
