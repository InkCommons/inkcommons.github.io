// Model-free. Run directly with Node, without the site server or Playwright.
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");

(async () => {
  const { createSchoolReplay } = await import("../school/school-replay.mjs");
  const wasm = await WebAssembly.compile(readFileSync(join(__dirname, "../school/school-replay.wasm")));
  assert.deepEqual(WebAssembly.Module.imports(wasm), []);
  const player = await createSchoolReplay(wasm);
  const text = "été";
  for (const [hand, timing] of [["ecole", "word"], ["eduscol-2013-b", "word"], ["traditionnelle", "lift"]]) {
    const example = await player.replay({ text, hand });
    const { inkml, points, characters } = example;
    assert.equal(example.hand, hand);
    assert.equal(example.report, null);
    assert.equal(inkml.match(/<trace\s/g).length, 4);
    assert.deepEqual(characters.map(c => c.character), [...text]);
    const starts = [];
    for (let i = 0; i < points.length; i += 6) {
      if (!points[i + 4]) starts.push(i);
      if (i) assert(points[i + 3] > points[i - 3]);
    }
    assert.deepEqual(starts.map(i => points[i + 5]), [0, 0, 1, 2]);
    for (const [index, letter] of characters.entries()) {
      assert.equal(letter.index, index);
      assert.deepEqual(letter.strokes.map(s => s.number), [1, 2]);
      assert.deepEqual(letter.strokes.map(s => s.markTiming), [null, timing]);
      assert.deepEqual(letter.strokes.map(s => s.model.stroke), [0, index + 1]);
      for (const { start, arrowTo, model } of letter.strokes) {
        const first = starts[model.stroke] + 6 * model.start;
        const end = starts[model.stroke] + 6 * model.end;
        assert.deepEqual(start, [...points.slice(first, first + 2)]);
        assert.deepEqual(arrowTo, [...points.slice(first + 6, first + 8)]);
        for (let i = first; i < end; i += 6) assert.equal(points[i + 5], index);
      }
    }

    // Feed the model's own ink back as a synthetic final recognition result.
    const spans = characters.map(({ index, strokes }) => ({
      kind: "character", chars: { start: index, end: index + 1 }, ink: strokes.map(s => s.model),
    }));
    const result = {
      version: 1, partial: false, language: "fr", model: { id: "fixture", version: "1" },
      candidates: [{ text, score: 1, spans }],
    };
    const paired = await player.replay({ hand, result, candidate: 0, inkml });
    assert.deepEqual(paired.characters.map(c => c.sourceSpans), [[0], [1], [2]]);
    assert.deepEqual(paired.report.characters.map(c => c.source), spans.map(s => s.ink));
    assert(paired.report.characters.every(c => c.status === "compared"));
    assert.deepEqual(await player.replay({ text, hand }), example);
  }

  // Gesture settings (M5.3f). Trace starts by letter for "il".
  const starts = ({ points }) => {
    const out = [];
    for (let i = 0; i < points.length; i += 6) if (!points[i + 4]) out.push(points[i + 5]);
    return out;
  };
  assert.deepEqual(starts(await player.replay({ text: "il", hand: "ecole" })), [0, 0]);
  assert.deepEqual(starts(await player.replay({ text: "il", hand: "ecole", marks: { dots: "letter" } })), [0, 0, 1]);
  const bar = async writer => {
    const { characters } = await player.replay({ text: "t", hand: "ecole", writer });
    const { start, arrowTo } = characters[0].strokes[1];
    return Math.sign(arrowTo[0] - start[0]);
  };
  assert.equal(await bar({}), 1);
  assert.equal(await bar({ handedness: "left" }), 1);
  assert.equal(await bar({ handedness: "left", crossbar: "right-to-left" }), -1);
  const left = await player.replay({ text: "t", hand: "ecole", writer: { handedness: "left" } });
  assert.equal(left.gripAngle, 135);
  assert.equal(left.settings.writer.crossbar, "auto");
  console.log("School replay and gesture settings passed.");
})().catch(error => { console.error(error); process.exitCode = 1; });
