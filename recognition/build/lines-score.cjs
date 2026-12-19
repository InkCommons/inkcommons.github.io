// The multi-line scores of the Evaluate page (../evaluate/lines-score.mjs)
// against the cases of inkcommons_eval::multiline_score in InkCommons
// Recognition (crates/eval/src/multiline_score.rs), so the browser and
// `inkrec score-lines` give the same numbers. Node only, no browser.
const assert = require("node:assert/strict");
const { join } = require("node:path");
const { pathToFileURL } = require("node:url");

(async () => {
  const { scoreLines: score, summarize, normalize, rate } =
    await import(pathToFileURL(join(__dirname, "../evaluate/lines-score.mjs")).href);
  const errors = s => s.lines.map(t => t.errors);

  // an_exact_reading_has_no_errors
  let s = score("Il neige.\nTout est blanc.", false, "Il neige.\nTout est blanc.");
  assert.deepEqual([s.expected, s.found], [2, 2]);
  assert(s.lines.every(t => t.errors === 0));
  assert.deepEqual(s.withBreaks, { errors: 0, reference: 25 });
  assert.equal(s.withoutBreaks.errors, 0);

  // lines_read_as_one_cost_a_break_only_with_breaks
  s = score("Il neige.\nTout est blanc.", false, "Il neige. Tout est blanc.");
  assert.equal(s.found, 1);
  assert.equal(s.withBreaks.errors, 1, "the break read as a space");
  assert.equal(s.withoutBreaks.errors, 0);
  // Line 1 missed (9), line 2 against the whole reading (10).
  assert.deepEqual(errors(s), [9, 10]);

  // a_line_split_in_two_is_aligned_to_its_neighbours
  s = score("abc\ndefgh\nij", false, "abc\ndef\ngh\nij");
  assert.equal(s.found, 4);
  assert.equal(s.lines[0].errors, 0);
  assert.equal(s.lines[2].errors, 0);
  assert(s.lines[1].errors >= 2);
  assert.deepEqual(errors(score("abc\ndefgh\nij", false, "abc\nij")), [0, 5, 0]);

  // free_prompts_ignore_breaks
  s = score("Le vent souffle sur la colline.", true, "Le vent souffle\nsur la colline.");
  assert.equal(s.expected, null);
  assert.equal(s.found, 2);
  assert.deepEqual(s.lines, []);
  assert.equal(s.withoutBreaks.errors, 0);
  assert.deepEqual(s.withBreaks, s.withoutBreaks);

  // the_summary_counts_exact_line_counts
  const sum = summarize([
    { truth: "a\nb", free: false, reading: "a\nb" },
    { truth: "a\nb\nc", free: false, reading: "a b\nc" },
    { truth: "free text", free: true, reading: "free\ntext" },
  ]);
  assert.deepEqual([sum.samples, sum.counted, sum.countExact], [3, 2, 1]);
  assert.deepEqual([sum.linesExpected, sum.linesFound], [5, 4]);

  // The normalisation: NFC, folded quotes, collapsed and trimmed spaces, empty lines dropped.
  assert.equal(normalize("  e\u0301t\u00e9\u202f:  \u00ab\u202fl\u2019eau\u202f\u00bb \t"), "\u00e9t\u00e9 : \" l'eau \"");
  s = score("Le jardin dort.\nLa pluie tombe.", false, "\n  Le  jardin dort. \n\n La pluie tombe.\n");
  assert.deepEqual([s.found, s.withBreaks.errors, ...errors(s)], [2, 0, 0, 0]);
  // An extra line before any expected one is charged to the first line.
  assert.deepEqual(errors(score("ab", false, "xyz\nab")), [3]);
  // Nothing read: every character missed, every rate 1 or 0 on an empty truth.
  s = score("ab\ncd", false, "");
  assert.deepEqual([s.found, ...errors(s), s.withBreaks.errors, s.withoutBreaks.errors], [0, 2, 2, 5, 5]);
  assert.equal(rate({ errors: 0, reference: 0 }), 0);
  assert.equal(rate({ errors: 2, reference: 0 }), 1);
  console.log("Multi-line scores: the cases of the recognition library's multiline_score passed.");
})().catch(error => { console.error(error); process.exitCode = 1; });
