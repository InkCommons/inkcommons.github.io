// The contributor path, in English and French, with synthetic mouse ink and a
// stand-in for the demo worker, so the check runs offline and in CI:
// - the path page: the adults-only paragraph (notice 1.1), seven steps in order, steps 1 to
//   4 linked to Evaluate (`?path=N`) with their prompt counts, a cursive
//   player link of at most 128 characters, steps without prompts on this
//   site shown as not available, no horizontal scroll at 360 px;
// - Evaluate `?path=1` to `?path=7`: the adults-only paragraph before Start;
// - Evaluate `?path=1`: the step banner and its seven steps, no set or size
//   to choose, the step's prompts in list order, the export (a word capture
//   ZIP whose draw names path-v1, seed 0, every prompt of the step, run set
//   `path-letters`), the e-mail subject and its notice 1.1 lines, then "Next step", which keeps the
//   run in My session (with its step) and sets up step 2;
// - back on the path page, step 1 marked as written;
// - step 4: a decimal with a unit in the page's convention (3,5 km, 3.5 km);
// - step 6 (formulas of maths set 5): a test formula's reading waits for the
//   results, and it can't be redone.
// PATH_ZIP=<prefix> saves the step 1 ZIPs as <prefix>-en.zip and -fr.zip.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { chromium } = require("playwright");

function unzip(bytes) {
  const files = new Map();
  let at = 0;
  while (bytes.readUInt32LE(at) === 0x04034b50) {
    const size = bytes.readUInt32LE(at + 18), length = bytes.readUInt16LE(at + 26);
    const start = at + 30 + length + bytes.readUInt16LE(at + 28);
    files.set(bytes.subarray(at + 30, at + 30 + length).toString("utf8"), bytes.subarray(start, start + size).toString("utf8"));
    at = start + size;
  }
  return files;
}

const model = { id: "InkCommons/inkcommons-recognition-preview", revision: "local" };
// The stand-in finds the prompt from where the first stroke starts: one
// stroke reads the prompt, two read "zz".
const fakeWorker = texts => `
const texts = ${JSON.stringify(texts)}, model = ${JSON.stringify(model)};
let lang;
self.onmessage = ({ data }) => {
  if ("local" in data) { lang = data.language; self.postMessage({ ready: true }); return; }
  const { revision, strokes, outputType } = data;
  const i = Math.round((strokes[0][0].x - 20) / 10);
  if (outputType === "formula") {
    const candidates = [{ latex: "1", mathml: "<math><mn>1</mn></math>", score: 0.9 }];
    self.postMessage({ revision, result: { kind: "math", version: 1, candidates }, model,
      decoding: { maxCandidates: 5, latexPrior: false, priorWeight: null } });
    return;
  }
  const text = strokes.length === 1 ? texts[i] : "zz";
  self.postMessage({ revision, outputType, result: { candidates: [{ text, score: 0.9 }] }, model,
    decoding: { languages: [lang], maxCandidates: 4, outputType, languageModel: null } });
};`;

const words = {
  en: {
    adults: /^Adults only: to contribute, you must be at least 18 and legally an adult where you live\./,
    notice: ["Notice: version 1.1", "I am at least 18, legally an adult where I live, and this is my own handwriting."],
    step: (n, title) => `Step ${n}: ${title}`, titles: ["Letters and joins", "Digits and signs", "Words and sentences",
      "Numbers and units", "Simple formulas", "Structured formulas", "Mathematical sentences"],
    count: n => `${n} prompts, always the same, in order`, unavailable: "Not available yet: its formulas are on the way.",
    start: n => `Write step ${n} →`, banner: (n, title) => `Writing path, step ${n} of 7: ${title}`, ready: "Model ready.",
    preview: n => `This step has ${n} prompts, always the same, in order.`, next: "Next step",
    progress: n => `${n} of 7 steps kept in My session on this device.`, written: "kept in My session on this device", unit: "3.5 km",
    test: "Written. This formula is a test formula: what the model read shows with the results, at the end of the step.",
  },
  fr: {
    adults: /^Réservé aux personnes majeures\u202f: pour contribuer, vous devez avoir au moins 18 ans/,
    notice: ["Notice\u202f: version 1.1", "J’ai au moins 18 ans, je suis légalement adulte là où je vis et il s’agit de ma propre écriture."],
    step: (n, title) => `Étape ${n} : ${title}`, titles: ["Lettres et liaisons", "Chiffres et signes", "Mots et phrases",
      "Nombres et unités", "Formules simples", "Formules structurées", "Phrases mathématiques"],
    count: n => `${n} consignes, toujours les mêmes, dans l’ordre`, unavailable: "Pas encore disponible\u202f: ses formules arrivent.",
    start: n => `Écrire l’étape ${n} →`, banner: (n, title) => `Parcours d’écriture, étape ${n} sur 7 : ${title}`, ready: "Modèle prêt.",
    preview: n => `Cette étape compte ${n} consignes, toujours les mêmes, dans l’ordre.`, next: "Étape suivante",
    progress: n => `${n} étape${n > 1 ? "s" : ""} sur 7 gardée${n > 1 ? "s" : ""} dans « Ma session » sur cet appareil.`,
    written: "gardée dans « Ma session » sur cet appareil", unit: "3,5 km",
    test: "C’est écrit. Cette formule sert de test\u202f: ce que le modèle a lu s’affiche avec les résultats, à la fin de l’étape.",
  },
};

async function check(browser, lang) {
  const w = words[lang];
  const root = process.argv[2] || "http://127.0.0.1:8000/";
  const url = path => new URL(path, root).href;
  const context = await browser.newContext({ viewport: { width: 1152, height: 900 }, locale: lang === "fr" ? "fr-FR" : "en-US" });
  context.setDefaultTimeout(15000);
  const errors = [];

  // The path page.
  const page = await context.newPage();
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(url("recognition/path/"));
  const steps = page.locator("#steps > li");
  await steps.first().waitFor();
  // The adults-only paragraph of the participant notice 1.1, shared with Evaluate.
  assert.match(await page.innerText("main > p.adults"), w.adults);
  assert.equal(await steps.count(), 7);
  assert.deepEqual(await page.locator("#steps h3").allInnerTexts(), w.titles.map((title, i) => w.step(i + 1, title)));
  const data = await page.evaluate(async lang => {
    const { stepPrompts, available } = await import("/recognition/path-steps.js");
    const { displayText } = await import("/recognition/locale-numbers.mjs");
    return {
      counts: [1, 2, 3, 4, 5, 6, 7].map(step => stepPrompts(step, lang).length),
      available: [1, 2, 3, 4, 5, 6, 7].map(available),
      step1: stepPrompts(1, lang).map(p => displayText(p.text, lang, p.language)),
      ids1: stepPrompts(1, lang).map(p => p.id),
    };
  }, lang);
  assert.deepEqual(data.counts.slice(0, 4), [36, 33, 26, 26]);
  for (let i = 0; i < 7; i++) {
    const meta = await steps.nth(i).locator(".path-meta").innerText();
    if (data.available[i]) {
      if (i < 4) assert.equal(meta, w.count(data.counts[i]));
      const start = steps.nth(i).locator("a.button.primary");
      assert.equal(await start.innerText(), w.start(i + 1));
      const href = new URL(await start.getAttribute("href"), url("recognition/path/"));
      assert.equal(href.pathname, "/recognition/evaluate/");
      assert.equal(href.searchParams.get("path"), String(i + 1));
    } else {
      assert(i >= 4, "the text steps are always available");
      assert.equal(meta, w.unavailable);
      assert.equal(await steps.nth(i).locator("a.button.primary").count(), 0);
    }
  }
  // The cursive player writes the step's prompts, at most 128 characters.
  const cursive = new URL(await steps.nth(0).locator("a.button:not(.primary)").getAttribute("href"), url("recognition/path/"));
  assert.equal(cursive.pathname, "/cursive/");
  assert.equal(cursive.searchParams.get("hand"), "ecole");
  assert.equal(cursive.searchParams.get("autoplay"), "1");
  const text = cursive.searchParams.get("text");
  assert(text.length > 40 && text.length <= 128 && text.startsWith("a  b  d"), text);
  assert.equal(await page.innerText("#progress"), w.progress(0));
  assert(await page.isHidden("#path-export"));
  await page.setViewportSize({ width: 360, height: 800 });
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "no horizontal scroll at 360 px");
  await page.setViewportSize({ width: 1152, height: 900 });

  // Every step states adults only (notice 1.1) before its first prompt:
  // the paragraph comes before Start, and no prompt is shown yet.
  for (let step = 1; step <= 7; step++) {
    await page.goto(url(`recognition/evaluate/?path=${step}`));
    await page.locator("#path-title").waitFor();
    assert.match(await page.innerText("p.adults"), w.adults, `step ${step}`);
    assert(await page.isVisible("p.adults") && await page.isVisible("#start"), `step ${step}`);
    assert(await page.evaluate(() => Boolean(document.querySelector("p.adults")
      .compareDocumentPosition(document.querySelector("#start")) & Node.DOCUMENT_POSITION_FOLLOWING)), `step ${step}: adults before Start`);
    assert(!await page.isVisible("#word"), `step ${step}: no prompt before Start`);
  }
  await page.goto(url("recognition/path/"));
  await steps.first().waitFor();

  // Step 1 on Evaluate.
  await context.route(/\/recognition\/demo\/worker\.js/, r => r.fulfill({ contentType: "text/javascript", body: fakeWorker(data.step1) }));
  await steps.nth(0).locator("a.button.primary").click();
  await page.getByText(w.ready).waitFor();
  assert(await page.isVisible("#path-banner"));
  assert.equal(await page.innerText("#path-title"), w.banner(1, w.titles[0]));
  assert.equal(await page.locator("#path-progress li").count(), 7);
  assert.equal(await page.locator("#path-progress [aria-current=step]").innerText(), w.step(1, w.titles[0]));
  assert(await page.isHidden("#set") && await page.isHidden("#size"), "a step has no set or size to choose");
  assert.equal(await page.innerText("#preview"), w.preview(36));
  await page.check("#input-confirm");
  await page.click("#start");
  const write = async (i, strokes) => {
    let box;
    for (let last = null; ; last = box.y) {
      box = await page.locator("#pad").boundingBox();
      // The taller formula pad can start near the bottom of the viewport.
      if (box.y === last && box.y >= 0 && box.y + 100 <= page.viewportSize().height) break;
      if (box.y === last) await page.locator("#pad").evaluate(pad => pad.scrollIntoView({ block: "center", behavior: "instant" }));
      await page.waitForTimeout(150);
    }
    for (let s = 0; s < strokes; s++) {
      await page.mouse.move(box.x + 20 + 10 * i + 30 * s, box.y + 40);
      await page.mouse.down();
      await page.mouse.move(box.x + 28 + 10 * i + 30 * s, box.y + 70, { steps: 4 });
      await page.mouse.up();
    }
    await page.click("#read");
    await page.waitForFunction(n => {
      const [read, skipped] = document.querySelector("#counts").textContent.match(/\d+/g).map(Number);
      return read + skipped === n;
    }, i + 1);
  };
  // The prompts in list order: a, b, d.
  for (let i = 0; i < 3; i++) {
    assert.equal(await page.innerText("#word"), data.step1[i]);
    await write(i, i === 1 ? 2 : 1);
  }
  await page.click("#finish");
  await page.locator("#results").waitFor();
  assert(await page.locator("#help").evaluate(d => d.open), "the export comes open");
  assert.equal(await page.locator("#chain .label").innerText(), w.next);
  await page.check("#evaluation");
  await page.check("#licence");
  const pending = page.waitForEvent("download");
  await page.click("#export");
  const download = await pending;
  const bytes = fs.readFileSync(await download.path());
  if (process.env.PATH_ZIP) fs.writeFileSync(`${process.env.PATH_ZIP}-${lang}.zip`, bytes);
  const manifest = JSON.parse(unzip(bytes).get("manifest.json"));
  assert.equal(manifest.list, lang);
  assert.deepEqual(manifest.writer, { version: 1 });
  assert.equal(manifest.draw.pool, "inkcommons-path-prompts");
  assert.equal(manifest.draw.version, 1);
  assert.match(manifest.draw.sha256, /^[0-9a-f]{64}$/);
  assert.equal(manifest.draw.category, "letters");
  assert.equal(manifest.draw.seed, 0);
  assert.deepEqual(manifest.draw.ids, data.ids1);
  assert.equal(manifest.draw.count, 36);
  assert.equal(manifest.run.set, "path-letters");
  assert.equal(manifest.run.count, 3);
  assert.equal(manifest.run.exact, 2);
  assert.deepEqual(manifest.samples.map(s => [s.promptId, s.prompt, s.category, s.outputType]),
    data.ids1.slice(0, 3).map((id, i) => [id, data.step1[i], "letters", "text"]));
  assert(manifest.samples.every(s => s.reading && s.lang === lang));
  const mail = decodeURIComponent(await page.getAttribute("#send-mail", "href"));
  assert.match(mail, /subject=\[InkCommons\] Contribution – path step 1 – \d{4}-\d\d-\d\d/);
  // The e-mail names the participant notice 1.1, as on the other pages.
  const body = new URL(await page.getAttribute("#send-mail", "href")).searchParams.get("body").split("\n");
  for (const line of w.notice) assert(body.includes(line), line);

  // Next step: the run kept in My session with its step, step 2 set up.
  await page.click("#chain");
  await page.locator("#setup").waitFor();
  assert.equal(new URL(page.url()).searchParams.get("path"), "2");
  assert.equal(await page.innerText("#path-title"), w.banner(2, w.titles[1]));
  assert.equal(await page.innerText("#preview"), w.preview(33));
  await page.waitForFunction(() => document.querySelector('#path-progress li[data-step="1"]').classList.contains("written"));
  const saved = await page.evaluate(async () => {
    const { savedSession } = await import("/recognition/evaluate/session.js?v=5");
    for (let i = 0; i < 50; i++) {
      const session = await savedSession();
      if (session?.runs.length) return session;
      await new Promise(r => setTimeout(r, 50));
    }
    return null;
  });
  assert.deepEqual(saved.runs.map(r => [r.path, r.set, r.samples.length, r.draw.pool]), [[1, "path-letters", 3, "inkcommons-path-prompts"]]);

  // Back on the path page: step 1 written.
  await page.goto(url("recognition/path/"));
  await page.waitForFunction(() => document.querySelector('#steps li[data-step="1"]')?.classList.contains("written"));
  assert.equal(await page.innerText("#progress"), w.progress(1));
  assert.equal(await steps.nth(0).locator(".path-meta").innerText(), w.count(36) + " · " + w.written);

  // Step 4: a decimal with its unit in the page's convention.
  await page.goto(url(`recognition/evaluate/?path=4&lang=${lang}`));
  await page.getByText(w.ready).waitFor();
  await page.check("#input-confirm");
  await page.click("#start");
  assert.equal(await page.innerText("#word"), w.unit);
  assert(await page.isHidden(".formula-extras"));
  await write(0, 2);
  await page.click("#finish");
  await page.locator("#results").waitFor();
  // Review step 4 alongside the previously saved step 1 before chaining.
  const tabs = page.locator("#session-runs [role=tab]");
  const panel = page.locator("#session-runs [role=tabpanel]:visible");
  assert.equal(await tabs.count(), 2);
  assert.equal(await tabs.last().getAttribute("aria-selected"), "true");
  assert.equal(await panel.locator(".session-prompt").innerText(), w.unit);
  assert.equal(await panel.locator(".session-ink polyline").count(), 2);
  assert.equal(await panel.locator("button").count(), 0);
  await tabs.last().press("ArrowLeft");
  assert.equal(await panel.locator(".session-sample").count(), 3);
  assert.equal(await tabs.first().getAttribute("aria-selected"), "true");
  await tabs.first().press("End");
  assert.equal(await panel.locator(".session-prompt").innerText(), w.unit);
  await page.click("#again");
  assert.equal(await tabs.count(), 1);
  assert.equal(await panel.locator(".session-sample").count(), 3);
  assert.deepEqual(await page.evaluate(async () => {
    const { savedSession } = await import("/recognition/evaluate/session.js?v=5");
    return (await savedSession()).runs.map(r => r.path);
  }), [1], "reviewing a run does not store it");

  // Step 6: formulas; the first test formula shows no reading and no redo.
  const splits = await page.evaluate(async () => (await import("/recognition/path-steps.js")).stepPrompts(6, "fr").map(p => p.split));
  assert(splits.includes("test") && splits.includes("dev"), "step 6 has dev and test formulas");
  await page.goto(url(`recognition/evaluate/?path=6&lang=${lang}`));
  await page.getByText(w.ready).waitFor();
  assert.equal(await page.innerText("#path-title"), w.banner(6, w.titles[5]));
  await page.check("#input-confirm");
  await page.click("#start");
  assert.equal(await page.innerText("#formula-code summary"), lang === "fr" ? "Voir le code LaTeX" : "Show LaTeX code");
  await page.locator("#formula-model").waitFor();
  assert.equal(await page.innerText("#formula-model summary"), lang === "fr" ? "Voir l’écriture manuscrite" : "Show handwritten version");
  assert(await page.isHidden("#formula-latex"));
  assert(await page.isHidden("#formula-model-ink svg"));
  await page.click("#formula-code summary");
  assert.equal(await page.innerText("#formula-latex"), await page.getAttribute("#word math", "alttext"));
  await page.click("#formula-model summary");
  assert(await page.isVisible("#formula-model-ink svg"));
  assert(await page.locator("#formula-model-ink path").count() > 5);
  const first = splits.indexOf("test");
  for (let i = 0; i <= first; i++) await write(i, 1);
  assert(await page.isHidden("#formula-latex"));
  assert(await page.isHidden("#formula-model-ink svg"));
  assert.equal(await page.innerText("#last"), w.test);
  assert(await page.isDisabled("#redo"), "no redo after a test formula");

  // Finish steps 2 to 7, keeping one sample from each. The first run
  // is already stored. Its archive and the final one must both be present.
  await page.goto(url(`recognition/evaluate/?path=2&lang=${lang}`));
  await page.getByText(w.ready).waitFor();
  await page.check("#input-confirm");
  for (let step = 2; step <= 7; step++) {
    await page.click("#start");
    await write(0, 1);
    await page.click("#finish");
    await page.locator("#results").waitFor();
    assert.equal(await page.isVisible("#keep-export"), step === 7);
    if (step < 7) await page.click("#chain");
  }
  await page.click("#keep-export");
  assert(await page.isVisible("#session-export #input-confirm"));
  assert.equal(await tabs.count(), 7);
  assert(await page.isChecked("#input-confirm"));
  assert(await page.isHidden("#setup"));
  const downloadSession = async () => {
    await page.check("#evaluation");
    assert(await page.isDisabled("#session-export-button"));
    await page.check("#licence");
    const [download] = await Promise.all([page.waitForEvent("download"), page.click("#session-export-button")]);
    assert.equal(download.suggestedFilename(), "inkcommons-evaluate-session.zip");
    const files = unzip(fs.readFileSync(await download.path()));
    const manifest = JSON.parse(files.get("manifest.json"));
    assert.deepEqual(manifest.runs.map(r => r.kind), ["words", "words", "words", "words", "math", "math", "math"]);
    for (const { dir } of manifest.runs) {
      assert(files.has(dir + "/manifest.json") && files.has(dir + "/refs.tsv"));
      assert([...files.keys()].some(k => k.startsWith(dir + "/") && k.endsWith(".inkml")));
    }
    return manifest.session;
  };
  const id = await downloadSession();
  await page.goto(url("recognition/path/"));
  await page.locator("#path-export a").waitFor();
  assert.equal(await page.innerText("#progress"), w.progress(7));
  await page.setViewportSize({ width: 360, height: 800 });
  let workers = 0;
  page.on("worker", () => workers++);
  await page.click("#path-export a");
  await page.locator("#session-export #input-confirm").waitFor();
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "session export fits at 360 px");
  assert(await page.isDisabled("#session-export-button"));
  await page.check("#input-confirm");
  assert.equal(await downloadSession(), id);
  assert.equal(workers, 0, "restored export needs no recognition model");
  await page.click("#session-back");
  await page.getByText(w.ready).waitFor();
  assert(await page.isVisible("#setup #input-method"));
  assert(await page.isVisible("#setup #writer-profile"));
  assert(await page.isVisible("#setup .adults"));
  assert.deepEqual(errors, []);
  await context.close();
}

(async () => {
  const browser = await chromium.launch();
  try {
    for (const lang of ["en", "fr"]) await check(browser, lang);
    console.log("path: ok");
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exit(1);
});
