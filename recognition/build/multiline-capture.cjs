// Multi-line mode of the capture page (« Plusieurs lignes », ?set=multiline,
// docs/data/multiline-capture.md in InkCommons Recognition). Synthetic mouse
// strokes only. Set MULTILINE_CAPTURE_ZIP to keep the publishable download.
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { chromium } = require("playwright");
const { checkMailto, checkPersonal } = require("./send.cjs");
const { checkTimes } = require("./writing-times.cjs");

// Guides are per writing line: x-height 26 % of a line and the first line's
// baseline at 70 % of it, whatever the number of lines on the pad.
function checkGuides(guides, paper = "lines") {
  assert.deepEqual(Object.keys(guides), ["xHeight", "lineHeight", "baselineY", "unit", "paper", "paperSize"]);
  assert.equal(guides.unit, "CSS px");
  assert(Math.abs(guides.xHeight - guides.lineHeight * 0.26) < 0.02, JSON.stringify(guides));
  assert(Math.abs(guides.baselineY - guides.lineHeight * 0.7) < 0.02, JSON.stringify(guides));
  assert.equal(guides.paper, paper);
  assert(Math.abs(guides.paperSize - guides.xHeight) < 0.05, JSON.stringify(guides));
}

async function check(browser) {
  const since = new Date().toISOString();
  const root = process.argv[2] || "http://127.0.0.1:8000/";
  const page = await browser.newPage({ locale: "en-US", viewport: { width: 1152, height: 900 } });
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const context = page.context();
  await page.goto(new URL("recognition/capture/?set=multiline", root).href);
  const { prompts, list } = await page.evaluate(() => import("./multiline-prompts.js")
    .then(m => ({ prompts: m.prompts, list: m.list })));
  const requests = [];
  context.on("request", request => requests.push(request.url()));
  await context.setOffline(true);
  assert.equal(list.list, "inkcommons-multiline-prompts");
  assert.equal(prompts.length, 32);
  const en = prompts.filter(p => p.language === "en"), fr = prompts.filter(p => p.language === "fr");
  assert.equal(en.length, 16);
  assert.equal(fr.length, 16);

  // The deep link opens the mode; its note replaces the formula note.
  assert.equal(await page.inputValue("#list"), "multiline");
  assert.equal(await page.innerText("#preview"), "16 texts on several lines");
  assert(await page.isVisible("#lines-note"));
  assert(await page.isHidden("#math-note"));
  await page.getByRole("radio", { name: "Trackpad" }).check();
  await page.click("#start");
  assert.equal(await page.innerText("#position"), "Text 1 of 16 · Write");
  assert(await page.isHidden("#reference"));
  assert(await page.isHidden("#formula"));

  // The prompt is shown with its line breaks, one row per line.
  const shownRows = () => page.$$eval("#lines-prompt .prompt-line", rows =>
    rows.map(r => ({ text: r.textContent, indent: r.classList.contains("indent") })));
  assert.deepEqual(await shownRows(), en[0].lines.map(text => ({ text, indent: false })));
  assert.equal(await page.getAttribute("#lines-prompt", "lang"), "en");
  // Each row stays on one line: a wrapped row would read as two.
  const rowHeights = await page.$$eval("#lines-prompt .prompt-line", rows => rows.map(r => r.getBoundingClientRect().height));
  assert(rowHeights.every(h => h < 45), JSON.stringify(rowHeights));

  // A taller pad: one writing line per text line and a spare one, drawn as
  // writing lines (baseline and dashed x-height line) by default.
  const sheetLines = () => page.$eval(".sheet", s => s.dataset.lines);
  assert.equal(await sheetLines(), "3");
  assert.equal(await page.inputValue("#guide-paper"), "lines");
  assert.equal(await page.locator(".pad-paper .ic-paper-baseline").count(), 3);
  assert.equal(await page.locator(".pad-paper .ic-paper-midline").count(), 3);
  const box = await page.locator("#pad").boundingBox();
  const baselines = await page.$$eval(".pad-paper .ic-paper-baseline", paths =>
    paths.map(p => Number(p.getAttribute("d").match(/^M0 ([\d.]+)/)[1])));
  const pitch = box.height / 3;
  baselines.forEach((y, i) => assert(Math.abs(y - (i + 0.7) * pitch) < 1, JSON.stringify({ baselines, pitch })));

  // The check sits with Skip and Confirm (as for formulas), and is needed.
  assert(await page.isVisible("#shown-lines"));
  assert(await page.isHidden("#shown-free"));
  assert.equal(await page.innerText("#shown-field"), "I wrote this text as shown");
  // Both boxes at once: the page may still be scrolling to the prompt.
  const [check, confirm] = await page.evaluate(() => ["#shown-field", "#confirm"]
    .map(s => document.querySelector(s).getBoundingClientRect().toJSON()));
  assert(Math.abs((check.y + check.height / 2) - (confirm.y + confirm.height / 2)) < 12, "the check is on the Confirm row");
  assert(check.x < confirm.x);

  const pad = page.locator("#pad");
  const settled = async () => {
    for (let last = null, tries = 0; ; tries++) {
      const b = await pad.boundingBox();
      if (b.y === last?.y && b.y >= 0) return b;
      if (b.y === last?.y || tries > 40) await pad.scrollIntoViewIfNeeded();
      assert(tries < 80, "the pad keeps moving");
      last = b;
      await page.waitForTimeout(150);
    }
  };
  const stroke = async (x0, y0, x1, y1) => {
    const b = await settled();
    await page.mouse.move(b.x + x0, b.y + y0);
    await page.mouse.down();
    await page.mouse.move(b.x + x1, b.y + y1, { steps: 4 });
    await page.mouse.up();
  };
  // Two synthetic "lines" of ink.
  await stroke(40, pitch * 0.5, 200, pitch * 0.6);
  await stroke(40, pitch * 1.5, 160, pitch * 1.6);
  assert(await page.isDisabled("#confirm"));
  await page.check("#shown");
  await page.click("#confirm");
  assert.equal(await page.innerText("#position"), "Text 2 of 16 · Write");
  assert(!await page.isChecked("#shown"));

  // Skip to the indented prompt: its indented rows are indented.
  const indented = en.findIndex(p => p.indent.length);
  for (let i = 1; i < indented; i++) await page.click("#skip");
  assert.deepEqual(await shownRows(), en[indented].lines.map((text, i) => ({ text, indent: en[indented].indent.includes(i) })));
  const rows = await page.$$eval("#lines-prompt .prompt-line", rs => rs.map(r => r.getBoundingClientRect().left + parseFloat(getComputedStyle(r).paddingLeft)));
  assert(rows[1] > rows[0] + 20, JSON.stringify(rows));
  assert.equal(await sheetLines(), String(en[indented].lines.length + 1));

  // The free prompt: one paragraph, the writer chooses the breaks, five lines.
  const free = en.findIndex(p => p.free);
  for (let i = indented; i < free; i++) await page.click("#skip");
  assert(await page.isVisible("#lines-free"));
  assert.equal(await page.innerText("#lines-free"), "Write this text over several lines, breaking the lines where you like.");
  assert.equal(await page.innerText("#shown-field"), "I wrote this text, with my own line breaks");
  assert.equal(await sheetLines(), "5");
  assert.equal(await page.locator(".pad-paper .ic-paper-baseline").count(), 5);
  await stroke(40, 60, 200, 80);
  await page.check("#shown");
  await page.click("#confirm");
  assert.equal(await page.innerText("#counts"), `2 confirmed · ${free - 1} skipped`);

  // French interface during the session: the labels follow, the texts stay English.
  await page.locator(".lang-switch input[value=fr]").check();
  assert.equal(await page.innerText("#position"), `Texte ${free + 2} sur 16 · Écrivez`);
  assert.equal(await page.innerText("#shown-field"), "J’ai écrit ce texte tel qu’affiché");
  assert.deepEqual(await shownRows(), en[free + 1].lines.map((text, i) => ({ text, indent: en[free + 1].indent.includes(i) })));
  assert.match(await page.innerText("#licence-field"), /Je place mes textes sous licence CC BY 4\.0/);
  await page.locator(".lang-switch input[value=en]").check();

  // Export: personal without the licence and evaluation, then publishable.
  const personal = "Personal export: without the CC BY 4.0 licence and evaluation, these texts are not a contribution.";
  assert.match(await page.innerText("#licence-field"), /I license my texts under CC BY 4\.0/);
  assert.equal(await page.innerText("#export-hint"), personal);
  const exportZip = async () => {
    const pending = page.waitForEvent("download");
    await page.click("#export");
    return pending;
  };
  const read = async download => JSON.parse(execFileSync("python3", ["-c", `
import json, sys, zipfile
with zipfile.ZipFile(sys.argv[1]) as archive:
    assert all(f.compress_type == zipfile.ZIP_STORED for f in archive.infolist())
    print(json.dumps({f: archive.read(f).decode() for f in archive.namelist()}))
`, await download.path()], { encoding: "utf8" }));
  let download = await exportZip();
  assert.equal(download.suggestedFilename(), "inkcommons-multiline-capture.zip");
  assert.equal(JSON.parse((await read(download))["manifest.json"]).publishable, false);
  await checkPersonal(page);
  await page.check("#licence");
  await page.check("#evaluation");
  assert.equal(await page.innerText("#export-hint"), "");
  download = await exportZip();
  if (process.env.MULTILINE_CAPTURE_ZIP) await download.saveAs(process.env.MULTILINE_CAPTURE_ZIP);
  const files = await read(download);
  assert.deepEqual(Object.keys(files).sort(), ["lines-0001.inkml", "lines-0002.inkml", "manifest.json", "refs.tsv"]);
  const manifest = JSON.parse(files["manifest.json"]);
  assert.deepEqual(Object.keys(manifest), ["version", "kind", "prompts", "language", "device", "input", "units",
    "contributor", "licence", "publishable", "writer", "confirmation", "samples"]);
  assert.equal(manifest.kind, "multiline");
  assert.deepEqual(manifest.prompts, list);
  assert.equal(manifest.language, "en");
  assert.equal(manifest.publishable, true);
  assert.equal(manifest.confirmation, "sample");
  assert.deepEqual(manifest.input, { method: "trackpad", guessed: "mouse" });
  manifest.samples.forEach(s => checkGuides(s.guides));
  // When each text was written, UTC, in the manifest and the InkML.
  assert.deepEqual(manifest.samples.map(({ guides, ...sample }) => checkTimes(sample, files[sample.file], since)), [
    { id: "lines-0001", file: "lines-0001.inkml", prompt: en[0].id, text: en[0].truth, lines: 2, lang: "en",
      confirmed: true, pointerTypes: ["mouse", "mouse"], pressure: { min: 0.5, max: 0.5 } },
    { id: "lines-0002", file: "lines-0002.inkml", prompt: en[free].id, text: en[free].truth, lines: null, lang: "en",
      confirmed: true, pointerTypes: ["mouse"], pressure: { min: 0.5, max: 0.5 } },
  ]);
  assert(en[0].truth.includes("\n"));
  // refs.tsv keeps one line per sample: line breaks are escaped.
  const escaped = text => text.replaceAll("\\", "\\\\").replaceAll("\n", "\\n").replaceAll("\t", "\\t");
  assert.equal(files["refs.tsv"],
    `lines-0001\t${en[0].id}\t${escaped(en[0].truth)}\nlines-0002\t${en[free].id}\t${escaped(en[free].truth)}\n`);
  const doc = await page.evaluate(xml => {
    const root = new DOMParser().parseFromString(xml, "application/xml").documentElement;
    const annotation = type => root.querySelector(`annotation[type="${type}"]`)?.textContent;
    return { truth: annotation("truth"), prompt: annotation("prompt"), source: annotation("source"),
      language: annotation("language"), traces: root.querySelectorAll("trace").length };
  }, files["lines-0001.inkml"]);
  assert.deepEqual(doc, { truth: en[0].truth, prompt: en[0].id, source: "inkcommons-multiline-capture",
    language: "en", traces: 2 });
  await checkMailto(page, { kind: "multiline", file: "inkcommons-multiline-capture.zip", count: 2,
    uses: "evaluation", credit: "anonymous (InkCommons volunteers)" });
  assert.deepEqual(requests, []);

  // Deleting returns to the word lists and an ordinary pad.
  page.once("dialog", dialog => dialog.accept());
  await page.click("#delete");
  assert(await page.isHidden("#lines-note") || await page.inputValue("#list") !== "multiline");
  assert.equal(await page.$eval(".sheet", s => s.dataset.lines ?? null), null);

  // A French page shows the French texts, and exports in French.
  await context.setOffline(false);
  await page.goto(new URL("recognition/capture/?set=multiline", root).href);
  await page.locator(".lang-switch input[value=fr]").check();
  assert.equal(await page.innerText("#preview"), "16 textes sur plusieurs lignes");
  assert.match(await page.innerText("#lines-note"), /Recopiez chaque texte ligne par ligne/);
  await page.getByRole("radio", { name: "Pavé tactile" }).check();
  await page.click("#start");
  assert.equal(await page.innerText("#position"), "Texte 1 sur 16 · Écrivez");
  assert.deepEqual(await shownRows(), fr[0].lines.map(text => ({ text, indent: false })));
  assert.equal(await page.getAttribute("#lines-prompt", "lang"), "fr");
  await stroke(40, 40, 200, 60);
  await page.check("#shown");
  await page.click("#confirm");
  download = await exportZip();
  const french = JSON.parse((await read(download))["manifest.json"]);
  assert.equal(french.language, "fr");
  assert.equal(french.samples[0].prompt, fr[0].id);
  assert.equal(french.samples[0].text, fr[0].truth);
  assert.equal(french.samples[0].lang, "fr");
  assert.deepEqual(errors, []);
  console.log("Multi-line capture, line breaks, pad lines, confirmation and ZIP passed (EN and FR).");
}

(async () => {
  const browser = await chromium.launch();
  try { await check(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
