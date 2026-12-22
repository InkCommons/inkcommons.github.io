// Repeated visits should change the writing, not just its order. Check
// the ids and the actual displayed forms against the original banks.
const assert = require("node:assert/strict");

(async () => {
  const { stepPrompts, pathDrawRecord, mathsSetOf, runSet, writtenSteps, STEPS } = await import("../path-steps.js");
  const { prompts, pool } = await import("../text-prompts.js");
  const { prompts: heldOut } = await import("../capture/line-heldout-prompts.js");
  const protectedLines = new Set(heldOut.map(p => p.text));
  const { sets } = await import("../capture/math-export.mjs");
  const { displayText } = await import("../locale-numbers.mjs");
  const { displayLatex } = await import("../math-display.mjs");
  const session = { runs: [{ path: 1 }, { path: 2, series: 0, lang: "fr" },
    { path: 3, series: 0, longPath: true, lang: "fr" }, { path: 6, series: 0, longPath: true, lang: "en" }] };
  assert.deepEqual([...writtenSteps(session)], [1]);
  assert.deepEqual([...writtenSteps(session, 0, "fr")], [2]);
  assert.deepEqual([...writtenSteps(session, 0, "fr", true)], [3, 6]);
  assert.deepEqual([...writtenSteps(session, 0, "en", true)], [6]);
  for (const lang of ["en", "fr"]) for (const long of [false, true]) {
    const counts = long ? [40, 30, 40, 28, 20, 12, 10] : [10, 10, 10, 10, 10, 6, 6];
    assert.equal(counts.reduce((sum, n) => sum + n), long ? 180 : 62);
    const coverage = new Set();
    const selections = new Map();
    for (const { step, key, kind } of STEPS) {
      const fixed = stepPrompts(step, lang);
      assert.equal(fixed.length, [36, 33, 26, 26, 30, 15, 14][step - 1]);
      let previous;
      for (const series of [...Array(128).keys(), 0xfffffffe, 0xffffffff]) {
        const items = stepPrompts(step, lang, series, long);
        assert.equal(items.length, counts[step - 1]);
        assert.deepEqual(stepPrompts(step, lang, series, long), items);
        const texts = items.map(p => p.mathml ? displayLatex(p.text, lang) : displayText(p.text, lang, p.language));
        assert.equal(new Set(texts).size, items.length);
        if (long) {
          if (!selections.has(series)) selections.set(series, new Set());
          const seen = selections.get(series);
          for (const text of texts) {
            assert(!seen.has(text), `Repeated prompt across steps in ${lang} series ${series}: ${text}`);
            seen.add(text);
          }
        }
        const ids = items.map(p => p.id);
        assert.equal(new Set(ids).size, items.length);
        if (previous && series !== 0xfffffffe) {
          const common = ids.filter(id => previous.includes(id));
          if (long) {
            assert(common.length < ids.length, `step ${step} should change content`);
            if (kind === "text") assert.equal(ids[2], previous[2]);
            if (step === 5 || step === 6) assert.deepEqual(common, []);
          } else assert.deepEqual(common, kind === "text" ? [ids[2]] : [], `step ${step}, series ${series}`);
          assert.notEqual(ids[0], previous[0]);
        }
        previous = ids;

        if (kind === "text") {
          assert(!texts.some(text => protectedLines.has(text)));
          const draw = pathDrawRecord(step, items, series);
          assert.deepEqual(draw, { ...pool, category: step === 1 ? "letters" : "mixed", seed: series, count: items.length, ids });
          assert.equal(runSet(step, series, long), "path-" + key + (long ? "-long" : "-varied"));
          for (const item of items) {
            assert.deepEqual(item, prompts.find(p => p.id === item.id));
            assert(["und", lang].includes(item.language));
          }
        } else {
          const bank = mathsSetOf(step, series);
          assert.equal(bank, step === 7 || (step + series) % 2 === 0 ? 5 : "eval");
          const original = sets[bank].prompts;
          for (const item of items) {
            const source = original.find(p => p.id === item.id);
            assert.equal(item.text, source.latex);
            assert.equal(item.mathml, source.mathml);
            assert.equal(item.split, source.split);
            if (bank === 5) assert.equal(source.step, step);
            coverage.add(item.id);
          }
          if (bank === 5) assert.deepEqual(new Set(items.map(p => p.split)), new Set(["dev", "test"]));
        }
      }
      assert.deepEqual(stepPrompts(step, lang), fixed);
      if (kind === "text") {
        assert.equal(pathDrawRecord(step, fixed).seed, 0);
        assert.equal(pathDrawRecord(step, fixed).pool, "inkcommons-path-prompts");
      } else assert.equal(mathsSetOf(step), 5);
    }
    for (const [series, texts] of selections) {
      assert.equal(texts.size, 180);
      const previous = selections.get(series - 1);
      if (previous) assert([...texts].filter(t => !previous.has(t)).length > 90, "most prompts change");
    }
    assert.deepEqual(coverage, new Set([...sets[5].prompts, ...sets.eval.prompts].map(p => p.id)));
  }
  console.log("path series: ok");
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
