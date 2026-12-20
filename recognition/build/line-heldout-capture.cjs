// Held-out line mode of the capture page (?set=line-heldout, dev prompts,
// and &split=test, test prompts; docs/data/line-heldout-capture.md in
// InkCommons Recognition), in English and French. Synthetic mouse strokes
// only. Set LINE_HELDOUT_ZIP to keep the publishable download.
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { chromium } = require("playwright");
const { checkTimes } = require("./writing-times.cjs");

const read = path => JSON.parse(execFileSync("python3", ["-c", `
import json, sys, zipfile
with zipfile.ZipFile(sys.argv[1]) as archive:
    assert all(f.compress_type == zipfile.ZIP_STORED for f in archive.infolist())
    print(json.dumps({f: archive.read(f).decode() for f in archive.namelist()}))
`, path], { encoding: "utf8" }));

async function run(browser, root, { locale, split }) {
  const since = new Date().toISOString();
  const fr = locale === "fr";
  const page = await browser.newPage({ locale: fr ? "fr-FR" : "en-US", viewport: { width: 1152, height: 900 } });
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  if (fr) {
    await page.goto(new URL("recognition/capture/", root).href);
    await page.evaluate(() => localStorage.setItem("inkcommons-language", "fr"));
  }
  await page.goto(new URL(`recognition/capture/?set=line-heldout${split === "test" ? "&split=test" : ""}`, root).href);
  const { prompts, list } = await page.evaluate(() => import("./line-heldout-prompts.js")
    .then(m => ({ prompts: m.prompts, list: m.list })));
  assert.equal(list.list, "inkcommons-line-heldout");
  assert.equal(prompts.length, 80);
  const shown = prompts.filter(p => p.split === split);
  assert.equal(shown.length, 40);

  // The deep link opens the mode on the chosen split.
  assert.equal(await page.inputValue("#list"), "line-heldout");
  assert.equal(await page.inputValue("#heldout-split"), split);
  assert(await page.isVisible("#heldout-note"));
  assert(await page.isHidden("#lines-note"));
  const splitName = fr ? (split === "dev" ? "Série dev" : "Série test (lue une seule fois)") :
    (split === "dev" ? "Dev set" : "Test set (read once)");
  assert.equal(await page.innerText("#preview"), `40 ${fr ? "lignes de contrôle" : "held-out lines"} · ${splitName}`);
  await page.locator("#input-method input[value=trackpad]").check();
  if (!await page.isChecked("#input-confirm")) await page.check("#input-confirm");
  await page.click("#start");

  // One line per sample, in list order, in French, with the "as shown" check.
  const position = n => fr ? `Texte ${n} sur 40 · Écrivez` : `Text ${n} of 40 · Write`;
  assert.equal(await page.innerText("#position"), position(1));
  assert.equal(await page.innerText("#word"), shown[0].text);
  assert.equal(await page.getAttribute("#word", "lang"), "fr");
  assert(await page.isHidden("#reference-field"));
  assert(await page.isHidden("#lines-prompt"));
  assert.equal(await page.inputValue("#guide-paper"), "lines");
  assert.equal(await page.innerText("#shown-field"), fr ? "J’ai écrit ce texte tel qu’affiché" : "I wrote this text as shown");

  const pad = page.locator("#pad");
  const stroke = async (x0, y0, x1, y1) => {
    await pad.scrollIntoViewIfNeeded();
    const b = await pad.boundingBox();
    await page.mouse.move(b.x + x0, b.y + y0);
    await page.mouse.down();
    await page.mouse.move(b.x + x1, b.y + y1, { steps: 4 });
    await page.mouse.up();
  };
  await stroke(40, 80, 200, 90);
  assert(await page.isDisabled("#confirm"));
  await page.check("#shown");
  await page.click("#confirm");
  // Skip the second, write the third.
  assert.equal(await page.innerText("#word"), shown[1].text);
  await page.click("#skip");
  assert.equal(await page.innerText("#word"), shown[2].text);
  await stroke(40, 80, 120, 70);
  await stroke(130, 70, 180, 90);
  await page.check("#shown");
  await page.click("#confirm");

  await page.check("#licence");
  await page.check("#evaluation");
  assert.equal(await page.innerText("#export-hint"), "");
  const pending = page.waitForEvent("download");
  await page.click("#export");
  const download = await pending;
  assert.equal(download.suggestedFilename(), "inkcommons-line-heldout-capture.zip");
  if (process.env.LINE_HELDOUT_ZIP) await download.saveAs(`${process.env.LINE_HELDOUT_ZIP}-${split}-${locale}.zip`);
  const files = read(await download.path());
  assert.deepEqual(Object.keys(files).sort(), ["line-0001.inkml", "line-0002.inkml", "manifest.json", "refs.tsv"]);
  const manifest = JSON.parse(files["manifest.json"]);
  assert.deepEqual(Object.keys(manifest), ["version", "kind", "prompts", "split", "language", "device", "input",
    "units", "contributor", "licence", "publishable", "writer", "confirmation", "samples"]);
  assert.equal(manifest.kind, "line");
  assert.deepEqual(manifest.prompts, { list: "inkcommons-line-heldout", version: 1, sha256: list.sha256 });
  assert.equal(manifest.split, split);
  assert.equal(manifest.language, "fr");
  assert.equal(manifest.publishable, true);
  assert.equal(manifest.confirmation, "sample");
  for (const s of manifest.samples) {
    assert.deepEqual(Object.keys(s.guides), ["xHeight", "lineHeight", "baselineY", "unit", "paper", "paperSize"]);
    assert.equal(s.guides.paper, "lines");
  }
  const expected = [[0, "line-0001", ["mouse"]], [2, "line-0002", ["mouse", "mouse"]]].map(([i, id, pointerTypes]) => ({
    id, file: id + ".inkml", prompt: shown[i].id, text: shown[i].text, category: shown[i].category,
    outputType: shown[i].outputType, lang: "fr", confirmed: true, pointerTypes, pressure: { min: 0.5, max: 0.5 } }));
  assert.deepEqual(manifest.samples.map(({ guides, ...s }) => checkTimes(s, files[s.file], since)), expected);
  assert.equal(files["refs.tsv"], expected.map(s => `${s.id}\t${s.prompt}\t${s.text}\n`).join(""));
  const doc = await page.evaluate(xml => {
    const root = new DOMParser().parseFromString(xml, "application/xml").documentElement;
    const annotation = type => root.querySelector(`annotation[type="${type}"]`)?.textContent;
    return { truth: annotation("truth"), prompt: annotation("prompt"), source: annotation("source"),
      language: annotation("language"), traces: root.querySelectorAll("trace").length };
  }, files["line-0002.inkml"]);
  assert.deepEqual(doc, { truth: shown[2].text, prompt: shown[2].id, source: "inkcommons-line-heldout-capture",
    language: "fr", traces: 2 });
  assert.deepEqual(errors, []);
  await page.close();
}

(async () => {
  const root = process.argv[2] || "http://127.0.0.1:8000/";
  const browser = await chromium.launch();
  try {
    await run(browser, root, { locale: "en", split: "dev" });
    await run(browser, root, { locale: "fr", split: "test" });
    console.log("Held-out lines: deep links to the dev and test prompts, one French line per sample, the as-shown check and the kind-line ZIP passed in English and French.");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
