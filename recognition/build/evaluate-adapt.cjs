// The adapt step of Evaluate recognition, in English and French, with
// synthetic ink and stand-ins for the demo worker and the adaptation worker,
// so the check runs offline and in CI. The redirect from the former Adapt
// page, contributing without adapting and after adapting, the held-out split,
// the readings before and after, the adapted readings in the ZIP (never the
// .icwa) and the collapsed personal adapter section.
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { chromium } = require("playwright");
const { checkMailto } = require("./send.cjs");

const model = { id: "InkCommons/inkcommons-recognition-preview", revision: "c864e49dde807e672387cb8f9a6e5f5ab3cf75cf" };

// Both stand-ins find the prompt from where the first stroke starts: the
// run from the height, the prompt from the left edge (as in evaluate.cjs).
const locate = runs => `
const runs = ${JSON.stringify(runs)};
const model = ${JSON.stringify(model)};
const promptOf = strokes => {
  const [{ x, y }] = strokes[0];
  return runs[Math.round((y - 40) / 40)][Math.round((x - 20) / 10)];
};
const decodingFor = (lang, outputType) => ({ languages: [lang], maxCandidates: 4, outputType,
  languageModel: outputType === "number" ? null : "lm/" + lang + "-4.lm" });`;

// The base model: one stroke reads the prompt, three strokes read it with
// its last character wrong.
const demoWorker = runs => `${locate(runs)}
let lang;
self.onmessage = ({ data }) => {
  if ("local" in data) { lang = data.language; self.postMessage({ ready: true }); return; }
  const { revision, strokes, outputType } = data;
  const prompt = promptOf(strokes);
  const text = strokes.length === 1 ? prompt : prompt.slice(0, -1) + "x";
  self.postMessage({ revision, outputType, result: { candidates: [{ text, score: 0.9 }] }, model,
    decoding: decodingFor(lang, outputType) });
};`;

// The adapted model reads every prompt right. The rebuild holds out every
// fourth sample from the second one; the adapter's checksum is fixed.
const adaptWorker = runs => `${locate(runs)}
let lang, adapter = null, saved = null;
const rebuilt = "${"ab".repeat(32)}", imported = "${"cd".repeat(32)}";
self.onmessage = async ({ data }) => {
  const { action, revision } = data;
  const reply = result => self.postMessage({ action, revision, ...result });
  if (action === "rebuild") {
    const { jobId, samples, holdout } = data;
    self.postMessage({ jobId, progress: { completed: 1, total: samples.length - holdout, evaluating: false } });
    await new Promise(resolve => setTimeout(resolve, 200));
    adapter = rebuilt;
    const indices = Array.from({ length: holdout }, (_, k) => (1 + 4 * k) % samples.length);
    self.postMessage({ jobId, report: { holdout: indices, training: {}, base: {}, rebuilt: {} }, adapter });
    return;
  }
  if (action === "start") { lang = data.language; return reply({ baseHash: "${"0".repeat(64)}" }); }
  if (action === "read") {
    return reply({ model, readings: data.samples.map(({ strokes, outputType }) =>
      ({ text: promptOf(strokes), decoding: decodingFor(lang, outputType) })) });
  }
  if (action === "export") return reply({ file: new File([new Uint8Array([73, 67, 87, 65])], "writer.icwa") });
  if (action === "save") { saved = adapter; return reply({}); }
  if (action === "load") return reply(saved ? { missing: false, adapter: saved } : { missing: true, outdated: false });
  if (action === "reset") { adapter = null; return reply({}); }
  if (action === "import") {
    const text = await data.file.text();
    if (text.startsWith("OLD")) return reply({ error: "OutdatedAdapter" });
    adapter = imported;
    return reply({ adapter });
  }
};`;

function unzip(path) {
  return JSON.parse(execFileSync("python3", ["-c", `
import json, sys, zipfile
with zipfile.ZipFile(sys.argv[1]) as archive:
    print(json.dumps({f: archive.read(f).decode() for f in archive.namelist()}))
`, path], { encoding: "utf8" }));
}

async function check(browser) {
  const root = process.argv[2] || "http://127.0.0.1:8000/";
  const url = path => new URL(path, root).href;
  const context = await browser.newContext({ viewport: { width: 1152, height: 900 }, locale: "en-US" });
  context.setDefaultTimeout(15000);
  const errors = [];
  const requests = [];
  context.on("request", request => requests.push(request.url()));

  // The prompts, drawn as the page draws them: run 0 English, run 1 French.
  const probe = await context.newPage();
  await probe.goto(url("recognition/capture/"));
  const runs = await probe.evaluate(async () => {
    const { draw } = await import("/recognition/draw.js");
    return [draw({ category: "words", language: "en", count: 10, seed: 202 }),
      draw({ category: "words", language: "fr", count: 10, seed: 202 })];
  });
  await probe.close();
  const texts = runs.map(run => run.map(p => p.text));
  await context.route(/\/recognition\/demo\/worker\.js/, route =>
    route.fulfill({ contentType: "text/javascript", body: demoWorker(texts) }));
  await context.route(/\/recognition\/evaluate\/adapt-worker\.js/, route =>
    route.fulfill({ contentType: "text/javascript", body: adaptWorker(texts) }));

  const page = await context.newPage();
  page.on("pageerror", error => errors.push(error.message));
  page.on("dialog", dialog => dialog.accept());

  const write = async (x, strokes, run) => {
    let box;
    for (let last = null; ; last = box.y) {
      box = await page.locator("#pad").boundingBox();
      if (box.y === last && box.y >= 0) break;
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
  // Write the first `count` prompts of a run, the ones in `wrong` with the
  // wrong ink, then stop and see the results.
  const runOf = async (run, count, wrong, readAs) => {
    await page.getByText(readAs).waitFor();
    await page.check("#input-confirm");
    await page.click("#start");
    for (let i = 0; i < count; i++) {
      assert.equal(await page.innerText("#word"), texts[run][i]);
      await write(20 + 10 * i, wrong.includes(i) ? 3 : 1, run);
      await page.click("#read");
      await page.waitForFunction(n => document.querySelector("#counts").textContent.startsWith(String(n)), i + 1);
    }
    await page.click("#finish");
    await page.locator("#results").waitFor();
  };
  const exportZip = async () => {
    const pending = page.waitForEvent("download");
    await page.click("#export");
    const download = await pending.catch(async error => {
      throw new Error(`No ZIP: ${await page.innerText("#export-error")} ${await page.innerText("#export-hint")}`, { cause: error });
    });
    const files = unzip(await download.path());
    const bytes = require("node:fs").readFileSync(await download.path());
    return { name: download.suggestedFilename(), files, manifest: JSON.parse(files["manifest.json"]), bytes };
  };
  // The page's own reader accepts the ZIP and returns the adapted readings.
  const readBack = bytes => page.evaluate(async bytes => {
    const { readCaptureZip } = await import("/recognition/demo/collection.mjs");
    const { samples } = await readCaptureZip(new Uint8Array(bytes));
    return samples.map(s => s.adaptedReading ?? null);
  }, [...bytes]);

  // English, from the page itself: the step is offered after the score, folded.
  await page.goto(url("recognition/evaluate/?lang=en&set=words&seed=202"));
  assert(await page.isHidden("#adapt-intro"));
  assert(await page.isHidden("#adaptation"));
  // Eight prompts, the second and the sixth with the wrong ink.
  await runOf(0, 8, [1, 5], "Model ready.");
  assert.match(await page.innerText("#summary"), /^6 of 8 read exactly/);
  assert(await page.isVisible("#adaptation > summary"));
  assert.equal(await page.getAttribute("#adaptation", "open"), null);
  assert.equal(await page.innerText("#adaptation > summary"), "Adapt to my handwriting");

  // Contribute without adapting: readings only, no adapted readings.
  await page.click("#help > summary");
  assert.equal(await page.innerText("#export-adapted"), "");
  await page.check("#evaluation");
  await page.check("#licence");
  let zip = await exportZip();
  assert.equal(zip.name, "inkcommons-evaluate.zip");
  assert.equal(zip.manifest.samples.length, 8);
  assert(zip.manifest.samples.every(s => s.reading && !("adaptedReading" in s)));
  assert.deepEqual(await readBack(zip.bytes), Array(8).fill(null));
  await checkMailto(page, { kind: "evaluate words", file: "inkcommons-evaluate.zip", count: 8,
    uses: "evaluation", credit: "anonymous (InkCommons volunteers)" });

  // Adapt: 6 train, 2 held out, shown before adapting and in the report.
  await page.click("#adaptation > summary");
  assert.equal(await page.innerText("#adapt-plan"), "6 prompts will train your adapter and 2 will be held out to measure it.");
  assert(await page.isHidden("#adapt-report"));
  assert.equal(await page.getAttribute("#personal", "open"), null, "The personal adapter section starts collapsed");
  await page.click("#adapt");
  await page.getByText("Done. Compare the readings before and after below.").waitFor();
  assert.equal(await page.innerText("#adapt-split"),
    "Split: 6 prompts trained the adapter, 2 were held out. Only the held-out prompts measure it.");
  const cer = await page.evaluate(([a, b]) => {
    const p = v => new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 1 }).format(v);
    return [p(1 / [...a].length / 2 + 1 / [...b].length / 2)];
  }, [texts[0][1], texts[0][5]]);
  assert.equal(await page.innerText("#adapt-heldout-before"), `0 of 2 exact · character error rate ${cer[0]}`.replace(/(\d)%/, "$1%"));
  assert.equal(await page.innerText("#adapt-heldout-after"), "2 of 2 exact · character error rate 0%");
  assert.equal(await page.innerText("#adapt-train-before"), "6 of 6 exact · character error rate 0%");
  assert.equal(await page.innerText("#adapt-train-after"), "6 of 6 exact · character error rate 0%");
  assert.equal(await page.innerText("#adapt-verdict"), "On the held-out prompts, the adapted model reads your handwriting better.");
  const split = ["train", "heldout", "train", "train", "train", "heldout", "train", "train"];
  assert.deepEqual(await page.$$eval("#adapt-table tbody tr", rows => rows.map(r => r.dataset.split)), split);
  assert.deepEqual(await page.$$eval("#adapt-table tbody td.split", cells => cells.map(c => c.textContent)),
    split.map(s => (s === "train" ? "training" : "held out")));
  const row = await page.$$eval("#adapt-table tbody tr:nth-child(2) td", cells => cells.map(c => c.textContent));
  assert.deepEqual(row, ["2", texts[0][1], texts[0][1].slice(0, -1) + "x", texts[0][1], "held out"]);

  // Contribute after adapting: the same ZIP with each adapted reading, the
  // adapter's checksum and the split; never the adapter itself.
  assert.match(await page.innerText("#export-adapted"), /^The ZIP will also keep the readings after adaptation/);
  zip = await exportZip();
  assert(Object.keys(zip.files).every(name => !name.endsWith(".icwa")));
  assert.deepEqual(Object.keys(zip.files).sort(),
    ["manifest.json", "refs.tsv", ...Array.from({ length: 8 }, (_, i) => `word-000${i + 1}.inkml`)]);
  for (const [i, sample] of zip.manifest.samples.entries()) {
    const decoding = { languages: ["en"], maxCandidates: 4, outputType: sample.outputType, languageModel: "lm/en-4.lm" };
    assert.deepEqual(sample.adaptedReading, { text: texts[0][i], errors: 0, cer: 0, model, outputType: sample.outputType,
      decoding, adapter: "ab".repeat(32), split: split[i] });
    assert.equal(sample.reading.errors, i === 1 || i === 5 ? 1 : 0);
  }
  assert.deepEqual((await readBack(zip.bytes)).map(r => r.split), split);
  assert.equal(zip.manifest.publishable, true);

  // Personal adapter: download (.icwa, personal), save, load, import, reset.
  await page.click("#personal > summary");
  assert.match(await page.innerText("#personal"), /It is personal: it holds no ink and no text, so it is not contribution data/);
  const pending = page.waitForEvent("download");
  await page.click("#adapter-export");
  const icwa = await pending.catch(async error => {
    throw new Error(`No adapter: ${await page.innerText("#adapter-status")}`, { cause: error });
  });
  assert.equal(icwa.suggestedFilename(), "writer.icwa");
  assert.equal(await page.innerText("#adapter-status"), "Adapter downloaded. It is personal: keep it private. It is not contribution data.");
  await page.click("#adapter-load");
  await page.getByText("No adapter is saved in this browser.").waitFor();
  await page.click("#adapter-save");
  await page.getByText("Adapter saved in this browser.").waitFor();
  await page.click("#adapter-load");
  await page.getByText("Saved adapter loaded.").waitFor();
  // A loaded adapter was not trained on this run: every prompt is held out.
  assert.equal(await page.innerText("#adapt-split"), "This adapter was not trained on this run: all 8 prompts are held out.");
  assert(await page.isHidden("#adapt-train"));
  assert.deepEqual(await page.$$eval("#adapt-table tbody tr", rows => rows.map(r => r.dataset.split)), Array(8).fill("heldout"));
  await page.setInputFiles("#adapter-file", { name: "old.icwa", mimeType: "application/octet-stream", buffer: Buffer.from("OLD") });
  await page.getByText("This adapter was made for another model. Adapt again with this run to start fresh.").waitFor();
  await page.setInputFiles("#adapter-file", { name: "mine.icwa", mimeType: "application/octet-stream", buffer: Buffer.from("ICWA") });
  await page.getByText("Adapter imported.").waitFor();
  zip = await exportZip();
  assert(zip.manifest.samples.every(s => s.adaptedReading.adapter === "cd".repeat(32) && s.adaptedReading.split === "heldout"));
  await page.click("#adapter-reset");
  await page.getByText("Back to the base model. The readings after adaptation are cleared.").waitFor();
  assert(await page.isHidden("#adapt-report"));
  assert.equal(await page.innerText("#export-adapted"), "");
  zip = await exportZip();
  assert(zip.manifest.samples.every(s => !("adaptedReading" in s)));
  await page.click("#adapter-delete");
  await page.getByText("Your saved adapters and kept examples were deleted from this browser.").waitFor();

  // Too few prompts to hold some out: the step explains and stays disabled.
  await page.click("#again");
  await page.click("#start");
  for (let i = 0; i < 3; i++) {
    await write(20 + 10 * i, 1, 0);
    await page.click("#read");
    await page.waitForFunction(n => document.querySelector("#counts").textContent.startsWith(String(n)), i + 1);
  }
  await page.click("#finish");
  await page.click("#adaptation > summary");
  assert(await page.isDisabled("#adapt"));
  assert.equal(await page.innerText("#adapt-plan"), "Write at least 4 prompts to adapt the model: some train it, others measure it.");

  // French, from an old link to the Adapt page: the redirect keeps ?local and
  // ?lang and opens the step.
  await page.evaluate(() => localStorage.setItem("inkcommons-language", "fr"));
  await page.goto(url("recognition/adapt/?local&lang=fr&seed=202"));
  await page.waitForURL(/\/recognition\/evaluate\//);
  const next = new URL(page.url());
  assert.equal(next.pathname, new URL(url("recognition/evaluate/")).pathname);
  assert.deepEqual([...next.searchParams.keys()].sort(), ["adapt", "lang", "local"]);
  assert.equal(next.searchParams.get("adapt"), "1");
  assert.equal(next.searchParams.get("lang"), "fr");
  assert(await page.isVisible("#adapt-intro"));
  assert.match(await page.innerText("#adapt-intro"), /^Adapter fait désormais partie de cette page\./);
  assert.equal(await page.inputValue("#language"), "fr");
  // The redirect drops the seed: draw the French run again by deep link.
  await page.goto(url("recognition/evaluate/?local&lang=fr&set=words&seed=202&adapt=1"));
  await runOf(1, 4, [1], "Modèle prêt.");
  assert.equal(await page.getAttribute("#adaptation", "open"), "", "?adapt=1 opens the step");
  assert.equal(await page.innerText("#adaptation > summary"), "Adapter le modèle à mon écriture");
  assert.equal(await page.innerText("#adapt-plan"),
    "3 consignes entraîneront votre adaptateur et 1 seront mises de côté pour le mesurer.");
  await page.click("#adapt");
  await page.getByText("C’est fait. Comparez ci-dessous les lectures avant et après.").waitFor();
  assert.equal(await page.innerText("#adapt-split"),
    "Répartition : 3 consignes ont entraîné l’adaptateur, 1 ont été mises de côté. Seules ces dernières le mesurent.");
  assert.equal(await page.innerText("#adapt-verdict"), "Sur les consignes mises de côté, le modèle adapté lit mieux votre écriture.");
  assert.equal(await page.innerText("#adapt-table tbody tr:nth-child(2) td.split"), "mise de côté");
  await page.click("#help > summary");
  assert.match(await page.innerText("#export-adapted"), /^Le ZIP gardera aussi les lectures après adaptation/);
  await page.check("#evaluation");
  await page.check("#licence");
  zip = await exportZip();
  assert.deepEqual(zip.manifest.samples.map(s => s.adaptedReading.split), ["train", "heldout", "train", "train"]);
  assert.deepEqual(zip.manifest.samples.map(s => s.adaptedReading.text), texts[1].slice(0, 4));
  assert(zip.manifest.samples.every(s => s.adaptedReading.decoding.languages[0] === "fr"));
  assert.equal(zip.manifest.language, "fr");
  assert(Object.keys(zip.files).every(name => !name.endsWith(".icwa")));
  await checkMailto(page, { kind: "evaluate words" });

  // Nothing but this site was requested.
  assert.deepEqual(requests.filter(r => !r.startsWith(new URL(root).origin) && !r.startsWith("data:") && !r.startsWith("blob:")), []);
  assert.deepEqual(errors, []);
  await context.close();
  console.log("Evaluate and adapt: redirect, contribution with and without adaptation, held-out split, personal adapter passed in English and French.");
}

(async () => {
  const browser = await chromium.launch();
  try { await check(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
