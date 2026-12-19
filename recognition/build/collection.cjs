// Local preview only. All ZIPs and pad input use synthetic ink.
const assert = require("node:assert/strict");
const { mkdirSync, readFileSync } = require("node:fs");
const { chromium } = require("playwright");
const { hi, ete, drawHi, drawEte } = require("./ink.cjs");

const sample = (points, text, scale = 1, offset = 0) => ({
  text,
  strokes: points.map(stroke => ({
    pointerType: "pen",
    points: stroke.map(([x, y], i) => ({ x: x * scale + offset, y, t: 10 * i, pressure: offset ? 0.3 : 0.8 })),
  })),
});

// A synthetic capture written before contributor choices (manifest v1, "hi").
const captureV1 = Buffer.from(
  "UEsDBAoAAAAAAAAAIQAvMVFYnwIAAJ8CAAAPAAAAd29yZC0wMDAxLmlua21sPD94bWwgdmVyc2lvbj0iMS4wIiBlbmNvZGlu" +
  "Zz0iVVRGLTgiPz4KPGluayB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMy9JbmtNTCI+CiAgPGNvbnRleHQ+CiAgICA8" +
  "dHJhY2VGb3JtYXQ+CiAgICAgIDxjaGFubmVsIG5hbWU9IlgiIHR5cGU9ImRlY2ltYWwiLz4KICAgICAgPGNoYW5uZWwgbmFt" +
  "ZT0iWSIgdHlwZT0iZGVjaW1hbCIvPgogICAgICA8Y2hhbm5lbCBuYW1lPSJUIiB0eXBlPSJkZWNpbWFsIiB1bml0cz0ibXMi" +
  "Lz4KICAgICAgPGNoYW5uZWwgbmFtZT0iRiIgdHlwZT0iZGVjaW1hbCIvPgogICAgPC90cmFjZUZvcm1hdD4KICA8L2NvbnRl" +
  "eHQ+CiAgPGFubm90YXRpb24gdHlwZT0idHJ1dGgiPmhpPC9hbm5vdGF0aW9uPgogIDxhbm5vdGF0aW9uIHR5cGU9InNvdXJj" +
  "ZSI+aW5rY29tbW9ucy1jYXB0dXJlPC9hbm5vdGF0aW9uPgogIDxhbm5vdGF0aW9uIHR5cGU9Imxhbmd1YWdlIj5lbjwvYW5u" +
  "b3RhdGlvbj4KICA8YW5ub3RhdGlvbiB0eXBlPSJpbmtjb21tb25zLXByb2ZpbGUiIGVuY29kaW5nPSJhcHBsaWNhdGlvbi9q" +
  "c29uIj57InZlcnNpb24iOjEsInRyYWNlSWRzIjpbInQwIl0sInRydXRoU3BhbnMiOltdLCJyZWNvZ25pdGlvbiI6bnVsbH08" +
  "L2Fubm90YXRpb24+CiAgPHRyYWNlIHhtbDppZD0idDAiPjEgMiAwIDAuNSwgMyAxIDQgMDwvdHJhY2U+CjwvaW5rPgpQSwME" +
  "CgAAAAAAAAAhAL1pekUNAAAADQAAAAgAAAByZWZzLnRzdndvcmQtMDAwMQloaQpQSwMECgAAAAAAAAAhADCvMQ2NAQAAjQEA" +
  "AA0AAABtYW5pZmVzdC5qc29uewogICJ2ZXJzaW9uIjogMSwKICAibGlzdCI6ICJlbiIsCiAgImxhbmd1YWdlIjogImVuIiwK" +
  "ICAiZGV2aWNlIjogInVuc3BlY2lmaWVkIiwKICAidW5pdHMiOiB7CiAgICAiWCI6ICJDU1MgcHgiLAogICAgIlkiOiAiQ1NT" +
  "IHB4IiwKICAgICJUIjogIm1zIGZyb20gZmlyc3QgcG9pbnQgb2Ygc2FtcGxlIiwKICAgICJGIjogIlBvaW50ZXJFdmVudC5w" +
  "cmVzc3VyZSIKICB9LAogICJzYW1wbGVzIjogWwogICAgewogICAgICAiaWQiOiAid29yZC0wMDAxIiwKICAgICAgImZpbGUi" +
  "OiAid29yZC0wMDAxLmlua21sIiwKICAgICAgInByb21wdCI6ICJoaSIsCiAgICAgICJjb3JyZWN0ZWQiOiBmYWxzZSwKICAg" +
  "ICAgInBvaW50ZXJUeXBlcyI6IFsKICAgICAgICAicGVuIgogICAgICBdCiAgICB9CiAgXQp9ClBLAQIKAAoAAAAAAAAAIQAv" +
  "MVFYnwIAAJ8CAAAPAAAAAAAAAAAAAAAAAAAAAAB3b3JkLTAwMDEuaW5rbWxQSwECCgAKAAAAAAAAACEAvWl6RQ0AAAANAAAA" +
  "CAAAAAAAAAAAAAAAAADMAgAAcmVmcy50c3ZQSwECCgAKAAAAAAAAACEAMK8xDY0BAACNAQAADQAAAAAAAAAAAAAAAAD/AgAA" +
  "bWFuaWZlc3QuanNvblBLBQYAAAAAAwADAK4AAAC3BAAAAAA=", "base64");
const personal = { version: 1, credit: "anonymous", uses: { evaluation: false, training: false } };

async function check(browser) {
  const { writeCaptureZip, readCaptureZip } = await import("../demo/collection.mjs");
  const root = process.argv[2] || "http://127.0.0.1:8000/";
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
  context.setDefaultTimeout(15000);
  const errors = [], requests = [];
  const page = await context.newPage(), other = await context.newPage();
  const saved = () => page.evaluate(async () => (await import("./store.js")).readCollection());
  const heads = () => page.evaluate(async () => (await import("./store.js")).withStore(s => s.list()));
  const fits = async () => assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const shot = async (id, name) => {
    if (!process.env.COLLECTION_SHOTS) return;
    mkdirSync(process.env.COLLECTION_SHOTS, { recursive: true });
    await page.locator(id).evaluate(el => el.scrollIntoView());
    await page.screenshot({ path: process.env.COLLECTION_SHOTS + "/" + name + ".png" });
  };
  const upload = async (...archives) => {
    page.once("dialog", dialog => dialog.accept());
    await page.setInputFiles("#zips", await Promise.all(archives.map(async (zip, i) => ({
      name: `session-${i}.zip`, mimeType: "application/zip", buffer: Buffer.from(await zip.arrayBuffer()),
    }))));
    await page.locator("#changes").filter({ hasText: "ZIPs rejected" }).waitFor();
  };
  const download = async id => {
    const pending = page.waitForEvent("download");
    await page.click(id);
    return readFileSync(await (await pending).path());
  };
  const first = page.locator("#examples li").first();
  const learn = async () => {
    await page.click("#confirm");
    await page.waitForSelector("#next:enabled");
  };
  for (const tab of [other, page]) {
    tab.on("pageerror", e => errors.push(e.message));
    await tab.goto(new URL("recognition/adapt/?local", root).href);
    assert(!await tab.isChecked("#keep"));
    await tab.check("#input-confirm");
    await tab.click("#start");
    await tab.waitForSelector("#pad");
  }
  context.on("request", r => requests.push(r.url()));
  await context.setOffline(true);

  await drawHi(page);
  await learn();
  assert.deepEqual(await page.evaluate(() => indexedDB.databases()), []);
  await page.click("#next");
  await page.check("#keep");
  await page.waitForSelector("#keep:enabled");
  await drawHi(page);
  await learn();
  const [learned] = (await saved()).samples;
  assert.equal(learned.text, "world");
  assert.equal(learned.language, "en");
  assert.equal(learned.base, "hi");
  assert(learned.created > 0 && learned.model && learned.decoder && learned.strokes.length);
  assert(!learned.conflict && !learned.excluded);
  // The pad's guides under the learned ink, in its coordinates (default pad).
  assert.equal(learned.guides.unit, "CSS px");
  assert(Math.abs(learned.guides.xHeight - learned.guides.lineHeight * 0.26) < 0.02);
  // The export keeps them in the manifest.
  const withGuides = await readCaptureZip(await download("#export-zip"));
  assert.deepEqual(withGuides.samples.map(s => s.guides), [learned.guides]);
  // The M2.8 preview reads this ink as something other than the French prompt.
  await page.selectOption("#list", "fr");
  await drawHi(page);
  await learn();
  await page.selectOption("#language", "en");
  assert.equal(await first.locator(".truth").innerText(), "world");
  await first.locator(".rename").click();
  await first.locator("input").fill("hi");
  await first.locator(".apply").click();
  await page.getByText("Reference updated.").waitFor();
  const [edited] = (await saved()).samples;
  assert.equal(edited.text, "hi");
  assert.equal(edited.prompt, "world");
  assert.notEqual(edited.key, learned.key);
  await page.selectOption("#language", "");
  await shot("#editor", "editor");
  await page.check("#misread");
  assert.equal(await first.locator(".truth").innerText(), "été");
  await page.uncheck("#misread");
  await page.fill("#search", "HI");
  assert.equal(await page.locator("#examples li").count(), 1);
  await first.locator(".toggle").click();
  await first.getByText("Include", { exact: true }).waitFor();
  assert((await saved()).samples[0].excluded);
  assert(await page.isDisabled("#rebuild"));
  await first.locator(".toggle").click();
  await first.getByText("Exclude", { exact: true }).waitFor();
  await page.fill("#search", "");
  await page.click("#personal summary");
  await page.click("#save");
  await page.locator("#storage").filter({ hasText: "Saved on" }).waitFor();
  page.once("dialog", dialog => dialog.accept());
  await first.locator(".remove").click();
  await page.getByText("Example deleted.").waitFor();
  assert.equal((await saved()).samples.length, 1);
  assert.deepEqual(await heads(), []);
  assert(await page.isDisabled("#save"));
  await page.click("#erase");
  await page.getByText(/All examples deleted/).waitFor();
  assert.equal((await saved()).samples.length, 0);

  const zip = samples => writeCaptureZip({ list: "en", device: "phone", samples });
  const a = sample(hi(), "hi"), b = sample(hi(), "hi", 1.05);
  await upload(zip([a]), zip([sample(hi(), "hi", 1, 25), b]), new Blob(["broken"]));
  assert.match(await page.innerText("#changes"), /2 added · 1 duplicates · 1 ZIPs rejected/);
  const merged = (await saved()).samples;
  assert.deepEqual(merged.map(s => s.excluded), [false, true, false]);
  assert.equal(merged[0].key, merged[1].key);
  assert.equal(merged[0].base, null);
  // The default export is personal and byte for byte what it was before
  // the page offered credit and uses (ADR 0025).
  assert(await page.isChecked("#anonymous"));
  assert(await page.isHidden("#name"));
  assert(!await page.isChecked("#evaluation"));
  assert(!await page.isChecked("#training"));
  assert(await page.isDisabled("#training"));
  assert.equal(await page.innerText("#purpose"), "Personal export: these words are not a contribution.");
  assert.match(await page.innerText("#export-personal"), /personal export that stays yours\. To contribute, tick/);
  assert.equal(await page.getAttribute("#consent a", "href"), "https://github.com/InkCommons/inkcommons-recognition");
  assert.deepEqual(await download("#export-zip"), Buffer.from(await zip([a, b]).arrayBuffer()));
  const exportedWith = async () => (await readCaptureZip(await download("#export-zip"))).contributor;
  assert.deepEqual(await exportedWith(), personal);
  await page.check("#evaluation");
  assert.equal(await page.innerText("#purpose"), "");
  assert.deepEqual(await exportedWith(), { ...personal, uses: { evaluation: true, training: false } });
  // Training needs evaluation: unticking evaluation clears and disables it.
  assert(await page.isEnabled("#training"));
  await page.check("#training");
  assert.deepEqual(await exportedWith(), { ...personal, uses: { evaluation: true, training: true } });
  await page.uncheck("#evaluation");
  assert(!await page.isChecked("#training"));
  assert(await page.isDisabled("#training"));
  assert.deepEqual(await exportedWith(), personal);
  // A named credit needs a name, which the manifest stores tidied.
  await page.check("#named");
  assert(await page.isDisabled("#export-zip"));
  assert.equal(await page.innerText("#export-hint"), "Enter a name or pseudonym, or choose Anonymous.");
  await page.fill("#name", "Ink\u200bFox");
  assert(await page.isEnabled("#export-zip"));
  await page.click("#export-zip");
  assert.match(await page.innerText("#name-error"), /at most 64/);
  await page.fill("#name", "  Ink   Fox 7 ");
  assert.equal(await page.innerText("#name-error"), "");
  await page.check("#evaluation");
  await fits();
  await shot("#consent", "consent");
  assert.deepEqual(await exportedWith(), { version: 1, credit: "named", name: "Ink Fox 7",
    uses: { evaluation: true, training: false } });
  await page.check("#anonymous");
  assert(await page.isHidden("#name"));
  await page.uncheck("#evaluation");
  assert.deepEqual(await exportedWith(), personal);
  await page.click("#rebuild");
  await page.waitForSelector("#report");
  assert(await page.isDisabled("#use")); // A tie requires an override.
  await page.check("#override");
  assert(await page.isEnabled("#use"));
  await page.click("#use");
  await page.getByText(/Rebuilt adapter in use/).waitFor();
  await page.click("#rebuild");
  await page.waitForSelector("#report");
  assert(await page.isDisabled("#use")); // The override applies only to one candidate.
  await upload(zip([sample(hi(), "ni")]));
  assert(await page.isHidden("#report"));
  assert(await page.isDisabled("#rebuild"));
  assert((await saved()).samples[0].conflict);
  const last = page.locator("#examples li").last();
  await last.locator(".rename").click();
  await last.locator("input").fill("hi");
  await last.locator("input").press("Enter");
  await page.getByText("Reference updated.").waitFor();
  assert(await page.isEnabled("#rebuild"));
  const exported = await readCaptureZip(await download("#export-zip"));
  assert.deepEqual(exported.samples.map(s => s.text), ["hi", "hi"]);
  // A ZIP without choices restores a personal export, with no uses.
  assert.deepEqual(exported.contributor, personal);
  assert.equal(exported.samples[1].prompt, "ni");
  await page.click("#erase");
  await page.getByText(/All examples deleted/).waitFor();

  const variants = Array.from({ length: 35 }, (_, i) =>
    sample(ete([[96, 40], [103, 33]]), "été", 0.95 + i / 200));
  await upload(writeCaptureZip({ list: "fr", samples: variants }));
  await page.click("#rebuild");
  await page.waitForFunction(() => document.querySelector("#progress").value > 0);
  await page.click("#cancel");
  await page.getByText(/Rebuild cancelled/).waitFor();
  assert(await page.isHidden("#report"));

  // An edit cancels the job. A delayed worker reply cannot restore its report.
  await page.click("#rebuild");
  await page.waitForFunction(() => document.querySelector("#progress").value > 0);
  await first.locator(".toggle").click();
  await page.getByText("Example excluded.").waitFor();
  assert(await page.isHidden("#cancel"));
  assert(await page.isHidden("#report"));
  await first.locator(".toggle").click();
  await page.getByText("Example included.").waitFor();
  await page.click("#rebuild");
  await page.waitForSelector("#report");
  assert.equal(await page.innerText("#new-exact"), "100%");
  assert.equal(await page.innerText("#new-cer"), "0%");
  assert.notEqual(await page.innerText("#base-exact"), "100%");
  assert.notEqual(await page.innerText("#base-cer"), "0%");
  assert(await page.isHidden("#warning"));
  assert(await page.isEnabled("#use"));
  await shot("#build", "rebuild");
  await page.getByRole("radio", { name: "Dark" }).check();
  await page.setViewportSize({ width: 360, height: 800 });
  await fits();
  assert(await page.isDisabled("#save"));
  await page.click("#use");
  await page.getByText(/Rebuilt adapter in use/).waitFor();
  assert.equal((await download("#export")).toString("ascii", 0, 4), "ICWA");
  await drawEte(page, [[96, 40], [103, 33]]);
  await page.getByText("Read correctly ✓ «été»").waitFor();
  await page.click("#save");
  await page.locator("#storage").filter({ hasText: "Saved on" }).waitFor();
  await other.locator("#total").filter({ hasText: "35 included" }).waitFor();
  await other.uncheck("#keep");
  await other.getByText(/Retention off/).waitFor();
  await page.waitForSelector("#pad", { state: "hidden" });
  assert(!await page.isChecked("#keep"));
  assert.equal(await saved(), undefined);
  assert.deepEqual(await heads(), []);
  await other.waitForSelector("#examples li", { state: "detached" });
  assert(!await other.isChecked("#keep"));
  // With retention revoked, private imports and exports remain possible in memory.
  await upload(zip([a, b]));
  assert.equal(await saved(), undefined);
  assert.deepEqual(await download("#export-zip"), Buffer.from(await zip([a, b]).arrayBuffer()));

  // Old ZIPs were never collected under consent: they load as personal exports.
  const old = await readCaptureZip(new Uint8Array(captureV1));
  assert.deepEqual(old.contributor, personal);
  const choices = { credit: "named", name: "Ink Fox 7", uses: { evaluation: true, training: true } };
  const chosen = writeCaptureZip({ list: "en", device: "phone", contributor: choices, samples: [sample(hi(), "hi", 1.1)] });
  assert.deepEqual((await readCaptureZip(chosen)).contributor, { version: 1, ...choices });
  await page.check("#evaluation");
  await upload(new Blob([captureV1]), chosen);
  assert.match(await page.innerText("#changes"), /2 added · 0 duplicates · 0 ZIPs rejected\. .*different credit or uses/);
  assert(!await page.isChecked("#evaluation"));
  // Re-importing one ZIP shows the choices it carries.
  await upload(chosen);
  assert.match(await page.innerText("#changes"), /Credit and uses restored from the ZIP\./);
  assert(await page.isChecked("#named"));
  assert.equal(await page.inputValue("#name"), "Ink Fox 7");
  assert(await page.isChecked("#evaluation"));
  assert(await page.isChecked("#training"));
  await page.selectOption("#group", "en|phone|unknown");
  assert.deepEqual((await readCaptureZip(await download("#export-zip"))).contributor, { version: 1, ...choices });
  assert.equal(await saved(), undefined);
  assert.deepEqual(errors, []);
  assert.deepEqual(requests, []);
  console.log("Offline consent, review, deletion, ZIP merge, holdout, cancel and use passed.");
}

(async () => {
  const browser = await chromium.launch();
  try { await check(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
