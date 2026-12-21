// The "Math formulas" set of Evaluate recognition, in English and French,
// with synthetic ink and a stand-in for the demo worker, so the check runs
// offline and in CI: the option and its deep links (set=maths, set=math),
// the list's draw, formula readings as MathML with their LaTeX and top
// candidates, the token scores, no adapt step (also with ?adapt=1), the
// demo's formula pad, only the maths model loaded, and a ZIP in the maths
// capture format on the Evaluate page's own list, with each reading.
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { copyFileSync } = require("node:fs");
const { chromium } = require("playwright");
const { checkMailto } = require("./send.cjs");
const { checkTimes } = require("./writing-times.cjs");

// The stand-in finds the prompt from where the first stroke starts. One
// stroke reads it exactly; two strokes read the next prompt of the run.
const fakeWorker = (latex, mathml) => `
const latex = ${JSON.stringify(latex)}, mathml = ${JSON.stringify(mathml)};
const model = { id: "InkCommons/inkcommons-recognition-preview", revision: "local" };
const decoding = { maxCandidates: 5, latexPrior: false, priorWeight: null };
self.onmessage = ({ data }) => {
  // Which model the page asked for, seen by the check as a request.
  if ("local" in data) { fetch("/recognition/__reader/" + data.reader).catch(() => {}); self.postMessage({ ready: true }); return; }
  const { revision, strokes, outputType } = data;
  if (outputType !== "formula") { self.postMessage({ revision, error: true }); return; }
  const i = Math.round((strokes[0][0].x - 20) / 10);
  const best = strokes.length === 1 ? i : (i + 1) % latex.length;
  const candidates = [best, (best + 2) % latex.length, (best + 3) % latex.length]
    .map((k, n) => ({ latex: latex[k], mathml: mathml[k], score: 0.9 - n / 5 }));
  self.postMessage({ revision, result: { kind: "math", version: 1, candidates }, ms: 1, model, decoding });
};`;

function unzip(path) {
  return JSON.parse(execFileSync("python3", ["-c", `
import json, sys, zipfile
with zipfile.ZipFile(sys.argv[1]) as archive:
    assert all(f.date_time == (1980, 1, 1, 0, 0, 0) for f in archive.infolist())
    print(json.dumps({f: archive.read(f).decode() for f in archive.namelist()}))
`, path], { encoding: "utf8" }));
}

// Token edit distance, as maths.mjs computes it.
function tokenDistance(a, b) {
  const x = a.split(" "), y = b.split(" ");
  let row = Array.from({ length: y.length + 1 }, (_, j) => j);
  for (let i = 1; i <= x.length; i++) {
    const next = [i];
    for (let j = 1; j <= y.length; j++) {
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1));
    }
    row = next;
  }
  return row[y.length];
}

async function check(browser) {
  const since = new Date().toISOString();
  const root = process.argv[2] || "http://127.0.0.1:8000/";
  const url = path => new URL(path, root).href;
  const context = await browser.newContext({ viewport: { width: 1152, height: 900 }, locale: "en-US" });
  context.setDefaultTimeout(15000);
  const errors = [];
  const requests = [];
  context.on("request", request => requests.push(request.url()));

  // The formulas, drawn as the page draws them, and the list they come from.
  const probe = await context.newPage();
  await probe.goto(url("recognition/capture/"));
  const { runs, list, total } = await probe.evaluate(async () => {
    const maths = await import("/recognition/evaluate/maths.mjs");
    const { compactLatex, displayLatex } = await import("/recognition/math-display.mjs");
    const { list, prompts } = await import("/recognition/evaluate/math-eval-prompts.js");
    // The text alternative: the LaTeX as shown, English then French.
    const alt = lang => p => ({ ...p, alt: compactLatex(displayLatex(p.text, lang)) });
    return { runs: [maths.drawMaths({ count: 10, seed: 5 }).map(alt("en")), maths.drawMaths({ count: 10, seed: 6 }).map(alt("fr"))], list,
      total: prompts.length };
  });
  // The maths capture writer checks a reading as intake does (mathReadingFor
  // in collection.mjs): counts recomputed from the tokens, the LaTeX prior
  // setting required. Without a reading the sample is as before.
  const refused = await probe.evaluate(async () => {
    const { writeMathZip } = await import("/recognition/capture/math-export.mjs?v=3");
    const { prompts } = await import("/recognition/evaluate/math-eval-prompts.js");
    const p = prompts.find(q => q.id === "e29");
    const strokes = [{ pointerType: "pen", points: [{ x: 1, y: 2, t: 0, pressure: 0.5 }] }];
    const reading = { latex: p.latex.replace("- 2", "+ 2"), errors: 1, ter: 1 / p.latex.split(" ").length, exact: false,
      model: { id: "InkCommons/inkcommons-recognition-preview", revision: "local" }, outputType: "formula",
      decoding: { maxCandidates: 5, latexPrior: false } };
    const zip = r => { try { writeMathZip({ set: "eval", contributor: { credit: "anonymous", uses: { evaluation: false, training: false } },
      samples: [{ prompt: p.id, strokes, confirmed: true, ...(r ? { reading: r } : {}) }] }); return "ok"; } catch (e) { return e.message; } };
    return [zip(null), zip(reading), zip({ ...reading, errors: 0 }), zip({ ...reading, exact: true }),
      zip({ ...reading, decoding: { maxCandidates: 5 } }), zip({ ...reading, outputType: "text" }), zip({ ...reading, latex: " " + reading.latex })];
  });
  assert.deepEqual(refused, ["ok", "ok", ...Array(5).fill("invalid capture maths reading")]);
  await probe.close();
  assert.equal(list.list, "inkcommons-math-eval-prompts");
  assert.equal(total, 40);
  // Never a capture list: every id starts with e.
  assert(runs.flat().every(p => /^e\d\d$/.test(p.id) && p.outputType === "formula"));
  const page = await context.newPage();
  page.on("pageerror", error => errors.push(error.message));

  const write = async (x, strokes) => {
    let box;
    for (let last = null; ; last = box.y) {
      box = await page.locator("#pad").boundingBox();
      if (box.y === last && box.y >= 0) break;
      if (box.y === last) await page.locator("#pad").scrollIntoViewIfNeeded();
      await page.waitForTimeout(150);
    }
    for (let s = 0; s < strokes; s++) {
      await page.mouse.move(box.x + x + 30 * s, box.y + 40);
      await page.mouse.down();
      await page.mouse.move(box.x + x + 30 * s + 8, box.y + 100, { steps: 4 });
      await page.mouse.up();
    }
  };
  // Write the first `count` formulas, those in `wrong` read as the next one.
  const runOf = async (run, count, wrong) => {
    await context.unroute(/\/recognition\/demo\/worker\.js/).catch(() => {});
    await context.route(/\/recognition\/demo\/worker\.js/, route => route.fulfill({ contentType: "text/javascript",
      body: fakeWorker(runs[run].map(p => p.text), runs[run].map(p => p.mathml)) }));
  };

  // English. The option is there, enabled; set=math links to it too.
  await runOf(0);
  await page.goto(url("recognition/evaluate/?lang=en&set=math&size=10&seed=5"));
  await page.getByText("Model ready.").waitFor();
  assert.equal(await page.inputValue("#set"), "maths");
  assert(!await page.$eval("#set option[value=maths]", option => option.disabled));
  assert.equal(await page.innerText("#set option[value=maths]"), "Math formulas");
  assert.equal(await page.innerText("#preview"), "10 prompts drawn at random from 40: math formulas");
  assert.match(await page.innerText("#maths-note"), /research preview .*synthetic and handwritten formulas\. The score compares LaTeX tokens\./);
  // Only the maths model loads for formulas; the line model only for other sets.
  const readers = () => requests.filter(r => r.includes("/__reader/")).map(r => r.split("/__reader/")[1]);
  assert.deepEqual(readers(), ["formula"]);
  await page.selectOption("#set", "words");
  assert(await page.isHidden("#maths-note"));
  await page.getByText("Model ready.").waitFor();
  assert.deepEqual(readers(), ["formula", "line"]);
  await page.goto(url("recognition/evaluate/?lang=en&set=maths&size=10&seed=5"));
  await page.getByText("Model ready.").waitFor();
  await page.check("#input-confirm");
  await page.click("#start");
  // The demo's formula pad: 1.5 times taller, one baseline by default from
  // the shared Paper control (paper-control.cjs), with its size.
  assert.equal(await page.inputValue("#guide-paper"), "baseline");
  assert.match(await page.innerText("#formula-guides-note"), /reads your strokes alone/);
  assert(await page.isVisible("#guide-size"));
  assert.equal(await page.$eval(".sheet", s => s.dataset.paper), "baseline");
  const tall = await page.$eval("#pad", c => [c.getBoundingClientRect().height, 1.5 * Math.min(350, Math.max(190, 0.23 * innerWidth))]);
  assert(Math.abs(tall[0] - tall[1]) < 1, String(tall));
  await page.selectOption("#guide-paper", "grid");
  assert.equal(await page.$eval(".sheet", s => s.dataset.paper), "grid");
  const written = 4, wrong = [1];
  for (let i = 0; i < written; i++) {
    // The prompt shows as MathML, with its LaTeX for assistive technology.
    assert.equal(await page.getAttribute("#word math", "alttext"), runs[0][i].alt);
    await page.locator("#formula-model").waitFor();
    assert(await page.isHidden("#formula-model-ink svg"));
    if (!i) {
      await page.click("#formula-model summary");
      assert(await page.isVisible("#formula-model-ink svg"));
      await page.click("#formula-model summary");
    }
    await write(20 + 10 * i, wrong.includes(i) ? 2 : 1);
    await page.click("#read");
    await page.waitForFunction(n => document.querySelector("#counts").textContent.startsWith(String(n)), i + 1);
  }
  await page.click("#finish");
  await page.locator("#results").waitFor();
  const truths = runs[0].slice(0, written).map(p => p.text);
  const readings = truths.map((t, i) => (wrong.includes(i) ? runs[0][i + 1].text : t));
  const edits = truths.map((t, i) => tokenDistance(readings[i], t));
  const ter = edits.reduce((a, b) => a + b) / truths.reduce((n, t) => n + t.split(" ").length, 0);
  const percent = new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 1 }).format(ter);
  assert.equal(await page.innerText("#summary"), `3 of 4 read exactly · token error rate ${percent}`);
  assert.match(await page.innerText("#maths-results"), /^Exact: the same LaTeX tokens as the prompt.*Token error rate: .*different from the layout score/s);
  assert(await page.isHidden("#threshold"));
  assert.equal(await page.innerText("#col-errors"), "Token errors");
  // Each row: the prompt and the best reading as MathML with LaTeX, then the top candidates.
  assert.equal(await page.locator("#table tbody tr").count(), written);
  assert.equal(await page.locator("#table tbody tr.differs").count(), 1);
  assert.equal(await page.innerText("#table tbody tr.differs mark code"), readings[1]);
  assert.equal(await page.locator("#table tbody tr:first-child math").count(), 2 + 3);
  assert.deepEqual(await page.locator("#table tbody td:nth-child(5)").allInnerTexts(), edits.map(String));
  await page.locator("#table tbody tr:first-child summary").click();
  assert.equal(await page.innerText("#table tbody tr:first-child summary"), "Top 3 candidates");
  assert.equal(await page.locator("#table tbody tr:first-child .formula-candidates li").count(), 3);
  assert.equal(await page.innerText("#table tbody tr:first-child .formula-candidates li .formula-score >> nth=0"), "0.900");
  // ⩽ and ⩾ as in French classrooms, never ≤ ≥ or ≦ ≧.
  assert(!/[≤≥≦≧]/.test(await page.innerText("#table")));
  // Per topic, in list order.
  assert.match(await page.innerText("#breakdown"), /^[a-zA-Z ]+ \d\/\d( · [a-zA-Z ]+ \d\/\d)*$/);
  // No adapt step: the writer adapter is for the line model only.
  assert(await page.isHidden("#adaptation"));
  assert.match(await page.innerText("#adapt-maths"), /line model only\. Math formulas use a separate model/);

  // Contribution: the maths capture format, on the Evaluate page's own list.
  // A low score opens the block already.
  await page.$eval("#help", details => { details.open = true; });
  assert.match(await page.innerText("#export-adapted"), /^The ZIP uses the maths capture format/);
  await page.check("#evaluation");
  await page.check("#licence");
  const pending = page.waitForEvent("download");
  await page.click("#export");
  const download = await pending;
  assert.equal(download.suggestedFilename(), "inkcommons-evaluate-maths.zip");
  if (process.env.MATHS_ZIP) copyFileSync(await download.path(), process.env.MATHS_ZIP);
  const files = unzip(await download.path());
  const names = Array.from({ length: written }, (_, i) => `formula-000${i + 1}.inkml`);
  assert.deepEqual(Object.keys(files).sort(), [...names, "manifest.json", "refs.tsv"]);
  const manifest = JSON.parse(files["manifest.json"]);
  // When each formula was written, UTC, in the manifest and the InkML.
  manifest.samples = manifest.samples.map(sample => checkTimes(sample, files[sample.file], since));
  assert.deepEqual(manifest.prompts, list);
  assert.deepEqual([manifest.version, manifest.kind, manifest.language, manifest.confirmation], [1, "math", "und", "formula"]);
  assert.deepEqual(manifest.input, { method: "mouse", guessed: "mouse" });
  assert.equal(manifest.device, "computer");
  assert.deepEqual(manifest.contributor, { version: 1, credit: "anonymous", uses: { evaluation: true, training: false } });
  assert.deepEqual(manifest.licence, { id: "CC-BY-4.0", url: "https://creativecommons.org/licenses/by/4.0/legalcode.en", accepted: true });
  assert.equal(manifest.publishable, true);
  assert.deepEqual(manifest.samples.map(s => s.model_shown), [true, false, false, false]);
  assert.deepEqual(manifest.samples.map(s => [s.prompt, s.latex, s.confirmed]),
    runs[0].slice(0, written).map(p => [p.id, p.text, true]));
  // The formula pad's guides, in the ink's frame: its baseline at 62 % of the pad.
  assert(manifest.samples.every(s => s.pressure && s.pointerTypes.every(p => p === "mouse")));
  assert(manifest.samples.every(s => s.guides && Math.abs(s.guides.baselineY - s.guides.lineHeight * 0.62) < 0.02), JSON.stringify(manifest.samples[0].guides));
  // What the model read, as LaTeX tokens, with token errors, model and decoding.
  assert.deepEqual(manifest.samples.map(s => s.reading), readings.map((latex, i) => ({ latex, errors: edits[i],
    ter: edits[i] / truths[i].split(" ").length, exact: edits[i] === 0,
    model: { id: "InkCommons/inkcommons-recognition-preview", revision: "local" }, outputType: "formula",
    decoding: { maxCandidates: 5, latexPrior: false, priorWeight: null } })));
  assert.equal(files["refs.tsv"], manifest.samples.map(s => `${s.id}\t${s.prompt}\t${s.latex}\n`).join(""));
  assert(files["formula-0001.inkml"].includes(`<annotation type="prompt">${runs[0][0].id}</annotation>`));
  assert.match(files["formula-0001.inkml"], /<annotation type="source">inkcommons-math-capture<\/annotation>/);
  assert(!("run" in manifest));
  await checkMailto(page, { kind: "evaluate maths", file: "inkcommons-evaluate-maths.zip", count: written,
    uses: "evaluation", credit: "anonymous (InkCommons volunteers)" });

  // French, by an old Adapt link with the maths set: the step is explained, nothing breaks.
  await runOf(1);
  await page.evaluate(() => localStorage.setItem("inkcommons-language", "fr"));
  await page.goto(url("recognition/evaluate/?adapt=1&lang=fr&set=maths&size=10&seed=6"));
  await page.getByText("Modèle prêt.").waitFor();
  assert(await page.isVisible("#adapt-intro"));
  assert.equal(await page.innerText("#set option[value=maths]"), "Formules mathématiques");
  assert.equal(await page.innerText("#preview"), "10 consignes tirées au hasard parmi 40 : formules mathématiques");
  assert.match(await page.innerText("#maths-note"), /aperçu de recherche .*formules synthétiques et manuscrites/);
  await page.check("#input-confirm");
  await page.click("#start");
  // The paper is kept for later visits.
  assert.equal(await page.inputValue("#guide-paper"), "grid");
  assert.equal(await page.innerText(".paper-control label"), "Papier");
  assert.match(await page.innerText("#formula-guides-note"), /lit vos traits seuls/);
  for (let i = 0; i < 2; i++) {
    assert.equal(await page.getAttribute("#word math", "alttext"), runs[1][i].alt);
    await write(20 + 10 * i, 1);
    await page.click("#read");
    await page.waitForFunction(n => document.querySelector("#counts").textContent.startsWith(String(n)), i + 1);
  }
  await page.click("#finish");
  await page.locator("#results").waitFor();
  assert.equal(await page.innerText("#summary"), "2 sur 2 lues exactement · taux d’erreur par jeton 0 %");
  assert.equal(await page.innerText("#col-errors"), "Erreurs de jetons");
  assert(await page.isHidden("#adaptation"));
  assert.match(await page.innerText("#adapt-maths"), /ne concerne que le modèle de lignes/);
  assert.match(await page.innerText("#maths-results"), /^Exacte : les mêmes jetons LaTeX/);
  await page.locator("#table tbody tr:first-child summary").click();
  assert.equal(await page.innerText("#table tbody tr:first-child summary"), "Les 3 meilleurs candidats");

  await page.$eval("#help", details => { details.open = true; });
  assert.match(await page.innerText("#export-adapted"), /ce que le modèle a lu/);
  assert.deepEqual(readers().slice(2), ["formula", "formula"]);

  // Nothing but this site was requested.
  assert.deepEqual(requests.filter(r => !r.startsWith(new URL(root).origin) && !r.startsWith("data:") && !r.startsWith("blob:")), []);
  assert.deepEqual(errors, []);
  await context.close();
  console.log("Evaluate maths: option, draw, formula pad, maths model only, formula readings, token scores, no adapt step and maths capture ZIP with readings passed in English and French.");
}

(async () => {
  const browser = await chromium.launch();
  try { await check(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
