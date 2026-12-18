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
      <h2>Geste modèle</h2>
      <label>Écriture
        <select id="hand" autocomplete="off">
          <optgroup label="Modèles scolaires">
            <option value="ecole">École</option>
            <option value="eduscol-2013-a">Écriture A</option>
            <option value="eduscol-2013-b">Écriture B</option>
            <option value="traditionnelle">Traditionnelle</option>
            <option value="anglaise-1900">Anglaise 1900</option>
          </optgroup>
          <optgroup label="Autres écritures">
            <option value="connected">Liée</option>
            <option value="everyday">Courante</option>
            <option value="anglaise">Anglaise</option>
            <option value="ronde">Ronde</option>
            <option value="manuscript">Manuscrite</option>
          </optgroup>
        </select>
      </label>
    </div>
    <p class="error" role="alert"></p>
    <div class="viewer" hidden>
      <div class="progress"><bdi class="letters"></bdi><span class="position" role="status"></span></div>
      <div class="sheet"><canvas aria-label="Tracé du modèle avec départs, numéros et sens des traits"></canvas></div>
      <div class="controls">
        <button type="button" class="play primary">Lire</button>
        <button type="button" class="step">Trait suivant</button>
        <label class="speed">Vitesse
          <select autocomplete="off">
            <option value="0.25">× 0,25</option>
            <option value="0.5" selected>× 0,5</option>
            <option value="1">× 1</option>
            <option value="2">× 2</option>
          </select>
        </label>
      </div>
      <button type="button" class="download">Télécharger le modèle en InkML ↓</button>
    </div>`;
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
    link.download = `modele-${replay.hand}.inkml`;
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
    play.textContent = frame ? "Pause" : step.disabled ? "Rejouer" : elapsed ? "Reprendre" : "Lire";
    if (cue === current) return;
    current = cue;
    letters.querySelector("[aria-current]")?.removeAttribute("aria-current");
    letters.children[cue.index].setAttribute("aria-current", "true");
    const { character, strokes } = replay.characters[cue.index];
    find(".position").textContent = `${character} · trait ${cue.number} sur ${strokes.length}`;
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
    error.textContent = "";
    letters.replaceChildren();
    highlight(null);
  }

  async function show(input, animate = true) {
    clear();
    reading = input;
    const id = revision;
    error.textContent = "Préparation du tracé…";
    let player;
    try {
      engine ??= load();
      player = await engine;
    } catch {
      engine = null;
      if (id === revision) error.textContent = "Chargement impossible. Vérifiez votre connexion et réessayez.";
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
      if (id === revision) error.textContent = "Saisissez un mot avec des caractères pris en charge, par exemple « été ».";
      return;
    }
    if (id !== revision) return;
    replay = example;
    error.textContent = "";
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
