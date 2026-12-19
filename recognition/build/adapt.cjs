// Requires the ignored preview bundle. All strokes and corrections are synthetic.
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { chromium } = require("playwright");
const { drawHi, drawEte } = require("./ink.cjs");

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
    // "How are you writing?" is answered before starting, as on Capture and Evaluate.
    assert(await tab.isDisabled("#start"));
    assert.equal(await tab.innerText("#start-hint"), "Confirm how you are writing.");
    if (tab === other) {
      await tab.selectOption("#list", "fr");
      await tab.getByRole("radio", { name: "Graphics tablet without a screen" }).check();
    } else {
      await tab.check("#input-confirm");
      await context.route("**/fr-4.lm", route => route.abort(), { times: 1 });
      await tab.click("#start");
      await tab.getByText(/Couldn’t start/).waitFor();
      requests.length = 0;
    }
    await tab.click("#start");
    await tab.waitForSelector("#pad");
    assert.deepEqual(requests.filter(url => url.endsWith(".lm")).sort(),
      ["en", "fr"].map(lang => new URL(`recognition/demo/model/lm/${lang}-4.lm`, root).href));
    requests.length = 0;
    for (const id of ["result", "next", "confirm", "rollback", "reference", "base", "reset"]) {
      assert(await tab.isHidden("#" + id), id);
    }
    assert.equal(await tab.evaluate(() => document.activeElement.id), "task");
  }
  await context.setOffline(true);

  const read = async tab => {
    await tab.locator("#adapted span").waitFor({ state: "attached" });
    return tab.innerText("#adapted");
  };
  const counts = async (tab, tried, correct, learned, recent) => {
    assert.deepEqual(await tab.locator("#counts dd").allTextContents(),
      [String(tried), correct, String(learned), recent]);
  };
  const feedback = async (tab, expected) => {
    await tab.getByText(expected, { exact: true }).waitFor();
  };
  const focused = async (tab, id) => assert.equal(await tab.evaluate(() => document.activeElement.id), id);
  const saved = () => page.evaluate(async () => {
    const { withStore } = await import("./store.js");
    return withStore(store => store.list());
  });
  // The actual French reader gets this word right. Advancing must not train.
  await other.setViewportSize({ width: 360, height: 800 });
  await counts(other, 0, "0", 0, "—");
  assert.equal(await other.innerText("#pen-mouse"), "");
  await drawEte(other);
  // A graphics tablet whose pen reaches the browser as a mouse: a hint, not a block.
  assert.equal(await other.innerText("#pen-mouse"), "Your pen strokes are reaching the browser as mouse input, " +
    "so pressure is lost. Check your tablet driver settings (pen mode, absolute mode), or reconnect the tablet, then reload.");
  await feedback(other, "Read correctly ✓ «été»");
  await counts(other, 1, "1 (100%)", 0, "100%");
  assert(await other.isHidden("#confirm"));
  assert(await other.isHidden("#reference"));
  await other.click("#next");
  await focused(other, "task");
  assert(await other.isDisabled("#save"));
  assert(await other.isHidden("#rollback"));

  // An accent written over the t instead of the last e: the M2.8 preview
  // reads it as été, which is not the prompt.
  const ambiguous = () => drawEte(other, [[96, 40], [103, 33]]);
  await ambiguous();
  await feedback(other, "Read as «été», expected «élève»");
  assert(await other.isHidden("#next"));
  assert(await other.isVisible("#skip"));
  await other.click("#rewrite");
  await focused(other, "task");
  assert.equal(await other.innerText("#word"), "élève");
  assert(await other.isDisabled("#clear"));
  assert(await other.isHidden("#result"));
  await ambiguous();
  await other.click("#correct");
  await focused(other, "reference");
  assert.equal(await other.inputValue("#reference"), "élève");
  await other.fill("#reference", " ");
  assert(await other.isDisabled("#confirm"));
  await other.fill("#reference", "🖋");
  await other.click("#confirm");
  await other.getByText(/Couldn’t use this example/).waitFor();
  assert(await other.isHidden("#rollback"));
  await other.fill("#reference", "été".normalize("NFD"));
  assert(await other.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await other.click("#confirm");
  // One head update is enough for the M2.8 preview on this ink.
  await feedback(other, "Now read as «été» ✓");
  await focused(other, "next");
  assert(await other.isHidden("#reference"));
  assert(await other.isHidden("#confirm"));
  await counts(other, 2, "1 (50%)", 1, "50%");
  await other.click("#rollback");
  await feedback(other, "Read as «été», expected «élève»");
  await counts(other, 2, "1 (50%)", 0, "50%");

  // Test canonical equivalence and case with two additional test prompts.
  await other.evaluate(async () => {
    const { lists } = await import("../prompts.js");
    lists.fr.splice(2, 0, "été".normalize("NFD"), "Été");
  });
  await other.click("#skip");
  await drawEte(other);
  await feedback(other, "Read correctly ✓ «été»");
  await other.click("#next");
  await drawEte(other);
  await feedback(other, "Read as «été», expected «Été»");
  for (let i = 5; i <= 11; i++) {
    await other.click("#skip");
    await drawHi(other);
    await other.waitForSelector("#confirm");
  }
  await counts(other, 11, "2 (18%)", 0, "10%");
  await other.click("#skip");
  await other.click("#skip");
  await counts(other, 11, "2 (18%)", 0, "10%");

  const results = [];
  await page.click("#details summary");
  for (const word of ["hello", "world", "little"]) {
    assert.equal(await page.innerText("#word"), word);
    assert(await page.isHidden("#confirm"));
    // Reuse the same query so the scores isolate the effect of each update.
    await drawHi(page);
    const before = await read(page);
    const base = await page.innerText("#base");
    assert.match(base, /^hi\s+Score/);
    if (!results.length) results.push(base);
    assert.equal(base, results[0]);
    assert.equal(before, results.at(-1));
    assert(await page.isHidden("#reference"));
    if (word === "hello") await feedback(page, "Read as «hi», expected «hello»");
    await page.click("#confirm");
    await page.waitForSelector("#next");
    assert.equal(await page.innerText("#hint"), `You taught the reader «${word}».`);
    await counts(page, results.length, "0 (0%)", results.length, "0%");
    assert.equal(await page.innerText("#result"),
      `Still read as «${(await read(page)).split("\n")[0]}», keep going.`);
    results.push(await read(page));
    assert.notEqual(results.at(-1), before);
    assert.equal(await page.innerText("#base"), base);
    assert(await page.isDisabled("#confirm"));
    if (word !== "little") await page.click("#next");
  }
  assert.deepEqual(await page.evaluate(() => indexedDB.databases()), []);
  assert.deepEqual(requests, []);
  await page.selectOption("#list", "fr");
  assert.equal(await page.innerText("#word"), "été");
  await counts(page, 3, "0 (0%)", 3, "0%");
  await drawHi(page);
  const beforeUndo = await read(page);
  assert.match(await page.innerText("#base"), /^hi\s+Score 0\.857$/);
  assert.notEqual(beforeUndo, await page.innerText("#base"));
  await page.click("#rollback");
  await page.locator("#rollback").waitFor({ state: "hidden" });
  const french = await read(page);
  assert.notEqual(french, beforeUndo);
  assert(await page.isHidden("#rollback"));

  // Teach the French prompt in the same run and undo it from the English list.
  await page.click("#confirm");
  await page.waitForSelector("#next");
  assert.equal(await page.innerText("#hint"), "You taught the reader «été».");
  assert.notEqual(await read(page), french);
  assert.deepEqual(await page.evaluate(() => indexedDB.databases()), []);
  await page.selectOption("#list", "en");
  await page.getByText("hello", { exact: true }).waitFor();
  await drawHi(page);
  assert.notEqual(await read(page), results[2]);
  await page.click("#rollback");
  await page.locator("#rollback").waitFor({ state: "hidden" });
  assert.equal(await read(page), results[2]);
  assert(await page.isHidden("#rollback"));

  await counts(page, 5, "0 (0%)", 2, "0%");
  await page.click("#personal summary");
  // A copy saved for an earlier base model is refused with an explanation.
  await page.evaluate(async () => {
    // Let the pilot's own store create the database, then add a foreign entry.
    const { withStore } = await import("./store.js");
    await withStore(store => store.list());
    await new Promise((resolve, reject) => {
      const open = indexedDB.open("inkcommons-writer", 1);
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        try {
          const tx = open.result.transaction("adapters", "readwrite");
          tx.objectStore("adapters").add({ profile: "demo", baseHash: "0".repeat(64), bytes: new Uint8Array(8) });
          tx.oncomplete = () => { open.result.close(); resolve(); };
          tx.onabort = () => reject(tx.error);
        } catch (error) {
          open.result.close();
          reject(error);
        }
      };
    });
  });
  page.once("dialog", dialog => dialog.accept());
  await page.click("#load");
  await page.getByText(/saved adapter was made for an earlier preview model/).waitFor();
  assert.equal(await read(page), results[2]);
  await page.evaluate(async () => {
    const { withStore } = await import("./store.js");
    await withStore(async store => {
      for (const entry of await store.list()) await store.delete(entry);
    });
  });
  await page.click("#save");
  await page.getByText("Saved on this device.").waitFor();
  assert.equal((await saved()).length, 1);
  const pending = page.waitForEvent("download");
  await page.click("#export");
  const file = await pending;
  assert.equal(file.suggestedFilename(), "writer.icwa");
  const buffer = readFileSync(await file.path());
  // 116 + 4 × 129 × 133 classes (ADR 0018, ADR 0028).
  assert.equal(buffer.length, 68744);
  assert.equal(buffer.toString("ascii", 0, 4), "ICWA");

  await page.getByRole("radio", { name: "Dark" }).check();
  await page.setViewportSize({ width: 360, height: 800 });
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.click("#reset");
  await page.getByText(/Back to the base/).waitFor();
  assert.equal(await read(page), results[0]);
  await counts(page, 0, "0", 0, "—");
  assert(await page.isDisabled("#save"));

  await page.click("#load");
  await page.getByText(/Loaded the saved/).waitFor();
  assert.equal(await read(page), results[2]);
  assert(await page.isHidden("#rollback"));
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
  const earlier = Buffer.from(buffer);
  earlier[8] ^= 1; // Another base model's hash.
  await upload(earlier);
  await page.getByText(/This adapter was made for an earlier preview model/).waitFor();
  assert.equal(await read(page), results[2]);

  // A second tab can load the same head, and deletion revokes both sessions.
  await other.click("#personal summary");
  await other.click("#details summary");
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
  console.log("Guided reading, learning, progress, offline switching, undo, reset, files and IndexedDB passed.");
}

(async () => {
  const browser = await chromium.launch();
  try { await check(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
