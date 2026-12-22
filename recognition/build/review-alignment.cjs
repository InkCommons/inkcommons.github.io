// Optional local integration check with the formula generator and inkcorpus.
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const { mkdtempSync, readFileSync, rmSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { isDeepStrictEqual } = require("node:util");

(async () => {
  const [bin, model] = process.argv.slice(2);
  assert(bin && model, "Usage: node recognition/build/review-alignment.cjs INKCORPUS MODEL_DIR");
  const { writeFormula, placeInk } = await import("../../cursive/formulas/formula-ink.js");
  const { sets, writeMathZip } = await import("../capture/math-export.mjs?v=10");
  const { readReviewZip } = await import("../capture/review-import.mjs");
  const { makeReview, readReview, readSuggestions } = await import("../capture/review-data.mjs");
  const wasm = readFileSync(join(__dirname, "../../cursive/formulas/engine/formula.wasm"));
  const { instance } = await WebAssembly.instantiate(wasm, {});
  const seed = 814, truth = new Map();
  const drawings = ["d01", "d02", "d04", "d16", "d18"].map((prompt, index) => {
    const { latex, mathml } = sets[2].prompts.find(p => p.id === prompt);
    const ink = writeFormula(instance.exports, latex, { seed: seed + index });
    assert(!ink.error, prompt);
    assert.equal(ink.canonical.replaceAll(" ", ""), latex.replaceAll(" ", ""));
    const { strokes } = placeInk(ink.strokes);
    const symbols = ink.labels.map((_, symbol) => ({ symbol, traces: [] }));
    assert.equal(symbols.length, mathml.match(/data-symbol="/g).length);
    strokes.forEach(({ symbol }, i) => symbols[symbol].traces.push("t" + i));
    assert(symbols.every(s => s.traces.length));
    truth.set(index, symbols);
    return { prompt, strokes, lang: "en", confirmed: true };
  });
  const zip = writeMathZip({
    set: 2, licenceAccepted: true, samples: drawings,
    contributor: { credit: "anonymous", uses: { evaluation: true, training: false } },
  });
  const { samples, prompts } = await readReviewZip(zip);
  const dir = mkdtempSync(join(tmpdir(), "review-alignment-"));
  try {
    const capture = join(dir, "capture.zip"), file = join(dir, "sidecar.json");
    const run = (command, arg, status = 0) => {
      const result = spawnSync(bin, [command, capture, arg], { encoding: "utf8", timeout: 60000 });
      if (result.error) throw result.error;
      assert.equal(result.status, status, result.stderr);
      return result.stdout.trim();
    };
    writeFileSync(capture, new Uint8Array(await zip.arrayBuffer()));
    const output = run("suggest-math-review", model);
    const hints = new Blob([output]);
    const proposed = await readSuggestions(hints, zip, samples, prompts);
    await assert.rejects(readReview(hints, zip, samples, prompts), /Invalid symbol review/);
    writeFileSync(file, output);
    run("verify-math-review", file, 1);

    // Only the generator's independent stroke assignments supply synthetic truth.
    const completed = JSON.stringify(await makeReview(zip, samples, truth));
    assert.deepEqual(await readReview(new Blob([completed]), zip, samples, prompts), truth);
    writeFileSync(file, completed);
    const verified = run("verify-math-review", file);
    const exact = [...proposed].filter(([i, groups]) => isDeepStrictEqual(groups, truth.get(i))).length;
    console.log(JSON.stringify({ seed, formulas: samples.length, proposed: proposed.size,
      exact, incorrect: proposed.size - exact, abstained: samples.length - proposed.size, verified }));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
