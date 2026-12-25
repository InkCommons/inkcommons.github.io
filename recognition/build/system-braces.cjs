// Braced systems with the pinned preview model (CI's model-checks job), in
// Node, without a browser. Synthetic ink only: the InkCommons Cursive
// formula layout writes each row (a round x in two arcs, a looped y), and
// a brace spans both rows. Formula preview must read the same two
// equations whether the brace is drawn first, between the rows or last.
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");

const ROWS = ["2x - y = 1", "x + y = 2"];
const EXPECTED = ["2 x - y = 1", "x + y = 2"];
const UNIT = 40;

// Hand-authored brace outlines in a unit box (x right, y down), top to
// bottom. The S-shaped one curls left past its upper shoulder, then its
// lower arm swings far right before the end; the plain one has a sharp
// cusp between two short stems.
const S_SHAPED = [[0.8,0],[0.45,0.03],[0.2,0.08],[0.15,0.14],[0.25,0.2],[0.45,0.27],
  [0.5,0.33],[0.4,0.39],[0.2,0.44],[0.02,0.48],[0,0.49],[0.15,0.5],[0.5,0.53],
  [0.85,0.58],[0.95,0.64],[0.9,0.72],[0.88,0.82],[0.92,0.92],[1,1]];
const PLAIN = [[1,0],[0.6,0.04],[0.45,0.12],[0.45,0.36],[0.3,0.45],[0,0.5],
  [0.3,0.55],[0.45,0.64],[0.45,0.88],[0.6,0.96],[1,1]];

// Densify a polyline and place it at the left of the rows.
function brace(outline, { left, top, width, height, t0 }) {
  const points = [];
  for (let i = 0; i + 1 < outline.length; i++) {
    const [[x0, y0], [x1, y1]] = [outline[i], outline[i + 1]];
    for (let k = 0; k < 4; k++) points.push([x0 + (x1 - x0) * k / 4, y0 + (y1 - y0) * k / 4]);
  }
  points.push(outline.at(-1));
  return points.map(([x, y], i) => ({ x: left + x * width, y: top + y * height, t: t0 + 8 * i, pressure: 0.5 }));
}

(async () => {
  const root = join(__dirname, "..", "..");
  const { writeFormula, HANDS } = await import(join(root, "cursive/formulas/formula-ink.js"));
  const { createMathRecognizer } = await import(join(root, "recognition/demo/math.mjs"));
  const { readSystem } = await import(join(root, "recognition/demo/system-rows.mjs"));
  // The demo's prior weight, from the module that pins the model.
  const { MATH_PRIOR_WEIGHT } = await import(join(root, "recognition/demo/model.js"));
  const engine = (await WebAssembly.instantiate(readFileSync(join(root, "cursive/formulas/engine/formula.wasm")), {})).instance.exports;
  const model = name => new Uint8Array(readFileSync(join(root, "recognition/demo/model/math", name)));
  const reader = await createMathRecognizer(readFileSync(join(root, "recognition/demo/math-279.wasm")), {
    pairs: model("pairs.safetensors"), pairsAlphabet: model("pairs.alphabet.txt"),
    context: model("context.safetensors"), contextAlphabet: model("context.alphabet.txt"),
    prior: model("latex-prior.tsv"), priorWeight: MATH_PRIOR_WEIGHT,
  });
  // Two rows written by the engine, the second one 1.75 units lower.
  const write = (hand, seed) => ROWS.map((latex, row) => {
    const ink = writeFormula(engine, latex, { seed: seed + row, hand });
    assert(!ink.error, latex);
    // The round x has two arcs and the y one looped stroke.
    assert.equal(ink.strokes.filter(s => ink.labels[s.symbol] === "x").length, 2);
    return ink.strokes.map(({ points }) => points.map(p => ({
      ...p, x: 60 + p.x * UNIT, y: 60 + (p.y + 1.75 * row) * UNIT, t: p.t + 4000 * row,
    })));
  });
  let checked = 0;
  for (const hand of ["everyday", "ecole"].map(name => HANDS.indexOf(name))) {
    const [upper, lower] = write(hand, 7);
    const ys = [...upper, ...lower].flat().map(p => p.y);
    const top = Math.min(...ys), bottom = Math.max(...ys);
    // Each row alone reads as its equation.
    for (const [i, row] of [upper, lower].entries()) {
      assert.equal((await reader.recognize(row, { maxCandidates: 5 })).candidates[0]?.latex, EXPECTED[i]);
    }
    for (const [shape, outline] of Object.entries({ S_SHAPED, PLAIN })) {
      // As in a capture, the brace can start below the first row's top
      // and reach past the second row's descender.
      const height = 1.08 * (bottom - top);
      const box = { left: 30, top: top + 0.06 * height, width: 0.1 * height, height, t0: 20000 };
      const mark = brace(outline, box);
      const orders = {
        first: [mark, ...upper, ...lower],
        middle: [...upper, mark, ...lower],
        last: [...upper, ...lower, mark],
      };
      for (const [order, strokes] of Object.entries(orders)) {
        const before = structuredClone(strokes);
        const equations = await readSystem(reader, strokes);
        assert.deepEqual(equations?.map(e => e.latex), EXPECTED, `${HANDS[hand]}, ${shape} brace ${order}`);
        assert.deepEqual(strokes, before);
        checked++;
      }
    }
  }
  console.log(`Braced systems read the same in every pen order (${checked} systems).`);
})().catch(error => {
  console.error(error);
  process.exit(1);
});
