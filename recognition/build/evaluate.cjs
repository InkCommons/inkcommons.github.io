// Evaluate recognition with synthetic ink and a stand-in for the demo worker,
// so the check runs offline and in CI. A good run, a bad run (wrong ink), the
// threshold message, deep links and a contribution ZIP whose manifest has the
// same structure as one from the Capture page.
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { chromium } = require("playwright");
const { checkMailto, checkPersonal, checkNoBanner } = require("./send.cjs");

// The stand-in reads the prompt index from where the first stroke starts:
// one stroke reads the prompt, two strokes read "zz" (wrong ink) and three
// strokes read the prompt with its last character wrong.
const fakeWorker = table => `
const table = ${JSON.stringify(table)};
let lang;
self.onmessage = ({ data }) => {
  if ("local" in data) { lang = data.language; self.postMessage({ ready: true }); return; }
  const { revision, strokes, outputType } = data;
  const list = outputType === "number" ? table.numbers : table[lang];
  const prompt = list[Math.round((strokes[0][0].x - 20) / 10)];
  const text = strokes.length === 1 ? prompt : strokes.length === 2 ? "zz" : prompt.slice(0, -1) + "x";
  self.postMessage({ revision, outputType, result: { candidates: [{ text, score: 0.9 }] } });
};`;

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
// A v2 capture written before the licence field (site main, d3681aa): "ok",
// evaluation allowed, no licence, so not publishable.
const captureV2 = Buffer.from(
  "UEsDBAoAAAAAAAAAIQDDAK5gnwIAAJ8CAAAPAAAAd29yZC0wMDAxLmlua21sPD94bWwgdmVyc2lvbj0iMS4wIiBlbmNvZGlu" +
  "Zz0iVVRGLTgiPz4KPGluayB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMy9JbmtNTCI+CiAgPGNvbnRleHQ+CiAgICA8" +
  "dHJhY2VGb3JtYXQ+CiAgICAgIDxjaGFubmVsIG5hbWU9IlgiIHR5cGU9ImRlY2ltYWwiLz4KICAgICAgPGNoYW5uZWwgbmFt" +
  "ZT0iWSIgdHlwZT0iZGVjaW1hbCIvPgogICAgICA8Y2hhbm5lbCBuYW1lPSJUIiB0eXBlPSJkZWNpbWFsIiB1bml0cz0ibXMi" +
  "Lz4KICAgICAgPGNoYW5uZWwgbmFtZT0iRiIgdHlwZT0iZGVjaW1hbCIvPgogICAgPC90cmFjZUZvcm1hdD4KICA8L2NvbnRl" +
  "eHQ+CiAgPGFubm90YXRpb24gdHlwZT0idHJ1dGgiPm9rPC9hbm5vdGF0aW9uPgogIDxhbm5vdGF0aW9uIHR5cGU9InNvdXJj" +
  "ZSI+aW5rY29tbW9ucy1jYXB0dXJlPC9hbm5vdGF0aW9uPgogIDxhbm5vdGF0aW9uIHR5cGU9Imxhbmd1YWdlIj5lbjwvYW5u" +
  "b3RhdGlvbj4KICA8YW5ub3RhdGlvbiB0eXBlPSJpbmtjb21tb25zLXByb2ZpbGUiIGVuY29kaW5nPSJhcHBsaWNhdGlvbi9q" +
  "c29uIj57InZlcnNpb24iOjEsInRyYWNlSWRzIjpbInQwIl0sInRydXRoU3BhbnMiOltdLCJyZWNvZ25pdGlvbiI6bnVsbH08" +
  "L2Fubm90YXRpb24+CiAgPHRyYWNlIHhtbDppZD0idDAiPjEgMiAwIDAuNSwgMyAxIDQgMDwvdHJhY2U+CjwvaW5rPgpQSwME" +
  "CgAAAAAAAAAhALodA3INAAAADQAAAAgAAAByZWZzLnRzdndvcmQtMDAwMQlvawpQSwMECgAAAAAAAAAhAI/OTjEYAgAAGAIA" +
  "AA0AAABtYW5pZmVzdC5qc29uewogICJ2ZXJzaW9uIjogMiwKICAibGlzdCI6ICJlbiIsCiAgImxhbmd1YWdlIjogImVuIiwK" +
  "ICAiZGV2aWNlIjogInVuc3BlY2lmaWVkIiwKICAidW5pdHMiOiB7CiAgICAiWCI6ICJDU1MgcHgiLAogICAgIlkiOiAiQ1NT" +
  "IHB4IiwKICAgICJUIjogIm1zIGZyb20gZmlyc3QgcG9pbnQgb2Ygc2FtcGxlIiwKICAgICJGIjogIlBvaW50ZXJFdmVudC5w" +
  "cmVzc3VyZSIKICB9LAogICJjb250cmlidXRvciI6IHsKICAgICJ2ZXJzaW9uIjogMSwKICAgICJjcmVkaXQiOiAiYW5vbnlt" +
  "b3VzIiwKICAgICJ1c2VzIjogewogICAgICAiZXZhbHVhdGlvbiI6IHRydWUsCiAgICAgICJ0cmFpbmluZyI6IGZhbHNlCiAg" +
  "ICB9CiAgfSwKICAic2FtcGxlcyI6IFsKICAgIHsKICAgICAgImlkIjogIndvcmQtMDAwMSIsCiAgICAgICJmaWxlIjogIndv" +
  "cmQtMDAwMS5pbmttbCIsCiAgICAgICJwcm9tcHQiOiAib2siLAogICAgICAiY29ycmVjdGVkIjogZmFsc2UsCiAgICAgICJw" +
  "b2ludGVyVHlwZXMiOiBbCiAgICAgICAgInBlbiIKICAgICAgXQogICAgfQogIF0KfQpQSwECCgAKAAAAAAAAACEAwwCuYJ8C" +
  "AACfAgAADwAAAAAAAAAAAAAAAAAAAAAAd29yZC0wMDAxLmlua21sUEsBAgoACgAAAAAAAAAhALodA3INAAAADQAAAAgAAAAA" +
  "AAAAAAAAAAAAzAIAAHJlZnMudHN2UEsBAgoACgAAAAAAAAAhAI/OTjEYAgAAGAIAAA0AAAAAAAAAAAAAAAAA/wIAAG1hbmlm" +
  "ZXN0Lmpzb25QSwUGAAAAAAMAAwCuAAAAQgUAAAAA", "base64");

// The shape of a JSON value: keys and types, not the values.
function shape(value) {
  if (Array.isArray(value)) return [shape(value[0])];
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, shape(v)]));
  return typeof value;
}

function unzip(path) {
  return JSON.parse(execFileSync("python3", ["-c", `
import json, sys, zipfile
with zipfile.ZipFile(sys.argv[1]) as archive:
    assert all(f.date_time == (1980, 1, 1, 0, 0, 0) for f in archive.infolist())
    print(json.dumps({f: archive.read(f).decode() for f in archive.namelist()}))
`, path], { encoding: "utf8" }));
}

async function check(browser) {
  const root = process.argv[2] || "http://127.0.0.1:8000/";
  const url = path => new URL(path, root).href;
  const context = await browser.newContext({ viewport: { width: 1152, height: 900 }, locale: "en-US" });
  const errors = [];
  const requests = [];
  context.on("request", request => requests.push(request.url()));

  // The prompts, as the page builds them.
  const probe = await context.newPage();
  await probe.goto(url("recognition/capture/"));
  const table = await probe.evaluate(async () => {
    const { sets } = await import("/recognition/evaluate/sets.js");
    return { en: sets.words.prompts("en"), fr: sets.words.prompts("fr"), numbers: sets.numbers.prompts() };
  });
  assert.equal(table.en.length, 10);
  assert.equal(table.fr.length, 10);
  assert.equal(table.numbers.length, 10);

  // A Capture page export of one word, for the manifest structure.
  await context.setOffline(true);
  await probe.selectOption("#list", "en");
  await probe.click("#start");
  const write = async (page, x, strokes = 1) => {
    const box = await page.locator("#pad").boundingBox();
    for (let s = 0; s < strokes; s++) {
      await page.mouse.move(box.x + x + 30 * s, box.y + 60);
      await page.mouse.down();
      await page.mouse.move(box.x + x + 30 * s + 8, box.y + 120, { steps: 4 });
      await page.mouse.up();
    }
  };
  // Read, then wait for the page to record the reading.
  const read = async (page, prompt) => {
    await page.click("#read");
    await page.locator("#last", { hasText: `“${prompt}” was read as` }).waitFor({ state: "attached" });
  };
  await write(probe, 40);
  await probe.click("#confirm");
  await probe.check("#evaluation");
  await probe.check("#licence");
  let pending = probe.waitForEvent("download");
  await probe.click("#export");
  const captured = unzip(await (await pending).path());
  const captureManifest = JSON.parse(captured["manifest.json"]);
  await probe.close();
  await context.setOffline(false);

  await context.route(/\/recognition\/demo\/worker\.js/, route =>
    route.fulfill({ contentType: "text/javascript", body: fakeWorker(table) }));
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  page.on("pageerror", error => errors.push(error.message));

  // Good run: English words, nine read exactly and one with one wrong letter.
  await page.goto(url("recognition/evaluate/"));
  await page.getByText("Model ready.").waitFor();
  assert.equal(await page.inputValue("#language"), "en");
  assert.equal(await page.inputValue("#set"), "words");
  assert(await page.$eval("#set option[value=maths]", option => option.disabled));
  assert.match(await page.innerText("#preview"), /^hello · blue/);
  await page.click("#start");
  assert.equal(await page.innerText("#word"), "hello");
  assert(await page.isDisabled("#read"));
  assert(await page.isDisabled("#redo"));
  for (let i = 0; i < 10; i++) {
    assert.equal(await page.innerText("#word"), table.en[i]);
    await write(page, 20 + 10 * i, i === 4 ? 3 : 1);
    await read(page, table.en[i]);
    if (i === 0) {
      assert.equal(await page.innerText("#last"), "“hello” was read as “hello”.");
      // Redo the previous prompt: write it again.
      await page.click("#redo");
      assert.equal(await page.innerText("#word"), "hello");
      assert.equal(await page.innerText("#counts"), "0 read · 0 skipped");
      await write(page, 20);
      await read(page, "hello");
    }
  }
  await page.locator("#results").waitFor();
  assert.equal(await page.innerText("#summary"), "9 of 10 read exactly · character error rate 2%");
  assert.equal(await page.innerText("#verdict"), "The model read this handwriting well on this run.");
  assert.match(await page.innerText("#threshold"), /fewer than 7 in 10 .* above 10%/);
  assert.equal(await page.locator("#table tbody tr").count(), 10);
  assert.equal(await page.locator("#table tbody tr.differs").count(), 1);
  assert.equal(await page.innerText("#table tbody tr.differs mark"), "simplx");
  assert.equal(await page.getAttribute("#help", "open"), null, "Help is folded when the score is good");
  assert(await page.isVisible("#help > summary"));
  assert.equal(await page.innerText("#help-lead"), "");

  // Bad run, by deep link: French, four read and five with the wrong ink, one skipped.
  await page.goto(url("recognition/evaluate/?lang=fr&set=words"));
  await page.getByText("Model ready.").waitFor();
  assert.equal(await page.inputValue("#language"), "fr");
  assert.match(await page.innerText("#preview"), /^été · déjà/);
  await page.click("#start");
  for (let i = 0; i < 10; i++) {
    assert.equal(await page.innerText("#word"), table.fr[i]);
    assert.equal(await page.getAttribute("#word", "lang"), "fr");
    if (i === 9) {
      await page.click("#skip");
      break;
    }
    await write(page, 20 + 10 * i, i < 4 ? 1 : 2);
    await read(page, table.fr[i]);
  }
  await page.locator("#results").waitFor();
  assert.equal(await page.innerText("#summary"), "4 of 9 read exactly · character error rate 62.5% · 1 skipped");
  assert.match(await page.innerText("#verdict"), /^The score is below our bar/);
  assert.match(await page.innerText("#verdict"), /Fewer than ten prompts/);
  assert.equal(await page.locator("#table tbody tr.differs").count(), 5);
  assert.equal(await page.locator("#table tbody tr.skipped").count(), 1);
  assert.equal(await page.getAttribute("#help", "open"), "", "Help is open when the score is low");
  assert.match(await page.innerText("#help-lead"), /^Two ways to help/);
  assert.match(await page.innerText("#help"), /This site uploads nothing\./);

  // French interface for the threshold message.
  await page.getByRole("radio", { name: "Français" }).check();
  await page.waitForFunction(() => document.documentElement.lang === "fr");
  assert.match(await page.innerText("#threshold"), /moins de 7 consignes sur 10 .* supérieur à 10 %/);
  assert.match(await page.innerText("#summary"), /^4 sur 9 lues exactement · taux d’erreur par caractère 62,5 %/);
  await page.getByRole("radio", { name: "English" }).check();
  await page.waitForFunction(() => document.documentElement.lang === "en");

  // Contribution: same consent and use ticks as Capture, plus CC BY 4.0.
  assert(await page.isChecked("#anonymous"));
  assert(!await page.isChecked("#evaluation"));
  assert(!await page.isChecked("#licence"));
  assert(await page.isEnabled("#export"));
  await page.check("#evaluation");
  await page.check("#training");
  assert(await page.isDisabled("#export"));
  assert.match(await page.innerText("#export-hint"), /tick the CC BY 4\.0 licence/);
  await page.check("#licence");
  assert(await page.isEnabled("#export"));
  await page.selectOption("#device", "tablet");
  pending = page.waitForEvent("download");
  await page.click("#export");
  let download = await pending;
  assert.equal(download.suggestedFilename(), "inkcommons-evaluate.zip");
  const files = unzip(await download.path());
  const names = Array.from({ length: 9 }, (_, i) => `word-000${i + 1}.inkml`);
  assert.deepEqual(Object.keys(files).sort(), ["manifest.json", "refs.tsv", ...names]);
  const manifest = JSON.parse(files["manifest.json"]);
  assert.deepEqual(shape(manifest), shape(captureManifest), "Same manifest structure as Capture");
  assert.deepEqual(Object.keys(manifest), Object.keys(captureManifest));
  assert.equal(manifest.version, captureManifest.version);
  assert.deepEqual(manifest.units, captureManifest.units);
  assert.equal(manifest.list, "fr");
  assert.equal(manifest.language, "fr");
  assert.equal(manifest.device, "tablet");
  assert.deepEqual(manifest.contributor, { version: 1, credit: "anonymous", uses: { evaluation: true, training: true } });
  // The licence is recorded as in the maths capture (ADR 0025).
  assert.deepEqual(manifest.licence, { id: "CC-BY-4.0", url: "https://creativecommons.org/licenses/by/4.0/legalcode.en",
    accepted: true });
  assert.equal(manifest.publishable, true);
  await checkNoBanner(page);
  await checkMailto(page, { kind: "evaluate words", file: "inkcommons-evaluate.zip", count: 9,
    uses: "evaluation and training", credit: "anonymous (InkCommons volunteers)" });
  // The body follows the interface language. The subject stays the same.
  await page.getByRole("radio", { name: "Français" }).check();
  await page.waitForFunction(() => document.documentElement.lang === "fr");
  const french = await checkMailto(page, { kind: "evaluate words" });
  assert.match(french.body, /^Bonjour,\n\nVoici ma contribution à InkCommons\u202f: inkcommons-evaluate\.zip, 9 échantillons\./);
  assert.match(french.body, /Utilisations\u202f: évaluation et entraînement/);
  assert.match(await page.innerText("#send"), /Envoyer par e-mail/);
  await page.getByRole("radio", { name: "English" }).check();
  await page.waitForFunction(() => document.documentElement.lang === "en");
  const contribution = require("node:fs").readFileSync(await download.path());
  assert.deepEqual(manifest.samples.map(s => s.prompt), table.fr.slice(0, 9));
  assert(manifest.samples.every(s => !s.corrected && s.pointerTypes.every(p => p === "mouse")));
  assert.equal(files["refs.tsv"], table.fr.slice(0, 9).map((w, i) => `word-000${i + 1}\t${w}\n`).join(""));
  assert.match(files["word-0001.inkml"], /<annotation type="truth">été<\/annotation>/);
  assert.match(files["word-0001.inkml"], /<annotation type="source">inkcommons-capture<\/annotation>/);
  // Adapt reads it like a Capture ZIP.
  const imported = await page.evaluate(async bytes => {
    const { readCaptureZip } = await import("/recognition/demo/collection.mjs");
    const { samples, licenceAccepted, publishable } = await readCaptureZip(new Uint8Array(bytes));
    return [samples.length, licenceAccepted, publishable];
  }, [...contribution]);
  assert.deepEqual(imported, [9, true, true]);

  // Personal ZIP for Adapt: anonymous, no use, whatever is ticked for the contribution.
  pending = page.waitForEvent("download");
  await page.click("#adapt-zip");
  download = await pending;
  assert.equal(download.suggestedFilename(), "inkcommons-evaluate-personal.zip");
  const personal = JSON.parse(unzip(await download.path())["manifest.json"]);
  assert.deepEqual(personal.contributor, { version: 1, credit: "anonymous", uses: { evaluation: false, training: false } });
  assert.equal("licence" in personal, false, "A personal ZIP carries no licence");
  assert.equal(personal.publishable, false);
  const forAdapt = require("node:fs").readFileSync(await download.path());

  // Adapt imports old and new ZIPs alike: v1, v2 before the licence field,
  // a licensed contribution and a personal export. Nothing is rejected: the
  // personal ZIP repeats the contribution's ink, so its 9 samples are duplicates.
  const adapt = await context.newPage();
  adapt.on("pageerror", error => errors.push(error.message));
  await adapt.goto(url("recognition/adapt/"));
  adapt.once("dialog", dialog => dialog.accept());
  await adapt.setInputFiles("#zips", [captureV1, captureV2, contribution, forAdapt].map((buffer, i) => ({
    name: `zip-${i}.zip`, mimeType: "application/zip", buffer })));
  await adapt.locator("#changes", { hasText: "ZIPs rejected" }).waitFor();
  assert.equal(await adapt.innerText("#changes"), "11 added · 9 duplicates · 0 ZIPs rejected. Duplicates kept but excluded.");
  const old = await adapt.evaluate(async bytes => {
    const { readCaptureZip } = await import("/recognition/demo/collection.mjs");
    const z = await readCaptureZip(new Uint8Array(bytes));
    return [z.samples[0].text, z.contributor.uses.evaluation, z.licenceAccepted, z.publishable];
  }, [...captureV2]);
  assert.deepEqual(old, ["ok", true, false, false], "A v2 ZIP without licence reads as not publishable");
  // Adapt's exports carry no licence, so its consent block says they stay personal.
  await checkNoBanner(adapt);
  assert.match(await adapt.innerText("#consent-note"), /^ZIPs from this page carry no licence and stay personal\./);
  assert.equal(await adapt.locator("#send").count(), 0);
  await adapt.close();
  assert.equal(await page.getAttribute("#adapt-link", "href"), "../adapt/");

  // Digits and numbers, by deep link. Export uses the custom list, language und.
  await page.click("#again");
  assert(await page.isVisible("#setup"));
  await page.goto(url("recognition/evaluate/?lang=en&set=numbers"));
  await page.getByText("Model ready.").waitFor();
  assert.equal(await page.inputValue("#set"), "numbers");
  await page.click("#start");
  for (let i = 0; i < 3; i++) {
    await write(page, 20 + 10 * i);
    await read(page, table.numbers[i]);
    assert.equal(await page.innerText("#last"), `“${table.numbers[i]}” was read as “${table.numbers[i]}”.`);
  }
  await page.click("#finish");
  assert.match(await page.innerText("#summary"), /^3 of 3 read exactly · character error rate 0%/);
  // A good score folds the ways to help: open them to export.
  assert(await page.isHidden("#export"));
  await page.click("#help > summary");
  pending = page.waitForEvent("download");
  await page.click("#export");
  const numbers = JSON.parse(unzip(await (await pending).path())["manifest.json"]);
  await checkPersonal(page);
  assert.equal(numbers.list, "custom");
  assert.equal(numbers.language, "und");
  // Choosing on the page keeps the address current. An invalid set is ignored.
  await page.click("#again");
  await page.selectOption("#set", "words");
  assert.match(page.url(), /[?&]set=words/);
  await page.goto(url("recognition/evaluate/?set=maths"));
  assert.equal(await page.inputValue("#set"), "words");

  // Nothing but this site was requested, and nothing was stored.
  assert.deepEqual(requests.filter(r => !r.startsWith(new URL(root).origin) && !r.startsWith("data:")), []);
  const stored = await page.evaluate(async () => ({
    local: Object.keys(localStorage).filter(k => k !== "inkcommons-language"),
    session: Object.keys(sessionStorage),
    databases: indexedDB.databases ? (await indexedDB.databases()).map(d => d.name) : [],
  }));
  assert.deepEqual(stored, { local: [], session: [], databases: [] });
  assert.deepEqual(errors, []);
  await context.close();
  console.log("Evaluation: good and bad runs, threshold, deep links and capture-format ZIPs passed.");
}

(async () => {
  const browser = await chromium.launch();
  try { await check(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
