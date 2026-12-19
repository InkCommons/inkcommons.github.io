// The adapt step of Evaluate recognition with the real preview model.
// Requires the ignored preview bundle (`just fetch-model`). Synthetic ink only.
// A rebuild with its held-out split, the readings before and after, the
// adapter's checksum in the contribution ZIP (never the .icwa itself), the
// .icwa download, saving, loading and reset, and the refusal of an adapter
// made for the M2.8 preview.
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { readFileSync } = require("node:fs");
const { execFileSync } = require("node:child_process");
const { chromium } = require("playwright");
const { hi, ete } = require("./ink.cjs");

function unzip(path) {
  return JSON.parse(execFileSync("python3", ["-c", `
import json, sys, zipfile
with zipfile.ZipFile(sys.argv[1]) as archive:
    print(json.dumps({f: archive.read(f).decode() for f in archive.namelist()}))
`, path], { encoding: "utf8" }));
}

async function check(browser) {
  const root = process.argv[2] || "http://127.0.0.1:8000/";
  const context = await browser.newContext({ viewport: { width: 1152, height: 900 }, locale: "en-US" });
  context.setDefaultTimeout(120000);
  const errors = [];
  const page = await context.newPage();
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => message.type() === "error" && errors.push(message.text()));
  page.on("dialog", dialog => dialog.accept());

  await page.goto(new URL("recognition/evaluate/?local&lang=en&set=words&size=10&seed=7&adapt=1", root).href);
  await page.getByText("Model ready.").waitFor();
  await page.check("#input-confirm");
  await page.click("#start");
  // Five prompts, written with two synthetic shapes, bent a little each time
  // so no two inks share a shape (the rebuild refuses one ink with two
  // texts, whatever its position and size). The score does not matter here.
  const pad = page.locator("#pad");
  for (let i = 0; i < 5; i++) {
    await pad.scrollIntoViewIfNeeded();
    const box = await pad.boundingBox();
    for (const [[x0, y0], ...rest] of (i % 2 ? ete() : hi())) {
      await page.mouse.move(box.x + x0 + 7 * i, box.y + y0);
      await page.mouse.down();
      for (const [j, [x, y]] of rest.entries()) await page.mouse.move(box.x + x + 7 * i, box.y + y + (j * 3 + i * 2) % 5);
      await page.mouse.up();
    }
    await page.click("#read");
    await page.waitForFunction(n => document.querySelector("#counts").textContent.startsWith(String(n)), i + 1);
  }
  await page.click("#finish");
  await page.locator("#results").waitFor();
  // An adapter bound to the M2.8 preview (ADR 0018: the base weights' SHA-256
  // at bytes 8–40), saved in this browser or imported as a file, is refused
  // with an explanation and leaves the base model working.
  const m28 = "1dba15855c0857e03d73d835f5e6ba1c6c1e04087c786ee0942fd7948860fdd3";
  const oldAdapter = Buffer.concat([Buffer.from("ICWA"), Buffer.from([1, 0, 0, 0]), Buffer.from(m28, "hex"), Buffer.alloc(64)]);
  await page.evaluate(async ([baseHash, bytes]) => {
    const { openAdapterStore } = await import("/recognition/demo/persistence.mjs");
    const store = await openAdapterStore();
    try {
      await store.save("demo", { baseHash, exportBytes: async () => new Uint8Array(bytes) }, null);
    } finally {
      store.close();
    }
  }, [m28, [...oldAdapter]]);
  await page.click("#personal > summary");
  const outdated = "This adapter was made for another model. Adapt again with this run to start fresh.";
  await page.click("#adapter-load");
  await page.waitForFunction(text => document.querySelector("#adapter-status").textContent === text, outdated);
  await page.$eval("#adapter-status", status => { status.textContent = ""; });
  await page.setInputFiles("#adapter-file", { name: "m28.icwa", mimeType: "application/octet-stream", buffer: oldAdapter });
  await page.waitForFunction(text => document.querySelector("#adapter-status").textContent === text, outdated);
  assert(await page.isHidden("#adapt-report"));
  await page.click("#personal > summary");
  assert.equal(await page.getAttribute("#adaptation", "open"), "");
  assert.equal(await page.innerText("#adapt-plan"), "3 prompts will train your adapter and 2 will be held out to measure it.");
  await page.click("#adapt");
  await page.waitForFunction(() => !document.querySelector("#adapt").disabled ||
    /failed|couldn’t/.test(document.querySelector("#adapt-status").textContent));
  assert.equal(await page.innerText("#adapt-status"), "Done. Compare the readings before and after below.");
  assert.equal(await page.innerText("#adapt-split"),
    "Split: 3 prompts trained the adapter, 2 were held out. Only the held-out prompts measure it.");
  assert.match(await page.innerText("#adapt-heldout-after"), /^\d of 2 exact · character error rate [\d.]+%$/);
  assert.match(await page.innerText("#adapt-verdict"), /^On the held-out prompts, /);
  const split = await page.$$eval("#adapt-table tbody tr", rows => rows.map(r => r.dataset.split));
  assert.equal(split.length, 5);
  assert.equal(split.filter(s => s === "heldout").length, 2);

  // The personal adapter: an .icwa v1 file bound to this base model.
  await page.click("#personal > summary");
  if (process.env.ADAPT_SHOT) await page.locator("#adaptation").screenshot({ path: process.env.ADAPT_SHOT });
  let pending = page.waitForEvent("download");
  await page.click("#adapter-export");
  const icwa = readFileSync(await (await pending).path());
  assert.equal(icwa.subarray(0, 4).toString("latin1"), "ICWA");
  const checksum = createHash("sha256").update(icwa).digest("hex");

  // The contribution ZIP keeps each adapted reading with the adapter's
  // SHA-256 and the split, and never the adapter.
  // Open whatever the score: a low score opens it already.
  await page.$eval("#help", details => { details.open = true; });
  await page.check("#evaluation");
  await page.check("#licence");
  const exportZip = async () => {
    const pending = page.waitForEvent("download");
    await page.click("#export");
    const path = await (await pending).path();
    return { files: unzip(path), bytes: readFileSync(path) };
  };
  let zip = await exportZip();
  assert(Object.keys(zip.files).every(name => !name.endsWith(".icwa")));
  const manifest = JSON.parse(zip.files["manifest.json"]);
  assert.deepEqual(manifest.samples.map(s => s.adaptedReading.split), split);
  for (const { reading, adaptedReading } of manifest.samples) {
    assert.equal(adaptedReading.adapter, checksum);
    assert.deepEqual(adaptedReading.model, reading.model);
    assert.deepEqual(adaptedReading.decoding, reading.decoding);
  }
  // The recognition reader accepts it.
  assert.equal(await page.evaluate(async bytes => {
    const { readCaptureZip } = await import("/recognition/demo/collection.mjs");
    return (await readCaptureZip(new Uint8Array(bytes))).samples.filter(s => s.adaptedReading).length;
  }, [...zip.bytes]), 5);

  // Save, reset, load: the saved adapter reads every prompt held out.
  await page.click("#adapter-save");
  await page.getByText("Adapter saved in this browser.").waitFor();
  await page.click("#adapter-reset");
  await page.getByText("Back to the base model. The readings after adaptation are cleared.").waitFor();
  assert(await page.isHidden("#adapt-report"));
  zip = await exportZip();
  assert(JSON.parse(zip.files["manifest.json"]).samples.every(s => !("adaptedReading" in s)));
  await page.click("#adapter-load");
  await page.getByText("Saved adapter loaded.").waitFor();
  assert.equal(await page.innerText("#adapt-split"), "This adapter was not trained on this run: all 5 prompts are held out.");
  zip = await exportZip();
  assert(JSON.parse(zip.files["manifest.json"]).samples
    .every(s => s.adaptedReading.split === "heldout" && s.adaptedReading.adapter === checksum));
  await page.click("#adapter-delete");
  await page.getByText("Your saved adapters and kept examples were deleted from this browser.").waitFor();
  await page.click("#adapter-load");
  await page.getByText("No adapter is saved in this browser.").waitFor();

  assert.deepEqual(errors, []);
  await context.close();
  console.log("Adapt step with the preview model: M2.8 adapter refused, rebuild, held-out split, .icwa checksum in the ZIP, save, load and reset passed.");
}

(async () => {
  const browser = await chromium.launch();
  try { await check(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
