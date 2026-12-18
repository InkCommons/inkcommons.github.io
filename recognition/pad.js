// Both the recogniser and capture page use the same canvas and sample order.
export function createPad(pad, changed) {
  const ctx = pad.getContext("2d");
  let strokes = [];
  let highlighted = null;
  let pointer = null;

  // Keep the original stroke coordinates on resize. Scale around the baseline.
  let frame;
  function view({ width, height }) {
    // Fit a read-only preview to the actual ink, preserving the editing frame.
    if (highlighted) {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const { points } of strokes) {
        for (const { x, y } of points) {
          x0 = Math.min(x0, x);
          x1 = Math.max(x1, x);
          y0 = Math.min(y0, y);
          y1 = Math.max(y1, y);
        }
      }
      const scale = Math.min((width - 72) / (x1 - x0 || 1), (height - 72) / (y1 - y0 || 1));
      return { scale, left: (width - (x0 + x1) * scale) / 2, top: (height - (y0 + y1) * scale) / 2 };
    }
    const scale = Math.min(width / frame.width, height / frame.height);
    return { scale, left: (width - frame.width * scale) / 2, top: (height - frame.height * scale) * 0.7 };
  }

  function draw() {
    ctx.resetTransform();
    ctx.clearRect(0, 0, pad.width, pad.height);
    if (!strokes.length || !pad.clientWidth) return;
    const { scale, left, top } = view(pad.getBoundingClientRect());
    ctx.scale(devicePixelRatio, devicePixelRatio);
    ctx.translate(left, top);
    ctx.scale(scale, scale);
    ctx.lineWidth = 3 / scale;
    ctx.lineCap = ctx.lineJoin = "round";
    ctx.strokeStyle = getComputedStyle(pad).color;
    for (const { points } of strokes) {
      ctx.beginPath();
      ctx.moveTo(points[0].x, points[0].y);
      for (const point of points) ctx.lineTo(point.x, point.y);
      ctx.stroke();
    }
    if (highlighted?.length) {
      ctx.strokeStyle = getComputedStyle(pad).getPropertyValue("--red");
      for (const { stroke, start, end } of highlighted) {
        ctx.beginPath();
        const { points } = strokes[stroke];
        for (let i = start; i < end; i++) ctx.lineTo(points[i].x, points[i].y);
        ctx.stroke();
      }
    }
  }

  new ResizeObserver(() => {
    const { width, height } = pad.getBoundingClientRect();
    pad.width = Math.round(width * devicePixelRatio);
    pad.height = Math.round(height * devicePixelRatio);
    draw();
  }).observe(pad);
  window.addEventListener("inkcommons-theme", draw);

  function append(event) {
    const rect = pad.getBoundingClientRect();
    const { scale, left, top } = view(rect);
    const samples = event.getCoalescedEvents?.();
    for (const point of samples?.length ? samples : [event]) {
      strokes.at(-1).points.push({
        x: (point.clientX - rect.left - left) / scale,
        y: (point.clientY - rect.top - top) / scale,
        t: point.timeStamp,
        pressure: point.pressure,
      });
    }
    draw();
  }

  pad.addEventListener("pointerdown", event => {
    if (pointer !== null || event.button !== 0) return;
    pad.setPointerCapture(event.pointerId);
    pointer = event.pointerId;
    if (!strokes.length) frame = pad.getBoundingClientRect();
    const pointerType = ["mouse", "touch", "pen"].includes(event.pointerType) ? event.pointerType : "unknown";
    strokes.push({ pointerType, points: [] });
    append(event);
    changed();
  });
  pad.addEventListener("pointermove", event => {
    if (event.pointerId === pointer) append(event);
  });
  function endStroke(event) {
    if (event.pointerId !== pointer) return;
    if (event.type === "pointerup") append(event);
    else {
      strokes.pop();
      draw();
    }
    pointer = null;
    changed();
  }
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
    pad.addEventListener(type, endStroke);
  }

  return {
    get strokes() { return strokes; },
    get drawing() { return pointer !== null; },
    preview(ranges) {
      highlighted = ranges;
      pad.inert = ranges !== null;
      draw();
    },
    undo() {
      strokes.pop();
      draw();
      changed();
    },
    reset(next = [], size) {
      pointer = null;
      strokes = next;
      frame = size;
      draw();
      changed();
    },
  };
}
