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
  // One curl may be much narrower, with its shoulder close to the middle.
  const uneven = [[20,0],[6,10],[0,20],[8,32],[15,39],[20,46],[10,54],
    [16,65],[16,74],[13,90],[20,100]].map(([x,y]) => ({x,y}));
  for (const path of [uneven, uneven.map(({x,y}) => ({x,y:100-y}))]) {
    for (const curve of [path, path.slice().reverse()]) {
      assert.deepEqual(await readSystem(pairReader(), [...lines, curve]), [other, lower]);
    }
  }
  // A full upper hook and a lower shoulder that bends inward and
  // finishes vertically, without turning back out at the pen lift.
  const upright = [...curly.slice(0, 8), {x:4,y:88}, {x:4,y:100}];
  for (const curve of [upright, upright.slice().reverse()]) {
    assert.deepEqual(await readSystem(pairReader(), [...lines, curve]), [other, lower]);
  }
  // An endpoint can fall just short of the center of the outer equation.
  const short = uneven.map(({x,y}) => ({x,y:22 + 0.78 * y}));
  assert.deepEqual(await readSystem(pairReader(), [...lines, short]), [other, lower]);
  for (const invalid of [{ ...lower, unassigned: [3] }, { ...lower, latex: "y =" }]) {
    assert.equal(await readSystem(pairReader(invalid), [...lines, curly]), null);
  }
  // A page split can leave a minus sign unresolved and a separate text
  // fragment on the left. Descenders can slightly overlap the next line.
  const interrupted = { recognizePage: async () => ({ math: [], layout: { unresolved: [1,8] } }),
    recognize: async paths => ({ candidates: [paths[0][0].y === 10 ? other : lower] }) };
  assert.deepEqual(await readSystem(interrupted, [...lines, upright]), [other, lower]);
  const overlapping = structuredClone(lines);
  overlapping[3][1].y = 66;
  // The page reader may absorb the brace as a symbol in a third
  // fragment, leaving only a detached operator unresolved.
  const absorbed = { ...interrupted, recognizePage: async () => ({
    layout: { unresolved: [1] },
    math: [[2,3], [4,5,8], [6,7]].map(strokes => ({ strokes, result: { candidates: [other] } }))
  }) };
  assert.deepEqual(await readSystem(absorbed, [...lines, uneven]), [other, lower]);
  const missingBrace = { ...interrupted, recognizePage: async () => ({
    layout: { unresolved: [1] }, math: []
  }) };
  assert.equal(await readSystem(missingBrace, [...lines, uneven]), null);
  const before = structuredClone(overlapping);
  assert.deepEqual(await readSystem(interrupted, [...overlapping, uneven]), [other, lower]);
  assert.deepEqual(overlapping, before);
  const crossing = structuredClone(lines);
  crossing[3][1].y = 90;
  assert.equal(await readSystem(interrupted, [...crossing, uneven]), null);
  assert.equal(await readSystem(absorbed, [...crossing, uneven]), null);
  const partial = { ...interrupted, recognize: async () => ({ partial: true, candidates: [other] }) };
  assert.equal(await readSystem(partial, [...overlapping, uneven]), null);
  // Two equalities can land in the same page region as a leaning brace.
  // A descender and a high digit overlap in y, but occupy different columns.
  const slant = (path, slope) => path.map(({x,y}) => ({x:x+slope*y, y}));
  const stem = [[12,0],[0,20],[14,45],[3,52],[17,70],[12,91],[12,100]]
    .map(([x,y]) => ({x,y}));
  const crowded = structuredClone(lines);
  crowded[0][1].y = 63;
  crowded[7][0].y = 41;
  const merged = (bars = [1,5], ids = [0,1,2,3,4,5,6,7,8], partial = false) => ({
    recognizePage: async () => ({ layout: { unresolved: [] }, math: [{
      strokes: ids,
      result: { partial, candidates: [{ symbols: bars.map(id => ({ label: "=", ink: [span(id)] })) }] }
    }] }),
    recognize: async paths => {
      const top = paths[0] === crowded[0];
      assert.deepEqual(paths, top ? crowded.slice(0,4) : crowded.slice(4));
      return { candidates: [top ? other : lower] };
    }
  });
  const leaning = slant(stem, 0.12);
  for (const curve of [leaning, leaning.slice().reverse(), slant(stem, -0.12)]) {
    assert.deepEqual(await readSystem(merged(), [...crowded, curve]), [other, lower]);
  }
  for (const bars of [[1], [1,2], [1,5,6], [1,8]]) {
    assert.equal(await readSystem(merged(bars), [...crowded, leaning]), null);
  }
  const reordered = [8,0,4,1,5,2,6,3,7];
  assert.deepEqual(await readSystem(merged([3,4], reordered), [...crowded, leaning]), [other, lower]);
  assert.equal(await readSystem(merged([3,4], reordered, true), [...crowded, leaning]), null);
  assert.equal(await readSystem(merged([3,4], reordered.slice(0,-1)), [...crowded, leaning]), null);
  assert.equal(await readSystem(merged([3,4], [...reordered.slice(0,-1),0]), [...crowded, leaning]), null);
  const colliding = structuredClone(crowded);
  colliding[7].forEach(p => { p.x = colliding[0][0].x; });
  assert.equal(await readSystem(merged(), [...colliding, leaning]), null);
  const round = stem.map(({y}) => ({ x:12 * (1 - Math.sin(Math.PI * y / 100)), y }));
  assert.equal(await readSystem(merged(), [...crowded, slant(round, 0.12)]), null);
  // Synthetic paired arcs, connected by a diagonal with no pen lift.
  const joined = [[0,5],[5,1],[9,4],[10,10],[6,16],[0,20],[4,16],[13,7],
    [18,0],[14,6],[13,12],[17,16],[20,15]].map(([x,y]) => ({x:x+30,y:y+65}));
  const candidate = (labels, paths, split = false) => {
    const symbols = labels.map((label, i) => ({
      label, score: 0.9,
      ink: (split && !i ? [0,1] : [i + Number(split)]).map(stroke => ({
        stroke, start: 0, end: paths[stroke].length
      }))
    }));
    return { symbols, latex: labels.join(" "), unassigned: [], mathml: labels.join("") };
  };
  // The page can leave one arc of a two-stroke letter outside both
  // math regions. Only a new reading that groups the arcs can reclaim it.
  const arcs = [[{x:26,y:10}, {x:34,y:20}, {x:26,y:32}],
    [{x:40,y:10}, {x:32,y:20}, {x:40,y:32}]];
  const detached = [...arcs, ...lines.slice(1), curly];
  const restored = candidate(["x","y","=","5"], detached, true);
  let rereads = 0;
  const detachedReader = (answer = restored, skip = 0) => ({
    recognizePage: async () => ({ layout: { unresolved: [9] },
      math: [[1 - skip,2,3,4], [5,6,7,8]].map((strokes, i) => ({
        strokes, result: { candidates: [i ? lower : other] }
      }))
    }),
    recognize: async paths => {
      rereads++;
      assert.deepEqual(paths, detached.slice(0,5));
      return { candidates: [answer] };
    }
  });
  for (const skip of [0,1]) {
    assert.deepEqual(await readSystem(detachedReader(restored, skip), detached), [restored, lower]);
  }
  assert.equal(rereads, 2);
  assert.equal(await readSystem(detachedReader(candidate(["a","b","y","=","5"], detached)), detached), null);
  assert.equal(await readSystem(detachedReader({ ...restored, unassigned: [0] }), detached), null);
  const distant = [arcs[0].map(p => ({ ...p, x:p.x + 100 })), ...detached.slice(1)];
  assert.equal(await readSystem(detachedReader(), distant), null);
  const across = [[...arcs[0], {x:34,y:80}], ...detached.slice(1)];
  assert.equal(await readSystem(detachedReader(), across), null);
  assert.equal(rereads, 4);
  // A lower-row omission also uses row-local indices, with the brace first.
  const second = arcs.map(path => path.map(p => ({x:p.x, y:p.y + 55})));
  const below = [...second, ...lines.slice(5)];
  const bottomReader = {
    recognizePage: async () => ({ layout: { unresolved: [0] }, math: [
      {strokes:[1,2,3,4], result:{candidates:[other]}},
      {strokes:[6,7,8,9], result:{candidates:[lower]}}
    ] }),
    recognize: async paths => {
      assert.deepEqual(paths, below);
      return {candidates:[restored]};
    }
  };
  assert.deepEqual(await readSystem(bottomReader, [curly, ...lines.slice(0,4), ...below]), [other, restored]);
  const duplicate = [...detached, arcs[0]];
  assert.equal(await readSystem(detachedReader(), duplicate), null);

  const joinedInk = [...lines.slice(0,4), joined, ...lines.slice(5), uneven];
  const retryReader = (isolated, incomplete = false) => ({ ...interrupted, recognize: async paths => {
    if (paths.length === 1) return { candidates: [candidate([isolated], paths)] };
    if (paths[0][0].y === 10) return { candidates: [candidate(["x","y","=","5"], paths)] };
    if (paths.length === 4) {
      const weak = candidate(["v","1","=","3"], paths);
      weak.symbols[0].score = weak.symbols[1].score = 0.5;
      return { candidates: [weak] };
    }
    const first = candidate(["x","1","=","3"], paths, true);
    const next = candidate(["x","y","=","3"], paths, true);
    if (incomplete) next.symbols[1].ink[0].end--;
    return { candidates: [first, next] };
  } });
  const unchanged = structuredClone(joinedInk);
  const result = await readSystem(retryReader("y"), joinedInk);
  assert.deepEqual(joinedInk, unchanged);
  assert.equal(result[1].latex, "x y = 3");
  assert.equal(result[1].mathml, "xy=3");
  assert.deepEqual(result[1].symbols[0].ink, [{stroke:0, start:0, end:joined.length}]);
  assert.equal((await readSystem(retryReader("g"), joinedInk))[1].latex, "x 1 = 3");
  assert.equal((await readSystem(retryReader("y", true), joinedInk))[1].latex, "x 1 = 3");
  const noSupport = retryReader("y");
  const recognize = noSupport.recognize;
  noSupport.recognize = async paths => paths[0][0].y === 10
    ? { candidates: [candidate(["a","b","=","5"], paths)] } : recognize(paths);
  assert.equal((await readSystem(noSupport, joinedInk))[1].latex, "v 1 = 3");
  const plainV = [...joinedInk];
  plainV[4] = [{x:30,y:65}, {x:40,y:85}, {x:50,y:65}];
  assert.equal((await readSystem(retryReader("y"), plainV))[1].latex, "v 1 = 3");
  // The curl must span both equations, not sit above or below them.
  const shifted = curly.map(({x, y}) => ({ x, y: y + 80 }));
  assert.equal(await readSystem(pairReader(), [...lines, shifted]), null);
  const ordinary = [
    [...upright.slice(0, 8), {x:10,y:100}], // no inward turn
    [...upright.slice(0, 8), {x:4,y:100}], // diagonal cut short
    [...upright.slice(0, 8), {x:4,y:98}, {x:4,y:100}], // tiny vertical jitter
    [{x:2,y:0}, ...upright.slice(1)], // no upper hook
    upright.map(({x,y}) => ({x: y === 52 ? 11 : x, y})), // no central cusp
    uneven.map(({x,y}) => ({x: y === 90 ? 16 : x, y})), // no lower hook
    uneven.map(({x,y}) => ({x: y === 54 ? 16 : x, y})), // no indentation
    uneven.map(({x,y}) => ({x: y === 90 ? 15.9 : x, y})), // negligible turn
    uneven.map(({x,y}) => ({x,y:y === 65 ? 42 : y})), // backtracking
    curly.map(({y}) => ({x: 16 * (1 - Math.sin(Math.PI * y / 100)), y})),
    curly.map(({y}) => ({x: 16 * y / 100, y})),
    curly.map(({x,y}) => ({x: 16 - x, y})),
    curly.map(({x,y}) => ({x: y === 52 ? 12 : x, y})),
  ];
  for (const mark of ordinary) {
    assert.equal(await readSystem(pairReader(), [...lines, mark]), null);
  }
  // A slightly S-shaped brace: the upper arm curls left past its
  // shoulder, the lower one swings far right. It reaches down past the
  // lower row, so a high digit there sits close to its middle. The page
  // splits a row at a wide operator. The same two rows must be read
  // whether the brace is drawn first, between the rows or last.
  const sOutline = [[0.8,0],[0.45,0.03],[0.2,0.08],[0.15,0.14],[0.25,0.2],[0.45,0.27],
    [0.5,0.33],[0.4,0.39],[0.2,0.44],[0.02,0.48],[0,0.49],[0.15,0.5],[0.5,0.53],
    [0.85,0.58],[0.95,0.64],[0.9,0.72],[0.88,0.82],[0.92,0.92],[1,1]];
  const outlineAt = (outline, top, height) => outline.map(([x,y]) => ({ x: x * height / 10, y: top + y * height }));
  const sBrace = outlineAt(sOutline, 20, 100);
  const fragmented = (rowOf = ids => ids) => ({
    recognizePage: async () => ({ layout: { unresolved: [1] },
      math: [[2,3], [4,5,8], [6,7]].map(strokes => ({ strokes: rowOf(strokes), result: { candidates: [other] } })) }),
    recognize: async paths => ({ candidates: [paths[0][0].y === 10 ? other : lower] })
  });
  const tall = structuredClone(lines);
  tall[7] = [{x:75,y:58}, {x:75,y:87}];
  for (const at of [0, 4, 8]) {
    const ink = [...tall.slice(0, at), sBrace, ...tall.slice(at)];
    const before = structuredClone(ink);
    assert.deepEqual(await readSystem(fragmented(), ink), [other, lower]);
    assert.deepEqual(ink, before);
  }
  // Without the curl, or with the lower arm cut short, it is no brace.
  const flat = sOutline.map(([x,y]) => [y < 0.4 && x < 0.45 ? 0.45 : x, y]);
  const stub = sOutline.map(([x,y]) => [y === 1 ? 0.3 : x, y]);
  const arc = sOutline.map(([,y]) => [1 - Math.sin(Math.PI * y), y]);
  for (const outline of [flat, stub, arc]) {
    assert.equal(await readSystem(fragmented(), [...tall, outlineAt(outline, 20, 100)]), null);
  }
  // Two regions from the page stay its own answer, even when they
  // disagree with the geometry. An incomplete equation is never read.
  const twoRegions = { ...fragmented(), recognizePage: async () => ({ layout: { unresolved: [8] },
    math: [[0,1,2,3,4], [5,6,7]].map(strokes => ({ strokes, result: { candidates: [other] } })) }) };
  assert.deepEqual(await readSystem(twoRegions, [...tall, sBrace]), [other, other]);
  assert.equal(await readSystem({ ...fragmented(), recognize: async () => ({ candidates: [{ ...other, latex: "x +" }] }) },
    [...tall, sBrace]), null);
  // A stroke on the brace's middle, with no empty band around it, or a
  // row far from the middle half, keeps the pair unread.
  const centered = structuredClone(tall);
  centered[7] = [{x:75,y:60}, {x:75,y:80}];
  assert.equal(await readSystem(fragmented(), [...centered, outlineAt(sOutline, 25, 90)]), null);
  assert.equal(await readSystem(fragmented(), [...tall, outlineAt(sOutline, -60, 160)]), null);
  console.log("Braced systems preserve stroke order and require complete equations.");
})();
