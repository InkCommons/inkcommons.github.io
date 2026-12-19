// Scoring for the evaluation page. Readings and truths are compared after
// Unicode NFC normalisation, including case and accents, like Adapt.

// Below either bar the page calls the score low and puts the ways to help
// first. Change the page text (evaluate.threshold) with these values.
export const threshold = { exact: 0.7, cer: 0.1 };

// Levenshtein distance over code points.
export function distance(a, b) {
  const x = [...a], y = [...b];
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

/**
 * The text with one decimal separator (a point) and no thousands grouping:
 * 0,25 and 0.25 match, as 12 500 and 12500. Only for the separator-free
 * score, shown next to the score against the truth as shown.
 */
export function oneSeparator(text) {
  return text.replace(/(\d)[.,](?=\d)/g, "$1.").replace(/(\d)[ \u202f\u00a0](?=\d{3}(?!\d))/g, "$1");
}

// items: [{ truth, reading }] for the written items only (skips excluded).
// CER is the total edit distance over the total truth length. The truth is
// the prompt as shown (locale-numbers.mjs); `separatorFree` counts the exact
// readings once decimal separators and thousands grouping are set aside, so
// 0,25 read as 0.25 shows apart from other errors.
export function score(items) {
  let exact = 0, errors = 0, length = 0, loose = 0;
  const rows = items.map(({ truth, reading }) => {
    const t = truth.normalize("NFC"), r = (reading ?? "").normalize("NFC");
    const edits = distance(r, t);
    exact += edits === 0;
    loose += oneSeparator(r) === oneSeparator(t);
    errors += edits;
    length += [...t].length;
    return { truth: t, reading: r, edits, exact: edits === 0 };
  });
  const count = items.length;
  const cer = length ? errors / length : 0;
  const low = count > 0 && (exact / count < threshold.exact || cer > threshold.cer);
  return { count, exact, cer, low, rows, separatorFree: loose };
}
