// The "Several lines" set of Evaluate recognition, in English and French,
// with synthetic mouse strokes and a stand-in for the demo worker that
// gives a fixed multi-line reading per text, so the check runs offline and
// in CI: the option and its deep link, the dev texts only (never a test
// text), the prompt with its breaks and the pad grown to one writing line
// per text line, multi-line reading requests, the reading line by line in
// "Your run", the report (lines found, exact line counts, per-line CER, CER
// with and without breaks, computed as `inkrec score-lines` does), no adapt
// step, and the ZIP in the multi-line capture format with each reading.
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { join } = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = require("playwright");
const { checkMailto } = require("./send.cjs");

const model = { id: "InkCommons/inkcommons-recognition-preview", revision: "local" };
const decoding = lang => ({ languages: [lang], maxCandidates: 5, outputType: "text", languageModel: `lm/${lang}-4.lm` });

// The stand-in finds the text from where the first stroke starts and
// replies as the demo worker does: several lines with `lines` and `text`,
// one line as a plain line result. It refuses a request that is not a
// multi-line text reading.
const fakeWorker = (readings, lang) => `
const readings = ${JSON.stringify(readings)};
const model = ${JSON.stringify(model)}, decoding = ${JSON.stringify(decoding(lang))};
self.onmessage = ({ data }) => {
  if ("local" in data) { self.postMessage({ ready: true }); return; }
  const { revision, strokes, outputType, multiline } = data;
  if (outputType !== "text" || multiline !== true) { self.postMessage({ revision, error: true }); return; }
  const text = readings[Math.round((strokes[0][0].x - 20) / 10)];
  const lines = text.split("\\n");
  if (lines.length === 1) {
    self.postMessage({ revision, result: { candidates: [{ text, score: 1 }] }, model, decoding });
    return;
  }
  self.postMessage({ revision, result: { candidates: [{ text, score: 1 }], multiline: true }, text, model, decoding,
    lines: lines.map((line, i) => ({ strokes: [i], box: [0, i * 40, 100, i * 40 + 30], slope: 0,
      candidates: [{ text: line, score: 0.9 }] })) });
};`;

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
  const { summarize } = await import(pathToFileURL(join(__dirname, "../evaluate/lines-score.mjs")).href);
  // The prompt list, as the page loads it (a plain .js module node would not parse as ESM).
  const listPage = await browser.newPage();
  await listPage.goto(url("recognition/capture/"));
  const prompts = await listPage.evaluate(async () => (await import("/recognition/capture/multiline-prompts.js")).prompts);
  await listPage.close();
  const dev = lang => prompts.filter(p => p.language === lang && p.split === "dev");
  const tests = prompts.filter(p => p.split === "test").map(p => p.truth);
  const context = await browser.newContext({ viewport: { width: 1152, height: 900 }, locale: "en-US" });
  context.setDefaultTimeout(15000);
  const errors = [], requests = [];
  context.on("request", request => requests.push(request.url()));

  // The ZIP writer checks a reading: text, model and decoding only.
  const probe = await context.newPage();
  await probe.goto(url("recognition/capture/"));
  const refused = await probe.evaluate(async ({ model, decoding }) => {
    const { writeMultilineZip } = await import("/recognition/capture/multiline-export.mjs?v=2");
    const strokes = [{ pointerType: "pen", points: [{ x: 1, y: 2, t: 0, pressure: 0.5 }] }];
    const reading = { text: "The lamp is on.\nThe cat is asleep.", model, decoding };
    const zip = r => { try { writeMultilineZip({ language: "en", contributor: { credit: "anonymous", uses: { evaluation: false, training: false } },
      samples: [{ prompt: "p17", strokes, confirmed: true, ...(r ? { reading: r } : {}) }] }); return "ok"; } catch (e) { return e.message; } };
    return [zip(null), zip(reading), zip({ ...reading, text: "" }), zip({ ...reading, errors: 0 }),
      zip({ ...reading, model: { id: "no slash", revision: "local" } }), zip({ ...reading, text: "a\tb" }), zip({ text: reading.text, model })];
  }, { model, decoding: decoding("en") });
  assert.deepEqual(refused, ["ok", "ok", "ok", ...Array(4).fill("invalid capture multi-line reading")]);
  await probe.close();

  const page = await context.newPage();
  page.on("pageerror", error => errors.push(error.message));
  const write = async x => {
    let box;
    for (let last = null; ; last = box.y) {
      box = await page.locator("#pad").boundingBox();
      if (box.y === last && box.y >= 0) break;
      if (box.y === last) await page.locator("#pad").scrollIntoViewIfNeeded();
      await page.waitForTimeout(150);
    }
    for (const y of [40, 200]) {
      await page.mouse.move(box.x + x, box.y + y);
      await page.mouse.down();
      await page.mouse.move(box.x + x + 40, box.y + y + 30, { steps: 4 });
      await page.mouse.up();
    }
  };
  const route = async (readings, lang) => {
    await context.unroute(/\/recognition\/demo\/worker\.js/).catch(() => {});
    await context.route(/\/recognition\/demo\/worker\.js/, r => r.fulfill({ contentType: "text/javascript", body: fakeWorker(readings, lang) }));
  };
  // Write text i (its index in the run), or skip it, and wait for the count.
  const step = async (i, readOrSkip) => {
    if (readOrSkip === "skip") await page.click("#skip");
    else {
      await write(20 + 10 * i);
      await page.click("#read");
    }
    await page.waitForFunction(n => {
      const [read, skipped] = document.querySelector("#counts").textContent.match(/\d+/g).map(Number);
      return read + skipped === n || !document.querySelector("#results").hidden;
    }, i + 1);
  };
  const percent = (lang, value) => new Intl.NumberFormat(lang === "fr" ? "fr-FR" : "en-US", { style: "percent", maximumFractionDigits: 1 })
    .format(value).replace("\u00a0%", "\u202f%");

  // English: the 8 dev texts, p17 to p24.
  const en = dev("en");
  assert.deepEqual(en.map(p => p.id), ["p17", "p18", "p19", "p20", "p21", "p22", "p23", "p24"]);
  // Readings: exact, the two lines read as one, (skipped), one wrong letter
  // in the second line, exact, (skipped), (skipped), the free text over two lines.
  const readings = en.map(p => p.truth);
  readings[1] = en[1].truth.replace("\n", " ");
  readings[3] = en[3].truth.replace("3 May!", "3 Mai!");
  readings[7] = "The children built a tall tower of wooden blocks\nand laughed when it finally fell over.";
  const plan = ["read", "read", "skip", "read", "read", "skip", "skip", "read"];
  await route(readings, "en");
  await page.goto(url("recognition/evaluate/?lang=en&set=multiline&size=40"));
  await page.getByText("Model ready.").waitFor();
  assert.equal(await page.inputValue("#set"), "multiline");
  assert.equal(await page.innerText("#set option[value=multiline]"), "Several lines");
  assert.equal(await page.innerText("#preview"), "The same 8 texts on several lines every time, in the chosen language. “How many” doesn’t apply to this set.");
  assert(await page.isDisabled("#size"));
  assert.match(await page.innerText("#lines-note"), /^Copy each text line by line/);
  await page.selectOption("#set", "words");
  assert(await page.isEnabled("#size"));
  assert(await page.isHidden("#lines-note"));
  await page.selectOption("#set", "multiline");
  await page.check("#input-confirm");
  await page.click("#start");

  for (const [i, action] of plan.entries()) {
    const text = en[i];
    // The text with its breaks, indented rows indented, never a test text.
    const rows = await page.locator("#lines-prompt .prompt-line").allInnerTexts();
    assert.deepEqual(rows, text.free ? [text.truth] : text.lines);
    assert(!tests.some(t => rows.join("\n") === t));
    assert.deepEqual(await page.locator("#lines-prompt .prompt-line.indent").count(), text.indent.length);
    assert.equal(await page.isVisible("#lines-free"), text.free);
    assert.equal(await page.innerText("#position"), `Prompt ${i + 1} of 8 · Write`);
    // The pad grows to one writing line per text line and a spare one (five
    // for the free text), and the paper draws every line.
    const count = text.free ? 5 : text.lines.length + 1;
    assert.equal(await page.$eval(".sheet", s => s.dataset.lines), String(count));
    const tall = await page.$eval("#pad", (c, n) => [c.getBoundingClientRect().height, n * Math.min(190, Math.max(120, 0.14 * innerWidth))], count);
    assert(Math.abs(tall[0] - tall[1]) < 1, String(tall));
    await page.waitForFunction(n => document.querySelectorAll(".sheet .ic-paper-baseline").length === n, count);
    await step(i, action);
    if (i === 0) {
      // "Your run": the reading line by line.
      assert.equal(await page.innerText("#last"), "Read on 2 lines: The lamp is on.\nThe cat is asleep.");
      assert.equal(await page.locator("#last .lines-text").innerText(), "The lamp is on.\nThe cat is asleep.");
    }
    if (i === 1) assert.equal(await page.innerText("#last"), `Read on 1 line: ${readings[1]}`);
  }
  await page.locator("#results").waitFor();

  // The report, as `inkrec score-lines` computes it.
  const written = plan.flatMap((a, i) => (a === "read" ? [i] : []));
  const sum = summarize(written.map(i => ({ truth: en[i].truth, free: en[i].free, reading: readings[i] })));
  assert.deepEqual([sum.linesFound, sum.linesExpected, sum.countExact, sum.counted], [7, 8, 3, 4]);
  assert.deepEqual(sum.rows.map(r => r.withBreaks.errors), [0, 1, 1, 0, 0]);
  assert.deepEqual(sum.rows.map(r => r.withoutBreaks.errors), [0, 0, 1, 0, 0]);
  // p18 read as one line: the first line missed (40) and the second against
  // the whole reading (41); p20 one letter (1).
  assert.equal(sum.lines.errors, 40 + 41 + 1);
  assert.equal(await page.innerText("#summary"), "Lines found: 7 of 8 · right number of lines: 3 of 4 texts · 3 skipped");
  assert.deepEqual(await page.locator("#breakdown li").allInnerTexts(), [
    `Per-line character error rate ${percent("en", sum.lineCer)}`,
    `Character error rate with line breaks ${percent("en", sum.cerBreaks)}`,
    `Character error rate without line breaks ${percent("en", sum.cerNoBreaks)}`]);
  assert.match(await page.innerText("#lines-results"), /^Lines found: .* counts only in the last two/s);
  assert(await page.isHidden("#table"));
  assert(await page.isHidden("#threshold"));
  assert.equal(await page.innerText("#verdict"), "");
  assert.equal(await page.innerText("#seed"), "");
  assert.equal(await page.$eval("#same", a => a.search), "?lang=en&set=multiline");
  // One row per text: expected lines, lines found, the reading with its breaks, errors with breaks.
  const cells = n => page.locator(`#lines-table tbody td:nth-child(${n})`).allInnerTexts();
  assert.equal(await page.locator("#lines-table tbody tr").count(), 8);
  assert.deepEqual(await cells(3), ["2", "2", "3", "2", "2", "3", "4", "your choice"]);
  assert.deepEqual(await cells(4), ["2", "1", "–", "2", "2", "–", "–", "2"]);
  assert.deepEqual(await cells(6), ["0", "1", "–", "1", "0", "–", "–", "0"]);
  assert.deepEqual((await cells(5)).filter((_, i) => plan[i] === "read"), written.map(i => readings[i]));
  assert.deepEqual(await cells(2), en.map(p => p.truth));
  assert.equal(await page.locator("#lines-table tbody tr.skipped").count(), 3);
  assert.equal(await page.locator("#lines-table tbody tr.count-differs").count(), 1);
  assert.equal(await page.locator("#lines-table tbody tr.differs mark").count(), 2);
  // No adapt step for texts on several lines.
  assert(await page.isHidden("#adaptation"));
  assert(await page.isHidden("#adapt-maths"));
  assert.match(await page.innerText("#adapt-lines"), /prompts of one line only/);

  // The ZIP: the multi-line capture format, with what the model read.
  await page.$eval("#help", details => { details.open = true; });
  assert.match(await page.innerText("#export-adapted"), /^The ZIP uses the multi-line capture format/);
  await page.check("#evaluation");
  await page.check("#licence");
  const pending = page.waitForEvent("download");
  await page.click("#export");
  const download = await pending;
  assert.equal(download.suggestedFilename(), "inkcommons-multiline-capture.zip");
  const files = unzip(await download.path());
  const names = written.map((_, n) => `lines-000${n + 1}.inkml`);
  assert.deepEqual(Object.keys(files).sort(), [...names, "manifest.json", "refs.tsv"]);
  const manifest = JSON.parse(files["manifest.json"]);
  assert.deepEqual([manifest.version, manifest.kind, manifest.language, manifest.confirmation], [1, "multiline", "en", "sample"]);
  assert.equal(manifest.prompts.list, "inkcommons-multiline-prompts");
  assert.deepEqual(manifest.input, { method: "mouse", guessed: "mouse" });
  assert.equal(manifest.publishable, true);
  assert.deepEqual(manifest.samples.map(s => [s.prompt, s.text, s.lines, s.lang]),
    written.map(i => [en[i].id, en[i].truth, en[i].free ? null : en[i].lines.length, "en"]));
  // Dev texts only.
  assert(manifest.samples.every(s => prompts.find(p => p.id === s.prompt).split === "dev"));
  assert.deepEqual(manifest.samples.map(s => s.reading), written.map(i => ({ text: readings[i], model, decoding: decoding("en") })));
  assert(manifest.samples.every(s => s.guides && s.guides.lineHeight > 0 && s.pointerTypes.every(p => p === "mouse")));
  assert.equal(files["refs.tsv"], manifest.samples.map(s => `${s.id}\t${s.prompt}\t${s.text.replaceAll("\n", "\\n")}\n`).join(""));
  assert(files["lines-0001.inkml"].includes(`<annotation type="truth">${en[0].truth}</annotation>`));
  assert(!("run" in manifest));
  await checkMailto(page, { kind: "evaluate multiline", file: "inkcommons-multiline-capture.zip", count: written.length,
    uses: "evaluation", credit: "anonymous (InkCommons volunteers)" });

  // French, by an old Adapt link: the dev texts p01 to p08, the step explained.
  const fr = dev("fr");
  assert.deepEqual(fr.map(p => p.id), ["p01", "p02", "p03", "p04", "p05", "p06", "p07", "p08"]);
  const frReadings = fr.map(p => p.truth);
  frReadings[1] = fr[1].lines.join(" ");
  await route(frReadings, "fr");
  await page.evaluate(() => localStorage.setItem("inkcommons-language", "fr"));
  await page.goto(url("recognition/evaluate/?adapt=1&lang=fr&set=multiline"));
  await page.getByText("Modèle prêt.").waitFor();
  assert.equal(await page.innerText("#set option[value=multiline]"), "Plusieurs lignes");
  assert.equal(await page.innerText("#preview"),
    "Les mêmes 8 textes sur plusieurs lignes à chaque fois, dans la langue choisie. « Combien » ne s’applique pas à cette série.");
  await page.check("#input-confirm");
  await page.click("#start");
  assert.equal(await page.innerText("#position"), "Consigne 1 sur 8 · Écrivez");
  assert.deepEqual(await page.locator("#lines-prompt .prompt-line").allInnerTexts(), fr[0].lines);
  await step(0, "read");
  assert.equal(await page.innerText("#last"), "Lu sur 2 lignes : Le jardin dort.\nLa pluie tombe.");
  await step(1, "read");
  assert.equal(await page.innerText("#last"), `Lu sur 1 ligne : ${frReadings[1]}`);
  await page.click("#finish");
  await page.locator("#results").waitFor();
  const frSum = summarize([0, 1].map(i => ({ truth: fr[i].truth, free: false, reading: frReadings[i] })));
  assert.equal(await page.innerText("#summary"), "Lignes trouvées : 3 sur 4 · bon nombre de lignes : 1 sur 2 textes");
  assert.deepEqual(await page.locator("#breakdown li").allInnerTexts(), [
    `Taux d’erreur par caractère, ligne par ligne : ${percent("fr", frSum.lineCer)}`,
    `Taux d’erreur par caractère avec les retours à la ligne : ${percent("fr", frSum.cerBreaks)}`,
    `Taux d’erreur par caractère sans les retours à la ligne : ${percent("fr", frSum.cerNoBreaks)}`]);
  assert.equal(frSum.cerNoBreaks, 0);
  assert.deepEqual(await page.locator("#lines-table thead th").allInnerTexts(),
    ["#", "Vous avez écrit", "Lignes attendues", "Lignes trouvées", "Le modèle a lu", "Erreurs avec retours à la ligne"]);
  assert(await page.isHidden("#adaptation"));
  assert.match(await page.innerText("#adapt-lines"), /consignes d’une seule ligne/);
  await page.$eval("#help", details => { details.open = true; });
  assert.match(await page.innerText("#export-adapted"), /format de la capture sur plusieurs lignes/);
  // Evaluate again: the pad is one line again for the other sets.
  await page.click("#again");
  assert.equal(await page.$eval(".sheet", s => s.dataset.lines ?? null), null);

  // Nothing but this site was requested.
  assert.deepEqual(requests.filter(r => !r.startsWith(new URL(root).origin) && !r.startsWith("data:") && !r.startsWith("blob:")), []);
  assert.deepEqual(errors, []);
  await context.close();
  console.log("Evaluate several lines: dev texts only, prompt with breaks, taller pad, multi-line readings line by line, line scores, no adapt step and multi-line capture ZIP with readings passed in English and French.");
}

(async () => {
  const browser = await chromium.launch();
  try { await check(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
