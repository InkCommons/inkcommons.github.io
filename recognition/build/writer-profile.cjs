// The optional writer profile (recognition/writer-profile.js, ADR 0042 of
// the recognition repository) on the Capture page, in English and French:
// three questions next to "How are you writing?", each starting at "I prefer
// not to say", the closed lists named by the browser, the answers remembered
// in this browser and cleared on request, the summary before the export with
// Change, and the `writer` object in the ZIP (answered members only). Then the
// export modules: every single-run writer and the session writer state it,
// a session once, and values outside the lists are refused. The Evaluate page
// shares the module and is checked by evaluate-session.cjs. Synthetic mouse
// strokes only; nothing is sent anywhere.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");

// The files of a store-only ZIP, by name.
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

const KEY = "inkcommons-writer-profile";

// Starting focuses the prompt with a smooth scroll: wait until the pad stops moving.
async function settle(page) {
  for (let last = null; ;) {
    const { y } = await page.locator("#pad").boundingBox();
    if (y === last && y >= 0) return;
    if (y === last) await page.locator("#pad").scrollIntoViewIfNeeded();
    last = y;
    await page.waitForTimeout(150);
  }
}
const options = (page, id) => page.$$eval(`#${id} option`, list => list.map(o => [o.value, o.textContent]));

async function exportManifest(page) {
  const pending = page.waitForEvent("download");
  await page.click("#export");
  const download = await pending;
  const bytes = require("node:fs").readFileSync(await download.path());
  return JSON.parse(unzip(bytes).get("manifest.json"));
}

async function english(browser, root) {
  const context = await browser.newContext({ locale: "en-US", viewport: { width: 1000, height: 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const requests = [];
  context.on("request", request => requests.push(request.url()));
  await page.goto(new URL("recognition/capture/", root).href);

  // Three questions, optional, at setup, each at "I prefer not to say".
  assert.equal(await page.innerText("#writer-profile legend"), "About your handwriting (optional)");
  assert.equal(await page.innerText("#writer-note"),
    "These answers help us check that the tests cover varied handwriting. They are saved in the file you download.");
  const labels = await page.$$eval("#writer-profile .writer-field > span", spans => spans.map(s => s.textContent));
  assert.deepEqual(labels, ["Language in which you learned to write", "Country where you learned to write", "Hand you write with"]);
  assert.equal(await page.innerText("#writer-learnedIn-hint"), "Where you went to primary school.");
  for (const id of ["writer-language", "writer-learnedIn", "writer-handedness"]) {
    assert.equal(await page.inputValue("#" + id), "", id);
    assert.deepEqual((await options(page, id))[0], ["", "I prefer not to say"]);
  }
  // Closed lists: 62 languages and "Another language" last, 249 countries, 3 hands.
  const languages = await options(page, "writer-language");
  assert.equal(languages.length, 1 + 63);
  assert.deepEqual(languages.at(-1), ["other", "Another language"]);
  assert(languages.some(([v, name]) => v === "fr" && name === "French"));
  const countries = await options(page, "writer-learnedIn");
  assert.equal(countries.length, 1 + 249);
  assert(countries.some(([v, name]) => v === "FR" && name === "France"));
  assert.deepEqual(await options(page, "writer-handedness"),
    [["", "I prefer not to say"], ["left", "Left"], ["right", "Right"], ["both", "Both"]]);
  // Never nationality, native language, origin, residence or age.
  assert.doesNotMatch(await page.innerText("#writer-profile"), /nationality|native|mother tongue|origin|where you live|\bage\b/i);

  // Answers are remembered in this browser only, and survive a reload.
  await page.selectOption("#writer-language", "fr");
  await page.selectOption("#writer-learnedIn", "FR");
  await page.selectOption("#writer-handedness", "right");
  const stored = { version: 1, language: "fr", learnedIn: "FR", handedness: "right" };
  assert.deepEqual(JSON.parse(await page.evaluate(key => localStorage.getItem(key), KEY)), stored);
  await page.reload();
  assert.equal(await page.inputValue("#writer-language"), "fr");
  assert.equal(await page.inputValue("#writer-learnedIn"), "FR");
  assert.equal(await page.inputValue("#writer-handedness"), "right");

  // One sample, then the summary before the export and the ZIP.
  await page.getByRole("radio", { name: "Mouse" }).check();
  if (!await page.isChecked("#input-confirm")) await page.check("#input-confirm");
  await page.selectOption("#list", "custom");
  await page.fill("#custom", "un");
  await page.click("#start");
  await settle(page);
  const box = await page.locator("#pad").boundingBox();
  await page.mouse.move(box.x + 60, box.y + 60);
  await page.mouse.down();
  await page.mouse.move(box.x + 90, box.y + 80, { steps: 4 });
  await page.mouse.up();
  await page.click("#confirm");
  assert.equal(await page.innerText("#writer-summary .writer-written"), "Your handwriting: French, learned in France, right hand");
  let manifest = await exportManifest(page);
  assert.deepEqual(manifest.writer, stored);
  assert.deepEqual(Object.keys(manifest).slice(-2), ["writer", "samples"]);

  // Change opens the same questions under the summary; a skipped answer is left out.
  await page.click("#writer-summary .writer-change");
  assert.equal(await page.locator("#writer-summary #writer-profile").count(), 1);
  await page.selectOption("#writer-handedness", "");
  assert.equal(await page.innerText("#writer-summary .writer-written"), "Your handwriting: French, learned in France");
  manifest = await exportManifest(page);
  assert.deepEqual(manifest.writer, { version: 1, language: "fr", learnedIn: "FR" });

  // Clear my answers: nothing kept, every question back to "prefer not to say",
  // and the ZIP says "asked, skipped".
  await page.click("#writer-clear");
  assert.equal(await page.evaluate(key => localStorage.getItem(key), KEY), null);
  assert.equal(await page.inputValue("#writer-language"), "");
  assert.equal(await page.innerText("#writer-summary .writer-written"), "Your handwriting: not stated");
  manifest = await exportManifest(page);
  assert.deepEqual(manifest.writer, { version: 1 });

  // The export modules: every writer states the profile, the reader keeps it,
  // a session states it once, and values outside the lists are refused.
  const modules = await page.evaluate(async () => {
    const { writerFor } = await import(new URL("../writer-profile.js", location.href).href);
    const { zip } = await import(new URL("./math-export.mjs?v=9", location.href).href);
    const { writeSessionZip } = await import(new URL("../evaluate/session-export.mjs", location.href).href);
    const refused = [{ version: 1, language: "fr-FR" }, { version: 1, learnedIn: "fr" }, { version: 1, learnedIn: "XK" },
      { version: 1, handedness: "ambidextrous" }, { version: 2 }, {}, { version: 1, nationality: "FR" }, null]
      .filter(v => { try { writerFor(v); return true; } catch { return false; } });
    const shared = {
      device: "computer", input: { method: "mouse", guessed: "mouse" }, units: { X: "CSS px" },
      contributor: { version: 1, credit: "anonymous", uses: { evaluation: true, training: false } },
      licence: { id: "CC-BY-4.0", url: "https://creativecommons.org/licenses/by/4.0/legalcode.en", accepted: true },
      publishable: true,
    };
    const run = writer => ({ kind: "math", zip: zip([["manifest.json",
      JSON.stringify({ version: 1, kind: "math", ...shared, ...(writer ? { writer } : {}) })]]) });
    const session = async runs => {
      const blob = await writeSessionZip({ session: "0123456789abcdef", removed: { runs: 0, samples: 0 }, runs });
      return [...new Uint8Array(await blob.arrayBuffer())];
    };
    const left = { version: 1, handedness: "left" };
    const disagree = await session([run(left), run({ version: 1 })]).then(() => "written", e => e.message);
    const missing = await session([run(left), run(null)]).then(() => "written", e => e.message);
    return { refused, both: await session([run(left), run(left)]), none: await session([run(null)]), disagree, missing };
  });
  assert.deepEqual(modules.refused, []);
  const both = unzip(Buffer.from(modules.both));
  assert.deepEqual(JSON.parse(both.get("manifest.json")).writer, { version: 1, handedness: "left" });
  for (const dir of ["run-01", "run-02"]) assert(!("writer" in JSON.parse(both.get(`${dir}/manifest.json`))));
  assert(!("writer" in JSON.parse(unzip(Buffer.from(modules.none)).get("manifest.json"))));
  assert.equal(modules.disagree, "invalid session writer");
  assert.equal(modules.missing, "invalid session writer");

  // Nothing left this page.
  assert.deepEqual(requests.filter(url => !url.startsWith(root) && !url.startsWith("blob:")), []);
  assert.deepEqual(errors, []);
  await context.close();
}

async function french(browser, root) {
  const context = await browser.newContext({ locale: "fr-FR", viewport: { width: 360, height: 800 } });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  await page.goto(new URL("recognition/capture/", root).href);
  assert.equal(await page.innerText("#writer-profile legend"), "À propos de votre écriture (facultatif)");
  const labels = await page.$$eval("#writer-profile .writer-field > span", spans => spans.map(s => s.textContent));
  assert.deepEqual(labels, ["Langue dans laquelle vous avez appris à écrire", "Pays où vous avez appris à écrire",
    "Main avec laquelle vous écrivez"]);
  assert.equal(await page.innerText("#writer-note"), "Ces réponses aident à vérifier que les tests couvrent des " +
    "écritures variées. Elles sont enregistrées dans le fichier que vous téléchargez.");
  assert.equal(await page.innerText("#writer-learnedIn-hint"), "Celui de votre école primaire.");
  assert.deepEqual(await options(page, "writer-handedness"),
    [["", "Je préfère ne pas répondre"], ["left", "Gauche"], ["right", "Droite"], ["both", "Les deux"]]);
  const languages = await options(page, "writer-language");
  assert(languages.some(([v, name]) => v === "fr" && name === "français"));
  assert.deepEqual(languages.at(-1), ["other", "Une autre langue"]);
  assert.equal(await page.innerText("#writer-clear"), "Effacer mes réponses");
  // Fits a phone.
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await context.close();
}

(async () => {
  const root = process.argv[2] || "http://127.0.0.1:8000/";
  const browser = await chromium.launch();
  try {
    await english(browser, root);
    await french(browser, root);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
