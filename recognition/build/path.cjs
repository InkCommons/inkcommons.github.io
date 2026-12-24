// The contributor path, in English and French, with synthetic mouse ink and a
// stand-in for the demo worker, so the check runs offline and in CI:
// - the fixed path page: the adults-only paragraph (notice 1.2), seven steps in order, steps 1 to
//   4 linked to Evaluate (`?path=N`) with their prompt counts, a cursive
//   player link of at most 128 characters, steps without prompts on this
//   site shown as not available, no horizontal scroll at 360 px;
// - Evaluate `?path=1` to `?path=7`: the adults-only paragraph before Start;
// - Evaluate `?path=1`: the step banner and its seven steps, no set or size
//   to choose, the step's prompts in list order, the export (a word capture
//   ZIP whose draw names path-v1, seed 0, every prompt of the step, run set
//   `path-letters`), the e-mail subject and its notice 1.2 lines, then "Next step", which keeps the
//   run in My session (with its step) and sets up step 2;
// - back on the path page, step 1 marked as written;
// - step 4: a decimal with a unit in the page's convention (3,5 km, 3.5 km);
// - step 6 (formulas of maths set 5): a test formula's reading waits for the
//   results, and it can't be redone.
// - the varied path: shorter steps, a fresh selection or exact replay,
//   and text and formula exports alongside earlier fixed runs.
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
    notice: ["Notice: version 1.2", "I am at least 18, legally an adult where I live, and this is my own handwriting."],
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
    notice: ["Notice\u202f: version 1.2", "J’ai au moins 18 ans, je suis légalement adulte là où je vis et il s’agit de ma propre écriture."],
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
  const fixed = url("recognition/path/?series=fixed");
  await page.goto(fixed);
  const steps = page.locator("#steps > li");
  await steps.first().waitFor();
  assert.equal(await page.inputValue("#path-mode"), "fixed");
  // The adults-only paragraph of the participant notice 1.2, shared with Evaluate.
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

  // Every step states adults only (notice 1.2) before its first prompt:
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
  await page.goto(fixed);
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
  assert(await page.isHidden("#keep-more"));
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
  // The e-mail names the participant notice 1.2, as on the other pages.
  const body = new URL(await page.getAttribute("#send-mail", "href")).searchParams.get("body").split("\n");
  for (const line of w.notice) assert(body.includes(line), line);

  // Next step: the run kept in My session with its step, step 2 set up.
  await page.click("#chain");
  await page.locator("#setup").waitFor();
  assert.equal(new URL(page.url()).searchParams.get("path"), "2");
  assert.equal(await page.innerText("#path-title"), w.banner(2, w.titles[1]));
  assert.equal(await page.innerText("#preview"), w.preview(33));
  await page.waitForFunction(() => document.querySelector('#path-progress li[data-step="1"]').classList.contains("written"));
  const savedAfter = count => page.evaluate(async count => {
    const { savedSession } = await import("/recognition/evaluate/session.js?v=5");
    for (let i = 0; i < 50; i++) {
      const session = await savedSession();
      if (session?.runs.length === count) return session;
      await new Promise(r => setTimeout(r, 50));
    }
    throw new Error("Missing saved run " + count);
  }, count);
  const saved = await savedAfter(1);
  assert.deepEqual(saved.runs.map(r => [r.path, r.set, r.samples.length, r.draw.pool]), [[1, "path-letters", 3, "inkcommons-path-prompts"]]);

  // Back on the path page: step 1 written.
  await page.goto(fixed);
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
  await page.goto(fixed);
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
  await varied(page, url, lang, write, savedAfter, id);
  assert.deepEqual(errors, []);
  await context.close();
}

async function varied(page, url, lang, write, savedAfter, sessionId) {
  const w = words[lang];
  const links = page.locator('#steps a[href*="evaluate/"]');
  const examples = page.locator("#steps .path-example");
  const selection = async () => {
    const addresses = await links.evaluateAll(nodes => nodes.map(a => a.href));
    const series = new URL(addresses[0]).searchParams.get("series");
    assert.match(series, /^\d+$/);
    assert(Number(series) <= 0xffffffff);
    assert.deepEqual(addresses.map(href => {
      const params = new URL(href).searchParams;
      return [params.get("path"), params.get("lang"), params.get("series")];
    }), [1, 2, 3, 4, 5, 6, 7].map(n => [String(n), lang, series]));
    return series;
  };
  await page.goto(url("recognition/path/"));
  await links.first().waitFor();
  assert.equal(await page.inputValue("#path-mode"), "varied");
  await page.locator("#previous a").waitFor();
  assert.equal(await page.locator("#steps .written").count(), 0, "earlier runs belong to a different selection");
  assert(await page.isVisible("#path-export"), "all earlier runs can still be exported");
  const initial = await selection();
  assert.equal(await examples.count(), 7);
  const before = await examples.allTextContents();
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "varied path fits at 360 px");
  await page.click("#path-refresh");
  assert.notEqual(await selection(), initial);
  assert.notDeepEqual(await examples.allTextContents(), before);
  assert((await page.textContent("#path-status")).includes(await examples.first().textContent()));
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.selectOption("#path-mode", "fixed");
  assert((await page.locator("#steps .path-meta").first().innerText()).startsWith(w.count(36)));

  // Zero is a valid varied series. It must not select the legacy path,
  // which also uses zero for its manifest's draw seed.
  await page.setViewportSize({ width: 1152, height: 900 });
  await page.goto(url("recognition/path/?series=0&local"));
  await links.first().waitFor();
  assert.equal(await selection(), "0");
  const chosen = await page.evaluate(async lang => {
    const { stepPrompts } = await import("/recognition/path-steps.js");
    const { displayLatex } = await import("/recognition/math-display.mjs");
    return [1, 2, 3, 4, 5, 6, 7].map(step => stepPrompts(step, lang, 0).map(p => ({
      id: p.id, text: p.mathml ? displayLatex(p.text, lang) : p.text, split: p.split,
    })));
  }, lang);
  assert.deepEqual(chosen.map(part => part.length), [10, 10, 10, 10, 10, 6, 6]);
  const [letters] = chosen;
  const href = async selector => new URL(await page.getAttribute(selector, "href"), page.url());
  const download = async button => {
    await page.check("#evaluation");
    await page.check("#licence");
    const [file] = await Promise.all([page.waitForEvent("download"), page.click(button)]);
    return unzip(fs.readFileSync(await file.path()));
  };
  await links.first().click();
  await page.getByText(w.ready).waitFor();
  assert.equal((await href("#path-banner > a")).searchParams.get("series"), "0");
  const otherSteps = await page.locator("#path-progress a").evaluateAll(nodes => nodes.map(a => a.href));
  assert.equal(otherSteps.length, 6);
  assert(otherSteps.every(address => new URL(address).searchParams.get("series") === "0"));
  await page.check("#input-confirm");
  await page.click("#start");
  assert.equal(await page.innerText("#word"), letters[0].text);
  await page.click("#skip");
  assert.equal(await page.innerText("#word"), letters[1].text);
  await write(1, 1);
  await page.click("#finish");
  const replay = await href("#same");
  assert.equal(replay.searchParams.get("series"), "0");
  assert(replay.searchParams.has("local"));
  const single = JSON.parse((await download("#export")).get("manifest.json"));
  assert.equal(single.draw.pool, "inkcommons-text-prompts");
  assert.equal(single.draw.version, 2);
  assert.equal(single.draw.seed, 0);
  assert.deepEqual(single.draw.ids, letters.map(p => p.id), "retain skipped and unvisited prompts");
  assert.equal(single.run.set, "path-letters-varied");
  assert.deepEqual(single.samples.map(s => [s.promptId, s.prompt]), [[letters[1].id, letters[1].text]]);
  await page.click("#again");
  assert.match(new URL(page.url()).searchParams.get("series"), /^[1-9]\d*$/);

  await page.goto(replay.href);
  await page.getByText(w.ready).waitFor();
  await page.check("#input-confirm");
  await page.click("#start");
  assert.equal(await page.innerText("#word"), letters[0].text);
  await write(0, 1);
  await page.click("#finish");
  await page.click("#chain");
  assert.equal(new URL(page.url()).searchParams.get("series"), "0");
  assert.equal(await page.innerText("#path-title"), w.banner(2, w.titles[1]));
  assert.equal(await page.locator("#path-progress .written").count(), 1);
  assert.deepEqual((await savedAfter(8)).runs.at(-1).draw, single.draw);

  // Each maths step retains its own prompt list, even in one session ZIP.
  await page.click('#path-progress li[data-step="5"] a');
  await page.getByText(w.ready).waitFor();
  await page.check("#input-confirm");
  const test = chosen[5].findIndex(p => p.split === "test");
  assert(test >= 0 && test < chosen[5].length - 1);
  for (const step of [5, 6, 7]) {
    assert.equal(new URL(page.url()).searchParams.get("series"), "0");
    await page.click("#start");
    const index = step === 6 ? test : 0;
    for (let i = 0; i < index; i++) await page.click("#skip");
    await write(index, 1);
    if (step === 6) {
      assert.equal(await page.innerText("#last"), w.test);
      assert(await page.isDisabled("#redo"));
    }
    await page.click("#finish");
    await page.click(step < 7 ? "#chain" : "#keep-export");
  }
  const files = await download("#session-export-button");
  const session = JSON.parse(files.get("manifest.json"));
  assert.equal(session.session, sessionId);
  assert.equal(session.runs.length, 11);
  const runs = session.runs.map(r => JSON.parse(files.get(r.dir + "/manifest.json")));
  assert.equal(runs[0].draw.pool, "inkcommons-path-prompts");
  assert.deepEqual(runs[7].draw, single.draw);
  assert.deepEqual(runs.slice(8).map(r => [r.prompts.list, r.prompts.version]), [
    ["inkcommons-math-eval-prompts", 1], ["inkcommons-math-prompts", 5], ["inkcommons-math-prompts", 5],
  ]);
  assert.deepEqual(runs.slice(8).map(r => [r.samples[0].prompt, r.samples[0].latex]),
    [chosen[4][0], chosen[5][test], chosen[6][0]].map(p => [p.id, p.text]));

  // The writer can collect another set without discarding the first one.
  await page.goto(replay.href);
  await page.getByText(w.ready).waitFor();
  await page.check("#input-confirm");
  await page.click("#start");
  await write(0, 1);
  await page.click("#finish");
  await page.click("#keep-more");
  assert.deepEqual((await savedAfter(12)).runs.at(-1).draw, single.draw);
  const next = new URL(page.url()).searchParams;
  assert.equal(next.get("path"), "1");
  assert.equal(next.get("series"), "1");
  assert.equal(await page.locator("#path-progress .written").count(), 0);
  await page.click("#start");
  const first = await page.innerText("#word");
  assert(!letters.some(p => p.text === first), "new first prompt");
  await page.goto(url("recognition/path/?series=1&local"));
  await page.locator("#previous a").waitFor();
  await page.click("#previous a");
  await page.locator("#steps .written").first().waitFor();
  assert.equal(await selection(), "0");
  assert.equal(await page.locator("#steps .written").count(), 4);
  assert(new URL(page.url()).searchParams.has("local"));
  const other = lang === "en" ? "fr" : "en";
  await page.selectOption("#path-language", other);
  assert.equal(await page.locator("#steps .written").count(), 3, "the maths runs are shared");
  assert.equal((await href('#steps li[data-step="3"] a')).searchParams.get("lang"), other);
  await page.click("#previous a");
  await page.locator("#steps .written").first().waitFor();
  assert.equal(await page.inputValue("#path-language"), lang);
  assert.equal(await page.locator("#steps .written").count(), 4);

  // A direct step link can switch from the full reference to a long draw.
  await page.goto(url(`recognition/evaluate/?path=6&lang=${lang}`));
  await page.getByText(w.ready).waitFor();
  assert.equal(await page.inputValue("#path-mode"), "fixed");
  assert.equal(await page.innerText("#preview"), w.preview(15));
  await page.selectOption("#path-mode", "long");
  const direct = new URL(page.url()).searchParams;
  assert.equal(direct.get("length"), "long");
  assert.match(direct.get("series"), /^\d+$/);
  assert.match(await page.innerText("#preview"), /12.*180/);
  await page.click("#path-refresh");
  assert.equal(Number(new URL(page.url()).searchParams.get("series")), (Number(direct.get("series")) + 1) >>> 0);
  assert(await page.innerText("#path-status"));
  await page.selectOption("#path-mode", "fixed");
  assert.equal(await page.innerText("#preview"), w.preview(15));
  assert(!new URL(page.url()).searchParams.has("length"));
  assert(await page.isHidden("#path-refresh"));

  // Short and long series zero are separate selections, including in history.
  await page.goto(url(`recognition/path/?lang=${lang}&series=0&local`));
  await page.locator("#steps .written").first().waitFor();
  await page.selectOption("#path-mode", "long");
  assert.equal(await selection(), "0");
  assert.equal(await page.locator("#steps .written").count(), 0);
  assert.deepEqual(await page.locator("#steps .path-meta").evaluateAll(nodes =>
    nodes.map(n => parseInt(n.textContent, 10))), [40, 30, 40, 28, 20, 12, 10]);
  assert(await links.evaluateAll(nodes => nodes.every(n => new URL(n.href).searchParams.get("length") === "long")));
  const firstExamples = await examples.allTextContents();
  await page.click("#path-refresh");
  assert.equal(await selection(), "1");
  const nextExamples = await examples.allTextContents();
  assert(firstExamples.every((s, i) => s !== nextExamples[i]));
  await page.setViewportSize({ width: 360, height: 800 });
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));

  await page.goto(url(`recognition/evaluate/?path=6&lang=${lang}&length=long&series=0&local`));
  await page.getByText(w.ready).waitFor();
  assert.equal(await page.inputValue("#path-mode"), "long");
  assert.equal((await href("#path-back")).searchParams.get("length"), "long");
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.setViewportSize({ width: 1152, height: 900 });
  const expected = await page.evaluate(async lang => {
    const { stepPrompts } = await import("/recognition/path-steps.js");
    return [6, 1].map(n => stepPrompts(n, lang, 0, true).map(p => ({ id: p.id, split: p.split })));
  }, lang);
  const index = expected[0].findIndex(x => x.split === "test");
  assert(index > 0);
  await page.check("#input-confirm");
  await page.click("#start");
  for (let i = 0; i < index; i++) await page.click("#skip");
  await write(index, 1);
  assert.equal(await page.innerText("#last"), w.test);
  assert(await page.isDisabled("#redo"));
  await page.click("#finish");
  assert.equal((await href("#same")).searchParams.get("length"), "long");
  assert.equal((await href("#same")).searchParams.get("series"), "0");
  const formula = JSON.parse((await download("#export")).get("manifest.json"));
  assert.equal(formula.prompts.version, 5);
  assert.equal(formula.samples[0].prompt, expected[0][index].id);
  await page.click("#chain");
  assert.equal(new URL(page.url()).searchParams.get("length"), "long");
  assert.equal(new URL(page.url()).searchParams.get("path"), "7");
  assert((await savedAfter(13)).runs.at(-1).longPath);
  await page.click('#path-progress li[data-step="1"] a');
  await page.getByText(w.ready).waitFor();
  assert.equal(await page.inputValue("#path-mode"), "long");
  await page.check("#input-confirm");
  await page.click("#start");
  await write(0, 1);
  await page.click("#finish");
  const textRun = JSON.parse((await download("#export")).get("manifest.json"));
  assert.equal(textRun.run.set, "path-letters-long");
  assert.deepEqual(textRun.draw.ids, expected[1].map(x => x.id));
  await page.click("#keep-more");
  assert((await savedAfter(14)).runs.at(-1).longPath);
  assert.equal(new URL(page.url()).searchParams.get("series"), "1");
  assert.equal(new URL(page.url()).searchParams.get("length"), "long");
  await page.goto(url(`recognition/path/?lang=${lang}&series=0`));
  await page.click("#previous a");
  await page.locator("#steps .written").first().waitFor();
  assert.equal(await page.inputValue("#path-mode"), "long");
  assert.equal(await selection(), "0");
  assert.equal(await page.locator("#steps .written").count(), 2);
}

(async () => {
  const browser = await chromium.launch();
  try {
    for (const lang of ["en", "fr"]) {
      await check(browser, lang);
      console.log("path", lang, "ok");
    }
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exit(1);
});
