// Braced systems with the pinned preview model (CI's model-checks job), in
// Node, without a browser. Synthetic ink only: the InkCommons Cursive
// formula layout writes each row, and a hand-authored mark spans the rows.
// Reader 279 groups the rows in its WebAssembly module (ADR 0052 of
// InkCommons Recognition, `recognize(strokes, { systems: true })`), the
// reference behaviour that replaced system-rows.mjs. The Rust tests of
// crates/recognizer/src/page/system.rs cover the geometry in detail. Here:
// the same equations whether the brace is drawn first, between the rows or
// last, in every hand, and no system for a parenthesis or an angle bracket.
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");

const SYSTEMS = [
  { rows: ["2x - y = 1", "x + y = 2"], expected: ["2 x - y = 1", "x + y = 2"] },
  { rows: ["x + y + z = 6", "x - y = 0", "2x + z = 5"], expected: ["x + y + z = 6", "x - y = 0", "2 x + z = 5"] },
];
const UNIT = 40;

// Hand-authored outlines in a unit box (x right, y down), top to bottom.
// The S-shaped brace curls left past its upper shoulder, then its lower arm
// swings far right before the end; the plain one has a sharp cusp between
// two short stems.
const MARKS = {
  S_SHAPED: [[0.8,0],[0.45,0.03],[0.2,0.08],[0.15,0.14],[0.25,0.2],[0.45,0.27],
    [0.5,0.33],[0.4,0.39],[0.2,0.44],[0.02,0.48],[0,0.49],[0.15,0.5],[0.5,0.53],
    [0.85,0.58],[0.95,0.64],[0.9,0.72],[0.88,0.82],[0.92,0.92],[1,1]],
  PLAIN: [[1,0],[0.6,0.04],[0.45,0.12],[0.45,0.36],[0.3,0.45],[0,0.5],
    [0.3,0.55],[0.45,0.64],[0.45,0.88],[0.6,0.96],[1,1]],
  PARENTHESIS: Array.from({ length: 13 }, (_, i) => [1 - Math.sin(Math.PI * i / 12), i / 12]),
  ANGLE: [[1,0],[0,0.5],[1,1]],
};
const BRACES = ["S_SHAPED", "PLAIN"];

// Densify a polyline and place it at the left of the rows.
function mark(outline, { left, top, width, height, t0 }) {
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
  // The demo's prior weight, from the module that pins the model.
  const { MATH_PRIOR_WEIGHT } = await import(join(root, "recognition/demo/model.js"));
  const engine = (await WebAssembly.instantiate(readFileSync(join(root, "cursive/formulas/engine/formula.wasm")), {})).instance.exports;
  const model = name => new Uint8Array(readFileSync(join(root, "recognition/demo/model/math", name)));
  const reader = await createMathRecognizer(readFileSync(join(root, "recognition/demo/math-279.wasm")), {
    pairs: model("pairs.safetensors"), pairsAlphabet: model("pairs.alphabet.txt"),
    context: model("context.safetensors"), contextAlphabet: model("context.alphabet.txt"),
    prior: model("latex-prior.tsv"), priorWeight: MATH_PRIOR_WEIGHT,
  });
  // The rows written by the engine, each 1.75 units below the previous one.
  const write = (rows, hand, seed) => rows.map((latex, row) => {
    const ink = writeFormula(engine, latex, { seed: seed + row, hand });
    assert(!ink.error, latex);
    return ink.strokes.map(({ points }) => points.map(p => ({
      ...p, x: 60 + p.x * UNIT, y: 60 + (p.y + 1.75 * row) * UNIT, t: p.t + 4000 * row,
    })));
  });
  let checked = 0;
  for (const [h, name] of HANDS.entries()) {
    for (const { rows, expected } of SYSTEMS) {
      const written = write(rows, h, 7);
      const ys = written.flat(2).map(p => p.y);
      const top = Math.min(...ys), bottom = Math.max(...ys);
      // As in a capture, the mark can start below the first row's top
      // and reach past the last row's descender.
      const height = 1.08 * (bottom - top);
      const box = { left: 30, top: top + 0.06 * height, width: 0.1 * height, height, t0: 20000 };
      for (const [shape, outline] of Object.entries(MARKS)) {
        const stroke = mark(outline, box);
        const orders = {
          first: [stroke, ...written.flat()],
          middle: [...written[0], stroke, ...written.slice(1).flat()],
          last: [...written.flat(), stroke],
        };
        for (const [order, strokes] of Object.entries(orders)) {
          const what = `${name}, ${rows.length} rows, ${shape} ${order}`;
          const before = structuredClone(strokes);
          const result = await reader.recognize(strokes, { maxCandidates: 5, systems: true });
          assert.deepEqual(strokes, before, what);
          if (!BRACES.includes(shape)) {
            assert.equal(result.kind, "math", what);
            continue;
          }
          assert.equal(result.kind, "math-system", what);
          assert.equal(result.brace, strokes.indexOf(stroke), what);
          assert.deepEqual(result.rows.map(r => r.result.candidates[0].latex), expected, what);
          assert.equal(result.latex, `\\begin{cases} ${expected.join(" \\\\ ")} \\end{cases}`, what);
          checked++;
        }
      }
    }
  }
  console.log(`Braced systems read the same in every pen order and hand (${checked} systems).`);
})().catch(error => {
  console.error(error);
  process.exit(1);
});
