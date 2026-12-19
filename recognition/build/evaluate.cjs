// Evaluate recognition with synthetic ink and a stand-in for the demo worker,
// so the check runs offline and in CI. A good run, a bad run (wrong ink), the
// threshold message, deep links and a contribution ZIP whose manifest has the
// same structure as one from the Capture page.
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { chromium } = require("playwright");
const { checkMailto, checkPersonal, checkNoBanner } = require("./send.cjs");

// The stand-in reads the run from the height and the prompt index from where
// the first stroke starts: one stroke reads the prompt, two strokes read "zz"
// (wrong ink) and three strokes read the prompt with its last character wrong.
const fakeWorker = runs => `
const runs = ${JSON.stringify(runs)};
const model = ${JSON.stringify(model)};
let lang;
self.onmessage = ({ data }) => {
  if ("local" in data) { lang = data.language; self.postMessage({ ready: true }); return; }
  const { revision, strokes, outputType } = data;
  const [{ x, y }] = strokes[0];
  const prompt = runs[Math.round((y - 40) / 40)][Math.round((x - 20) / 10)];
  const text = strokes.length === 1 ? prompt : strokes.length === 2 ? "zz" : prompt.slice(0, -1) + "x";
  // The real worker sends the model and the decoding settings it used.
  self.postMessage({ revision, outputType, result: { candidates: [{ text, score: 0.9 }] }, model,
    decoding: { languages: [lang], maxCandidates: 4, outputType, languageModel: outputType === "number" ? null : "lm/" + lang + "-4.lm" } });
};`;

const model = { id: "InkCommons/inkcommons-recognition-preview", revision: "9bb76c002674b0dd09ab7f14e42d3b50bf4daeca" };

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

  // The prompts, drawn as the pages draw them: run 0 is a mixed English run,
  // run 1 French words, run 2 English numbers.
  const probe = await context.newPage();
  await probe.goto(url("recognition/capture/?list=words&lang=fr&size=10&seed=202"));
  const { runs, totals, pool } = await probe.evaluate(async () => {
    const { draw, offered, categories, pool } = await import("/recognition/draw.js");
    return {
      runs: [
        draw({ category: "mixed", language: "en", count: 10, seed: 101 }),
        draw({ category: "words", language: "fr", count: 10, seed: 202 }),
        draw({ category: "numbers", language: "en", count: 10, seed: 303 }),
      ],
      totals: { mixed: categories.reduce((n, c) => n + offered(c, "en").length, 0), words: offered("words", "fr").length },
      pool,
    };
  });
  const [good, bad, numbers] = runs;
  assert.equal(new Set(good.map(p => p.category)).size, 5, "A mixed run of 10 takes every category");

  // A Capture page export of one drawn word, for the manifest structure.
  await context.setOffline(true);
  await probe.check("#input-confirm");
  await probe.click("#start");
  const write = async (page, x, strokes, run) => {
    // Starting focuses the prompt with a smooth scroll: wait until the pad stops moving.
    let box;
    for (let last = null; ; last = box.y) {
      box = await page.locator("#pad").boundingBox();
      if (box.y === last && box.y >= 0) break;
      // A pad scrolled above the viewport is brought back.
      if (box.y === last) await page.locator("#pad").scrollIntoViewIfNeeded();
      await page.waitForTimeout(150);
    }
    for (let s = 0; s < strokes; s++) {
      await page.mouse.move(box.x + x + 30 * s, box.y + 40 + 40 * run);
      await page.mouse.down();
      await page.mouse.move(box.x + x + 30 * s + 8, box.y + 100 + 40 * run, { steps: 4 });
      await page.mouse.up();
    }
  };
  // Read, then wait for the page to record the reading.
  const read = async (page, prompt) => {
    await page.click("#read");
    await page.locator("#last", { hasText: `“${prompt}” was read as` }).waitFor({ state: "attached" });
  };
  await write(probe, 40, 1, 0);
  await probe.click("#confirm");
  await probe.check("#evaluation");
  await probe.check("#licence");
  let pending = probe.waitForEvent("download");
  await probe.click("#export");
  const captured = unzip(await (await pending).path());
  const captureManifest = JSON.parse(captured["manifest.json"]);
  assert.equal(captureManifest.draw.seed, 202);
  await probe.close();
  await context.setOffline(false);

  await context.route(/\/recognition\/demo\/worker\.js/, route =>
    route.fulfill({ contentType: "text/javascript", body: fakeWorker(runs.map(run => run.map(p => p.text))) }));
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  page.on("pageerror", error => errors.push(error.message));
  const ready = async address => {
    await page.goto(url(address));
    await page.getByText("Model ready.").waitFor();
  };

  // Good run: a mixed English draw, nine read exactly and one with one wrong letter.
  await ready("recognition/evaluate/?seed=101");
  assert.equal(await page.inputValue("#language"), "en");
  assert.equal(await page.inputValue("#set"), "mixed");
  assert.equal(await page.inputValue("#size"), "10");
  assert.deepEqual(await page.$$eval("#size option", options => options.map(o => o.value)), ["10", "20", "40"]);
  assert(await page.$eval("#set option[value=maths]", option => option.disabled));
  assert.equal(await page.innerText("#preview"), `10 prompts drawn at random from ${totals.mixed}: mixed`);
  // "How are you writing?" is asked once, before starting. No device question.
  assert.equal(await page.innerText("#input-method legend"), "How are you writing?");
  assert.equal(await page.locator("#device").count(), 0);
  assert(await page.isDisabled("#start"));
  assert.equal(await page.innerText("#start-hint"), "Confirm how you are writing.");
  assert(await page.isChecked("#input-method input[value=mouse]"));
  await page.check("#input-confirm");
  assert.equal(await page.innerText("#start-hint"), "");
  await page.click("#start");
  assert.equal(await page.innerText("#word"), good[0].text);
  assert(await page.isDisabled("#read"));
  assert(await page.isDisabled("#redo"));
  for (let i = 0; i < 10; i++) {
    assert.equal(await page.innerText("#word"), good[i].text);
    await write(page, 20 + 10 * i, i === 4 ? 3 : 1, 0);
    await read(page, good[i].text);
    if (i === 0) {
      assert.equal(await page.innerText("#last"), `“${good[0].text}” was read as “${good[0].text}”.`);
      // Redo the previous prompt: write it again.
      await page.click("#redo");
      assert.equal(await page.innerText("#word"), good[0].text);
      assert.equal(await page.innerText("#counts"), "0 read · 0 skipped");
      await write(page, 20, 1, 0);
      await read(page, good[0].text);
    }
  }
  await page.locator("#results").waitFor();
  const wrong = good[4].text.slice(0, -1) + "x";
  assert.notEqual(wrong, good[4].text);
  const chars = good.reduce((n, p) => n + [...p.text].length, 0);
  const percent = new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 1 }).format(1 / chars);
  assert.equal(await page.innerText("#summary"), `9 of 10 read exactly · character error rate ${percent}`);
  assert.equal(await page.innerText("#verdict"), "The model read this handwriting well on this run.");
  assert.match(await page.innerText("#threshold"), /fewer than 7 in 10 .* above 10%/);
  // The score per category, in pool order.
  const order = ["letters", "words", "sentences", "numbers", "symbols"];
  const breakdown = order.map(category => {
    const count = good.filter(p => p.category === category).length;
    return `${category} ${count - (good[4].category === category)}/${count}`;
  }).join(" · ");
  assert.equal(await page.innerText("#breakdown"), breakdown);
  assert.equal(await page.locator("#table tbody tr").count(), 10);
  assert.deepEqual(await page.locator("#table tbody td.category").allInnerTexts(), good.map(p => p.category));
  assert.equal(await page.locator("#table tbody tr.differs").count(), 1);
  assert.equal(await page.innerText("#table tbody tr.differs mark"), wrong);
  assert.equal(await page.getAttribute("#help", "open"), null, "Help is folded when the score is good");
  assert(await page.isVisible("#help > summary"));
  assert.equal(await page.innerText("#help-lead"), "");
  // The seed link draws the same prompts again; a new page load asks how you are writing again.
  assert.equal(await page.innerText("#seed"), "Seed 101.");
  assert.equal(await page.$eval("#same", a => a.search), "?lang=en&set=mixed&size=10&seed=101");
  await page.click("#same");
  await page.getByText("Model ready.").waitFor();
  assert(!await page.isChecked("#input-confirm"));
  await page.check("#input-confirm");
  await page.click("#start");
  for (const prompt of good) {
    assert.equal(await page.innerText("#word"), prompt.text);
    await page.click("#skip");
  }
  await page.locator("#results").waitFor();
  // "Again" keeps the answer.
  await page.click("#again");
  assert(await page.isVisible("#setup"));
  assert(await page.isChecked("#input-confirm"));
  assert(await page.isEnabled("#start"));

  // Bad run, by deep link: French words, four read and five with the wrong ink, one skipped.
  await ready("recognition/evaluate/?lang=fr&set=words&seed=202");
  assert.equal(await page.inputValue("#language"), "fr");
  assert.equal(await page.inputValue("#set"), "words");
  assert.equal(await page.innerText("#preview"), `10 prompts drawn at random from ${totals.words}: words`);
  await page.check("#input-confirm");
  await page.click("#start");
  for (let i = 0; i < 10; i++) {
    assert.equal(await page.innerText("#word"), bad[i].text);
    assert.equal(await page.getAttribute("#word", "lang"), bad[i].language === "und" ? "und" : "fr");
    if (i === 9) {
      await page.click("#skip");
      break;
    }
    await write(page, 20 + 10 * i, i < 4 ? 1 : 2, 1);
    await read(page, bad[i].text);
  }
  await page.locator("#results").waitFor();
  assert.match(await page.innerText("#summary"), /^4 of 9 read exactly · character error rate [\d.]+% · 1 skipped$/);
  assert.match(await page.innerText("#verdict"), /^The score is below our bar/);
  assert.match(await page.innerText("#verdict"), /Fewer than ten prompts/);
  assert.equal(await page.innerText("#breakdown"), "words 4/9");
  assert.equal(await page.locator("#table tbody tr.differs").count(), 5);
  assert.equal(await page.locator("#table tbody tr.skipped").count(), 1);
  assert.equal(await page.getAttribute("#help", "open"), "", "Help is open when the score is low");
  assert.match(await page.innerText("#help-lead"), /^Two ways to help/);
  assert.match(await page.innerText("#help"), /This site uploads nothing\./);

  // French interface for the threshold message and the breakdown.
  await page.getByRole("radio", { name: "Français" }).check();
  await page.waitForFunction(() => document.documentElement.lang === "fr");
  assert.match(await page.innerText("#threshold"), /moins de 7 consignes sur 10 .* supérieur à 10\u202f%/);
  assert.match(await page.innerText("#summary"), /^4 sur 9 lues exactement · taux d’erreur par caractère [\d,]+\u202f%/);
  assert.equal(await page.innerText("#breakdown"), "mots 4/9");
  assert.equal(await page.innerText("#seed"), "Graine 202.");
  assert.equal(await page.innerText("#input-written"), "Écrit avec\u202f: souris");
  await page.getByRole("radio", { name: "English" }).check();
  await page.waitForFunction(() => document.documentElement.lang === "en");

  // Both exports reuse the setup answer, shown on one line. Change opens the
  // same control there; a finger with mouse strokes gives a hint, not a block.
  assert.equal(await page.innerText("#input-written"), "Written with: mouse");
  assert.equal(await page.innerText("#input-summary-hint"), "");
  assert.equal(await page.locator("input[name=input-method]").count(), 6);
  assert(await page.isEnabled("#export"));
  assert(await page.isEnabled("#adapt-zip"));
  await page.click("#input-change");
  assert.equal(await page.locator("#input-summary #input-method").count(), 1);
  await page.getByRole("radio", { name: "Finger on a touch screen" }).check();
  assert.equal(await page.innerText("#input-written"), "Written with: finger on a touch screen");
  assert.equal(await page.innerText("#input-summary-hint"),
    "Your strokes came from a mouse or trackpad. Check your choice. You can still export.");
  assert(await page.isEnabled("#adapt-zip"));
  await page.getByRole("radio", { name: "Mouse" }).check();
  assert.equal(await page.innerText("#input-summary-hint"), "");
  await page.click("#input-change");
  assert.equal(await page.locator("#input-summary #input-method").count(), 0);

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
  pending = page.waitForEvent("download");
  await page.click("#export");
  let download = await pending;
  assert.equal(download.suggestedFilename(), "inkcommons-evaluate.zip");
  const files = unzip(await download.path());
  const names = Array.from({ length: 9 }, (_, i) => `word-000${i + 1}.inkml`);
  assert.deepEqual(Object.keys(files).sort(), ["manifest.json", "refs.tsv", ...names]);
  const manifest = JSON.parse(files["manifest.json"]);
  // The structure of a Capture manifest, plus the readings and the run summary.
  const { run, ...withoutRun } = manifest;
  const bare = { ...withoutRun, samples: manifest.samples.map(({ reading, ...sample }) => sample) };
  assert.deepEqual(shape(bare), shape(captureManifest), "Same manifest structure as Capture");
  assert.deepEqual(Object.keys(manifest), [...Object.keys(captureManifest).slice(0, -1), "run", "samples"]);
  assert.deepEqual(manifest.input, { method: "mouse", guessed: "mouse" });
  assert.deepEqual(captureManifest.input, { method: "mouse", guessed: "mouse" });
  // The draw: pool, version, hash, seed and every drawn prompt, skipped ones included.
  assert.deepEqual(manifest.draw, { pool: pool.pool, version: pool.version, sha256: pool.sha256,
    category: "words", seed: 202, count: 10, ids: bad.map(p => p.id) });
  assert.match(run.at, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
  assert(Math.abs(Date.parse(run.at) - Date.now()) < 10 * 60 * 1000);
  assert(run.cer > 0.1);
  assert.deepEqual({ ...run, at: null }, { at: null, set: "words", count: 9, skipped: 1, exact: 4, cer: run.cer,
    threshold: { exact: 0.7, cer: 0.1 }, low: true, categories: { words: { count: 9, exact: 4, cer: run.cer } } });
  const typeOf = p => p.outputType;
  const decoding = type => ({ languages: ["fr"], maxCandidates: 4, outputType: type,
    languageModel: type === "number" ? null : "lm/fr-4.lm" });
  assert.deepEqual(manifest.samples[0].reading, { text: bad[0].text, errors: 0, cer: 0, model,
    outputType: typeOf(bad[0]), decoding: decoding(typeOf(bad[0])) });
  let errorsTotal = 0, lengthTotal = 0;
  for (const [i, sample] of manifest.samples.entries()) {
    const { prompt, reading } = sample;
    assert.equal(reading.text, i < 4 ? prompt : "zz");
    assert.equal(reading.errors === 0, i < 4);
    assert.equal(reading.cer, reading.errors / [...prompt].length);
    // Each prompt is read with its own reading type, recorded per sample.
    assert.equal(sample.promptId, bad[i].id);
    assert.equal(sample.category, "words");
    assert.equal(sample.outputType, bad[i].outputType);
    assert.equal(reading.outputType, bad[i].outputType);
    // Mouse: 0.5 while pressed; the release point (0) is a lift point, left out.
    assert.deepEqual(sample.pressure, { min: 0.5, max: 0.5 });
    // The pad's guides under the ink, in its coordinates: default pad.
    assert.equal(sample.guides.unit, "CSS px");
    assert(Math.abs(sample.guides.xHeight - sample.guides.lineHeight * 0.26) < 0.02);
    assert(Math.abs(sample.guides.baselineY - sample.guides.lineHeight * 0.7) < 0.02);
    errorsTotal += reading.errors;
    lengthTotal += [...prompt].length;
  }
  assert.equal(errorsTotal / lengthTotal, run.cer);
  assert.equal(manifest.version, captureManifest.version);
  assert.deepEqual(manifest.units, captureManifest.units);
  assert.equal(manifest.list, "fr");
  assert.equal(manifest.language, "fr");
  // The device category comes from the method: a mouse is on a computer.
  assert.equal(manifest.device, "computer");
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
  const texts = bad.slice(0, 9).map(p => p.text);
  assert.deepEqual(manifest.samples.map(s => s.prompt), texts);
  assert(manifest.samples.every(s => !s.corrected && s.pointerTypes.every(p => p === "mouse")));
  assert.equal(files["refs.tsv"], texts.map((w, i) => `word-000${i + 1}\t${w}\n`).join(""));
  assert(files["word-0001.inkml"].includes(`<annotation type="truth">${bad[0].text}</annotation>`));
  assert.match(files["word-0001.inkml"], /<annotation type="source">inkcommons-capture<\/annotation>/);
  // Adapt reads it like a Capture ZIP, with the draw.
  const imported = await page.evaluate(async bytes => {
    const { readCaptureZip } = await import("/recognition/demo/collection.mjs");
    const { samples, licenceAccepted, publishable, input, run, draw } = await readCaptureZip(new Uint8Array(bytes));
    return [samples.length, licenceAccepted, publishable, input.method, run.exact, samples[8].reading.text,
      draw.seed, samples[0].category, run.categories.words.count];
  }, [...contribution]);
  assert.deepEqual(imported, [9, true, true, "mouse", 4, "zz", 202, "words", 9]);

  // Personal ZIP for Adapt: anonymous, no use, whatever is ticked for the contribution.
  pending = page.waitForEvent("download");
  await page.click("#adapt-zip");
  download = await pending;
  assert.equal(download.suggestedFilename(), "inkcommons-evaluate-personal.zip");
  const personal = JSON.parse(unzip(await download.path())["manifest.json"]);
  assert.deepEqual(personal.contributor, { version: 1, credit: "anonymous", uses: { evaluation: false, training: false } });
  assert.equal("licence" in personal, false, "A personal ZIP carries no licence");
  assert.equal(personal.publishable, false);
  assert.deepEqual(personal.input, { method: "mouse", guessed: "mouse" });
  assert.deepEqual(personal.draw, manifest.draw);
  assert.deepEqual(personal.run, manifest.run);
  assert.deepEqual(personal.samples.map(s => s.reading), manifest.samples.map(s => s.reading));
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
  const old = await adapt.evaluate(async ([v2bytes, v1bytes]) => {
    const { readCaptureZip } = await import("/recognition/demo/collection.mjs");
    const z = await readCaptureZip(new Uint8Array(v2bytes));
    const v1 = await readCaptureZip(new Uint8Array(v1bytes));
    return [z.samples[0].text, z.contributor.uses.evaluation, z.licenceAccepted, z.publishable, z.input, z.run, v1.input,
      z.draw, v1.draw, z.samples[0].pressure, "promptId" in z.samples[0]];
  }, [[...captureV2], [...captureV1]]);
  // Pressure is recomputed from the ink without lift points: the old trace has 0.5, then 0 at pen up.
  assert.deepEqual(old, ["ok", true, false, false, { method: "unknown" }, null, { method: "unknown" },
    null, null, { min: 0.5, max: 0.5 }, false], "Old ZIPs read as not publishable, with an unknown input method and no draw");
  // Adapt's exports carry no licence, so its consent block says they stay personal.
  await checkNoBanner(adapt);
  assert.match(await adapt.innerText("#consent-note"), /^ZIPs from this page carry no licence and stay personal\./);
  assert.equal(await adapt.locator("#send").count(), 0);
  await adapt.close();

  // Adapt keeps a group's input method when every sample shares it, and
  // drops readings. A fresh profile: the v1 and v2 inks above share a shape.
  const fresh = await browser.newContext({ viewport: { width: 1152, height: 900 }, locale: "en-US" });
  const kept = await fresh.newPage();
  kept.on("pageerror", error => errors.push(error.message));
  await kept.goto(url("recognition/adapt/"));
  const adaptExport = async (zips, group) => {
    kept.once("dialog", dialog => dialog.accept());
    await kept.setInputFiles("#zips", zips.map((buffer, i) => ({ name: `zip-${i}.zip`, mimeType: "application/zip", buffer })));
    await kept.locator("#changes", { hasText: "ZIPs rejected" }).waitFor();
    if (group) await kept.selectOption("#group", group);
    const pending = kept.waitForEvent("download");
    await kept.click("#export-zip");
    return JSON.parse(unzip(await (await pending).path())["manifest.json"]);
  };
  // The evaluate ink above repeats one shape, which Adapt flags: write two distinct words.
  const withInput = Buffer.from(await kept.evaluate(async model => {
    const { writeCaptureZip } = await import("/recognition/demo/collection.mjs");
    const stroke = (pointerType, points) => ({ pointerType, points: points.map(([x, y], t) => ({ x, y, t, pressure: 0.5 })) });
    const reading = text => ({ text, errors: 0, cer: 0, model, outputType: "text", decoding: { beamWidth: 4 } });
    const samples = [
      { prompt: "hi", text: "hi", strokes: [stroke("pen", [[0, 0], [5, 9], [9, 2]])], reading: reading("hi") },
      { prompt: "ok", text: "ok", strokes: [stroke("pen", [[0, 0], [12, 3]]), stroke("pen", [[3, 8], [4, 20]])], reading: reading("ok") },
    ];
    const zip = writeCaptureZip({ list: "en", device: "computer", samples,
      input: { method: "pen-tablet", guessed: "stylus-screen" },
      run: { at: "2026-12-19T10:00:00.000Z", set: "words", count: 2, skipped: 0, exact: 2, cer: 0,
        threshold: { exact: 0.7, cer: 0.1 }, low: false } });
    return [...new Uint8Array(await zip.arrayBuffer())];
  }, model));
  const fromEvaluate = await adaptExport([withInput]);
  assert.deepEqual(fromEvaluate.input, { method: "pen-tablet", guessed: "stylus-screen" });
  assert.equal("run" in fromEvaluate, false);
  assert(fromEvaluate.samples.every(s => !("reading" in s)));
  const fromV1 = await adaptExport([captureV1], "en|unspecified|unknown");
  assert.equal("input" in fromV1, false, "An old ZIP stays without an input method");
  await fresh.close();
  assert.equal(await page.getAttribute("#adapt-link", "href"), "../adapt/");


  // Numbers, by deep link: each prompt read with its own type, scored per category.
  await ready("recognition/evaluate/?lang=en&set=numbers&seed=303");
  assert.equal(await page.inputValue("#set"), "numbers");
  // A graphics tablet whose pen reaches the browser as a mouse: a hint under
  // the pad from the first stroke, and next to the exports, never a block.
  const penMouse = "Your pen strokes are reaching the browser as mouse input, so pressure is lost. " +
    "Check your tablet driver settings (pen mode, absolute mode), or reconnect the tablet, then reload.";
  await page.getByRole("radio", { name: "Graphics tablet without a screen" }).check();
  await page.click("#start");
  assert.equal(await page.innerText("#pen-mouse"), "");
  for (let i = 0; i < 3; i++) {
    await write(page, 20 + 10 * i, 1, 2);
    if (i === 0) assert.equal(await page.innerText("#pen-mouse"), penMouse);
    await read(page, numbers[i].text);
    assert.equal(await page.innerText("#last"), `“${numbers[i].text}” was read as “${numbers[i].text}”.`);
  }
  await page.click("#finish");
  assert.match(await page.innerText("#summary"), /^3 of 3 read exactly · character error rate 0%/);
  assert.equal(await page.innerText("#breakdown"), "numbers 3/3");
  // A good score folds the ways to help: open them to export.
  assert(await page.isHidden("#export"));
  await page.click("#help > summary");
  assert.equal(await page.innerText("#input-summary-hint"), penMouse);
  assert.equal(await page.innerText("#input-written"), "Written with: graphics tablet without a screen");
  pending = page.waitForEvent("download");
  await page.click("#export");
  const numbered = JSON.parse(unzip(await (await pending).path())["manifest.json"]);
  await checkPersonal(page);
  assert.equal(numbered.list, "en");
  assert.equal(numbered.device, "computer");
  assert.deepEqual(numbered.input, { method: "pen-tablet", guessed: "mouse" });
  assert.equal(numbered.run.set, "numbers");
  assert.deepEqual(numbered.run.categories, { numbers: { count: 3, exact: 3, cer: 0 } });
  assert.deepEqual(numbered.draw.ids, numbers.map(p => p.id));
  assert.deepEqual(numbered.samples.map(s => s.outputType), numbers.slice(0, 3).map(p => p.outputType));
  assert.deepEqual(numbered.samples.map(s => s.reading.decoding.outputType), numbers.slice(0, 3).map(p => p.outputType));
  assert(numbered.samples.every(s => s.category === "numbers"));
  assert(numbers.some(p => p.outputType === "number"));
  // Choosing on the page keeps the address current and drops the seed. An invalid set is ignored.
  await page.click("#again");
  await page.selectOption("#set", "words");
  assert.match(page.url(), /[?&]set=words/);
  assert.doesNotMatch(page.url(), /seed=/);
  await page.selectOption("#size", "20");
  assert.match(page.url(), /[?&]size=20/);
  await page.goto(url("recognition/evaluate/?set=maths"));
  assert.equal(await page.inputValue("#set"), "mixed");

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
  console.log("Evaluation: seeded draws, per-category breakdown, good and bad runs, threshold, deep links and capture-format ZIPs passed.");
}

(async () => {
  const browser = await chromium.launch();
  try { await check(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
