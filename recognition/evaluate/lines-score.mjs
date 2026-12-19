// Scores of multi-line readings for the "Several lines" set of the Evaluate
// page, the same numbers as `inkrec score-lines` in InkCommons Recognition
// (inkcommons_eval::multiline_score, docs/data/multiline-capture.md,
// "Scoring"): lines found against lines expected, samples with the exact
// line count, the per-line CER after an in-order alignment of the lines, and
// the CER of the full text with and without line breaks. Free prompts count
// only in the two full-text CERs. Pure functions: no DOM, so node checks it
// (recognition/build/lines-score.cjs).

// Unicode White_Space, as Rust's `split_whitespace`.
const SPACE = /[\t\n\v\f\r \u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+/u;

/**
 * The strict CER normalisation (inkcommons_recognizer::metrics::normalize):
 * NFC, curly apostrophes and quotes folded, white space collapsed and trimmed.
 */
export function normalize(text) {
  const mapped = text.normalize("NFC").replace(/[\u2018\u2019\u02bc]/gu, "'").replace(/[\u00ab\u00bb\u201c\u201d]/gu, '"');
  return mapped.split(SPACE).filter(Boolean).join(" ");
}

// Levenshtein distance over code points (arrays of characters).
function editDistance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      next[j] = a[i - 1] === b[j - 1] ? row[j - 1] : 1 + Math.min(row[j - 1], row[j], next[j - 1]);
    }
    row = next;
  }
  return row[b.length];
}

const chars = text => [...text];

/** Lines of a text: split on "\n", each normalised, empty lines dropped. */
export const splitLines = text => (text ?? "").split("\n").map(normalize).filter(Boolean);

/** Errors over reference length; 0 for an empty reference read as nothing, else 1. */
export const rate = ({ errors, reference }) => (reference ? errors / reference : errors ? 1 : 0);

/**
 * Pair read lines with expected lines, in order, at the least total cost:
 * a pair costs the edit distance of its lines, an expected line left alone
 * its length (missed), a read line left alone its length (extra, charged to
 * the nearest expected line before it, or the first). One tally per
 * expected line.
 */
export function align(expected, read) {
  const e = expected.map(chars), r = read.map(chars);
  const n = e.length, m = r.length;
  const cost = Array.from({ length: n + 1 }, () => Array(m + 1).fill(Infinity));
  const step = Array.from({ length: n + 1 }, () => Array(m + 1).fill(0));
  cost[0][0] = 0;
  for (let i = 0; i <= n; i++) {
    for (let j = 0; j <= m; j++) {
      const here = cost[i][j];
      if (here === Infinity) continue;
      const relax = (a, b, c, s) => {
        if (here + c < cost[a][b]) {
          cost[a][b] = here + c;
          step[a][b] = s;
        }
      };
      if (i < n && j < m) relax(i + 1, j + 1, editDistance(e[i], r[j]), 1);
      if (i < n) relax(i + 1, j, e[i].length, 2);
      if (j < m) relax(i, j + 1, r[j].length, 3);
    }
  }
  const tallies = e.map(line => ({ errors: 0, reference: line.length }));
  let i = n, j = m;
  while (i > 0 || j > 0) {
    if (step[i][j] === 1) {
      tallies[i - 1].errors += editDistance(e[i - 1], r[j - 1]);
      i--;
      j--;
    } else if (step[i][j] === 2) {
      tallies[i - 1].errors += e[i - 1].length;
      i--;
    } else {
      const tally = tallies[Math.max(i - 1, 0)];
      if (tally) tally.errors += r[j - 1].length;
      j--;
    }
  }
  return tallies;
}

/**
 * Score a reading (lines joined by "\n") against a truth: `{ expected,
 * found, lines, withBreaks, withoutBreaks }`. A free prompt has no expected
 * line count (null) and no per-line tallies; its text is compared without
 * breaks, and `withBreaks` equals that.
 */
export function scoreLines(truth, free, reading) {
  const read = splitLines(reading);
  const flat = lines => chars(lines.join(" "));
  if (free) {
    const t = chars(normalize(truth));
    const tally = { errors: editDistance(t, flat(read)), reference: t.length };
    return { expected: null, found: read.length, lines: [], withBreaks: tally, withoutBreaks: { ...tally } };
  }
  const expected = splitLines(truth);
  const broken = lines => chars(lines.join("\n"));
  const t = broken(expected), tf = flat(expected);
  return {
    expected: expected.length,
    found: read.length,
    lines: align(expected, read),
    withBreaks: { errors: editDistance(t, broken(read)), reference: t.length },
    withoutBreaks: { errors: editDistance(tf, flat(read)), reference: tf.length },
  };
}

/**
 * Totals over written prompts, each `{ truth, free, reading }`: the counts
 * and tallies of inkcommons_eval::multiline_score::Summary, their rates
 * (`lineCer`, `cerBreaks`, `cerNoBreaks`) and one row per sample.
 */
export function summarize(items) {
  const sum = { samples: 0, counted: 0, countExact: 0, linesExpected: 0, linesFound: 0,
    lines: { errors: 0, reference: 0 }, withBreaks: { errors: 0, reference: 0 }, withoutBreaks: { errors: 0, reference: 0 } };
  const add = (to, { errors, reference }) => {
    to.errors += errors;
    to.reference += reference;
  };
  const rows = items.map(({ truth, free, reading }) => {
    const s = scoreLines(truth, free, reading);
    sum.samples++;
    if (s.expected !== null) {
      sum.counted++;
      sum.countExact += s.expected === s.found;
      sum.linesExpected += s.expected;
      sum.linesFound += s.found;
    }
    for (const tally of s.lines) add(sum.lines, tally);
    add(sum.withBreaks, s.withBreaks);
    add(sum.withoutBreaks, s.withoutBreaks);
    return s;
  });
  return { ...sum, lineCer: rate(sum.lines), cerBreaks: rate(sum.withBreaks), cerNoBreaks: rate(sum.withoutBreaks), rows };
}
