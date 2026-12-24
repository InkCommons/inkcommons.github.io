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
  if (hasCusp(path, left, top, w, h)) return { index, bounds };
  if (strokes.length <= 61 && hasCurledEnds(path, left, top, w, h)) {
    return { index, bounds, pairOnly: true };
  }
  return null;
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

// A rounded brace can reach farther left at its hooks than at its cusp.
// In pen order from top to bottom, require two left curls, two right
// shoulders and an indentation between them. A parenthesis has no shoulders.
function hasCurledEnds(path, left, top, w, h) {
  const down = path[0].y < path.at(-1).y ? path : path.slice().reverse();
  if (down.at(-1).y - down[0].y < 0.85 * h) return false;
  let previous = 0, upper = Infinity, lower = Infinity, tip = Infinity;
  let high = -Infinity, low = -Infinity;
  for (const point of down) {
    const x = (point.x - left) / w, y = (point.y - top) / h;
    if (y < previous - 0.05) return false;
    previous = Math.max(previous, y);
    if (y < 0.28) upper = Math.min(upper, x);
    else if (y < 0.42) high = Math.max(high, x);
    else if (y <= 0.60) tip = Math.min(tip, x);
    else if (y <= 0.80) low = Math.max(low, x);
    else lower = Math.min(lower, x);
  }
  return (down[0].x - left) / w - upper >= 0.15 &&
    (down.at(-1).x - left) / w - lower >= 0.15 &&
    high - Math.max(upper, tip) >= 0.3 && low - Math.max(lower, tip) >= 0.3;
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

async function readPair(reader, strokes, { index, bounds, pairOnly }) {
  const { layout, math } = await reader.recognizePage(strokes, { maxCandidates: 5 });
  if (math?.length !== 2 || layout.unresolved.length !== 1 || layout.unresolved[0] !== index) return null;
  const remaining = new Set(strokes.keys());
  remaining.delete(index);
  for (const [i, row] of math.entries()) {
    const best = row.result.candidates[0];
    if (!row.strokes.length || row.result.partial || !best?.latex.includes("=")) return null;
    for (const id of row.strokes) if (!remaining.delete(id)) return null;
    if (pairOnly) {
      // The more permissive shape needs a complete equation on each side
      // of the middle of the brace, with no leftover symbols.
      if (row.strokes.length < 4 || row.strokes.length > 30 ||
          best.unassigned.length || !/^[^=]+ = [^=]+$/.test(best.latex)) return null;
      const { top, bottom } = bounds[index];
      const middle = (top + bottom) / 2;
      const y = Math.min(...row.strokes.map(id => bounds[id].top)) / 2 +
        Math.max(...row.strokes.map(id => bounds[id].bottom)) / 2;
      if (i === 0 ? y < top || y >= middle : y <= middle || y > bottom) return null;
    }
  }
  return remaining.size ? null : math.map(row => row.result.candidates[0]);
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
  if (rows?.length) {
    const equations = await readRows(reader, strokes, rows);
    if (equations) return equations;
  } else if (rows === null && strokes.length <= 61) {
    const pair = await readPair(reader, strokes, frame);
    if (pair) return pair;
  }

  // At least three groups of four strokes plus the brace. Retry at most
  // once, without changing the original points or their pen order.
  if (strokes.length < 13) return null;
  const retry = projectedRows(strokes, frame);
  if (!retry?.slope) return null;
  const ink = strokes.map(path => path.map(p => ({ ...p, y: p.y - retry.slope * p.x })));
  return readRows(reader, ink, retry.rows);
}
