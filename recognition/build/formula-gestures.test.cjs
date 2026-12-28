// The Formula demo's editing gestures (recognition/demo/formula-gestures.mjs,
// ADR 0036 of InkCommons Recognition, phase 1) in Node: the thresholds, the
// scratch-out test along the dominant axis, the symbols it deletes (box
// covered or ink crossed twice) and the ink that remains. Synthetic
// geometry only. The browser check is formula-edit-mode.cjs.
const assert = require("node:assert/strict");

const line = (x0, y0, x1, y1, n = 10) => Array.from({ length: n + 1 }, (_, i) => ({ x: x0 + (x1 - x0) * i / n, y: y0 + (y1 - y0) * i / n }));
// A zigzag through the given turning points, sampled every few px.
const zigzag = corners => corners.slice(1).flatMap(([x, y], i) => line(...corners[i], x, y, 8).slice(i ? 1 : 0));
const stroke = points => ({ pointerType: "mouse", points });

(async () => {
  const g = await import("../demo/formula-gestures.mjs");
  const { EDIT_GESTURES: E } = g;

  // ADR 0036: every threshold, in one frozen place.
  assert.equal(E.FALLBACK_HEIGHT, 40);
  assert.deepEqual({ ...E.scratch }, { REVERSALS: 3, MIN_RUN: 0.15, PATH_RATIO: 2.5, COVER: 0.5, CROSSINGS: 2 });
  assert(Object.isFrozen(E) && Object.isFrozen(E.scratch));

  // Runs: jitter no longer than the minimum does not end a run.
  assert.deepEqual(g.runs([0, 10, 8, 20, 0, 3, 0, 20], 5), [20, 20, 20]);
  assert.deepEqual(g.runs([0, 4, 0, 4], 5), []);

  // Scratch-out, h = 60: runs over 9 px count.
  const h = 60;
  const across = (n, width = 50, x = 0, y = 90, rise = 4) => zigzag(Array.from({ length: n + 1 }, (_, i) => [x + (i % 2) * width, y + i * rise]));
  assert(g.isScratchOut(across(4), h), "four runs: three reversals");
  assert(!g.isScratchOut(across(3), h), "three runs: two reversals are not enough");
  assert(!g.isScratchOut(line(0, 90, 120, 90), h), "a bar is not a scratch-out");
  assert(g.isScratchOut(across(4).map(({ x, y }) => ({ x: y, y: x })), h), "the dominant axis can be vertical");
  // Runs of 8 px: too short for h = 60 (9 px), long enough for h = 40 (6 px).
  const small = across(6, 8, 0, 90, 0.5);
  assert(!g.isScratchOut(small, h));
  assert(g.isScratchOut(small, 40));
  // Three reversals, but the path is only 1.3 times the side, under 2.5.
  assert(!g.isScratchOut(zigzag([[0, 90], [100, 90], [88, 92], [100, 94], [88, 96]]), h));

  // Box coverage. A bar or a dot has a side of zero length.
  assert.equal(g.coverage({ left: 0, top: 0, right: 10, bottom: 10 }, { left: 5, top: 0, right: 20, bottom: 10 }), 0.5);
  assert.equal(g.coverage({ left: 0, top: 5, right: 10, bottom: 5 }, { left: -1, top: 0, right: 20, bottom: 10 }), 1);
  assert.equal(g.coverage({ left: 0, top: 50, right: 10, bottom: 50 }, { left: -1, top: 0, right: 20, bottom: 10 }), 0);

  // « 1 + 2 »: a 1, a two-stroke +, a 2, each stroke one range.
  const ink = [
    stroke(line(60, 60, 60, 120)),
    stroke(line(120, 90, 160, 90)), stroke(line(140, 70, 140, 110)),
    stroke(zigzag([[200, 70], [230, 60], [240, 80], [200, 120], [240, 120]])),
  ];
  const whole = i => ({ stroke: i, start: 0, end: ink[i].points.length });
  const symbols = [
    { label: "1", ink: [whole(0)] }, { label: "+", ink: [whole(1), whole(2)] }, { label: "2", ink: [whole(3)] },
  ];
  assert.equal(g.medianHeight(symbols, ink), 60);
  assert.equal(g.medianHeight([], ink), null);
  assert.equal(g.medianHeight([{ label: "-", ink: [whole(1)] }], ink), null, "a lone bar gives no h");

  // Over the +: its box is covered (100 % × 28/40).
  const overPlus = across(4, 50, 115, 76, 7);
  assert.deepEqual(g.scratchTargets(overPlus, symbols, ink), [1]);
  // Over the 1 and the + together.
  assert.deepEqual(g.scratchTargets(across(4, 120, 50, 76, 7), symbols, ink), [0, 1]);
  // Over nothing.
  assert.deepEqual(g.scratchTargets(across(4, 50, 300, 80), symbols, ink), []);
  // A tall 1 (y 0 to 200): a small scratch covers 7 % of its box but
  // crosses its stroke four times, so it is deleted; one crossing is not enough.
  const tall = [stroke(line(60, 0, 60, 200))];
  const one = [{ label: "1", ink: [{ stroke: 0, start: 0, end: 11 }] }];
  const crossing = across(4, 30, 45, 95, 1);
  assert(g.coverage(g.symbolBox(one[0], tall), g.box(crossing)) < 0.5);
  assert.deepEqual(g.scratchTargets(crossing, one, tall), [0]);
  assert.deepEqual(g.scratchTargets(zigzag([[50, 100], [110, 100], [70, 102], [110, 104], [70, 106]]), one, tall), []);

  // The ink that remains: untouched strokes are the same objects.
  const left = g.withoutSymbols(ink, symbols, [1]);
  assert.equal(left.length, 2);
  assert.equal(left[0], ink[0]);
  assert.equal(left[1], ink[3]);
  // A stroke shared by two symbols (joined ink) is cut at their ranges.
  const joined = [stroke(line(0, 0, 190, 0, 19))];
  const pair = [{ label: "s", ink: [{ stroke: 0, start: 0, end: 8 }] }, { label: "x", ink: [{ stroke: 0, start: 10, end: 20 }] }];
  const cut = g.withoutSymbols(joined, pair, [0]);
  assert.equal(cut.length, 1);
  assert.equal(cut[0].pointerType, "mouse");
  // The unassigned points 8 and 9 join the kept x.
  assert.deepEqual(cut[0].points, joined[0].points.slice(8));
  assert.deepEqual(g.withoutSymbols(joined, pair, [1])[0].points, joined[0].points.slice(0, 10));
  // A tail no kept symbol explains goes with the deleted symbol.
  assert.deepEqual(g.withoutSymbols(joined, [pair[0]], [0]), []);

  // resolveEdit: no gesture, a deletion, nothing under it.
  assert.equal(g.resolveEdit(line(0, 0, 100, 0), { ink, symbols }), null);
  const edit = g.resolveEdit(overPlus, { ink, symbols });
  assert.deepEqual([edit.gesture, edit.h, edit.deleted], ["scratch", 60, [1]]);
  assert.deepEqual(edit.strokes, [ink[0], ink[3]]);
  const none = g.resolveEdit(across(4, 50, 300, 80), { ink, symbols });
  assert.deepEqual(none.deleted, []);
  assert.equal(none.strokes, ink);
  // Without a reading, h is 40 CSS px: 20 ink units at a scale of 2.
  assert.equal(g.resolveEdit(across(4), { ink, symbols: null, scale: 2 }).h, 20);
  assert.deepEqual(g.resolveEdit(across(4), { ink, symbols: null }).deleted, []);
  console.log("Formula gestures: thresholds, scratch-out on the dominant axis, deleted symbols and remaining ink.");
})().catch(error => { console.error(error); process.exitCode = 1; });
