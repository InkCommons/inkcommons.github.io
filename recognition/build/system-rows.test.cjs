// Synthetic geometry and recognition results. No model or browser needed.
const assert = require("node:assert/strict");

(async () => {
  const { separateRows, readRows, readSystem } = await import("../demo/system-rows.mjs");
  const frame = { top: 0, bottom: 150, left: 0, right: 12 };
  const path = top => ({ top, bottom: top + 25, left: 24, right: 48 });
  const bounds = [path(110), path(10), path(60), frame, path(10), path(60), path(110),
    path(10), path(60), path(110), path(10), path(60), path(110)];
  assert.deepEqual(separateRows(bounds, 3), [[1,4,7,10], [2,5,8,11], [0,6,9,12]]);
  assert.deepEqual(separateRows(bounds.slice(0, -1), 3), []);
  assert.deepEqual(separateRows([...bounds, path(175)], 3), []);
  assert.equal(separateRows(bounds.filter(b => b.top !== 110), 3), null);
  const stack = n => [{ ...frame, bottom: n * 50 },
    ...Array.from({ length: n * 4 }, (_, i) => path(10 + Math.floor(i / 4) * 50))];
  assert.equal(separateRows(stack(6), 0).length, 6);
  assert.deepEqual(separateRows(stack(7), 0), []);

  const line = [[{y:0},{y:10}], [{y:4},{y:4}], [{y:6},{y:6}], [{y:1},{y:9}]];
  const span = stroke => ({ stroke, start: 0, end: 2 });
  const symbols = [
    { label: "x", ink: [span(0)] },
    { label: "=", ink: [span(1),span(2)] },
    { label: "3", ink: [span(3)] }
  ];
  const best = { latex: "x = ^ { 3 }", symbols, unassigned: [] };
  const other = { ...best, latex: "x = 3" };
  const rows = [[0,1,2,3], [4,5,6,7], [8,9,10,11]];
  const read = (candidates, last = line, partial = false) => readRows({
    recognize: async () => ({ candidates, partial })
  }, [...line, ...line, ...last], rows);
  assert.deepEqual(await read([best, other]), [other, other, other]);
  const nested = { ...best, latex: "x ^ { = 3 }" };
  assert.deepEqual(await read([nested, other]), [other, other, other]);
  assert.equal(await read([nested, other], [[{y:7},{y:15}], ...line.slice(1)]), null);
  assert.equal(await read([best]), null);
  assert.equal(await read([best, other], [...line.slice(0, 3), [{y:0},{y:2}]]), null);
  assert.equal(await read([best, { ...other, symbols: symbols.slice().reverse() }]), null);
  assert.equal(await read([{ ...other, unassigned: [1] }]), null);
  assert.equal(await read([other], line, true), null);
  assert.equal(await read([{ ...other, latex: "x + 3" }]), null);
  assert.equal(await read([]), null);
  const twoDigits = [...symbols, { label: "2", ink: [span(4)] }];
  const power = { ...best, latex: "x = 3 ^ { 2 }", symbols: twoDigits };
  const decimal = { ...best, latex: "x = 3 2", symbols: twoDigits };
  const pair = async (top, bottom) => {
    const paths = [...line, [{y:top}, {y:bottom}]];
    const ids = [0,1,2,3,4];
    const reader = { recognize: async () => ({ candidates: [power, decimal] }) };
    return readRows(reader, paths, [ids]);
  };
  assert.deepEqual(await pair(1, 9), [decimal]);
  assert.deepEqual(await pair(-2, 3), [power]);
  assert.deepEqual(await pair(-3, 7), [power]);
  // Three equal-pitch rows overlap in y, but separate after projection.
  const brace = [[15,0],[7,10],[7,56],[0,75],[7,94],[7,140],[15,150]].map(([x,y]) => ({ x, y }));
  const system = slope => [brace, ...[2,0,1].flatMap(row =>
    [24,48,72,96].map(x => [4,46].map(y => ({ x, y: y + row * 50 + slope * x, t: row }))))];
  for (const slope of [-0.16, 0, 0.16]) {
    const ink = system(slope);
    const original = structuredClone(ink);
    const seen = [];
    const reader = {
      recognizePage: async () => ({ math: [] }),
      recognize: async paths => {
        seen.push(paths.map(path => path[0].y));
        return { candidates: [other] };
      }
    };
    assert.deepEqual(await readSystem(reader, ink), [other, other, other]);
    assert.deepEqual(seen.map(ys => ys.map(Math.round)), [4,54,104].map(y => Array(4).fill(y)));
    assert.deepEqual(ink, original);
    assert.equal(await readSystem(reader, [...ink, [{x:40,y:5},{x:40,y:145}]]), null);
    assert.equal(await readSystem({ ...reader, recognize: async () => ({ candidates: [{ ...other, latex: "x + 1" }] }) }, ink), null);
  }
  // A distant mark could belong to either of the first two equations
  // depending on the slope. Do not send either partition to the reader.
  const ambiguous = [brace, ...[0,50,100].flatMap(dy =>
    [24,32,40,48].map(x => [{x,y:13+dy},{x,y:36+dy}])), [{x:200,y:50},{x:204,y:50}]];
  let calls = 0;
  assert.equal(await readSystem({ recognize: async () => {
    calls++;
    return { candidates: [other] };
  } }, ambiguous), null);
  assert.equal(calls, 0);

  // The original page result wins, but overlapping row references cannot
  // stand in for a missing stroke, even when the total count is right.
  const pairInk = system(0).slice(0, 9);
  const page = ids => ({ recognizePage: async () => ({ layout: { unresolved: [0] },
    math: [[1,2,3,4], ids].map(strokes => ({ strokes, result: { candidates: [other] } })) }) });
  assert.deepEqual(await readSystem(page([5,6,7,8]), pairInk), [other, other]);
  assert.equal(await readSystem(page([4,6,7,8]), pairInk), null);
  // A flowing brace can curl back farther than its central indentation.
  // Keep the page reader responsible for recognizing both complete equations.
  const curly = [[16,0],[4,12],[2,22],[12,34],[15,39],[3,52],
    [9,68],[10,75],[1,90],[0,95],[5,100]].map(([x,y]) => ({ x, y }));
  const lines = [10,65].flatMap(y => [30,45,60,75].map(x => [{x,y}, {x,y:y+22}]));
  const lower = { ...other, latex: "y = 4" };
  const pairReader = (bottom = lower) => ({ recognizePage: async () => ({
    layout: { unresolved: [8] },
    math: [[0,1,2,3], [4,5,6,7]].map((strokes, i) => ({
      strokes, result: { candidates: [i ? bottom : other] }
    }))
  }) });
  for (const curve of [curly, curly.slice().reverse()]) {
    assert.deepEqual(await readSystem(pairReader(), [...lines, curve]), [other, lower]);
  }
  for (const invalid of [{ ...lower, unassigned: [3] }, { ...lower, latex: "y =" }]) {
    assert.equal(await readSystem(pairReader(invalid), [...lines, curly]), null);
  }
  // The curl must span both equations, not sit above or below them.
  const shifted = curly.map(({x, y}) => ({ x, y: y + 80 }));
  assert.equal(await readSystem(pairReader(), [...lines, shifted]), null);
  const ordinary = [
    curly.map(({y}) => ({x: 16 * (1 - Math.sin(Math.PI * y / 100)), y})),
    curly.map(({y}) => ({x: 16 * y / 100, y})),
    curly.map(({x,y}) => ({x: 16 - x, y})),
    curly.map(({x,y}) => ({x: y === 52 ? 12 : x, y})),
  ];
  for (const mark of ordinary) {
    assert.equal(await readSystem(pairReader(), [...lines, mark]), null);
  }
  console.log("Braced systems preserve stroke order and require complete equations.");
})();
