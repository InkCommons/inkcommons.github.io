// "My session" on Evaluate recognition, in English and French, with
// synthetic mouse ink and a stand-in for the demo worker, so the check runs
// offline and in CI: three runs of different kinds (numbers, maths, several
// lines) chained with "Chain another set", the panel (each sample with its
// ink, reading, mark and time; per-run and session summaries), removing a
// sample and a run after a keyboard-usable confirmation, Undo, a reload that
// restores the session from IndexedDB without the removed items, "Clear
// session" that deletes the database, and no horizontal scroll at 360 px.
// After the reload, "Export my session" writes one session ZIP (ADR 0038 of
// the recognition repository): each kept run in its folder as its own
// export writes it, the answers given once, and the removed ink absent.
// SESSION_ZIP=<prefix> saves the ZIPs as <prefix>-en.zip and <prefix>-fr.zip.
// The single-run export is checked by the other evaluate checks.
const assert = require("node:assert/strict");
const fs = require("node:fs");

// The files of a store-only ZIP, by name.
function unzip(bytes) {
  const files = new Map();
  let at = 0;
  while (bytes.readUInt32LE(at) === 0x04034b50) {
    assert.equal(bytes.readUInt16LE(at + 8), 0, "stored, not compressed");
    const size = bytes.readUInt32LE(at + 18), length = bytes.readUInt16LE(at + 26);
    const start = at + 30 + length + bytes.readUInt16LE(at + 28);
    const name = bytes.subarray(at + 30, at + 30 + length).toString("utf8");
    assert(!files.has(name), "one entry per name");
    files.set(name, bytes.subarray(start, start + size).toString("utf8"));
    at = start + size;
  }
  return files;
}
const SHARED = ["device", "input", "units", "contributor", "licence", "publishable"];
const { chromium } = require("playwright");

const model = { id: "InkCommons/inkcommons-recognition-preview", revision: "local" };

// The stand-in finds the prompt from where the first stroke starts. Text
// prompts: one stroke reads the prompt, two read "zz". Formulas: "z z z",
// never exact. Several lines: the text as given, over its lines.
const fakeWorker = ({ texts, mathml, lines }) => `
const texts = ${JSON.stringify(texts)}, mathml = ${JSON.stringify(mathml)};
const lines = ${JSON.stringify(lines)};
const model = ${JSON.stringify(model)};
let lang;
self.onmessage = ({ data }) => {
  if ("local" in data) { lang = data.language; self.postMessage({ ready: true }); return; }
  const { revision, strokes, outputType, multiline } = data;
  const i = Math.round((strokes[0][0].x - 20) / 10);
  if (outputType === "formula") {
    self.postMessage({ revision, result: { kind: "math", version: 1, candidates: [{ latex: "z z z", mathml: mathml[i], score: 0.9 }] },
      model, decoding: { maxCandidates: 5, latexPrior: true, priorWeight: 0.25 } });
    return;
  }
  const decoding = { languages: [lang], maxCandidates: 4, outputType, languageModel: null };
  if (multiline) {
    const text = lines[i];
    self.postMessage({ revision, result: { candidates: [{ text, score: 1 }], multiline: true }, text, model, decoding,
      lines: text.split("\\n").map((line, n) => ({ strokes: [n], box: [0, n * 40, 100, n * 40 + 30], slope: 0,
        candidates: [{ text: line, score: 0.9 }] })) });
    return;
  }
  const text = strokes.length === 1 ? texts[i] : "zz";
  self.postMessage({ revision, outputType, result: { candidates: [{ text, score: 0.9 }] }, model, decoding });
};`;

const words = {
  en: {
    ready: "Model ready.", title: "My session", exportTitle: "Export my session", exportButton: "Export my session (.zip)", chain: "Chain another set", clear: "Clear session", undo: "Undo",
    added: n => `Run ${n} added to My session.`, sampleRemoved: "Sample removed.", runRemoved: "Run removed.",
    lastRemoved: n => `Sample removed, and run ${n} with it: it had no other sample.`,
    restored: "Removal undone.", cleared: "Your session was cleared from this browser.", remove: "Remove", clearButton: "Clear",
    cancel: "Cancel", sets: { numbers: "Digits and numbers", maths: "Math formulas", multiline: "Several lines" }, language: "English",
    total: (runs, samples, exact) => `${runs} run${runs === 1 ? "" : "s"} · ${samples} sample${samples === 1 ? "" : "s"} · ${exact} read exactly`,
    removed: (runs, samples) => ` · removed: ${runs} run${runs === 1 ? "" : "s"}, ${samples} sample${samples === 1 ? "" : "s"}`,
    summary: (exact, count) => new RegExp(`^${exact} of ${count} read exactly · character error rate `),
    maths: count => new RegExp(`^0 of ${count} read exactly · token error rate `),
    lines: /^Lines found: \d+ of \d+ · right number of lines: \d+ of \d+ texts · Per-line character error rate /,
  },
  fr: {
    ready: "Modèle prêt.", title: "Ma session", exportTitle: "Exporter ma session", exportButton: "Exporter ma session (.zip)", chain: "Enchaîner une autre série", clear: "Vider la session", undo: "Annuler la suppression",
    added: n => `Série ${n} ajoutée à « Ma session ».`, sampleRemoved: "Échantillon supprimé.", runRemoved: "Série supprimée.",
    lastRemoved: n => `Échantillon supprimé, et la série ${n} avec lui\u202f: elle n’avait pas d’autre échantillon.`,
    restored: "Suppression annulée.", cleared: "Votre session a été effacée de ce navigateur.", remove: "Supprimer", clearButton: "Vider",
    cancel: "Annuler", sets: { numbers: "Chiffres et nombres", maths: "Formules mathématiques", multiline: "Plusieurs lignes" },
    language: "Français",
    total: (runs, samples, exact) => `${runs} série${runs === 1 ? "" : "s"} · ${samples} échantillon${samples === 1 ? "" : "s"} · ` +
      `${exact} lu${exact > 1 ? "s" : ""} exactement`,
    removed: (runs, samples) => ` · supprimés : ${runs} série${runs === 1 ? "" : "s"}, ${samples} échantillon${samples === 1 ? "" : "s"}`,
    summary: (exact, count) => new RegExp(`^${exact} sur ${count} lues exactement · taux d’erreur par caractère `),
    maths: count => new RegExp(`^0 sur ${count} lues exactement · taux d’erreur par jeton `),
    lines: /^Lignes trouvées : \d+ sur \d+ · bon nombre de lignes : \d+ sur \d+ textes · Taux d’erreur/,
  },
};

async function check(browser, lang) {
  const w = words[lang];
  const root = process.argv[2] || "http://127.0.0.1:8000/";
  const url = path => new URL(path, root).href;
  const context = await browser.newContext({ viewport: { width: 1152, height: 900 }, locale: lang === "fr" ? "fr-FR" : "en-US" });
  context.setDefaultTimeout(15000);
  const errors = [], requests = [];
  context.on("request", request => requests.push(request.url()));

  // The prompts as the page shows them: numbers drawn with seed 7, the maths
  // list, and the dev texts on several lines.
  const probe = await context.newPage();
  await probe.goto(url("recognition/capture/"));
  const data = await probe.evaluate(async lang => {
    const { draw } = await import("/recognition/draw.js");
    const { displayText } = await import("/recognition/locale-numbers.mjs");
    const { prompts } = await import("/recognition/evaluate/math-eval-prompts.js");
    const { prompts: texts } = await import("/recognition/capture/multiline-prompts.js");
    const numbers = draw({ category: "numbers", language: lang, count: 10, seed: 7 });
    const dev = texts.filter(p => p.language === lang && p.split === "dev");
    return {
      texts: numbers.map(p => displayText(p.text, lang, p.language)),
      mathml: prompts.map(p => p.mathml),
      // The first text read as written, the second on one line.
      lines: dev.map((p, i) => (i === 1 ? p.truth.replace(/\n/g, " ") : p.truth)),
    };
  }, lang);
  await probe.close();
  await context.route(/\/recognition\/demo\/worker\.js/, r => r.fulfill({ contentType: "text/javascript", body: fakeWorker(data) }));

  const page = await context.newPage();
  page.on("pageerror", error => errors.push(error.message));
  const write = async (x, strokes, ys = [40]) => {
    let box;
    for (let last = null; ; last = box.y) {
      box = await page.locator("#pad").boundingBox();
      if (box.y === last && box.y >= 0) break;
      if (box.y === last) await page.locator("#pad").scrollIntoViewIfNeeded();
      await page.waitForTimeout(150);
    }
    for (const y of ys) {
      for (let s = 0; s < strokes; s++) {
        await page.mouse.move(box.x + x + 30 * s, box.y + y);
        await page.mouse.down();
        await page.mouse.move(box.x + x + 30 * s + 8, box.y + y + 30, { steps: 4 });
        await page.mouse.up();
      }
    }
  };
  // Write prompt i of the run and wait until it is read.
  const step = async (i, strokes, ys) => {
    await write(20 + 10 * i, strokes, ys);
    await page.click("#read");
    await page.waitForFunction(n => {
      const [read, skipped] = document.querySelector("#counts").textContent.match(/\d+/g).map(Number);
      return read + skipped === n;
    }, i + 1);
  };
  const stopAndChain = async number => {
    await page.click("#finish");
    await page.locator("#results").waitFor();
    const preview = page.locator('#session-panel-current');
    assert(await preview.isVisible());
    assert(await preview.locator("svg.session-ink").first().isVisible());
    assert.equal(await preview.locator("button").count(), 0);
    assert(await page.isEnabled("#chain"));
    assert.equal(await page.locator("#chain .label").innerText(), w.chain);
    await page.click("#chain");
    await page.locator("#setup").waitFor();
    assert.equal(await preview.count(), 0);
    assert(await page.isVisible("#session-panel-" + number));
    assert.equal(await page.innerText("#session-message"), w.added(number));
    assert(await page.isHidden("#session-undo"));
  };
  const total = () => page.innerText("#session-total");
  const runs = () => page.locator("#session-runs .session-run");
  const read = () => page.evaluate(async () => {
    if (!(await indexedDB.databases()).some(db => db.name === "inkcommons-evaluate-session")) return null;
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("inkcommons-evaluate-session");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const value = await new Promise((resolve, reject) => {
      const request = db.transaction("session").objectStore("session").get("current");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    db.close();
    return value;
  });
  // The page saves in the background: read until the stored session is the
  // expected one (or give up after 5 s and let the assertions report it).
  const stored = async (ready = () => true) => {
    const end = Date.now() + 5000;
    for (;;) {
      const value = await read();
      if (ready(value) || Date.now() > end) return value;
      await page.waitForTimeout(50);
    }
  };

  // Run 1: numbers, seed 7. Prompts 1 and 3 read exactly, prompt 2 not.
  await page.goto(url(`recognition/evaluate/?lang=${lang}&set=numbers&size=10&seed=7`));
  await page.getByText(w.ready).waitFor();
  assert(await page.isHidden("#my-session"));
  await page.check("#input-confirm");
  await page.click("#start");
  assert(await page.isHidden("#my-session"));
  await step(0, 1);
  await step(1, 2);
  await step(2, 1);
  await stopAndChain(1);
  assert(await page.isVisible("#my-session"));
  assert.equal(await page.innerText("#my-session-title"), w.title);
  assert.equal(await total(), w.total(1, 3, 2));

  // Run 2: maths, chosen at setup. Two formulas, both read wrong.
  await page.selectOption("#set", "maths");
  await page.getByText(w.ready).waitFor();
  await page.click("#start");
  assert(await page.isHidden("#my-session"));
  await page.click("#formula-model summary");
  await step(0, 1);
  await step(1, 1);
  await stopAndChain(2);

  // Run 3: several lines. The first text read as written, the second on one
  // line, the third as written.
  await page.selectOption("#set", "multiline");
  await page.getByText(w.ready).waitFor();
  await page.click("#start");
  await step(0, 1, [40, 200]);
  await step(1, 1, [40, 200]);
  await step(2, 1, [40, 200]);
  await stopAndChain(3);
  assert.equal(await total(), w.total(3, 8, 4));

  // The panel: each run with its set and language, its summary, its samples.
  assert.equal(await runs().count(), 3);
  const tab = n => page.locator("#session-tab-" + n);
  const headings = [], summaries = [];
  for (const n of [1, 2, 3]) {
    await tab(n).click();
    headings.push(await page.innerText("#session-runs h3"));
    summaries.push(await page.innerText("#session-runs .session-summary"));
    assert.equal(await page.locator("#session-runs [hidden] svg").count(), 0);
  }
  assert.deepEqual(headings, [1, 2, 3].map((n, i) =>
    `${lang === "fr" ? "Série" : "Run"} ${n} · ${Object.values(w.sets)[i]} · ${w.language}`));
  assert.match(summaries[0], w.summary(2, 3));
  assert.match(summaries[1], w.maths(2));
  assert.match(summaries[2], w.lines);
  await tab(3).press("Home");
  assert(await page.isVisible("#session-panel-1"));
  assert.equal(await page.locator("#session-runs [role=tabpanel]:visible").count(), 1);
  const first = runs().nth(0).locator(".session-sample");
  assert.equal(await first.count(), 3);
  assert.deepEqual(await first.locator(".session-prompt").allInnerTexts(), data.texts.slice(0, 3));
  assert.equal(await first.nth(1).locator(".session-reading bdi").innerText(), "zz");
  assert.deepEqual(await first.locator(".result-mark").evaluateAll(marks => marks.map(m => m.classList.contains("is-ok"))), [true, false, true]);
  // A thumbnail of the ink: one line per stroke, and the time written.
  assert.deepEqual(await first.locator("svg.session-ink").evaluateAll(s => s.map(svg => svg.querySelectorAll("polyline").length)), [1, 2, 1]);
  assert(await first.locator("time").evaluateAll(t => t.every(e => /^\d{4}-\d\d-\d\dT.*Z$/.test(e.dateTime) && e.textContent)));
  // Formulas: the prompt as MathML.
  await tab(1).press("ArrowRight");
  assert.equal(await runs().nth(1).locator(".session-prompt math").count(), 2);
  // Several lines: the reading line by line.
  await tab(3).click();
  assert.equal(await runs().nth(2).locator(".session-reading bdi").first().innerText(), data.lines[0]);

  // Stored: the session id, each run's export metadata, the samples' ink.
  let saved = await stored(v => v?.runs.length === 3);
  assert.deepEqual(saved.runs[1].samples.map(s => s.modelShown), [true, false]);
  assert.match(saved.session, /^[0-9a-f]{16}$/);
  assert.deepEqual(saved.runs.map(r => [r.kind, r.set, r.lang, r.page, r.samples.length]),
    [["text", "numbers", lang, lang, 3], ["maths", "maths", lang, lang, 2], ["multiline", "multiline", lang, lang, 3]]);
  assert.equal(saved.runs[0].seed, 7);
  assert.equal(saved.runs[0].draw.ids.length, 10);
  assert.equal(saved.runs[0].list, lang);
  assert.equal(saved.runs[1].list, "eval");
  assert(saved.runs.every(r => r.samples.every(s => s.strokes.length && s.times.startedAt && s.model.id && s.decoding)));
  assert(saved.runs[0].samples.every(s => s.guides && s.item.id));
  assert.deepEqual(saved.removed, { runs: 0, samples: 0 });

  // Remove the second sample of run 1: Escape cancels and gives focus back.
  await tab(1).click();
  const target = first.nth(1).locator(".session-remove");
  assert.equal(await target.innerText(), w.remove);
  assert.match(await target.getAttribute("aria-label"), new RegExp(data.texts[1].replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "$"));
  await target.focus();
  await page.keyboard.press("Enter");
  await page.locator("#session-confirm[open]").waitFor();
  assert.equal(await page.evaluate(() => document.activeElement.id), "session-cancel");
  assert.equal(await page.innerText("#session-cancel"), w.cancel);
  assert.equal(await page.innerText("#session-ok"), w.remove);
  await page.keyboard.press("Escape");
  await page.locator("#session-confirm").waitFor({ state: "hidden" });
  assert.equal(await page.evaluate(() => document.activeElement.className), "session-remove");
  assert.equal(await total(), w.total(3, 8, 4));
  // Confirm with the keyboard: Tab to Remove, then Enter.
  await page.keyboard.press("Enter");
  await page.locator("#session-confirm[open]").waitFor();
  await page.keyboard.press("Tab");
  assert.equal(await page.evaluate(() => document.activeElement.id), "session-ok");
  await page.keyboard.press("Enter");
  await page.locator("#session-confirm").waitFor({ state: "hidden" });
  assert.equal(await page.innerText("#session-message"), w.sampleRemoved);
  assert.equal(await page.innerText("#session-undo"), w.undo);
  assert.equal(await page.evaluate(() => document.activeElement.id), "session-undo");
  assert.equal(await page.getAttribute("#session-message", "role"), "status");
  assert.equal(await total(), w.total(3, 7, 4) + w.removed(0, 1));
  assert.deepEqual(await first.locator(".session-prompt").allInnerTexts(), [data.texts[0], data.texts[2]]);
  // The removed ink is already gone from the database.
  saved = await stored(v => v?.removed.samples === 1);
  assert.deepEqual(saved.removed, { runs: 0, samples: 1 });
  assert.equal(saved.runs[0].removed, 1);
  assert.deepEqual(saved.runs[0].samples.map(s => s.prompt), [data.texts[0], data.texts[2]]);

  // Remove run 3, then undo it. Its 3 samples count as removed too (ADR 0038).
  await tab(3).click();
  await runs().nth(2).locator(".session-remove-run").click();
  await page.click("#session-ok");
  assert.equal(await page.innerText("#session-message"), w.runRemoved);
  assert.equal(await runs().count(), 2);
  assert.equal(await total(), w.total(2, 4, 2) + w.removed(1, 4));
  saved = await stored(v => v?.runs.length === 2);
  assert.deepEqual([saved.runs.length, saved.removed], [2, { runs: 1, samples: 4 }]);
  await page.click("#session-undo");
  assert.equal(await page.innerText("#session-message"), w.restored);
  assert(await page.isHidden("#session-undo"));
  assert.equal(await runs().count(), 3);
  assert.equal(await total(), w.total(3, 7, 4) + w.removed(0, 1));
  saved = await stored(v => v?.runs.length === 3);
  assert.deepEqual([saved.runs.length, saved.removed], [3, { runs: 0, samples: 1 }]);

  // Remove run 2 (2 samples) for good.
  await tab(2).click();
  await runs().nth(1).locator(".session-remove-run").click();
  await page.click("#session-ok");
  assert.equal(await total(), w.total(2, 5, 4) + w.removed(1, 3));
  // Wait for the save before reloading.
  await stored(v => v?.removed.runs === 1);

  // A reload restores the session without the removed sample and run, at 360 px.
  await page.setViewportSize({ width: 360, height: 780 });
  await page.reload();
  await page.locator("#my-session").waitFor();
  assert.equal(await page.innerText("#session-message"), "");
  assert.equal(await total(), w.total(2, 5, 4) + w.removed(1, 3));
  assert.equal(await page.innerText("#session-runs h3"), headings[2]);
  await tab(1).click();
  assert.equal(await page.innerText("#session-runs h3"), headings[0]);
  assert.deepEqual(await runs().nth(0).locator(".session-prompt").allInnerTexts(), [data.texts[0], data.texts[2]]);
  saved = await stored();
  assert.deepEqual(saved.removed, { runs: 1, samples: 3 });
  // Per run: the samples removed from a kept run.
  assert.deepEqual(saved.runs.map(r => r.removed), [1, 0]);
  assert.equal(JSON.stringify(saved).includes('"zz"'), false, "the removed sample's reading is gone");
  const noScroll = () => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
  assert(await noScroll(), "no horizontal scroll at 360 px");

  // Export my session, with the consent, licence and e-mail blocks of the
  // results moved into the panel.
  assert(await page.isVisible("#session-export"));
  assert.equal(await page.innerText("#session-export-title"), w.exportTitle);
  assert.equal(await page.innerText("#session-export-button"), w.exportButton);
  assert(await page.isVisible("#session-export #consent"));
  assert(await page.isVisible("#session-export #licence"));
  await page.locator("#input-method input[value=mouse]").check();
  if (!await page.isChecked("#input-confirm")) await page.check("#input-confirm");
  await page.check("#evaluation");
  assert(await page.isDisabled("#session-export-button"), "a contribution needs the licence");
  await page.check("#licence");
  assert(await page.isEnabled("#session-export-button"));
  const [download] = await Promise.all([page.waitForEvent("download"), page.click("#session-export-button")]);
  assert.equal(download.suggestedFilename(), "inkcommons-evaluate-session.zip");
  const zipped = fs.readFileSync(await download.path());
  if (process.env.SESSION_ZIP) fs.writeFileSync(`${process.env.SESSION_ZIP}-${lang}.zip`, zipped);
  const files = unzip(zipped);
  assert.deepEqual([...files.keys()].sort(), ["manifest.json",
    "run-01/manifest.json", "run-01/refs.tsv", "run-01/word-0001.inkml", "run-01/word-0002.inkml",
    "run-02/lines-0001.inkml", "run-02/lines-0002.inkml", "run-02/lines-0003.inkml", "run-02/manifest.json", "run-02/refs.tsv"]);
  const manifest = JSON.parse(files.get("manifest.json"));
  assert.deepEqual(Object.keys(manifest), ["version", "kind", "session", ...SHARED, "writer", "removed", "runs"]);
  assert.deepEqual([manifest.version, manifest.kind, manifest.session, manifest.removed, manifest.runs],
    [1, "session", saved.session, { runs: 1, samples: 3 },
      [{ dir: "run-01", kind: "words", removed: 1 }, { dir: "run-02", kind: "multiline" }]]);
  assert.equal(manifest.input.method, "mouse");
  assert.deepEqual(manifest.contributor, { version: 1, credit: "anonymous", uses: { evaluation: true, training: false } });
  assert.deepEqual(manifest.licence, { id: "CC-BY-4.0", url: "https://creativecommons.org/licenses/by/4.0/legalcode.en", accepted: true });
  assert.equal(manifest.publishable, true);
  // The writer profile, stated once for the session (writer-profile.cjs).
  assert.deepEqual(manifest.writer, { version: 1 });
  const [wordsRun, linesRun] = ["run-01", "run-02"].map(dir => JSON.parse(files.get(`${dir}/manifest.json`)));
  for (const run of [wordsRun, linesRun]) assert.deepEqual([...SHARED, "writer"].filter(k => k in run), [], "shared keys only once");
  // The words run as its own export: the kept prompts, its draw and summary.
  assert.equal(wordsRun.kind, undefined);
  assert.equal(wordsRun.list, lang);
  assert.deepEqual(wordsRun.samples.map(s => s.prompt), [data.texts[0], data.texts[2]]);
  assert.deepEqual(wordsRun.samples.map(s => s.reading.text), [data.texts[0], data.texts[2]]);
  assert.equal(wordsRun.draw.ids.length, 10);
  assert.deepEqual([wordsRun.run.count, wordsRun.run.exact], [2, 2]);
  assert.equal(files.get("run-01/refs.tsv"), `word-0001\t${data.texts[0]}\nword-0002\t${data.texts[2]}\n`);
  assert.equal(linesRun.kind, "multiline");
  assert.equal(linesRun.samples.length, 3);
  // The removed ink is not there: no "zz" reading, no maths run.
  const everything = [...files.values()].join("\n");
  assert.equal(everything.includes("zz"), false, "the removed sample is not in the ZIP");
  assert.equal(everything.includes('"math"'), false, "the removed run is not in the ZIP");
  assert(await page.isVisible("#session-export #send"), "the e-mail step follows the export");
  assert(await noScroll(), "no horizontal scroll at 360 px with the export");
  await tab(1).click();
  await runs().nth(0).locator(".session-remove").first().click();
  assert(await noScroll(), "no horizontal scroll with the dialog open");
  await page.click("#session-cancel");

  // A new run chained after the reload joins the same session (one wrong reading).
  await page.selectOption("#set", "numbers");
  await page.getByText(w.ready).waitFor();
  await page.check("#input-confirm");
  await page.click("#start");
  await step(0, 2);
  await stopAndChain(4);
  assert.equal(await total(), w.total(3, 6, 4) + w.removed(1, 3));
  assert.equal((await stored(v => v?.runs.length === 3)).session, saved.session);
  assert(await noScroll());

  // Removing the only sample of run 4 removes the run too, as a deleted run;
  // Undo brings both back.
  await runs().nth(2).locator(".session-remove").click();
  await page.click("#session-ok");
  assert.equal(await page.innerText("#session-message"), w.lastRemoved(4));
  assert.equal(await runs().count(), 2);
  assert.equal(await total(), w.total(2, 5, 4) + w.removed(2, 4));
  saved = await stored(v => v?.removed.runs === 2);
  assert.deepEqual([saved.runs.map(r => r.number), saved.removed], [[1, 3], { runs: 2, samples: 4 }]);
  assert(saved.runs.every(r => r.samples.length > 0));
  await page.click("#session-undo");
  assert.equal(await runs().count(), 3);
  assert.equal(await total(), w.total(3, 6, 4) + w.removed(1, 3));
  saved = await stored(v => v?.removed.runs === 1);
  assert.deepEqual([saved.runs.map(r => [r.number, r.samples.length, r.removed]), saved.removed],
    [[[1, 2, 1], [3, 3, 0], [4, 1, 0]], { runs: 1, samples: 3 }]);

  // Clear session: confirmed, the database is deleted.
  await page.click("#session-clear");
  assert.equal(await page.innerText("#session-ok"), w.clearButton);
  assert.equal(await page.innerText("#session-clear"), w.clear);
  await page.click("#session-ok");
  assert.equal(await page.innerText("#session-message"), w.cleared);
  assert.equal(await runs().count(), 0);
  assert(await page.isHidden("#session-clear"));
  assert.equal(await page.evaluate(() => document.activeElement.id), "my-session-title");
  await page.waitForFunction(async () => !(await indexedDB.databases()).some(db => db.name === "inkcommons-evaluate-session"));
  await page.reload();
  await page.getByText(w.ready).waitFor();
  assert(await page.isHidden("#my-session"));
  assert.equal(await stored(), null);

  assert.deepEqual(requests.filter(r => !r.startsWith(new URL(root).origin) && !r.startsWith("data:")), []);
  assert.deepEqual(errors, []);
  await context.close();
}

(async () => {
  const browser = await chromium.launch();
  try {
    for (const lang of ["en", "fr"]) await check(browser, lang);
  } finally {
    await browser.close();
  }
  console.log("Evaluate session: chained runs of three kinds, the panel, removal with confirmation and undo, IndexedDB restore, clearing and 360 px layout passed in English and French.");
})().catch(error => { console.error(error); process.exitCode = 1; });
