// The Formula demo's editing gestures (recognition/demo/formula-gestures.mjs,
// ADR 0036 of InkCommons Recognition) in Node: the thresholds, the
// scratch-out test along the dominant axis, the symbols it deletes (box
// covered or ink crossed twice) and the ink that remains; the caret and
// bar tests, the gap they open, the symbols that make room and the ink
// while new strokes go in; the symbol a stroke written over the reading
// replaces, and the order of the three gestures. Synthetic geometry only.
// The browser checks are formula-edit-mode.cjs, formula-edit-insert.cjs
// and formula-edit-replace.cjs.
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
  assert.deepEqual({ ...E.insert }, {
    APEX_TURN: 100, MIN_ARM: 0.25, ARM_STRAIGHTNESS: 0.9, STRAIGHTNESS: 0.9, MAX_TILT: 20, MIN_HEIGHT: 0.6, PAUSE: 1500, BAND: 0.25,
  });
  assert.deepEqual({ ...E.replace }, { OVERLAP: 0.6, FOLLOW: 1500, SETTLE: 1500 });
  assert(Object.isFrozen(E) && Object.isFrozen(E.scratch) && Object.isFrozen(E.insert) && Object.isFrozen(E.replace));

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
  // Phase 2. Caret, h = 60: arms over 15 px, apex turning over 100°, apex above both ends.
  const caret = zigzag([[75, 125], [90, 95], [105, 125]]);
  assert.deepEqual(g.caretApex(caret, h), { x: 90, y: 95 });
  assert.deepEqual(g.gestureShape(caret, h), { gesture: "caret", x: 90 });
  assert.equal(g.caretApex(zigzag([[40, 110], [90, 95], [140, 110]]), h), null, "a wide angle turns by 33° only");
  assert.equal(g.caretApex(zigzag([[85, 110], [90, 100], [95, 110]]), h), null, "arms of 11 px are too short");
  assert(g.caretApex(zigzag([[85, 110], [90, 100], [95, 110]]), 40), "but long enough for h = 40 (10 px)");
  assert.equal(g.caretApex(zigzag([[75, 95], [90, 125], [105, 95]]), h), null, "a v: the apex is below");
  assert.equal(g.caretApex(zigzag([[75, 125], [90, 95], [105, 125], [95, 118]]), h), null, "a hooked arm: more than one turn");
  assert.equal(g.caretApex(caret.map(({ x, y }) => ({ x: y, y: x })), h), null, "a < is no caret");
  // Bar: straight, within 20° of vertical, taller than 36 px.
  assert.equal(g.barX(line(90, 55, 92, 125), h), 91);
  assert.deepEqual(g.gestureShape(line(90, 55, 92, 125), h), { gesture: "bar", x: 91 });
  assert.equal(g.barX(line(90, 80, 90, 110), h), null, "30 px is too short");
  assert.equal(g.barX(line(90, 80, 90, 110), 40), 90, "but tall enough for h = 40 (24 px)");
  assert.equal(g.barX(line(70, 60, 110, 110), h), null, "39° from vertical");
  assert.equal(g.barX(line(80, 60, 100, 115), h), 90, "20° from vertical");
  assert.equal(g.barX(zigzag([[90, 55], [110, 90], [90, 125]]), h), null, "a bent stroke is not straight");
  assert.equal(g.gestureShape(line(0, 90, 120, 90), h), null, "a dash is neither");
  assert.equal(g.straightness([{ x: 1, y: 1 }]), 0);

  // The gaps of « 1 + 2 » (boxes 60, 120–160, 200–240), in reading order.
  assert.deepEqual(g.insertionGap(90, symbols, ink), { before: 0, after: 1 });
  assert.deepEqual(g.insertionGap(180, symbols, ink), { before: 1, after: 2 });
  assert.deepEqual(g.insertionGap(30, symbols, ink), { before: null, after: 0 });
  assert.deepEqual(g.insertionGap(300, symbols, ink), { before: 2, after: null });
  assert.equal(g.insertionGap(140, symbols, ink), null, "inside the +");
  assert.equal(g.insertionGap(60, symbols, ink), null, "on the 1");
  assert.equal(g.insertionGap(90, [], ink), null);

  // An insertion between the 1 and the +: both move, the band spans them.
  const relations = [{ parent: 0, child: 1, relation: "Right" }, { parent: 1, child: 2, relation: "Right" }];
  const open = g.openInsertion(90, { symbols, relations, strokes: ink, h });
  assert.deepEqual([open.before, open.after, open.moved], [0, 1, [1, 2]]);
  assert.deepEqual(open.band, { top: 45, bottom: 135 });
  assert.deepEqual(open.zone, { left: 60, right: 160 });
  assert(g.inZone(open, 140, 35) && g.inZone(open, 195, 35) && !g.inZone(open, 200, 35) && !g.inZone(open, 50, 35));
  // At the end nothing moves, and the zone has no right side.
  const end = g.openInsertion(300, { symbols, relations, strokes: ink, h });
  assert.deepEqual(end.moved, []);
  assert(g.inZone(end, 1e6));
  // The new ink goes in: the + and the 2 move by its width from the point (35 px).
  const written = stroke(zigzag([[85, 70], [110, 60], [118, 80], [95, 100], [85, 120], [125, 120]]));
  const step = g.insertionStrokes(open, [written]);
  assert.equal(step.shift, 35);
  assert.equal(step.strokes.length, 5);
  assert.equal(step.strokes[0], ink[0], "the 1 stays, the same stroke");
  assert.deepEqual(step.strokes.slice(1, 4).map(s => g.box(s.points).left), [155, 175, 235]);
  assert.deepEqual(step.strokes[1].points[0], { x: 155, y: 90 });
  assert.equal(step.strokes[4], written);
  assert.equal(ink[1].points[0].x, 120, "the reading's ink is not changed");
  // Ink left of the point moves nothing.
  assert.equal(g.insertionStrokes(open, [stroke(line(70, 60, 80, 60))]).shift, 0);

  // a x² : a superscript hangs from its base, so it moves with it although
  // its middle is above the band. h = 30.
  const sup = [
    stroke(line(60, 80, 90, 110)), stroke(line(100, 80, 130, 110)), stroke(line(135, 50, 150, 70)),
  ];
  const supSymbols = [0, 1, 2].map(i => ({ label: "ax2"[i], ink: [{ stroke: i, start: 0, end: 11 }] }));
  const supRelations = [{ parent: 0, child: 1, relation: "Right" }, { parent: 1, child: 2, relation: "Sup" }];
  assert.deepEqual(g.openInsertion(95, { symbols: supSymbols, relations: supRelations, strokes: sup, h: 30 }).moved, [1, 2]);
  assert.deepEqual(g.openInsertion(95, { symbols: supSymbols, relations: [], strokes: sup, h: 30 }).moved, [1]);
  // A fraction: inserting in the numerator moves neither the bar nor the denominator.
  const frac = [
    stroke(line(50, 100, 150, 100)), stroke(line(60, 60, 80, 90)), stroke(line(100, 60, 120, 90)),
    stroke(line(60, 110, 80, 140)), stroke(line(100, 110, 120, 140)),
  ];
  const fracSymbols = [0, 1, 2, 3, 4].map(i => ({ label: "-abcd"[i], ink: [{ stroke: i, start: 0, end: 11 }] }));
  const fracRelations = [
    { parent: 0, child: 1, relation: "Above" }, { parent: 1, child: 2, relation: "Right" },
    { parent: 0, child: 3, relation: "Below" }, { parent: 3, child: 4, relation: "Right" },
  ];
  const numerator = g.openInsertion(90, { symbols: fracSymbols, relations: fracRelations, strokes: frac, h: 30 });
  assert.deepEqual([numerator.before, numerator.after, numerator.moved], [1, 2, [2]]);

  // A stroke shared with a symbol that stays is cut where its owner changes.
  const parts = g.moveSymbols(joined, pair, [1], 30);
  assert.equal(parts.length, 2);
  assert.deepEqual(parts[0].points, joined[0].points.slice(0, 10), "the s keeps the joining points 8 and 9");
  assert.deepEqual(parts[1].points, joined[0].points.slice(10).map(p => ({ ...p, x: p.x + 30 })));
  assert.equal(parts[1].pointerType, "mouse");
  assert.deepEqual(g.moveSymbols(joined, pair, [1], 0), joined);
  assert.notEqual(g.moveSymbols(joined, pair, [1], 0), joined, "a copy of the list");

  // resolveEdit: a caret or a bar in a gap opens an insertion, elsewhere it is ink.
  const opened = g.resolveEdit(caret, { ink, symbols, relations });
  assert.deepEqual([opened.gesture, opened.h, opened.insertion.x, opened.insertion.moved], ["caret", 60, 90, [1, 2]]);
  assert.equal(g.resolveEdit(line(180, 55, 180, 125), { ink, symbols, relations }).insertion.after, 2);
  assert.equal(g.resolveEdit(line(140, 55, 140, 125), { ink, symbols, relations }), null, "a bar through the + is ink");
  assert.equal(g.resolveEdit(line(90, 55, 90, 125), { ink: [], symbols: [] }), null, "a first 1 on an empty pad is ink");
  assert.equal(g.resolveEdit(line(90, 55, 90, 125), { ink, symbols: [] }), null, "no symbol, no gap: ink");
  const early = g.resolveEdit(line(90, 55, 90, 125), { ink, symbols: null });
  assert.deepEqual([early.gesture, early.h, early.insertion], ["bar", 40, null], "before the reading: no insertion yet");
  assert.equal(g.resolveEdit(line(90, 55, 90, 125), { ink, symbols: null, fallback: 60 }).h, 60, "or the open insertion's h");

  // Phase 3. Overlap, as a share of the smaller box (by area).
  const square = (left, top, side) => ({ left, top, right: left + side, bottom: top + side });
  assert.equal(g.overlap(square(0, 0, 10), square(5, 0, 100)), 0.5, "the small box, half covered");
  assert.equal(g.overlap(square(5, 0, 100), square(0, 0, 10)), 0.5, "either order");
  assert.equal(g.overlap(square(0, 0, 100), square(40, 0, 100)), 0.6, "equal boxes: the shared part");
  assert.equal(g.overlap({ left: 0, top: 5, right: 10, bottom: 5 }, square(0, 0, 10)), 1, "a bar inside a box");
  assert.equal(g.overlap({ left: 0, top: 5, right: 10, bottom: 5 }, { left: 5, top: 0, right: 5, bottom: 10 }), 0, "two bars crossing share no area (the | of a + over a -)");
  assert.deepEqual(g.union(square(0, 0, 10), square(5, -5, 10)), { left: 0, top: -5, right: 15, bottom: 10 });

  // The symbol under a stroke, in « 1 + 2 » (the 2 at 200–240 × 60–120).
  assert.equal(g.replaceTarget(line(205, 90, 235, 90), symbols, ink), 2, "a dash over the 2");
  assert.equal(g.replaceTarget(line(220, 65, 220, 115), symbols, ink), 2, "a bar over the 2");
  assert.equal(g.replaceTarget(line(140, 55, 140, 125), symbols, ink), null, "a bar through the +: 40 of its 70 px, 57 %");
  assert.equal(g.replaceTarget(line(140, 64, 140, 116), symbols, ink), 1, "a shorter bar: 40 of 52 px, 77 %");
  assert.equal(g.replaceTarget(line(300, 60, 330, 120), symbols, ink), null, "over nothing");
  assert.equal(g.replaceTarget(line(222, 60, 262, 120), symbols, ink), null, "half over the 2: 18 of 40 px");
  // The threshold: 60 % of the smaller box replaces, 59 % does not.
  const block = [stroke([{ x: 0, y: 0 }, { x: 100, y: 100 }])];
  const blockSymbol = [{ label: "a", ink: [{ stroke: 0, start: 0, end: 2 }] }];
  assert.equal(g.replaceTarget(line(40, 0, 140, 100), blockSymbol, block), 0);
  assert.equal(g.replaceTarget(line(41, 0, 141, 100), blockSymbol, block), null);
  // Several symbols: the one overlapped most, then the one nearest in size.
  // A radical (0–200 × 0–100) around an x (50–90 × 30–70): a stroke over the x replaces the x.
  const radical = [stroke([{ x: 0, y: 60 }, { x: 20, y: 100 }, { x: 40, y: 0 }, { x: 200, y: 0 }]), stroke(line(50, 30, 90, 70))];
  const radicalSymbols = [{ label: "\\sqrt", ink: [{ stroke: 0, start: 0, end: 4 }] }, { label: "x", ink: [{ stroke: 1, start: 0, end: 11 }] }];
  assert.equal(g.replaceTarget(line(55, 35, 85, 65), radicalSymbols, radical), 1);
  // Over the 1 and the + of « 1 + 2 »: 100 % of the 1 against 80 % of the +.
  assert.equal(g.replaceTarget(line(55, 62, 150, 118), symbols, ink), 0);

  // A stroke begun less than SETTLE after the symbol's ink ended continues it.
  const timed = (points, t0) => points.map((p, i) => ({ ...p, t: t0 + i }));
  const fresh = [stroke(timed(line(50, 30, 90, 70), 1000))];
  const freshSymbols = [{ label: "x", ink: [{ stroke: 0, start: 0, end: 11 }] }];
  const second = t0 => timed(line(90, 30, 50, 70), t0);
  assert.equal(g.replaceTarget(second(1500), freshSymbols, fresh), null, "0.5 s later: the second stroke of an x");
  assert.equal(g.replaceTarget(second(1010 + 1499), freshSymbols, fresh), null, "just under SETTLE");
  assert.equal(g.replaceTarget(second(1010 + 1500), freshSymbols, fresh), 0, "SETTLE later: a replacement");
  assert.equal(g.replaceTarget(second(10), freshSymbols, fresh), 0, "ink timed on another clock");
  assert.equal(g.replaceTarget(line(90, 30, 50, 70), freshSymbols, fresh), 0, "a stroke without times");
  // The box of an open replacement.
  assert(g.overReplaced(line(220, 65, 220, 115), square(200, 60, 60)));
  assert(!g.overReplaced(line(250, 65, 300, 115), square(200, 60, 60)));

  // resolveEdit, in the ADR's order: scratch-out, caret or bar in a gap, writing over a symbol.
  const replaced = g.resolveEdit(line(205, 90, 235, 90), { ink, symbols, relations });
  assert.deepEqual([replaced.gesture, replaced.h, replaced.target], ["replace", 60, 2]);
  assert.deepEqual(replaced.box, { left: 200, top: 60, right: 240, bottom: 120 });
  assert.deepEqual(replaced.strokes, [ink[0], ink[1], ink[2]], "the 2's ink goes, the stroke is added by the page");
  assert.equal(g.resolveEdit(line(220, 55, 220, 125), { ink, symbols, relations }).gesture, "replace", "a bar in no gap, over the 2");
  assert.equal(g.resolveEdit(line(180, 55, 180, 125), { ink, symbols, relations }).gesture, "bar", "a bar in a gap opens an insertion");
  assert.equal(g.resolveEdit(caret, { ink, symbols, relations }).gesture, "caret");
  assert.equal(g.replaceTarget(across(4, 30, 205, 80, 4), symbols, ink), 2, "a scratch-out over the 2 is also over its box…");
  assert.deepEqual(g.resolveEdit(across(4, 30, 205, 80, 4), { ink, symbols, relations }).deleted, [2], "…but it deletes it");
  assert.equal(g.resolveEdit(line(205, 90, 235, 90), { ink, symbols: null }), null, "before the reading: ink");
  assert.equal(g.resolveEdit(line(205, 90, 235, 90), { ink, symbols: [] }), null);
  assert.equal(g.resolveEdit(line(205, 90, 235, 90), { ink: [], symbols: [] }), null);
  // A symbol in joined ink: its part of the stroke goes, the rest stays.
  const overX = g.resolveEdit(line(110, -10, 180, 10), { ink: joined, symbols: pair });
  assert.deepEqual([overX.gesture, overX.target], ["replace", 1]);
  assert.deepEqual(overX.strokes[0].points, joined[0].points.slice(0, 10));
  console.log("Formula gestures: thresholds, scratch-out on the dominant axis, deleted symbols and remaining ink; caret and bar, gaps, the band and the ink that makes room; the symbol a stroke replaces and the order of the gestures.");
})().catch(error => { console.error(error); process.exitCode = 1; });
