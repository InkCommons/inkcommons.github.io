// Repeated visits should change the writing, not just its order. Check
// the ids and the actual displayed forms against the original banks.
const assert = require("node:assert/strict");

(async () => {
  const { stepPrompts, pathDrawRecord, mathsSetOf, runSet, STEPS } = await import("../path-steps.js");
  const { prompts, pool } = await import("../text-prompts.js");
  const { prompts: heldOut } = await import("../capture/line-heldout-prompts.js");
  const protectedLines = new Set(heldOut.map(p => p.text));
  const { sets } = await import("../capture/math-export.mjs");
  const { displayText } = await import("../locale-numbers.mjs");
  const { displayLatex } = await import("../math-display.mjs");
  const counts = [10, 10, 10, 10, 10, 6, 6];
  for (const lang of ["en", "fr"]) {
    const coverage = new Set();
    for (const { step, key, kind } of STEPS) {
      const fixed = stepPrompts(step, lang);
      assert.equal(fixed.length, [36, 33, 26, 26, 30, 15, 14][step - 1]);
      let previous;
      for (const series of [...Array(128).keys(), 0xfffffffe, 0xffffffff]) {
        const items = stepPrompts(step, lang, series);
        assert.equal(items.length, counts[step - 1]);
        assert.deepEqual(stepPrompts(step, lang, series), items);
        const texts = items.map(p => p.mathml ? displayLatex(p.text, lang) : displayText(p.text, lang, p.language));
        assert.equal(new Set(texts).size, items.length);
        const ids = items.map(p => p.id);
        assert.equal(new Set(ids).size, items.length);
        if (previous && series !== 0xfffffffe) {
          const common = ids.filter(id => previous.includes(id));
          assert.deepEqual(common, kind === "text" ? [ids[2]] : [], `step ${step}, series ${series}`);
          assert.notEqual(ids[0], previous[0]);
        }
        previous = ids;

        if (kind === "text") {
          assert(!texts.some(text => protectedLines.has(text)));
          const draw = pathDrawRecord(step, items, series);
          assert.deepEqual(draw, { ...pool, category: step === 1 ? "letters" : "mixed", seed: series, count: items.length, ids });
          assert.equal(runSet(step, series), "path-" + key + "-varied");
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
    assert.deepEqual(coverage, new Set([...sets[5].prompts, ...sets.eval.prompts].map(p => p.id)));
  }
  console.log("path series: ok");
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
