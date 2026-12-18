import { createSchoolReplay } from "./school-replay.mjs";
import { createDrawing } from "./drawing.js";

async function load() {
  const response = await fetch(new URL("./school-replay.wasm", import.meta.url));
  if (!response.ok) throw new Error("Wasm unavailable");
  return createSchoolReplay(await response.arrayBuffer());
}

// Gesture settings, in the replay's own names (docs/spec/school-replay.md in
// InkCommons Recognition). An unset field takes the hand preset's default.
const TIMING = ["letter", "lift", "word"];
export const HANDS = ["ecole", "eduscol-2013-a", "eduscol-2013-b", "traditionnelle", "anglaise-1900",
  "connected", "everyday", "anglaise", "ronde", "manuscript"];
export const SPEEDS = ["0.25", "0.5", "1", "2"];
export const CHOICES = {
  handedness: ["right", "left"],
  dots: TIMING,
  tBars: TIMING,
  accents: TIMING,
  crossbar: ["auto", "left-to-right", "right-to-left"],
  position: ["below", "beside", "above"],
};
export const PAPER = [-30, -20, -10, 0, 10, 20, 30];
const SCHOOL = ["ecole", "eduscol-2013-a", "eduscol-2013-b"];
const HISTORICAL = ["traditionnelle", "anglaise-1900"];
const STORAGE = "inkcommons-school-gesture";
const REPOSITORY = "https://github.com/InkCommons/inkcommons-recognition";

/** Keep only known hands, speeds and settings. Anything else is dropped. */
export function clean(state = {}) {
  const out = { settings: {} };
  if (HANDS.includes(state.hand)) out.hand = state.hand;
  if (SPEEDS.includes(String(state.speed))) out.speed = String(state.speed);
  const settings = state.settings && typeof state.settings === "object" ? state.settings : {};
  for (const [name, values] of Object.entries(CHOICES)) {
    if (values.includes(settings[name])) out.settings[name] = settings[name];
  }
  const paper = Number(settings.paperRotation);
  if (settings.paperRotation !== undefined && settings.paperRotation !== null && settings.paperRotation !== ""
      && Number.isFinite(paper) && paper >= -90 && paper <= 90) out.settings.paperRotation = paper;
  return out;
}

function stored() {
  try {
    return clean(JSON.parse(localStorage.getItem(STORAGE) || "{}"));
  } catch {
    return clean();
  }
}

const timing = (name, label) => `
  <label><span data-i18n="school.settings.${name}">${label}</span>
    <select name="${name}" autocomplete="off">
      <option value="letter" data-i18n="school.settings.letter">Right after the letter</option>
      <option value="lift" data-i18n="school.settings.lift">At the next pen lift</option>
      <option value="word" data-i18n="school.settings.word">After the word</option>
    </select>
  </label>`;

// The standalone page and the demo use the same controls. Keep the optional
// Wasm and any captured ink out of the reader worker. The settings are
// remembered on this device unless the page supplies its own (a deep link).
export function createPlayer(root, highlight = () => {}, { initial, onchange = () => {} } = {}) {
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
    <details class="settings">
      <summary data-i18n="school.settings.title">Gesture settings</summary>
      <p class="note" role="status"></p>
      <div class="grid">
        <label><span data-i18n="school.settings.handedness">Writing hand</span>
          <select name="handedness" autocomplete="off">
            <option value="right" data-i18n="school.settings.right">Right-handed</option>
            <option value="left" data-i18n="school.settings.left">Left-handed</option>
          </select>
        </label>
        ${timing("dots", "i and j dots")}
        ${timing("tBars", "t bars")}
        ${timing("accents", "Accents")}
        <label><span data-i18n="school.settings.crossbar">t bar direction</span>
          <select name="crossbar" autocomplete="off">
            <option value="auto" data-i18n="school.settings.auto">Recommended (left to right)</option>
            <option value="left-to-right" data-i18n="school.settings.ltr">Left to right</option>
            <option value="right-to-left" data-i18n="school.settings.rtl">Right to left</option>
          </select>
        </label>
        <label><span data-i18n="school.settings.position">Hand position</span>
          <select name="position" autocomplete="off">
            <option value="below" data-i18n="school.settings.below">Below the line</option>
            <option value="beside" data-i18n="school.settings.beside">Beside the line</option>
            <option value="above" data-i18n="school.settings.above">Above the line</option>
          </select>
        </label>
        <label><span data-i18n="school.settings.paper">Paper rotation</span>
          <select name="paperRotation" autocomplete="off"></select>
        </label>
      </div>
      <p class="hint" data-i18n="school.settings.hint">Hand position and paper rotation only turn the pen drawn at the tip. The trace stays the same.</p>
      <button type="button" class="reset" data-i18n="school.settings.reset">Restore the recommendations</button>
      <p class="sources"><span data-i18n="school.settings.sources">Defaults and sources: docs/research/gesture-settings-defaults.md in</span>
        <a href="${REPOSITORY}">InkCommons Recognition ↗</a></p>
    </details>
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
  const find = selector => root.querySelector(selector);
  const paperSelect = find('[name="paperRotation"]');
  function addAngle(angle) {
    const option = new Option("", angle);
    const key = angle < 0 ? "school.settings.paper.left" : angle > 0 ? "school.settings.paper.right" : "school.settings.paper.none";
    set(option, () => t(key, { n: Math.abs(angle) }));
    const after = [...paperSelect.options].find(o => Number(o.value) > angle);
    paperSelect.insertBefore(option, after ?? null);
  }
  for (const angle of PAPER) addAngle(angle);
  translate(root);
  const hand = find("#hand");
  const play = find(".play");
  const step = find(".step");
  const speed = find(".speed select");
  const download = find(".download");
  const note = find(".settings .note");
  const controls = [...root.querySelectorAll(".settings select")];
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

  // A deep link wins over this device's memory. It is saved only once the
  // user changes something.
  const start = initial ? clean(initial) : stored();
  let settings = start.settings;
  if (start.hand) hand.value = start.hand;
  if (start.speed) speed.value = start.speed;

  function state() {
    return { hand: hand.value, speed: speed.value, settings: { ...settings } };
  }

  function changed() {
    try {
      localStorage.setItem(STORAGE, JSON.stringify(state()));
    } catch {
      // Private modes can refuse storage. The settings still apply.
    }
    onchange(state());
  }

  function request() {
    const { handedness, position, crossbar, paperRotation, dots, tBars, accents } = settings;
    const pick = object => Object.fromEntries(Object.entries(object).filter(([, v]) => v !== undefined));
    return {
      hand: hand.value,
      marks: pick({ dots, tBars, accents }),
      writer: pick({ handedness, position, crossbar, paperRotation }),
    };
  }

  // Show the resolved values: explicit choices and the preset's defaults.
  function showSettings(resolved) {
    for (const select of controls) {
      const value = select.name in resolved.marks ? resolved.marks[select.name] : resolved.writer[select.name];
      if (value !== undefined) select.value = String(value);
    }
    // A deep link can ask for any angle from -90 to 90.
    const paper = Number(resolved.writer.paperRotation);
    if (![...paperSelect.options].some(o => Number(o.value) === paper)) addAngle(paper);
    paperSelect.value = String(paper);
    set(note, () => {
      const preset = SCHOOL.includes(hand.value) ? "school.settings.note.school"
        : HISTORICAL.includes(hand.value) ? "school.settings.note.historical" : "school.settings.note.other";
      const parts = [t(preset)];
      if (resolved.writer.handedness === "left") parts.push(t("school.settings.note.left"));
      return parts.join(" ");
    });
  }

  for (const select of controls) {
    select.addEventListener("change", () => {
      settings = { ...settings, [select.name]: select.name === "paperRotation" ? Number(select.value) : select.value };
      changed();
      if (reading) show(reading, false);
    });
  }
  find(".reset").addEventListener("click", () => {
    // The writing hand describes the child, not a recommendation.
    settings = settings.handedness ? { handedness: settings.handedness } : {};
    changed();
    if (reading) show(reading, false);
  });
  speed.addEventListener("change", changed);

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

  function begin() {
    if (elapsed >= drawing.duration) elapsed = 0;
    last = performance.now();
    frame = requestAnimationFrame(tick);
    render();
  }

  play.addEventListener("click", () => {
    if (!frame) return begin();
    pause();
    render();
  });
  step.addEventListener("click", () => {
    pause();
    elapsed = drawing.nextEnd(elapsed);
    render();
  });
  hand.addEventListener("change", () => {
    // A new hand brings its recommended mark timing and t bar. The
    // writer's hand, position and paper stay as chosen.
    const { handedness, position, paperRotation } = settings;
    settings = Object.fromEntries(Object.entries({ handedness, position, paperRotation }).filter(([, v]) => v !== undefined));
    changed();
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
    const options = request();
    let example;
    try {
      if (candidate >= 0 && inkml) {
        // A missing or invalid alignment must never block the demonstration.
        example = await player.replay({ result, candidate, inkml, ...options }).catch(() => null);
      }
      example ??= await player.replay({ text, ...options });
    } catch {
      if (id === revision) set(error, "school.player.unsupported");
      return;
    }
    if (id !== revision) return;
    replay = example;
    showSettings(replay.settings);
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
    if (animate && !matchMedia("(prefers-reduced-motion: reduce)").matches) begin();
    else render();
  }

  return { show, clear, state, get replay() { return replay; } };
}
