// ICgs samples are x, y, pressure, elapsed ms, pen down, scalar index.
// A cue can start inside a joined trace. Marks can return to earlier letters.
function timeline({ points, characters }) {
  const traces = [];
  for (let i = 0; i < points.length; i += 6) {
    if (!points[i + 4]) traces.push(i);
  }
  return characters.flatMap(({ index, strokes }) => strokes.map(cue => {
    const { stroke, start, end } = cue.model;
    const first = traces[stroke] + 6 * start;
    const last = traces[stroke] + 6 * (end - 1);
    return { ...cue, index, first, last, endTime: points[last + 3] };
  })).sort((a, b) => a.first - b.first);
}

export function createDrawing(canvas) {
  const ctx = canvas.getContext("2d");
  let points, cues, elapsed, left, right, top, bottom, grip;
  let settle = 0;

  function set(example) {
    points = example.points;
    cues = timeline(example);
    grip = example.gripAngle;
    left = top = Infinity;
    right = bottom = -Infinity;
    for (let i = 0; i < points.length; i += 6) {
      left = Math.min(left, points[i]);
      right = Math.max(right, points[i]);
      top = Math.min(top, points[i + 1]);
      bottom = Math.max(bottom, points[i + 1]);
    }
  }

  function draw(time) {
    elapsed = time;
    const { width, height } = canvas.getBoundingClientRect();
    // The layout can change between frames (hand switch, paired view). Keep
    // the bitmap in step with the displayed size before every frame.
    const pixelWidth = Math.round(width * devicePixelRatio);
    const pixelHeight = Math.round(height * devicePixelRatio);
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }
    // A transient layout inside one task (a column hidden then shown again)
    // ends before ResizeObserver looks. Check again once the frame settles.
    cancelAnimationFrame(settle);
    settle = requestAnimationFrame(() => {
      const box = canvas.getBoundingClientRect();
      if (points && (Math.round(box.width * devicePixelRatio) !== canvas.width ||
          Math.round(box.height * devicePixelRatio) !== canvas.height)) draw(elapsed);
    });
    const colors = getComputedStyle(canvas);
    const color = key => colors.getPropertyValue("--" + key);
    const scale = Math.min((width - 72) / (right - left || 1), (height - 72) / Math.max(bottom - top, .65));
    const x = value => width / 2 + scale * (value - (left + right) / 2);
    const y = value => height / 2 + scale * (value - (top + bottom) / 2);
    ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.lineCap = ctx.lineJoin = "round";

    // Locate the last actual sample, including the pause before a pen lift.
    let at = 0;
    while (at + 6 < points.length && points[at + 9] <= time) at += 6;
    const current = cues.find(cue => at <= cue.last);
    ctx.lineWidth = 1;
    ctx.strokeStyle = color("rule");
    for (const baseline of [0, -.42]) {
      ctx.setLineDash(baseline ? [5, 6] : []);
      ctx.beginPath();
      ctx.moveTo(0, y(baseline));
      ctx.lineTo(width, y(baseline));
      ctx.stroke();
    }
    ctx.setLineDash([]);

    function trace(end, ink) {
      ctx.beginPath();
      for (let i = 0; i <= end; i += 6) {
        if (points[i + 4]) ctx.lineTo(x(points[i]), y(points[i + 1]));
        else ctx.moveTo(x(points[i]), y(points[i + 1]));
      }
      ctx.strokeStyle = color(ink);
      ctx.lineWidth = Math.max(2, Math.min(5, scale * .028));
      ctx.stroke();
    }
    trace(points.length - 6, "rule");
    trace(at, "ink");

    function dot(cx, cy, radius, fill) {
      ctx.fillStyle = color(fill);
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, 2 * Math.PI);
      ctx.fill();
    }

    // Only annotate the current letter so nearby joins remain readable.
    for (const cue of cues) {
      if (cue.index !== current.index) continue;
      const [a, b] = cue.start;
      const ink = cue === current ? "red" : "copy";
      const cx = x(a), cy = y(b);
      if (cue.arrowTo) {
        const [u, v] = cue.arrowTo;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(Math.atan2(v - b, u - a));
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(24, 0);
        ctx.moveTo(17, -5);
        ctx.lineTo(24, 0);
        ctx.lineTo(17, 5);
        ctx.lineWidth = 5;
        ctx.strokeStyle = color("sheet");
        ctx.stroke();
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = color(ink);
        ctx.stroke();
        ctx.restore();
      }
      dot(cx, cy, 4, ink);
      const labelX = cx + (cue.arrowTo?.[0] < a ? 16 : -16);
      dot(labelX, cy, 10, ink);
      ctx.font = "bold 13px system-ui";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = color("sheet");
      ctx.fillText(cue.number, labelX, cy);
    }
    // Cursive's schematic posture: the barrel points from the nib towards the
    // grip, clockwise from +x on the page. An illustration, not a measurement.
    function pen(px, py) {
      if (!Number.isFinite(grip)) return;
      const angle = grip * Math.PI / 180;
      const length = 70;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(angle);
      ctx.globalAlpha = .35;
      ctx.strokeStyle = color("copy");
      ctx.lineCap = "round";
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(10, 0);
      ctx.lineTo(length, 0);
      ctx.stroke();
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(10, 0);
      ctx.stroke();
      ctx.restore();
    }
    // Between two traces the pen travels in the air to the next touch-down.
    const next = at + 6;
    if (next < points.length && !points[next + 4] && time > points[at + 3]) {
      const k = Math.min(1, (time - points[at + 3]) / (points[next + 3] - points[at + 3] || 1));
      const ax = x(points[at] + k * (points[next] - points[at]));
      const ay = y(points[at + 1] + k * (points[next + 1] - points[at + 1]));
      ctx.save();
      ctx.strokeStyle = color("red");
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 1.5;
      ctx.globalAlpha = .45;
      ctx.beginPath();
      ctx.moveTo(x(points[at]), y(points[at + 1]));
      ctx.lineTo(ax, ay);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(ax, ay, 8, 0, 2 * Math.PI);
      ctx.stroke();
      ctx.restore();
      pen(ax, ay);
    } else {
      pen(x(points[at]), y(points[at + 1]));
      dot(x(points[at]), y(points[at + 1]), 6, "red");
    }
    return current;
  }

  new ResizeObserver(() => {
    const { width, height } = canvas.getBoundingClientRect();
    canvas.width = Math.round(width * devicePixelRatio);
    canvas.height = Math.round(height * devicePixelRatio);
    if (points) draw(elapsed);
  }).observe(canvas);
  window.addEventListener("inkcommons-theme", () => { if (points) draw(elapsed); });

  return {
    set, draw,
    clear() { points = cues = null; ctx.clearRect(0, 0, canvas.width, canvas.height); },
    get duration() { return cues.at(-1).endTime; },
    nextEnd(time) { return cues.find(cue => cue.endTime > time).endTime; },
  };
}
