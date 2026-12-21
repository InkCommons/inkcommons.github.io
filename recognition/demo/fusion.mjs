// The model scores one line. Only XY coordinates go to the local reader,
// never the imported reference text, file name, timing or device metadata.
function inkml(strokes) {
  const traces = strokes.map(stroke => {
    const points = stroke.map(({ x, y }) => {
      if (!Number.isFinite(x) || !Number.isFinite(y)) throw new TypeError("Invalid point");
      return `${x} ${y}`;
    });
    return `<trace>${points.join(", ")}</trace>`;
  });
  return `<ink xmlns="http://www.w3.org/2003/InkML">${traces.join("")}</ink>`;
}

// Match the reader's normalized labels without changing span offsets.
function key(text) {
  return text.normalize("NFC").replace(/[‘’ʼ]/g, "'").replace(/[«»“”]/g, '"').trim().replace(/\s+/gu, " ");
}

export function fuseLine(read, strokes, language, outputType, result) {
  try {
    // Two digits suggest a numeric line. A single letter misread as a
    // digit should not disable the prose model for the entire line.
    const numeric = outputType === "number" || (outputType === "auto" && /[0-9].*[0-9]/u.test(result.candidates[0]?.text ?? ""));
    const decision = read(inkml(strokes), { language, mode: numeric ? "numbers" : "text" });
    // The preview has no hard alphabet masks. In constrained modes, only
    // consider labels also present in the masked trajectory beam.
    const options = decision.candidates.flatMap((text, i) => {
      const match = result.candidates.find(c => key(c.text) === text);
      if (!text || (!match && outputType !== "auto")) return [];
      return [{ ...(match ?? { text, spans: [] }), score: decision.probabilities[i] }];
    });
    if (!options.length) return "mask";
    if (decision.review) return "review";
    options.sort((a, b) => b.score - a.score);
    result.candidates = options;
    return "fusion";
  } catch {
    // An unusually large or degenerate line can exceed the raster limits.
    return "limit";
  }
}

// Descenders can make the segmenter split one word into several sloped
// fragments. Rejoin only a continuous left-to-right run sharing a band of
// ink. Stacked lines, returns to the left and separate columns stay split.
export function continuousRun(lines) {
  let top = -Infinity, bottom = Infinity, height = 0, index = 0;
  let previous;
  for (const { box: [left, y0, right, y1], strokes } of lines) {
    if (y1 <= y0 || right <= left) return false;
    for (const id of strokes) if (id !== index++) return false;
    if (previous) {
      const gap = left - previous.right;
      const width = Math.min(right - left, previous.width);
      if (gap < -width / 4 || gap > Math.min(y1 - y0, previous.height) / 2) return false;
    }
    top = Math.max(top, y0);
    bottom = Math.min(bottom, y1);
    height = Math.max(height, y1 - y0);
    previous = { right, width: right - left, height: y1 - y0 };
  }
  return height > 0 && bottom - top >= height / 3;
}
