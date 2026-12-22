// Verify the ZIP and review pair offline with synthetic strokes only.
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { writeFile } = require("node:fs/promises");
const { join } = require("node:path");

(async () => {
  const { writeMathZip } = await import("../capture/math-export.mjs?v=10");
  const { readReviewZip } = await import("../capture/review-import.mjs");
  const { makeReview, readReview } = await import("../capture/review-data.mjs");
  const input = {
    set: 2, licenceAccepted: true,
    contributor: { credit: "anonymous", uses: { evaluation: true, training: false } },
    samples: [10, 8].map((length, i) => {
      const start = Date.UTC(2026, 0, 1, 0, 0, i);
      return {
        prompt: i ? "d02" : "d01", confirmed: true, lang: "fr",
        startedAt: new Date(start).toISOString(),
        endedAt: new Date(start + (length - 1) * 20 + 10).toISOString(),
        strokes: Array.from({ length }, (_, j) => {
          const bar = i === 1 && j === 7;
          return { pointerType: "pen", points: [
            { x: 10 * j, y: 10, t: 20 * j, pressure: 0.5 },
            { x: bar ? 0 : 10 * j + 5, y: bar ? 10 : 30, t: 20 * j + 10, pressure: 0 },
          ] };
        }),
      };
    }),
  };
  const zip = writeMathZip(input);
  const bytes = Buffer.from(await zip.arrayBuffer());
  const { samples, prompts } = await readReviewZip(zip);
  const assign = groups => groups.map((group, symbol) => ({ symbol, traces: group.map(n => "t" + n) }));
  const first = assign([[0, 9], [1], [2], [3], [4], [5], [6], [7], [8]]);
  const second = assign([[7], [0], [1], [2, 3], [4], [5], [6]]);
  const read = (data, original = zip) =>
    readReview(new Blob([JSON.stringify(data)]), original, samples, prompts);

  // Review the fraction first. Its bar was written last. A partial review
  // keeps the formula's archive index even if the previous row is absent.
  const partial = await makeReview(zip, samples, new Map([[1, second]]));
  assert.deepEqual(partial, {
    format: "inkcommons-symbol-review/1",
    zipSha256: createHash("sha256").update(bytes).digest("hex"),
    samples: [{ id: "formula-0002", prompt: "d02", symbols: second }],
  });
  const resumed = await read(partial);
  assert.deepEqual(resumed, new Map([[1, second]]));
  resumed.set(0, first);
  const complete = await makeReview(zip, samples, resumed);
  assert.deepEqual(complete.samples, [
    { id: "formula-0001", prompt: "d01", symbols: first }, ...partial.samples,
  ]);
  assert.deepEqual(await read(complete), resumed);
  await assert.rejects(read(complete, writeMathZip({ ...input, device: "tablet" })), /Invalid symbol review/);

  // Even one bad row must invalidate the full import, including a valid first row.
  for (const change of [
    r => r.format = "inkcommons-symbol-review/2",
    r => r.samples = [],
    r => r.training = true,
    r => r.samples[1] = r.samples[0],
    r => r.samples[1].id = "formula-0003",
    r => r.samples[1].prompt = "d01",
    r => r.samples[1].symbols.pop(),
    r => r.samples[1].symbols[0].symbol = 2,
    r => r.samples[1].symbols[0].traces = [],
    r => r.samples[1].symbols[0].traces = ["t0"],
    r => r.samples[1].symbols[0].traces = ["t9"],
    r => r.samples[1].symbols[3].traces.reverse(),
    r => r.samples[1].symbols[3].traces.pop(),
    r => r.samples[1].symbols[3].traces.push("t3"),
    r => r.samples[1].symbols[3].score = 1,
  ]) {
    const invalid = structuredClone(complete);
    change(invalid);
    await assert.rejects(read(invalid), /Invalid symbol review/, String(change));
  }
  await assert.rejects(readReview(new Blob(["{"]), zip, samples, prompts), SyntaxError);
  await assert.rejects(readReview(new Blob([Uint8Array.of(255)]), zip, samples, prompts), TypeError);
  assert.deepEqual(await read(complete), resumed);

  if (process.env.SYMBOL_REVIEW_DIR) {
    for (const [file, contents] of [["resume.zip", bytes], ["resume.json", JSON.stringify(complete)]]) {
      await writeFile(join(process.env.SYMBOL_REVIEW_DIR, file), contents, { flag: "wx", mode: 0o600 });
    }
  }
  console.log("Review binding, partial resume, late fraction bar and invalid assignments passed.");
})().catch(error => { console.error(error); process.exitCode = 1; });
