import { lists } from "../prompts.js";
import { createPlayer } from "./player.js";

// Deep links: ?text=été&hand=ecole&handedness=left&dots=letter&tbars=word
// &accents=lift&crossbar=rtl&position=below&paper=20&speed=1
// Keys are lowercase and stable. Values follow the replay settings in
// docs/spec/school-replay.md (InkCommons Recognition), with ltr and rtl for
// the t bar. Unknown keys and invalid values are ignored. A link overrides the
// settings remembered on this device and the preset's defaults.
const KEYS = { handedness: "handedness", dots: "dots", tbars: "tBars", accents: "accents", position: "position" };
const BARS = { auto: "auto", ltr: "left-to-right", rtl: "right-to-left" };

function fromUrl(params) {
  const settings = {};
  for (const [key, name] of Object.entries(KEYS)) {
    if (params.has(key)) settings[name] = params.get(key);
  }
  const bar = params.get("crossbar");
  if (bar) settings.crossbar = BARS[bar] ?? bar;
  if (params.has("paper")) settings.paperRotation = params.get("paper");
  return { hand: params.get("hand"), speed: params.get("speed"), settings };
}

function toUrl({ hand, speed, settings }, text) {
  const params = new URLSearchParams();
  if (text) params.set("text", text);
  params.set("hand", hand);
  for (const [key, name] of Object.entries(KEYS)) {
    if (settings[name] !== undefined) params.set(key, settings[name]);
  }
  const bar = Object.keys(BARS).find(key => BARS[key] === settings.crossbar);
  if (bar) params.set("crossbar", bar);
  if (settings.paperRotation !== undefined) params.set("paper", settings.paperRotation);
  if (speed !== "0.5") params.set("speed", speed);
  return "?" + params.toString().replace(/\+/g, "%20");
}

const params = new URLSearchParams(location.search);
const linked = ["text", "hand", "speed", "paper", "crossbar", ...Object.keys(KEYS)].some(key => params.has(key));
const word = document.querySelector("#reference");
const prompt = document.querySelector("#prompt");
const share = () => history.replaceState(null, "", toUrl(player.state(), word.value) + location.hash);
const player = createPlayer(document.querySelector(".school"), undefined, {
  initial: linked ? fromUrl(params) : undefined,
  onchange: share,
});
const linkedText = params.get("text");
// Keep the field's limit of 128 Unicode scalars.
if (linkedText?.trim()) word.value = [...linkedText].slice(0, 128).join("");

for (const [language, label] of [["fr", "Français"], ["en", "English"]]) {
  const group = document.createElement("optgroup");
  group.label = label;
  group.lang = language;
  for (const text of lists[language]) group.append(new Option(text, text));
  prompt.append(group);
}

word.addEventListener("input", () => {
  prompt.value = "";
  player.clear();
});
prompt.addEventListener("change", () => {
  if (!prompt.value) return;
  word.value = prompt.value;
  share();
  player.show({ text: word.value });
});
document.querySelector("#choose-word").addEventListener("submit", event => {
  event.preventDefault();
  share();
  player.show({ text: word.value });
});
player.show({ text: word.value }, false);
