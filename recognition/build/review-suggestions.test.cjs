// Synthetic ZIPs only. Run with node recognition/build/review-suggestions.test.cjs.
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");

(async () => {
  const { sets, writeMathZip } = await import("../capture/math-export.mjs?v=10");
  const { readReviewZip } = await import("../capture/review-import.mjs");
  const { canSuggest, makeReview, readReview, readSuggestions } = await import("../capture/review-data.mjs");
  const contributor = { credit: "anonymous", uses: { evaluation: false, training: false } };
  const models = { pairs: "a".repeat(64), context: "b".repeat(64),
    pairsAlphabet: "c".repeat(64), contextAlphabet: "d".repeat(64) };
  const json = object => new Blob([JSON.stringify(object)]);

  async function fixture(set, formulas) {
    const rows = formulas.map(({ id, mathml }, i) => ({
      id: "formula-" + String(i + 1).padStart(4, "0"), prompt: id,
      symbols: mathml.match(/\bdata-symbol="/g).map((_, symbol) => ({ symbol, traces: ["t" + symbol] })),
    }));
    const zip = writeMathZip({ set, contributor, samples: rows.map(({ prompt, symbols }) => ({
      prompt, confirmed: true, strokes: symbols.map(({ symbol }) => ({
        points: [{ x: symbol, y: 1, t: symbol, pressure: 0.5 }],
      })),
    })) });
    const { samples, prompts } = await readReviewZip(zip);
    const zipSha256 = createHash("sha256").update(new Uint8Array(await zip.arrayBuffer())).digest("hex");
    const review = { format: "inkcommons-symbol-review/1", zipSha256, samples: rows };
    const suggestions = { ...review, format: "inkcommons-symbol-suggestions/1", models };
    return {
      eligible: canSuggest(samples, prompts), review, suggestions,
      restore: data => readReview(json(data), zip, samples, prompts),
      propose: data => readSuggestions(json(data), zip, samples, prompts),
      save: reviewed => makeReview(zip, samples, reviewed),
    };
  }

  const dev = await fixture(2, sets[2].prompts.slice(0, 2));
  const { review, suggestions, propose, restore } = dev;
  assert(dev.eligible);
  const proposed = await propose(suggestions);
  assert.deepEqual(proposed, new Map(review.samples.map((row, i) => [i, row.symbols])));
  assert.deepEqual(await propose({ ...suggestions, samples: [] }), new Map());
  assert.deepEqual(await dev.save(await restore(review)), review);
  await assert.rejects(restore({ ...review, samples: [] }));
  await assert.rejects(restore(suggestions));
  await assert.rejects(propose(review));
  await assert.rejects(restore({ ...review, format: suggestions.format }));
  await assert.rejects(propose({ ...suggestions, format: review.format }));

  for (const change of [
    s => s.zipSha256 = "0".repeat(64), s => delete s.models.pairs,
    s => s.models.context = "A".repeat(64), s => s.models.pairsAlphabet = "a".repeat(63),
    s => s.models.contextAlphabet = ["a".repeat(64)], s => s.models.other = "e".repeat(64),
    s => s.samples[1] = s.samples[0], s => s.samples[1].prompt = "unknown",
    s => s.samples[0].symbols.pop(), s => s.samples[0].symbols[1].traces = ["t0"],
    s => s.samples[0].symbols[0].traces = ["t999"], s => s.samples[0].symbols[0].symbol = 1,
  ]) {
    const invalid = structuredClone(suggestions);
    change(invalid);
    await assert.rejects(propose(invalid));
  }

  for (const set of [1, 3, 4, 5, "eval"]) {
    const { prompts } = sets[set];
    const heldOut = prompts.find(p => p.split === "test") ?? prompts[0];
    const test = await fixture(set, [heldOut]);
    assert(!test.eligible);
    await assert.rejects(test.propose(test.suggestions));
    await assert.rejects(test.propose({ ...test.suggestions, samples: [] }));
    assert.equal((await test.restore(test.review)).size, 1);
    if (set !== 4 && set !== 5) continue;
    const mixed = await fixture(set, [heldOut, prompts.find(p => p.split === "dev")]);
    assert(mixed.eligible);
    await assert.rejects(mixed.propose(mixed.suggestions));
    const row = mixed.suggestions.samples[1];
    assert.deepEqual(await mixed.propose({ ...mixed.suggestions, samples: [row] }), new Map([[1, row.symbols]]));
    assert.equal((await mixed.restore(mixed.review)).size, 2);
  }
  console.log("Maths suggestions, ZIP binding, separate review formats and dev splits passed.");
})().catch(error => { console.error(error); process.exitCode = 1; });
