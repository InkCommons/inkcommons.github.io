// Synthetic ZIPs only. Run with node recognition/build/review-import.test.cjs.
const assert = require("node:assert/strict");

(async () => {
  const { readReviewZip } = await import("../capture/review-import.mjs");
  const { readCaptureZip, readMathCaptureFiles } = await import("../demo/collection.mjs?v=6");
  const { sets, writeMathZip, zip } = await import("../capture/math-export.mjs?v=10");
  const contributor = { credit: "anonymous", uses: { evaluation: false, training: false } };
  const strokes = [
    { points: [{ x: -0.5, y: 3, t: 0, pressure: 0.4 }, { x: 2, y: 7, t: 5, pressure: 0 }] },
    { points: [{ x: 9, y: 4, t: 8, pressure: 1 }] },
  ];
  for (const set of [1, 2, 3, 4, 5, "eval"]) {
    const { prompts } = sets[set];
    const expected = [1, 0].map((index, i) => ({ prompt: prompts[index].id, lang: i ? undefined : "en", strokes }));
    const archive = writeMathZip({ set, contributor, samples: expected.map(s => ({ ...s, confirmed: true })) });
    const result = await readReviewZip(archive);
    assert.equal(result.prompts, prompts);
    assert.deepEqual(result.samples, expected);
    await assert.rejects(readCaptureZip(archive), /invalid capture/);
  }

  const prompt = sets[3].prompts.find(p => p.latex.includes(" . ")).id;
  const withoutTimes = (set, prompt, lang) => writeMathZip({
    set, contributor, samples: [{ prompt, lang, strokes, confirmed: true }],
  });
  const editManifest = async (archive, change) => {
    const files = await readMathCaptureFiles(archive);
    const manifest = JSON.parse(files.get("manifest.json"));
    change(manifest);
    files.set("manifest.json", JSON.stringify(manifest));
    return zip([...files]);
  };
  // The original Set 3 pin and the current one differ only by a TOML comment.
  const oldPin = m => m.prompts.sha256 = "d0f0f6f50d31758a9c27979a56e63935281a1e02791d9ee9acc390d4781e6574";
  const plain = withoutTimes(3, prompt);
  const old = await editManifest(plain, oldPin);
  const legacy = await readReviewZip(old);
  assert.equal(legacy.prompts, sets[3].prompts);
  assert.deepEqual(legacy.samples, [{ prompt, lang: undefined, strokes }]);
  const dev = withoutTimes(2, sets[2].prompts[0].id);
  await assert.rejects(readReviewZip(await editManifest(dev, oldPin)), /prompt list/);
  await assert.rejects(readReviewZip(await editManifest(old, m => m.samples[0].prompt = "unknown")), /truth/);

  const french = await editManifest(withoutTimes(3, prompt, "fr"), m => delete m.samples[0].lang);
  assert.deepEqual((await readReviewZip(french)).samples, [{ prompt, lang: "fr", strokes }]);
  await assert.rejects(readReviewZip(await editManifest(plain, m => m.samples[0].lang = "fr")), /truth/);
  for (const fields of [{ startedAt: null }, { endedAt: null }, { startedAt: null, endedAt: null }]) {
    const invalid = await editManifest(plain, m => Object.assign(m.samples[0], fields));
    await assert.rejects(readReviewZip(invalid), /sample time/);
  }

  const sample = { prompt, lang: "fr", strokes, confirmed: true,
    startedAt: "2026-01-01T00:00:00.000Z", endedAt: "2026-01-01T00:00:00.008Z" };
  const archive = writeMathZip({ set: 3, contributor, samples: [sample] });
  const bytes = new Uint8Array(await archive.arrayBuffer());
  assert.deepEqual((await readReviewZip(bytes)).samples, [{ prompt, lang: "fr", strokes }]);
  bytes[80] ^= 1;
  await assert.rejects(readReviewZip(bytes), /ZIP entry/);

  const files = await readMathCaptureFiles(archive);
  const formula = "formula-0001.inkml";
  const reject = async (name, value) => {
    const copy = new Map(files);
    assert.notEqual(copy.get(name), value);
    copy.set(name, value);
    await assert.rejects(readReviewZip(zip([...copy])), /invalid/);
  };
  for (const change of [
    m => m.prompts.list = "other", m => m.prompts.sha256 = "wrong", m => m.prompts.version = 2,
    m => m.samples[0].confirmed = false, m => m.samples[0].id = "formula-0002",
    m => m.samples[0].file = "formula-0002.inkml", m => m.samples[0].lang = "en",
    m => m.samples[0].prompt = "unknown", m => m.samples[0].pointerTypes.pop(),
  ]) {
    const manifest = JSON.parse(files.get("manifest.json"));
    change(manifest);
    await reject("manifest.json", JSON.stringify(manifest));
  }
  await reject("manifest.json", "{");
  await reject("refs.tsv", files.get("refs.tsv").replace(" , ", " . "));
  for (const name of ["word-0001.inkml", "../manifest.json"]) await reject(name, "");
  const ink = files.get(formula);
  for (const [from, to] of [
    ["inkcommons-math-capture", "other"], ['xml:id="t1"', 'xml:id="t0"'],
    ['["t0","t1"]', '["t1","t0"]'], ["<ink ", "<!DOCTYPE ink><ink "],
    ["-0.5", "NaN"], ["-0.5", "0x2"], ["-0.5", "1000001"], ["-0.5", "1 2"],
    ["0 0.4", "1 0.4"], ["0 0.4", "0 1.1"], ["5 0", "-1 0"],
  ]) await reject(formula, ink.replace(from, to));
  console.log("Maths ZIP review import passed.");
})().catch(error => { console.error(error); process.exitCode = 1; });
