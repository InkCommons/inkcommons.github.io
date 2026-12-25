// The optional Formula reader already established the shape of the left
// brace. For larger systems, look for white space across the entire page.
// Keep original pen order within each row, even when rows were interleaved.
export function separateRows(bounds, brace) {
  const frame = bounds[brace];
  const height = frame.bottom - frame.top;
  const ids = bounds.map((_, i) => i).filter(i => i !== brace);
  ids.sort((a, b) => bounds[a].top - bounds[b].top);
  const rows = [];
  for (const id of ids) {
    const { top, bottom, left } = bounds[id];
    const last = rows.at(-1);
    if (!last || top - last.bottom > height * 0.025) {
      rows.push({ top, bottom, left, ids: [id] });
    } else {
      last.ids.push(id);
      last.bottom = Math.max(last.bottom, bottom);
      last.left = Math.min(last.left, left);
    }
  }
  if (rows.length < 3) return null; // Existing two-equation page reader.
  // Never turn fragments of a larger system into a pair.
  if (rows.length > 6) return [];
  const pitch = height / rows.length;
  for (const [i, row] of rows.entries()) {
    const middle = frame.top + (i + 0.5) * pitch;
    const h = row.bottom - row.top;
    if (row.ids.length < 4 || row.ids.length > 30 ||
        h < 0.25 * pitch || h > 1.1 * pitch ||
        Math.abs((row.top + row.bottom) / 2 - middle) > 0.4 * pitch ||
        row.left - frame.right > pitch) return [];
  }
  return rows.map(row => row.ids.sort((a, b) => a - b));
}

// A superscript can swallow the equality, its right side or a final digit.
// Prefer a baseline reading only when it already exists in the list,
// the same ink owns the same symbols, and the bars align with both sides.
function equationChoice(best, candidates, strokes) {
  const index = best.symbols.findIndex(s => s.label === "=");
  if (index < 1 || !best.latex.includes("^")) return best;
  const digits = best.symbols.slice(index + 1);
  const numberPower = / = \d \^ \{ \d \}$/.test(best.latex);
  const fallback = numberPower ? best : null;
  if (!numberPower && !best.latex.includes("= ^") && !/\^ .* = .*\}$/.test(best.latex)) return best;
  if (!digits.length || digits.length > 2 || !digits.every(s => /^\d$/.test(s.label))) return fallback;
  const limits = symbol => {
    let top = Infinity, bottom = -Infinity;
    for (const { stroke, start, end } of symbol.ink) {
      for (const { y } of strokes[stroke].slice(start, end)) {
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
    }
    return { top, bottom };
  };
  const bars = limits(best.symbols[index]);
  const middle = (bars.top + bars.bottom) / 2;
  const left = limits(best.symbols[0]);
  if (middle < left.top || middle > left.bottom) return fallback;
  const boxes = digits.map(limits);
  if (boxes.some(b => b.top > bars.top || b.bottom < bars.bottom)) return fallback;
  if (boxes.length === 2) {
    // Preserve actual powers. Both digits must share a baseline and size.
    const [a, b] = boxes;
    const tolerance = 0.2 * (a.bottom - a.top);
    if (Math.abs(b.bottom - a.bottom) > tolerance || Math.abs(b.top - a.top) > tolerance) return fallback;
  }
  const linear = best.symbols.map(s => s.label).join(" ");
  if (best.latex.split(" = ")[0].includes("^") && numberPower) return best;
  if (best.latex.replace(/[{}^ ]/g, "") !== linear.replace(/ /g, "")) return fallback;
  return candidates.find(c => c.latex === linear &&
    c.symbols.length === best.symbols.length &&
    c.symbols.every(({ label, ink }, i) => label === best.symbols[i].label &&
      JSON.stringify(ink) === JSON.stringify(best.symbols[i].ink))) ?? fallback;
}

export async function readRows(reader, strokes, rows) {
  const equations = [];
  for (const ids of rows) {
    const line = ids.map(id => strokes[id]);
    const { candidates, partial } = await reader.recognize(line, { maxCandidates: 5 });
    if (partial || !candidates.length) return null;
    const choice = equationChoice(candidates[0], candidates, line);
    if (!choice || choice.unassigned.length || !/^[^=]+ = [^=]+$/.test(choice.latex)) return null;
    equations.push(choice);
  }
  return equations;
}

function strokeBounds(strokes, slope = 0) {
  return strokes.map(path => {
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
    for (const { x, y } of path) {
      left = Math.min(left, x);
      right = Math.max(right, x);
      const projected = y - slope * x;
      top = Math.min(top, projected);
      bottom = Math.max(bottom, projected);
    }
    return { left, right, top, bottom };
  });
}

// Only try a page reading for a tall leading stroke with a central cusp.
// Allow up to six rows of 30 strokes and the brace itself.
function possibleBrace(strokes) {
  if (strokes.length < 9 || strokes.length > 181) return null;
  const bounds = strokeBounds(strokes);
  const index = bounds.findIndex(b => bounds.every(n => n === b || n.left > b.right));
  if (index < 0 || strokes[index].length < 7) return null;
  const { left, right, top, bottom } = bounds[index];
  const w = right - left, h = bottom - top;
  if (h <= 0 || w < h * 0.06 || w > h * 0.28) return null;
  const path = strokes[index];
  if (hasCusp(path, left, top, w, h) || hasSharpTip(path, left, top, w, h)) return { index, bounds };
  if (strokes.length <= 61 && (hasCurledEnds(path, left, top, w, h) ||
      hasLeaningCurls(path, top, h))) {
    return { index, bounds, pairOnly: true };
  }
  return null;
}

// A leaning stem can hide the lower curl. Measure turns relative to
// the chord between the ends, keeping original ink for recognition.
function hasLeaningCurls(path, top, height) {
  const first = path[0], last = path.at(-1);
  if (Math.abs(last.y - first.y) < 0.85 * height) return false;
  const slope = (last.x - first.x) / (last.y - first.y);
  if (Math.abs(slope) < 0.06 || Math.abs(slope) > 0.2) return false;
  const upright = path.map(({ x, y }) => ({ x: x - slope * (y - top), y }));
  const [{ left, right }] = strokeBounds([upright]);
  const width = right - left;
  return width >= 0.06 * height && width <= 0.28 * height &&
    hasCurledEnds(upright, left, top, width, height);
}

function hasCusp(path, left, top, w, h) {
  const first = path[0], last = path[path.length - 1];
  // One end can stop at the shoulder. Keep a full hook at the other end.
  if (Math.max(first.x, last.x) < left + 0.68 * w ||
      Math.min(first.x, last.x) < left + 0.4 * w ||
      Math.abs(first.y - last.y) < 0.85 * h) return false;
  let upper = false, tip = false, lower = false;
  for (const point of path) {
    const x = (point.x - left) / w, y = (point.y - top) / h;
    if ((y < 0.4 || y > 0.6) && x < 0.18) return false;
    if (y >= 0.43 && y <= 0.57 && x <= 0.1) tip = true;
    // Require shoulders close to the cusp. A round parenthesis can also
    // have inset points near its ends, especially with sparse sampling.
    if (x >= 0.25 && x <= 0.78) {
      if (y >= 0.30 && y < 0.43) upper = true;
      if (y >= 0.57 && y <= 0.70) lower = true;
    }
  }
  return upper && tip && lower;
}

// A slightly S-shaped brace: one arm curls left past its own shoulder,
// the other can swing far right before its end. Neither fits the bands
// of hasCusp. Require a sharp tip in the middle, both ends on the right
// and, on one arm, a hook followed by a shoulder. A parenthesis has no
// sharp tip; an angle bracket has no shoulder.
function hasSharpTip(path, left, top, w, h) {
  const down = path[0].y < path.at(-1).y ? path : path.slice().reverse();
  if (down.at(-1).y - down[0].y < 0.85 * h) return false;
  const norm = down.map(({ x, y }) => ({ x: (x - left) / w, y: (y - top) / h }));
  if (norm[0].x < 0.6 || norm.at(-1).x < 0.6) return false;
  let previous = 0, at = -1;
  for (const [i, { x, y }] of norm.entries()) {
    if (y < previous - 0.05) return false;
    previous = Math.max(previous, y);
    if (y >= 0.35 && y <= 0.65 && (at < 0 || x < norm[at].x)) at = i;
  }
  if (at < 0 || norm[at].x > 0.1) return false;
  const tip = norm[at];
  // Outside the middle band, the stroke stays clear of the tip.
  if (norm.some(({ x, y }) => (y < 0.3 || y > 0.7) && x < tip.x + 0.1)) return false;
  // Sharp: both arms are far from the tip within a fifth of the height.
  const near = (from, to) => norm.slice(from, to).some(({ x, y }) =>
    Math.abs(y - tip.y) <= 0.2 && x >= tip.x + 0.45);
  if (!near(0, at) || !near(at + 1)) return false;
  // From an end toward the tip: a deep hook, then a shoulder at least a
  // quarter of the width farther right, before the tip.
  const curl = arm => {
    let hook = Infinity;
    for (const { x } of arm) {
      if (x - hook >= 0.25 && hook <= 0.5) return true;
      hook = Math.min(hook, x);
    }
    return false;
  };
  return curl(norm.slice(0, at)) || curl(norm.slice(at + 1).reverse());
}

// A rounded brace can reach farther left at its hooks than at its cusp.
// In pen order from top to bottom, require two left curls, two right
// shoulders and an indentation between them. A parenthesis has no shoulders.
function hasCurledEnds(path, left, top, w, h) {
  const down = path[0].y < path.at(-1).y ? path : path.slice().reverse();
  if (down.at(-1).y - down[0].y < 0.85 * h) return false;
  // Locate the indentation first. A shoulder can extend into the middle
  // band when one curl is much narrower than the other.
  let previous = 0, tip = Infinity, at = -1;
  for (const [i, point] of down.entries()) {
    const x = (point.x - left) / w, y = (point.y - top) / h;
    if (y < previous - 0.05) return false;
    previous = Math.max(previous, y);
    if (y >= 0.42 && y <= 0.60 && x < tip) {
      at = i;
      tip = x;
    }
  }
  if (at < 0) return false;
  function curl(start, step) {
    let hook = Infinity, shoulder = -Infinity;
    for (let i = start; i !== at; i += step) {
      const x = (down[i].x - left) / w;
      const y = (down[i].y - top) / h;
      if (step > 0 ? y < 0.28 : y > 0.80) hook = Math.min(hook, x);
      else shoulder = Math.max(shoulder, x);
    }
    const end = (down[start].x - left) / w;
    // Measure each turn against its own curl, with a noise floor.
    const span = Math.max(0.5, Math.max(end, shoulder) - Math.min(hook, tip));
    if (shoulder - hook < 0.2 * span || shoulder - tip < 0.3 * span) return null;
    return (end - hook) / span;
  }
  const upper = curl(0, 1), lower = curl(down.length - 1, -1);
  if (upper === null || lower === null) return false;
  // With a full upper hook, the lower curl can end vertically after
  // bending back in. Require a sustained stem to exclude pen-up jitter.
  if (upper >= 0.3 && lower < 0.05) {
    const end = down.at(-1);
    for (let i = down.length - 2; i > at; i--) {
      if (Math.abs(down[i].x - end.x) > 0.06 * w) break;
      if (end.y - down[i].y >= 0.06 * h) return true;
    }
  }
  // One end can stop just after turning, if the other has a full hook.
  return Math.min(upper, lower) >= 0.15 ||
    (Math.min(upper, lower) >= 0.05 && Math.max(upper, lower) >= 0.3);
}

// Accept a slope only if all plausible projections agree on exactly
// which strokes form each row. Prefer the most compact such projection.
function projectedRows(strokes, frame) {
  let best = null;
  for (const slope of [-0.16, -0.12, -0.08, -0.04, 0, 0.04, 0.08, 0.12, 0.16]) {
    const boxes = slope === 0 ? frame.bounds : strokeBounds(strokes, slope);
    const rows = separateRows(boxes, frame.index);
    if (!rows?.length) continue;
    if (best && JSON.stringify(rows) !== best.partition) return null;
    let height = 0;
    for (const ids of rows) {
      height += Math.max(...ids.map(i => boxes[i].bottom)) - Math.min(...ids.map(i => boxes[i].top));
    }
    if (!best || height < best.height) best = { slope, height, rows, partition: JSON.stringify(rows) };
  }
  return best;
}

// Some writers join the two arcs of a cursive x without a pen lift.
// Look for a lower-left turn and a diagonal rising to an upper-right
// turn, with the two arcs bending in opposite directions.
function joinedTurn(path) {
  if (path.length < 9) return null;
  const [{ left, right, top, bottom }] = strokeBounds([path]);
  const w = right - left, h = bottom - top;
  if (!h || w < h * 0.5 || w > h * 2) return null;
  const a = path.findIndex(p => p.y === bottom);
  const b = path.findIndex((p, i) => i > a && p.y <= top + 0.1 * h);
  if (a < 3 || b < a + 2 || b > path.length - 4 ||
      path[a].x > left + w * 0.3 || path[b].x < left + w * 0.7 ||
      path[0].y > top + 0.4 * h || path.at(-1).y < top + 0.6 * h) return null;
  if (!path.slice(1, a).some(p => p.x > path[a].x + 0.35 * w) ||
      !path.slice(b + 1).some(p => p.x < path[b].x - 0.15 * w)) return null;
  return a + 1;
}

// A split is a temporary input to the model. Accept only linear readings
// that keep every symbol on exactly its original ink, including both arcs.
function matchesInk(candidate, original, stroke, cut, length) {
  if (candidate.unassigned.length || candidate.symbols.length !== original.symbols.length ||
      candidate.latex !== candidate.symbols.map(s => s.label).join(" ")) return false;
  return original.symbols.every(({ ink }, i) => {
    const expected = ink.flatMap(ref => {
      if (ref.stroke === stroke) return [
        { stroke, start: 0, end: cut },
        { stroke: stroke + 1, start: 0, end: length - cut }
      ];
      return [{ ...ref, stroke: ref.stroke > stroke ? ref.stroke + 1 : ref.stroke }];
    });
    const actual = candidate.symbols[i].ink;
    return actual.length === expected.length && expected.every(({stroke, start, end}, j) =>
      actual[j].stroke === stroke && actual[j].start === start && actual[j].end === end);
  });
}

// Bound the retry to one ambiguous symbol in a recovered pair. Keep the
// decoder's own LaTeX and MathML together, never substitute text in place.
async function reviewJoinedVariable(reader, line, original, sibling) {
  const known = label => sibling.symbols.some(s => s.label === label && s.score >= 0.8);
  const symbols = original.symbols;
  if (!known("x") || original.latex !== symbols.map(s => s.label).join(" ")) return original;
  const index = symbols.findIndex(s => s.label === "v" && s.score < 0.6 && s.ink.length === 1);
  if (index < 0) return original;
  const { stroke, start, end } = symbols[index].ink[0];
  const path = line[stroke];
  if (start !== 0 || end !== path.length) return original;
  const cut = joinedTurn(path);
  if (!cut) return original;
  const split = line.slice();
  split.splice(stroke, 1, path.slice(0, cut), path.slice(cut));
  const { candidates, partial } = await reader.recognize(split, { maxCandidates: 5 });
  if (partial || !candidates.length) return original;
  const first = candidates[0];
  const agrees = c => matchesInk(c, original, stroke, cut, path.length) && c.symbols[index].label === "x";
  if (!agrees(first) || symbols.some((s, i) => i !== index && first.symbols[i].label !== s.label)) return original;
  let choice = first;
  // Resolve at most one further weak digit/letter ambiguity, only with
  // independent support from the isolated stroke and the other equation.
  for (const candidate of candidates.slice(1)) {
    if (!agrees(candidate)) continue;
    const differences = candidate.symbols.flatMap((s, i) => s.label !== first.symbols[i].label ? [i] : []);
    if (differences.length !== 1) continue;
    const alt = candidate.symbols[differences[0]], prev = symbols[differences[0]];
    if (!/^[0-9]$/.test(prev.label) || !(prev.score < 0.6) || !/^[a-z]$/.test(alt.label) ||
        !known(alt.label) || prev.ink.length !== 1) continue;
    const { stroke, start, end } = prev.ink[0];
    const solo = await reader.recognize([line[stroke].slice(start, end)], { maxCandidates: 1 });
    const single = solo.candidates[0];
    if (!solo.partial && single?.latex === alt.label && !single.unassigned.length) choice = candidate;
    break;
  }
  return { ...choice, symbols: choice.symbols.map((s, i) => ({ ...s, ink: symbols[i].ink })) };
}

// A widely spaced operator can split an equation into text and maths.
// The page can leave the curled brace unresolved or read it as a symbol
// in a spurious fragment. Exclude only the brace and reassign all other ink.
// A descender may cross the center, but each stroke must clearly belong
// to one half. Check for collisions before reading the two rows separately.
async function recoverPair(reader, strokes, index, bounds, merged = null) {
  const { top, bottom } = bounds[index];
  const height = bottom - top, middle = (top + bottom) / 2;
  const centers = [];
  for (const [id, box] of bounds.entries()) {
    if (id === index) continue;
    const center = (box.top + box.bottom) / 2;
    if (center < top - 0.15 * height || center > bottom + 0.15 * height) return null;
    centers.push(center);
  }
  // The brace can reach down to a descender of the lower row, so its
  // middle need not fall halfway between the rows. Keep a clear margin
  // around the middle, or else around the middle of the empty band of
  // stroke centers that contains it, if that point is in the middle half.
  // Either way, each stroke goes to the side of the middle it is on.
  const above = Math.max(...centers.filter(c => c < middle));
  const below = Math.min(...centers.filter(c => c >= middle));
  const margin = 0.08 * height;
  const clear = middle - above >= margin && below - middle >= margin;
  if (!clear && (below - above < 2 * margin ||
      Math.abs((above + below) / 2 - middle) > 0.25 * height)) return null;
  const rows = [[], []];
  for (const [id, box] of bounds.entries()) {
    if (id !== index) rows[(box.top + box.bottom) / 2 < middle ? 0 : 1].push(id);
  }
  if (rows.some(ids => ids.length < 4 || ids.length > 30)) return null;
  if (merged) {
    // A single page region needs independent evidence for both rows.
    // Candidate references are local to the region, even for interleaved ink.
    const equals = merged.result.candidates[0]?.symbols.filter(s => s.label === "=");
    if (equals?.length !== 2 || !rows.every(ids => equals.some(s =>
      s.ink.length && s.ink.every(ref => ids.includes(merged.strokes[ref.stroke]))))) return null;
  }
  for (const i of rows[0]) {
    for (const j of rows[1]) {
      const a = bounds[i], b = bounds[j];
      // Distant columns can overlap vertically. Never relax the check
      // where the strokes could touch or for an unresolved page.
      const overlap = a.bottom - b.top;
      if (overlap <= 0.08 * height) continue;
      const gap = Math.max(b.left - a.right, a.left - b.right);
      if (!merged || overlap > gap || overlap > height / 2) return null;
    }
  }
  const pair = await readRows(reader, strokes, rows);
  if (!pair) return null;
  for (const [i, equation] of pair.entries()) {
    const choice = await reviewJoinedVariable(reader, rows[i].map(id => strokes[id]), equation, pair[1 - i]);
    if (choice !== equation) {
      pair[i] = choice;
      break;
    }
  }
  return pair;
}

async function readPair(reader, strokes, { index, bounds, pairOnly }, page = null) {
  const { layout, math } = page ?? await reader.recognizePage(strokes, { maxCandidates: 5 });
  if (pairOnly && math?.length === 1 && layout?.unresolved.length === 0 && !layout.overflow &&
      !math[0].result.partial && math[0].strokes.length === strokes.length &&
      strokes.every((_, id) => math[0].strokes.includes(id))) {
    return recoverPair(reader, strokes, index, bounds, math[0]);
  }
  if (pairOnly && layout?.unresolved.some(id => id !== index) &&
      (layout.unresolved.includes(index) || math?.some(row => row.strokes.includes(index)))) {
    return recoverPair(reader, strokes, index, bounds);
  }
  if (math?.length !== 2 || layout.unresolved.length !== 1 || layout.unresolved[0] !== index) return null;
  const remaining = new Set(strokes.keys());
  remaining.delete(index);
  for (const row of math) {
    for (const id of row.strokes) if (!remaining.delete(id)) return null;
  }
  if (remaining.size > 1) return null;
  const { top, bottom } = bounds[index];
  const middle = (top + bottom) / 2;
  for (const [i, row] of math.entries()) {
    const best = row.result.candidates[0];
    if (!row.strokes.length || row.result.partial || !best?.latex.includes("=")) return null;
    if (pairOnly || remaining.size) {
      // Both a curled brace and a retry require a complete equation
      // on each side of the middle of the brace.
      if (row.strokes.length < 4 || row.strokes.length > 30 ||
          best.unassigned.length || !/^[^=]+ = [^=]+$/.test(best.latex)) return null;
      const first = Math.min(...row.strokes.map(id => bounds[id].top));
      const last = Math.max(...row.strokes.map(id => bounds[id].bottom));
      const y = (first + last) / 2;
      const slack = Math.min((last - first) / 4, (bottom - top) / 10);
      if (i === 0 ? y < top - slack || y >= middle : y <= middle || y > bottom + slack) return null;
    }
  }
  const pair = math.map(row => row.result.candidates[0]);
  if (!remaining.size) return pair;

  // A page region can omit one arc of a letter. Retry just that row
  // in pen order and require the decoder to join the overlapping ink.
  const [missing] = remaining;
  const box = bounds[missing];
  const side = box.bottom < middle ? 0 : box.top > middle ? 1 : -1;
  if (side < 0 || math[side].strokes.length >= 30) return null;
  const ids = [...math[side].strokes, missing].sort((a, b) => a - b);
  const local = ids.indexOf(missing);
  const partners = new Set();
  for (const [i, id] of ids.entries()) {
    const b = bounds[id];
    if (id !== missing && b.left < box.right && box.left < b.right &&
        b.top < box.bottom && box.top < b.bottom) partners.add(i);
  }
  if (!partners.size) return null;
  const [revised] = await readRows(reader, strokes, [ids]) ?? [];
  if (!revised?.symbols.some(({ ink }) =>
    ink.some(ref => ref.stroke === local && ref.start === 0 && ref.end === strokes[missing].length) &&
    ink.some(ref => partners.has(ref.stroke)))) return null;
  pair[side] = revised;
  return pair;
}

/** Return complete equations in page order, or null to use ordinary Formula.
 * Candidate stroke indices are local to each row, never to the whole pad. */
export async function readSystem(reader, strokes) {
  const frame = possibleBrace(strokes);
  if (!frame) return null;
  const rows = separateRows(frame.bounds, frame.index);
  if (frame.pairOnly) {
    return rows === null ? readPair(reader, strokes, frame) : null;
  }
  let page = null;
  if (rows?.length) {
    const equations = await readRows(reader, strokes, rows);
    if (equations) return equations;
  } else if (rows === null && strokes.length <= 61) {
    page = await reader.recognizePage(strokes, { maxCandidates: 5 });
    const pair = await readPair(reader, strokes, frame, page);
    if (pair) return pair;
  }

  // At least three groups of four strokes plus the brace. Retry at most
  // once, without changing the original points or their pen order.
  const retry = strokes.length < 13 ? null : projectedRows(strokes, frame);
  if (retry?.slope) {
    const ink = strokes.map(path => path.map(p => ({ ...p, y: p.y - retry.slope * p.x })));
    return readRows(reader, ink, retry.rows);
  }
  // The page can split a row at a wide operator, depending on the pen
  // order. If it did not find two regions, a sharp brace over at most
  // two bands of ink, with no larger system at any slope, is evidence
  // enough to split its rows geometrically. Each must still read as a
  // complete equation. Two inconsistent regions stay unread.
  if (retry || !page || page.math?.length === 2) return null;
  return recoverPair(reader, strokes, frame.index, frame.bounds);
}
