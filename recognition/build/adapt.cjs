// Requires the ignored preview bundle. All strokes and corrections are synthetic.
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { chromium } = require("playwright");
const { drawHi } = require("./ink.cjs");

async function check(browser) {
  const root = process.argv[2] || "http://127.0.0.1:8000/";
  const context = await browser.newContext({ viewport: { width: 1152, height: 840 } });
  context.setDefaultTimeout(15000);
  const errors = [];
  const page = await context.newPage();
  const other = await context.newPage();
  const requests = [];
  context.on("request", request => requests.push(request.url()));
  for (const tab of [page, other]) {
    tab.on("pageerror", error => errors.push(error.message));
    await tab.goto(new URL("recognition/adapt/?local", root).href);
    assert(await tab.isHidden("#pad"));
    assert(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    if (tab === other) await tab.selectOption("#list", "fr");
    await tab.click("#start");
    await tab.waitForSelector("#pad");
    const lm = tab === other ? "fr-4.lm" : "en-4.lm";
    assert.deepEqual(requests.filter(url => url.endsWith(".lm")), [new URL("recognition/demo/model/lm/" + lm, root).href]);
    requests.length = 0;
  }
  assert.equal(await other.innerText("#word"), "été");
  await context.setOffline(true);

  const read = async tab => {
    await tab.waitForSelector("#adapted span");
    return tab.innerText("#adapted");
  };
  const saved = () => page.evaluate(async () => {
    const { withStore } = await import("./store.js");
    return withStore(store => store.list());
  });
  const results = [];
  for (const word of ["hello", "world", "little"]) {
    assert.equal(await page.innerText("#word"), word);
    assert(await page.isDisabled("#confirm"));
    // Reuse the same query so the scores isolate the effect of each update.
    await drawHi(page);
    const before = await read(page);
    const base = await page.innerText("#base");
    assert.match(base, /^hi\s+Score/);
    if (!results.length) results.push(base);
    assert.equal(base, results[0]);
    assert.equal(before, results.at(-1));
    if (word === "hello") {
      assert.equal(await page.inputValue("#reference"), "hello");
      await page.fill("#reference", " ");
      assert(await page.isDisabled("#confirm"));
      await page.fill("#reference", "🖋");
      await page.click("#confirm");
      await page.getByText(/Couldn’t use this example/).waitFor();
      assert.equal(await read(page), base);
      assert(await page.isDisabled("#rollback"));
    }
    await page.fill("#reference", word);
    await page.click("#confirm");
    await page.getByText(new RegExp(results.length + " of 28 updates")).waitFor();
    results.push(await read(page));
    assert.notEqual(results.at(-1), before);
    assert.equal(await page.innerText("#base"), base);
    assert(await page.isDisabled("#confirm"));
    if (word !== "little") await page.click("#next");
  }
  assert.deepEqual(await page.evaluate(() => indexedDB.databases()), []);
  assert.deepEqual(requests, []);
  await context.setOffline(false);
  // A failed download must preserve the ink and the unsaved run.
  await context.route("**/fr-4.lm", route => route.abort(), { times: 1 });
  await page.selectOption("#list", "fr");
  await page.getByText(/Couldn’t load that language/).waitFor();
  assert.equal(await page.inputValue("#list"), "en");
  assert.equal(await read(page), results[3]);
  await page.selectOption("#list", "fr");
  await page.getByText("été", { exact: true }).waitFor();
  const frenchLM = new URL("recognition/demo/model/lm/fr-4.lm", root).href;
  assert.deepEqual(requests, [frenchLM, frenchLM]);
  requests.length = 0;
  await context.setOffline(true);
  await drawHi(page);
  const beforeUndo = await read(page);
  assert.match(await page.innerText("#base"), /^hi\s+Score 0\.604$/);
  assert.notEqual(beforeUndo, await page.innerText("#base"));
  await page.click("#rollback");
  await page.getByText(/2 of 28 updates/).waitFor();
  const french = await read(page);
  assert.notEqual(french, beforeUndo);
  assert(await page.isDisabled("#rollback"));

  // Teach the French prompt in the same run and undo it from the English list.
  assert.equal(await page.inputValue("#reference"), "été");
  await page.click("#confirm");
  await page.getByText(/3 of 28 updates/).waitFor();
  assert.notEqual(await read(page), french);
  assert.deepEqual(await page.evaluate(() => indexedDB.databases()), []);
  await page.selectOption("#list", "en");
  await page.getByText("hello", { exact: true }).waitFor();
  await drawHi(page);
  assert.notEqual(await read(page), results[2]);
  await page.click("#rollback");
  await page.getByText(/2 of 28 updates/).waitFor();
  assert.equal(await read(page), results[2]);
  assert(await page.isDisabled("#rollback"));

  await page.click("#save");
  await page.getByText("Saved on this device.").waitFor();
  assert.equal((await saved()).length, 1);
  const pending = page.waitForEvent("download");
  await page.click("#export");
  const file = await pending;
  assert.equal(file.suggestedFilename(), "writer.icwa");
  const buffer = readFileSync(await file.path());
  assert.equal(buffer.length, 65132);
  assert.equal(buffer.toString("ascii", 0, 4), "ICWA");

  await page.getByRole("radio", { name: "Dark" }).check();
  await page.setViewportSize({ width: 360, height: 800 });
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.click("#reset");
  await page.getByText(/Back to the base/).waitFor();
  assert.equal(await read(page), results[0]);
  assert(await page.isDisabled("#save"));

  await page.click("#load");
  await page.getByText(/Loaded the saved/).waitFor();
  assert.equal(await read(page), results[2]);
  assert(await page.isDisabled("#rollback"));
  await page.click("#reset");
  await page.getByText(/Back to the base/).waitFor();
  const upload = bytes => page.setInputFiles("#file", {
    name: "writer.icwa", mimeType: "application/vnd.inkcommons.writer-adapter", buffer: bytes,
  });
  await upload(buffer);
  await page.getByText(/Imported into this tab/).waitFor();
  assert.equal(await read(page), results[2]);
  buffer[84] ^= 1;
  await upload(buffer);
  await page.getByText(/Couldn’t import/).waitFor();
  assert.equal(await read(page), results[2]);

  // A second tab can load the same head, and deletion revokes both sessions.
  await other.click("#load");
  await other.getByText(/Loaded the saved/).waitFor();
  await drawHi(other);
  assert.equal(await read(other), french);
  await page.click("#save");
  await page.getByText("Saved on this device.").waitFor();
  await other.click("#save");
  await other.getByText(/saved copy changed/).waitFor();
  page.once("dialog", dialog => dialog.accept());
  await page.click("#delete");
  await page.getByText(/Adapters deleted/).waitFor();
  await other.getByText(/another tab/).waitFor();
  assert(await page.isHidden("#pad"));
  assert(await other.isHidden("#pad"));
  assert.deepEqual(await saved(), []);
  assert.deepEqual(requests, []);
  assert.deepEqual(errors, []);
  console.log("Offline adaptation, language switching, undo, reset, file transfer and IndexedDB lifecycle passed.");
}

(async () => {
  const browser = await chromium.launch();
  try { await check(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
