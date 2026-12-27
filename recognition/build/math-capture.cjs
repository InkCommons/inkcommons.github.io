// Maths mode of the capture page (M8.14). Synthetic mouse strokes only.
// Set MATH_CAPTURE_ZIP to keep the publishable download for loader tests.
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { chromium } = require("playwright");

// The pad's guides under each sample, in ink coordinates (pad-toolbar.cjs
// checks the control): default pad, so the ruling 26 % and baseline 70 % of it.
// The paper behind the ink (paper.js) is recorded too: by default the writing
// lines, the fixed guides of the earlier series, one lowercase height apart.
function checkGuides(guides, paper = "lines", margin) {
  assert.deepEqual(Object.keys(guides), ["xHeight", "lineHeight", "baselineY", "unit", "paper", "paperSize",
    ...(margin === undefined ? [] : ["margin"])]);
  assert.equal(guides.unit, "CSS px");
  assert(Math.abs(guides.paperSize - guides.lineHeight * 0.26) < 0.05, JSON.stringify(guides));
  assert(Math.abs(guides.baselineY - guides.lineHeight * 0.7) < 0.02, JSON.stringify(guides));
  assert.equal(guides.paper, paper);
  // The lowercase height the paper rules: one interline (a quarter square) on Seyès.
  assert(Math.abs(guides.xHeight - guides.paperSize / (paper === "seyes" ? 4 : 1)) < 0.02, JSON.stringify(guides));
  assert.equal(guides.margin, margin);
}
const { checkMailto, checkPersonal, checkNoBanner } = require("./send.cjs");
const { checkTimes } = require("./writing-times.cjs");

async function check(browser) {
  const since = new Date().toISOString();
  const root = process.argv[2] || "http://127.0.0.1:8000/";
  const page = await browser.newPage({ locale: "en-US", viewport: { width: 1152, height: 900 } });
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const context = page.context();
  const written = latex => page.evaluate(async latex => (await import("/recognition/math-display.mjs")).compactLatex(latex), latex);
  await page.goto(new URL("recognition/capture/?lang=en", root).href);
  const requests = [];
  context.on("request", request => requests.push(request.url()));
  await context.setOffline(true);

  const { prompts, list } = await page.evaluate(() => import("./math-prompts.js")
    .then(m => ({ prompts: m.prompts, list: m.list })));
  assert.equal(prompts.length, 40);
  assert.equal(list.list, "inkcommons-math-prompts");

  assert(await page.isHidden("#math-note"));
  await page.selectOption("#list", "math");
  assert.equal(await page.innerText("#preview"), "40 formulas");
  assert(await page.isVisible("#math-note"));
  // Set 2 (dev) is the default; set 1 is the held-out test list.
  assert.equal(await page.inputValue("#set"), "2");
  await page.selectOption("#set", "1");
  // "How are you writing?" is answered once, at setup: a trackpad, though "Mouse" is guessed.
  assert(await page.isChecked("#input-method input[value=mouse]"));
  assert(await page.isDisabled("#start"));
  await page.getByRole("radio", { name: "Trackpad" }).check();
  await page.click("#start");
  assert.equal(await page.innerText("#position"), "Formula 1 of 40 · Write");
  // The LaTeX code is folded (capture-display.cjs checks it opens), written
  // as typed: y = -3x + 7, not the tokens.
  assert(await page.isHidden("#formula-latex"));
  assert.equal(await page.textContent("#formula-latex"), "2x + 3 = 7");
  // The prompt renders as native MathML, with no maths library.
  const box = await page.locator("#formula-math math").boundingBox();
  assert(box.width > 40 && box.height > 10, JSON.stringify(box));
  assert(await page.isHidden("#reference"));
  assert(await page.isVisible("#shown"));
  assert(await page.isVisible("#licence"));

  const pad = page.locator("#pad");
  // Starting focuses the prompt with a smooth scroll: wait until the pad stops moving.
  const settled = async () => {
    // A pad scrolled above the viewport (after checking a box below it) is brought back.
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
  // The writer must confirm the formula as shown.
  await stroke(40, 60, 90, 120);
  assert(await page.isDisabled("#confirm"));
  await page.check("#shown");
  assert(await page.isEnabled("#confirm"));
  // Redo: clearing removes the ink, so nothing can be confirmed.
  await page.click("#clear");
  assert(await page.isDisabled("#confirm"));
  await stroke(40, 60, 90, 120);
  await page.click("#confirm");
  // The next formula starts unticked.
  assert.equal(await page.textContent("#formula-latex"), "3(x - 1) = 2x + 5");
  assert(!await page.isChecked("#shown"));
  await page.click("#skip");
  assert.equal(await page.textContent("#formula-latex"), "y = ax + b");
  // The writer may change paper mid-series: each sample records its own.
  assert.equal(await page.inputValue("#guide-paper"), "lines", "the earlier series' guides by default");
  await page.selectOption("#guide-paper", "seyes");
  await page.selectOption("#guide-margin", "2");
  await stroke(30, 50, 60, 100);
  await stroke(70, 50, 100, 100);
  await page.check("#shown");
  await page.click("#confirm");
  assert.equal(await page.innerText("#counts"), "2 confirmed · 1 skipped");

  const personal = "Personal export: without the CC BY 4.0 licence and evaluation, these formulas are not a contribution.";
  assert(!await page.isChecked("#licence"));
  // The export reuses the setup answer, shown on one line, with no second question.
  assert.equal(await page.innerText("#input-written"), "Written with: trackpad");
  assert.equal(await page.innerText("#input-summary-hint"), "");
  assert.equal(await page.locator("#input-summary #input-method").count(), 0);
  assert.equal(await page.innerText("#export-hint"), personal);
  assert(await page.isEnabled("#export"));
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

  // Without the licence, the export is personal.
  let download = await exportZip();
  assert.equal(download.suggestedFilename(), "inkcommons-math-capture-set1-test.zip");
  let manifest = JSON.parse((await read(download))["manifest.json"]);
  assert.equal(manifest.publishable, false);
  assert.equal(manifest.licence.accepted, false);
  await checkNoBanner(page);
  await checkPersonal(page);

  // The licence alone is not enough: evaluation is needed too.
  await page.check("#licence");
  assert.equal(await page.innerText("#export-hint"), personal);
  await page.check("#evaluation");
  assert.equal(await page.innerText("#export-hint"), "");
  download = await exportZip();
  if (process.env.MATH_CAPTURE_ZIP) await download.saveAs(process.env.MATH_CAPTURE_ZIP);
  const files = await read(download);
  assert.deepEqual(Object.keys(files).sort(), ["formula-0001.inkml", "formula-0002.inkml", "manifest.json", "refs.tsv"]);
  manifest = JSON.parse(files["manifest.json"]);
  assert.deepEqual(Object.keys(manifest), ["version", "kind", "prompts", "language", "device", "input", "units",
    "contributor", "licence", "publishable", "writer", "confirmation", "samples"]);
  assert.deepEqual(manifest.input, { method: "trackpad", guessed: "mouse" });
  assert.equal(manifest.version, 1);
  assert.equal(manifest.kind, "math");
  assert.deepEqual(manifest.prompts, list);
  assert.equal(manifest.language, "und");
  assert.deepEqual(manifest.contributor, { version: 1, credit: "anonymous", uses: { evaluation: true, training: false } });
  assert.deepEqual(manifest.licence, { id: "CC-BY-4.0", url: "https://creativecommons.org/licenses/by/4.0/legalcode.en", accepted: true });
  assert.equal(manifest.publishable, true);
  await checkMailto(page, { kind: "maths", file: "inkcommons-math-capture-set1-test.zip", count: 2,
    uses: "evaluation", credit: "anonymous (InkCommons volunteers)" });
  assert.equal(manifest.confirmation, "formula");
  checkGuides(manifest.samples[0].guides);
  checkGuides(manifest.samples[1].guides, "seyes", 2);
  // When each formula was written, UTC, in the manifest and the InkML.
  assert.deepEqual(manifest.samples.map(({ guides, ...sample }) => checkTimes(sample, files[sample.file], since)), [
    // The page language each prompt was shown in, and whether the writer
    // opened the handwritten version (capture-display.cjs opens it).
    { id: "formula-0001", file: "formula-0001.inkml", prompt: "m01", latex: "2 x + 3 = 7", confirmed: true, lang: "en",
      model_shown: false, pointerTypes: ["mouse"], pressure: { min: 0.5, max: 0.5 } },
    { id: "formula-0002", file: "formula-0002.inkml", prompt: "m03", latex: "y = a x + b", confirmed: true, lang: "en",
      model_shown: false, pointerTypes: ["mouse", "mouse"], pressure: { min: 0.5, max: 0.5 } },
  ]);
  assert.equal(files["refs.tsv"], "formula-0001\tm01\t2 x + 3 = 7\nformula-0002\tm03\ty = a x + b\n");
  const doc = await page.evaluate(xml => {
    const root = new DOMParser().parseFromString(xml, "application/xml").documentElement;
    const annotation = type => root.querySelector(`annotation[type="${type}"]`)?.textContent;
    return {
      namespace: root.namespaceURI, truth: annotation("truth"), prompt: annotation("prompt"),
      source: annotation("source"), language: annotation("language"),
      profile: JSON.parse(annotation("inkcommons-profile")),
      traces: root.querySelectorAll("trace").length,
    };
  }, files["formula-0002.inkml"]);
  assert.deepEqual(doc, {
    namespace: "http://www.w3.org/2003/InkML", truth: "y = a x + b", prompt: "m03",
    source: "inkcommons-math-capture", language: "und",
    profile: { version: 1, traceIds: ["t0", "t1"], truthSpans: [], recognition: null }, traces: 2,
  });

  // French interface.
  await page.locator(".lang-switch input[value=fr]").check();
  assert.equal(await page.innerText("#position"), "Formule 4 sur 40 · Écrivez");
  assert.match(await page.innerText("#set option[value='2']"), /Série 2 \(dev\)/);
  assert.match(await page.innerText("#shown-field"), /J’ai écrit cette formule telle qu’affichée/);
  assert.match(await page.innerText("#licence-field"), /CC BY 4\.0, qui autorise tout usage, y compris commercial/);
  assert.equal(await page.innerText("#input-written"), "Écrit avec\u202f: pavé tactile");
  assert.equal(await page.innerText("#input-change"), "Modifier");
  assert.equal(await page.innerText("#input-method legend"), "Comment écrivez-vous\u202f?");
  assert.match(await page.innerText("#input-method"),
    /Stylet sur l’écran \(tablette, téléphone, écran à stylet ou ordinateur 2-en-1\)/);
  assert.match(await page.innerText("#input-method"), /Tablette graphique sans écran/);
  assert.match(await page.innerText("#input-method"), /Pavé tactile/);
  assert.equal(await page.innerText("#input-guess"), "Notre estimation\u202f: Souris.");
  await page.locator(".lang-switch input[value=en]").check();

  // Deleting returns to the word lists and forgets the licence choice.
  page.once("dialog", dialog => dialog.accept());
  await page.click("#delete");
  assert.equal(await page.inputValue("#list"), "en");
  assert(await page.isHidden("#math-note"));
  assert(!await page.isChecked("#licence"));
  assert(!await page.isChecked("#input-confirm"));
  await page.check("#input-confirm");
  await page.click("#start");
  // Word lists show their own licence box, unticked.
  assert(await page.isVisible("#licence"));
  assert(!await page.isChecked("#licence"));
  assert.match(await page.innerText("#licence-field"), /I license my words under CC BY 4\.0/);
  assert.doesNotMatch(await page.innerText("#licence-field"), /formulas/);
  assert(await page.isHidden("#formula"));
  assert(await page.isVisible("#reference"));
  assert.deepEqual(requests, []);

  // ?set=2 opens maths mode on the dev list, and its manifest names list 2.
  await context.setOffline(false);
  await page.goto(new URL("recognition/capture/?lang=en&set=2", root).href);
  const v2 = await page.evaluate(() => import("./math-prompts-v2.js").then(m => ({ prompts: m.prompts, list: m.list })));
  assert.equal(v2.prompts.length, 40);
  assert.equal(v2.list.version, 2);
  assert(v2.prompts.every(p => /^d\d\d$/.test(p.id)));
  const v1 = new Set(prompts.map(p => p.latex));
  assert(v2.prompts.every(p => !v1.has(p.latex)));
  assert.equal(await page.inputValue("#list"), "math");
  assert.equal(await page.inputValue("#set"), "2");
  assert.equal(await page.innerText("#preview"), "40 formulas");
  // A new page load asks again; "Other" needs a few words before starting.
  await page.getByRole("radio", { name: "Other" }).check();
  assert(await page.isDisabled("#start"));
  assert.equal(await page.innerText("#start-hint"), "Describe the other input method in a few words.");
  await page.fill("#input-detail", "Voice control");
  await page.click("#start");
  assert.equal(await page.textContent("#formula-latex"), await written(v2.prompts[0].latex));
  await stroke(40, 60, 90, 120);
  await page.check("#shown");
  await page.click("#confirm");
  assert.equal(await page.innerText("#input-written"), "Written with: other (Voice control)");
  download = await exportZip();
  assert.equal(download.suggestedFilename(), "inkcommons-math-capture-set2-dev.zip");
  manifest = JSON.parse((await read(download))["manifest.json"]);
  assert.deepEqual(manifest.prompts, v2.list);
  assert.equal(manifest.samples[0].prompt, "d01");
  assert.deepEqual(manifest.input, { method: "other", detail: "Voice control", guessed: "mouse" });
  // Set 2: personal without uses and licence, then offered by e-mail with both.
  assert.equal(manifest.publishable, false);
  await checkPersonal(page);
  await page.check("#evaluation");
  await page.check("#licence");
  assert(await page.isHidden("#send"));
  download = await exportZip();
  manifest = JSON.parse((await read(download))["manifest.json"]);
  assert.equal(manifest.publishable, true);
  await checkMailto(page, { kind: "maths", file: "inkcommons-math-capture-set2-dev.zip", count: 1,
    uses: "evaluation", credit: "anonymous (InkCommons volunteers)" });

  // ?set=3 opens the M8.11b test list, new formulas, and its manifest names list 3.
  await page.goto(new URL("recognition/capture/?lang=en&set=3", root).href);
  const v3 = await page.evaluate(() => import("./math-prompts-v3.js").then(m => ({ prompts: m.prompts, list: m.list })));
  assert.equal(v3.prompts.length, 40);
  assert.equal(v3.list.version, 3);
  assert(v3.prompts.every(p => /^t\d\d$/.test(p.id)));
  assert(v3.prompts.every(p => !v1.has(p.latex) && !v2.prompts.some(q => q.latex === p.latex)));
  assert.equal(await page.inputValue("#list"), "math");
  assert.equal(await page.inputValue("#set"), "3");
  assert.equal(await page.innerText("#preview"), "40 formulas");
  await page.getByRole("radio", { name: "Other" }).check();
  await page.fill("#input-detail", "Voice control");
  await page.click("#start");
  assert.equal(await page.textContent("#formula-latex"), await written(v3.prompts[0].latex));
  await stroke(40, 60, 90, 120);
  await page.check("#shown");
  await page.click("#confirm");
  download = await exportZip();
  assert.equal(download.suggestedFilename(), "inkcommons-math-capture-set3-test.zip");
  manifest = JSON.parse((await read(download))["manifest.json"]);
  assert.deepEqual(manifest.prompts, v3.list);
  assert.equal(manifest.samples[0].prompt, "t01");

  // ?set=4 opens the M8.11e held-out list: 60 new formulas, each with its own
  // split (u01 to u20 dev, u21 to u60 test), and its manifest names list 4.
  await page.goto(new URL("recognition/capture/?lang=en&set=4", root).href);
  const v4 = await page.evaluate(() => import("./math-prompts-v4.js").then(m => ({ prompts: m.prompts, list: m.list })));
  assert.equal(v4.prompts.length, 60);
  assert.equal(v4.list.version, 4);
  assert(v4.prompts.every((p, i) => p.id === `u${String(i + 1).padStart(2, "0")}`));
  assert(v4.prompts.every((p, i) => p.split === (i < 20 ? "dev" : "test")));
  assert(v4.prompts.every(p => !v1.has(p.latex) && ![v2, v3].some(l => l.prompts.some(q => q.latex === p.latex))));
  assert.equal(await page.inputValue("#list"), "math");
  assert.equal(await page.inputValue("#set"), "4");
  assert.equal(await page.innerText("#preview"), "60 formulas");
  await page.getByRole("radio", { name: "Other" }).check();
  await page.fill("#input-detail", "Voice control");
  await page.click("#start");
  assert.equal(await page.textContent("#formula-latex"), await written(v4.prompts[0].latex));
  await stroke(40, 60, 90, 120);
  await page.check("#shown");
  await page.click("#confirm");
  download = await exportZip();
  assert.equal(download.suggestedFilename(), "inkcommons-math-capture-set4-dev-test.zip");
  manifest = JSON.parse((await read(download))["manifest.json"]);
  assert.deepEqual(manifest.prompts, v4.list);
  assert.equal(manifest.samples[0].prompt, "u01");

  // ?set=5 opens the maths diagnostic list: 59 formulas, each with its own
  // split and its category, writing-path step and vocabulary.
  await page.goto(new URL("recognition/capture/?lang=en&set=5", root).href);
  const v5 = await page.evaluate(() => import("./math-prompts-v5.js").then(m => ({ prompts: m.prompts, list: m.list })));
  assert.equal(v5.prompts.length, 59);
  assert.equal(v5.list.version, 5);
  assert(v5.prompts.every((p, i) => p.id === `g${String(i + 1).padStart(2, "0")}`));
  assert(v5.prompts.every(p => ["dev", "test"].includes(p.split) && [5, 6, 7].includes(p.step) && ["v1", "v2"].includes(p.vocabulary)));
  assert(v5.prompts.every(p => !v1.has(p.latex) && ![v2, v3, v4].some(l => l.prompts.some(q => q.latex === p.latex))));
  assert.equal(await page.inputValue("#set"), "5");
  assert.equal(await page.innerText("#preview"), "59 formulas");
  // &step=7: the mathematical sentences only, in their own ZIP.
  await page.goto(new URL("recognition/capture/?lang=en&set=5&step=7", root).href);
  const sentences = v5.prompts.filter(p => p.step === 7);
  assert.equal(await page.innerText("#preview"), `${sentences.length} formulas`);
  await page.getByRole("radio", { name: "Other" }).check();
  await page.fill("#input-detail", "Voice control");
  await page.click("#start");
  assert.equal(await page.textContent("#formula-latex"), await written(sentences[0].latex));
  assert.match(await page.textContent("#formula-latex"), /^\\forall x \\in I, f\(x\) \\geqslant 0$/);
  await stroke(40, 60, 90, 120);
  await page.check("#shown");
  await page.click("#confirm");
  download = await exportZip();
  assert.equal(download.suggestedFilename(), "inkcommons-math-capture-set5-step7-dev-test.zip");
  manifest = JSON.parse((await read(download))["manifest.json"]);
  assert.deepEqual(manifest.prompts, v5.list);
  assert.equal(manifest.samples[0].prompt, sentences[0].id);

  // ?set=6 opens the M8.17 test list: 40 formulas, every one a test prompt
  // in vocabulary v1, 7 with z, none repeating an earlier set.
  await page.goto(new URL("recognition/capture/?lang=en&set=6", root).href);
  const v6 = await page.evaluate(() => import("./math-prompts-v6.js").then(m => ({ prompts: m.prompts, list: m.list })));
  assert.equal(v6.prompts.length, 40);
  assert.equal(v6.list.version, 6);
  assert(v6.prompts.every((p, i) => p.id === `h${String(i + 1).padStart(2, "0")}`));
  assert(v6.prompts.every(p => p.split === "test" && [5, 6].includes(p.step) && p.vocabulary === "v1"));
  assert.equal(v6.prompts.filter(p => p.latex.split(" ").includes("z")).length, 7);
  assert(v6.prompts.every(p => !v1.has(p.latex) && ![v2, v3, v4, v5].some(l => l.prompts.some(q => q.latex === p.latex))));
  assert.equal(await page.inputValue("#set"), "6");
  assert.equal(await page.innerText("#preview"), "40 formulas");
  await page.getByRole("radio", { name: "Other" }).check();
  await page.fill("#input-detail", "Voice control");
  await page.click("#start");
  assert.equal(await page.textContent("#formula-latex"), await written(v6.prompts[0].latex));
  await stroke(40, 60, 90, 120);
  await page.check("#shown");
  await page.click("#confirm");
  download = await exportZip();
  assert.equal(download.suggestedFilename(), "inkcommons-math-capture-set6-test.zip");
  manifest = JSON.parse((await read(download))["manifest.json"]);
  assert.deepEqual(manifest.prompts, v6.list);
  assert.equal(manifest.samples[0].prompt, "h01");

  // ?set=7&part=3 opens the M8.18d dev list on its third part: 300 dev
  // formulas in vocabulary v1, none repeating an earlier set, written 50 at
  // a time; the ZIP names its part.
  await page.goto(new URL("recognition/capture/?lang=en&set=7&part=3", root).href);
  const v7 = await page.evaluate(() => import("./math-prompts-v7.js").then(m => ({ prompts: m.prompts, list: m.list })));
  assert.equal(v7.prompts.length, 300);
  assert.equal(v7.list.version, 7);
  assert(v7.prompts.every((p, i) => p.id === `i${String(i + 1).padStart(3, "0")}`));
  assert(v7.prompts.every(p => p.split === "dev" && [5, 6].includes(p.step) && p.vocabulary === "v1"));
  assert(v7.prompts.every(p => !v1.has(p.latex) && ![v2, v3, v4, v5, v6].some(l => l.prompts.some(q => q.latex === p.latex))));
  // The shown LaTeX writes ⩽ as the MathML shows it, and a unit after a
  // number upright after a thin space, as the MathML sets it.
  assert.equal(await written("0 < x \\leq 1"), "0 < x \\leqslant 1");
  assert.equal(await written("a \\geq b"), "a \\geqslant b");
  assert.equal(await written("t = 0 . 2 5 s"), "t = 0.25\\,\\mathrm{s}");
  assert.equal(await written("v = 2 5 m / s ^ { 2 }"), "v = 25\\,\\mathrm{m}/\\mathrm{s}^{2}");
  assert.equal(await written("\\lambda = 6 . 3 3 \\times 1 0 ^ { - 7 } m"), "\\lambda = 6.33 \\times 10^{-7}\\,\\mathrm{m}");
  assert.equal(await written("p = \\sqrt { 2 m E _ { c } }"), "p = \\sqrt{2mE_{c}}");
  assert(v7.prompts.every(p => !p.latex.includes("\\mathrm")), "canonical prompts carry no \\mathrm");
  assert.equal(await page.inputValue("#set"), "7");
  assert.equal(await page.isVisible("#part-field"), true);
  assert.equal(await page.inputValue("#part"), "3");
  assert.equal(await page.innerText("#preview"), "50 formulas");
  await page.getByRole("radio", { name: "Other" }).check();
  await page.fill("#input-detail", "Voice control");
  await page.click("#start");
  assert.equal(await page.textContent("#formula-latex"), await written(v7.prompts[100].latex));
  await stroke(40, 60, 90, 120);
  await page.check("#shown");
  await page.click("#confirm");
  download = await exportZip();
  assert.equal(download.suggestedFilename(), "inkcommons-math-capture-set7-part3-dev.zip");
  manifest = JSON.parse((await read(download))["manifest.json"]);
  assert.deepEqual(manifest.prompts, v7.list);
  assert.equal(manifest.samples[0].prompt, "i101");
  // Another set hides the part choice.
  await page.goto(new URL("recognition/capture/?lang=en&set=6", root).href);
  assert.equal(await page.isVisible("#part-field"), false);
  assert.deepEqual(errors, []);
  console.log("Maths capture, per-formula confirmation, licence and ZIP passed.");
}

(async () => {
  const browser = await chromium.launch();
  try { await check(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
