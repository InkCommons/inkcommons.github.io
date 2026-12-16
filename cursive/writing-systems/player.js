"use strict";

async function load() {
  const response = await fetch("engine.wasm");
  if (!response.ok) throw new Error("Missing study engine");
  const { instance } = await WebAssembly.instantiate(
    await response.arrayBuffer(),
  );
  mount(instance.exports);
  document.querySelector("#player").hidden = false;
  document.querySelector("#loading").hidden = true;
}

load().catch(() => {
  document.querySelector("#loading").textContent =
    "The pen could not load. Check that WebAssembly is enabled and reload this page.";
});

function mount(engine) {
  const samples = [
    ["Mixed direction", "مرحبا InkCommons 2026"],
    ["French", "Écrire à la main"],
    ["English", "Handwriting"],
    ["Spanish", "¡Hola! ¿Cómo estás?"],
    ["Vietnamese", "Tiếng Việt"],
    ["Greek", "Καλημέρα"],
    ["Russian", "Привет мир"],
    ["Hebrew", "שלום 123"],
    ["Arabic", "مرحبا، ١٢٣؟"],
    ["Persian", "سلام"],
    ["Urdu", "اردو"],
    ["Chinese", "你好 中文"],
    ["Japanese", "こんにちは"],
    ["Korean", "안녕하세요"],
    ["Vertical · Japan", "日本\n山川", 3],
    ["Vertical · column study", "山川\n日本", 4],
  ];
  const $ = (s) => document.querySelector(s),
    sample = $("#sample"),
    source = $("#source"),
    flow = $("#flow"),
    page = $("#page"),
    sheet = $("#sheet"),
    canvas = $("canvas"),
    ctx = canvas.getContext("2d"),
    play = $("button"),
    scrub = $("[type=range]");
  let data,
    duration = 0,
    time = 0,
    start = 0,
    frame = 0,
    dx = 0,
    dy = 0;
  const scale = 46;
  function draw(follow = false) {
    const w = page.clientWidth,
      h = page.clientHeight,
      ratio = devicePixelRatio;
    if (
      canvas.width !== Math.round(w * ratio) ||
      canvas.height !== Math.round(h * ratio)
    ) {
      canvas.width = Math.round(w * ratio);
      canvas.height = Math.round(h * ratio);
      canvas.style.width = w + "px";
      canvas.style.height = h + "px";
    }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.lineCap = "round";
    ctx.strokeStyle = getComputedStyle(canvas).color;
    const sx = page.scrollLeft,
      sy = page.scrollTop;
    let x = 0,
      y = 0;
    for (let i = 6; i < data.length; i += 6) {
      if (data[i - 3] > time) break;
      if (!data[i + 4]) continue;
      const t = Math.min(1, (time - data[i - 3]) / (data[i + 3] - data[i - 3]));
      const a = dx + scale * data[i - 6],
        b = dy + scale * data[i - 5];
      x = a + t * scale * (data[i] - data[i - 6]);
      y = b + t * scale * (data[i + 1] - data[i - 5]);

      ctx.beginPath();
      ctx.moveTo(a - sx, b - sy);
      ctx.lineTo(x - sx, y - sy);
      ctx.lineWidth = 0.65 + data[i + 2] * 3.6;
      ctx.stroke();
    }
    if (follow && duration) {
      if (x < page.scrollLeft + 12 || x > page.scrollLeft + w - 12)
        page.scrollLeft = x - w / 2;
      if (y < page.scrollTop + 12 || y > page.scrollTop + h - 12)
        page.scrollTop = y - h / 2;
    }
    scrub.value = duration ? (time * 1000) / duration : 0;
    $("output").value =
      (time / 1000).toFixed(1) + " / " + (duration / 1000).toFixed(1) + " s";
  }
  function stop() {
    cancelAnimationFrame(frame);
    frame = 0;
    play.textContent = time >= duration ? "Replay" : "Play";
  }
  function tick(now) {
    time = Math.min(
      duration,
      time + Math.max(0, now - start) * Number($("#speed").value),
    );
    start = now;
    draw(true);
    if (time < duration) frame = requestAnimationFrame(tick);
    else stop();
  }
  function toggle() {
    if (frame) {
      stop();
      return;
    }
    if (time >= duration) time = 0;
    play.textContent = "Pause";
    start = performance.now();
    frame = requestAnimationFrame(tick);
  }
  function position() {
    let l = Infinity,
      r = -Infinity,
      t = Infinity,
      b = -Infinity;
    for (let i = 0; i < data.length; i += 6) {
      l = Math.min(l, data[i] * scale);
      r = Math.max(r, data[i] * scale);
      t = Math.min(t, data[i + 1] * scale);
      b = Math.max(b, data[i + 1] * scale);
    }
    if (!data.length) l = r = t = b = 0;
    const w = Math.max(page.clientWidth, r - l + 80),
      h = Math.max(page.clientHeight, b - t + 80);
    sheet.style.width = w + "px";
    sheet.style.height = h + "px";
    dx = (w - r - l) / 2;
    dy = (h - t - b) / 2;
    draw();
  }
  function render(auto = false) {
    const bytes = new TextEncoder().encode(source.value);
    const input = engine.input();
    new Uint8Array(engine.memory.buffer, input, 512).set(bytes);
    const n = engine.generate(bytes.length, flow.selectedIndex);
    $("#message").textContent =
      n <= -4
        ? "Unsupported in this direction · U+" +
          (-4 - n).toString(16).padStart(4, "0").toUpperCase()
        : n < 0
          ? "Cannot lay out this text."
          : "";
    data = new Float64Array(
      engine.memory.buffer,
      engine.points(),
      6 * Math.max(0, n),
    );
    time = duration = data.at(-3) || 0;
    stop();
    play.disabled = scrub.disabled = !duration;
    position();
    page.scrollTop = 0;
    page.scrollLeft =
      flow.selectedIndex === 3 ||
      flow.selectedIndex === 2 ||
      (flow.selectedIndex === 0 && getComputedStyle(source).direction === "rtl")
        ? page.scrollWidth
        : 0;
    if (
      auto &&
      duration &&
      !matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      toggle();
  }
  samples.forEach(([label]) => sample.add(new Option(label)));
  sample.onchange = () => {
    const [, text, mode = 0] = samples[sample.selectedIndex];
    flow.selectedIndex = mode;
    source.value = text;
    render();
  };
  source.oninput = (e) =>
    render(e.inputType?.startsWith("insertFromPaste") && $("#animate").checked);
  flow.onchange = () => render();
  play.onclick = toggle;
  scrub.oninput = () => {
    time = (duration * scrub.value) / 1000;
    stop();
    draw(true);
  };
  page.onscroll = () => draw();
  window.addEventListener("inkcommons-theme", () => draw());
  new ResizeObserver(position).observe(page);
  sample.onchange();
}
