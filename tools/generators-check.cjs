// Check the published generator assets under their site path.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { readFile } = require("node:fs/promises");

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
    await page.waitForSelector("#symlg:visible:enabled");
    const zipDownload = page.waitForEvent("download");
    await page.click("#symlg");
    const zip = await zipDownload;
    assert.match(zip.suggestedFilename(), /\.zip$/);
    assert.equal((await readFile(await zip.path())).subarray(0, 4).toString("hex"), "504b0304");
    await page.fill("#count", "1");
    await page.click("#go");
    await page.waitForSelector("#go:enabled");
    await page.waitForSelector("#symlg:visible:enabled");
    const downloading = page.waitForEvent("download");
    await page.click("#symlg");
    const download = await downloading;
    assert.match(download.suggestedFilename(), /\.lg$/);
    const graph = await readFile(await download.path(), "utf8");
    assert.match(graph, /^O, /m);
    for (const line of graph.split("\n").filter(line => line.startsWith("O, "))) {
      assert.equal(line.split(",").length, 4, "layout reference must not contain strokes");
    }
    assert.deepEqual(errors, []);
    console.log("Generator link, WebAssembly, service worker scope, offline reload and SymLG downloads checked.");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
