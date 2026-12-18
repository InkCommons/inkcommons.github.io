import { createSchoolReplay } from "./school-replay.mjs";
import { createDrawing } from "./drawing.js";

async function load() {
  const response = await fetch(new URL("./school-replay.wasm", import.meta.url));
  if (!response.ok) throw new Error("Wasm unavailable");
  return createSchoolReplay(await response.arrayBuffer());
}

// The standalone page and the demo use the same controls. Keep the optional
// Wasm and any captured ink out of the reader worker.
export function createPlayer(root, highlight = () => {}) {
  root.innerHTML = `
    <div class="title">
      <h2 data-i18n="school.player.title">Model gesture</h2>
      <label><span data-i18n="school.player.hand">Hand</span>
        <select id="hand" autocomplete="off">
          <optgroup label="School models" data-i18n-label="school.player.models">
            <option value="ecole">École</option>
            <option value="eduscol-2013-a">Écriture A</option>
            <option value="eduscol-2013-b">Écriture B</option>
            <option value="traditionnelle">Traditionnelle</option>
            <option value="anglaise-1900">Anglaise 1900</option>
          </optgroup>
          <optgroup label="Other hands" data-i18n-label="school.player.others">
            <option value="connected" data-i18n="school.player.connected">Connected</option>
            <option value="everyday" data-i18n="school.player.everyday">Everyday</option>
            <option value="anglaise">Anglaise</option>
            <option value="ronde">Ronde</option>
            <option value="manuscript" data-i18n="school.player.manuscript">Manuscript</option>
          </optgroup>
        </select>
      </label>
    </div>
    <p class="error" role="alert"></p>
    <div class="viewer" hidden>
      <div class="progress"><bdi class="letters"></bdi><span class="position" role="status"></span></div>
      <div class="sheet"><canvas aria-label="Model trace with starting points, stroke numbers and directions" data-i18n-aria-label="school.player.canvas"></canvas></div>
      <div class="controls">
        <button type="button" class="play primary">Play</button>
        <button type="button" class="step" data-i18n="school.player.step">Next stroke</button>
        <label class="speed"><span data-i18n="school.player.speed">Speed</span>
          <select autocomplete="off">
            <option value="0.25" data-i18n="school.player.speed.quarter">× 0.25</option>
            <option value="0.5" data-i18n="school.player.speed.half" selected>× 0.5</option>
            <option value="1">× 1</option>
            <option value="2">× 2</option>
          </select>
        </label>
      </div>
      <button type="button" class="download" data-i18n="school.player.download">Download the model as InkML ↓</button>
    </div>`;
  const { t, set, translate } = window.InkCommonsI18n;
  translate(root);
  const find = selector => root.querySelector(selector);
  const hand = find("#hand");
  const play = find(".play");
  const step = find(".step");
  const speed = find(".speed select");
  const download = find(".download");
  // Build the file on click so the page never keeps a blob: link.
  download.addEventListener("click", () => {
    if (!replay) return;
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([replay.inkml], { type: "application/inkml+xml" }));
    link.download = t("school.player.file", { hand: replay.hand });
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 0);
  });
  const letters = find(".letters");
  const viewer = find(".viewer");
  const error = find(".error");
  const drawing = createDrawing(find("canvas"));
  let engine, reading, replay, frame, last, elapsed, current;
  let revision = 0;

  function render() {
    const cue = drawing.draw(elapsed);
    step.disabled = elapsed >= drawing.duration;
    set(play, frame ? "school.player.pause" : step.disabled ? "school.player.replay" : elapsed ? "school.player.resume" : "school.player.play");
    if (cue === current) return;
    current = cue;
    letters.querySelector("[aria-current]")?.removeAttribute("aria-current");
    letters.children[cue.index].setAttribute("aria-current", "true");
    const { character, strokes } = replay.characters[cue.index];
    const position = { character, number: cue.number, total: strokes.length };
    set(find(".position"), () => t("school.player.position", position));
    highlight(replay.report, cue.index);
  }

  function pause() {
    cancelAnimationFrame(frame);
    frame = null;
  }

  function tick(now) {
    elapsed = Math.min(drawing.duration, elapsed + Math.max(0, now - last) * Number(speed.value));
    last = now;
    frame = elapsed < drawing.duration ? requestAnimationFrame(tick) : null;
    render();
  }

  function start() {
    if (elapsed >= drawing.duration) elapsed = 0;
    last = performance.now();
    frame = requestAnimationFrame(tick);
    render();
  }

  play.addEventListener("click", () => {
    if (!frame) return start();
    pause();
    render();
  });
  step.addEventListener("click", () => {
    pause();
    elapsed = drawing.nextEnd(elapsed);
    render();
  });
  hand.addEventListener("change", () => {
    if (reading) show(reading, false);
  });

  function clear() {
    revision++;
    pause();
    reading = replay = current = null;
    drawing.clear();
    viewer.hidden = true;
    set(error, "");
    letters.replaceChildren();
    highlight(null);
  }

  async function show(input, animate = true) {
    clear();
    reading = input;
    const id = revision;
    set(error, "school.player.preparing");
    let player;
    try {
      engine ??= load();
      player = await engine;
    } catch {
      engine = null;
      if (id === revision) set(error, "school.player.offline");
      return;
    }
    if (id !== revision) return;
    const { text, result, inkml } = input;
    const candidate = result?.candidates.findIndex(c => c.text === text);
    let example;
    try {
      if (candidate >= 0 && inkml) {
        // A missing or invalid alignment must never block the demonstration.
        example = await player.replay({ result, candidate, inkml, hand: hand.value }).catch(() => null);
      }
      example ??= await player.replay({ text, hand: hand.value });
    } catch {
      if (id === revision) set(error, "school.player.unsupported");
      return;
    }
    if (id !== revision) return;
    replay = example;
    set(error, "");
    for (const { character } of replay.characters) {
      const span = document.createElement("span");
      span.textContent = character;
      letters.append(span);
    }
    viewer.hidden = false;
    drawing.set(replay);
    elapsed = 0;
    if (animate) root.scrollIntoView({ block: "nearest", behavior: "instant" });
    if (animate && !matchMedia("(prefers-reduced-motion: reduce)").matches) start();
    else render();
  }

  return { show, clear };
}
