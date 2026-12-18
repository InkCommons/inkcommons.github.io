import { createPad } from "../pad.js";
import { lists } from "../prompts.js";
import { writeCaptureZip } from "../demo/collection.mjs";

const get = id => document.getElementById(id);
const { t, set } = window.InkCommonsI18n;
const list = get("list");
const custom = get("custom");
const reference = get("reference");
const named = get("named");
const nameInput = get("name");
const evaluation = get("evaluation");
const training = get("training");
const pad = createPad(get("pad"), changed);
let prompts = [];
let index = 0;
const samples = [];
let downloadURL;
// The prompt list follows the interface language until the writer picks one.
let chosen = false;
list.value = window.InkCommonsI18n.lang;

// Keep references on a single TSV line and reject characters outside XML 1.0.
const invalid = /[\u0000-\u001f\ud800-\udfff\ufffe\uffff]/u;

function preview() {
  const pasted = list.value === "custom";
  get("paste").hidden = !pasted;
  prompts = pasted ? custom.value.split(/[,\n]/).map(s => s.trim()).filter(Boolean) : lists[list.value];
  const count = prompts.length;
  const error = prompts.some(word => invalid.test(word)) ? "capture.invalid" :
    count > 65532 ? "capture.long" : "";
  get("start").disabled = !!error || !count;
  const first = prompts.slice(0, 5).join(" · ");
  const more = count > 5 ? " …" : "";
  set(get("preview"), error || (first && (() => `${t("capture.words", { count })} · ${first}${more}`)));
}

function changed() {
  const canEdit = pad.strokes.length > 0 && !pad.drawing;
  const error = invalid.test(reference.value) ? "capture.invalid" :
    !reference.value.trim() && canEdit ? "capture.empty" : "";
  set(get("error"), error);
  get("undo").disabled = get("clear").disabled = !canEdit;
  get("confirm").disabled = !canEdit || !!error;
  get("skip").disabled = pad.drawing;
}

// Spaces are tidied here. collection.mjs checks the rest and never tests for a real name.
const creditName = () => nameInput.value.trim().replace(/\s+/gu, " ");

// Neither use is required: with none ticked the ZIP is a personal export.
// Training is an extra on top of evaluation, never on its own.
function consent() {
  get("name-field").hidden = !named.checked;
  training.disabled = !evaluation.checked;
  if (!evaluation.checked) training.checked = false;
  set(get("purpose"), evaluation.checked ? "" : "capture.personal");
  const missing = named.checked && !creditName() ? "capture.export.name" : "";
  set(get("export-hint"), samples.length ? missing : "");
  get("export").disabled = !samples.length || !!missing;
}

function contributor() {
  const uses = { evaluation: evaluation.checked, training: training.checked };
  return named.checked ? { credit: "named", name: creditName(), uses } : { credit: "anonymous", uses };
}

function showPrompt() {
  const done = index === prompts.length;
  get("editor").hidden = done;
  const position = { number: index + 1, total: prompts.length };
  set(get("position"), done ? "" : () => t("capture.position", position));
  if (done) set(get("word"), "capture.complete");
  else {
    set(get("word"), null);
    get("word").textContent = prompts[index];
  }
  get("word").lang = done ? window.InkCommonsI18n.lang : list.value === "custom" ? "und" : list.value;
  reference.value = prompts[index] ?? "";
  pad.reset();
  const counts = { confirmed: samples.length, skipped: index - samples.length };
  set(get("counts"), () => t("capture.counts", counts));
  consent();
  get("task").focus();
}

list.addEventListener("change", () => {
  chosen = true;
  preview();
});
window.addEventListener("inkcommons-language", () => {
  const lang = window.InkCommonsI18n.lang;
  if (!get("setup").hidden && !chosen && list.value !== lang) {
    list.value = lang;
    preview();
  }
  if (get("word").textContent && get("editor").hidden) get("word").lang = lang;
});
custom.addEventListener("input", preview);
preview();
get("start").addEventListener("click", () => {
  get("setup").hidden = true;
  get("session").hidden = false;
  showPrompt();
});
get("undo").addEventListener("click", pad.undo);
// Ctrl+Z or Cmd+Z removes the last stroke, except while typing in a field.
document.addEventListener("keydown", event => {
  if (!(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey || event.key.toLowerCase() !== "z") return;
  if (event.target.closest("input, textarea, select, [contenteditable]")) return;
  if (get("undo").disabled) return;
  event.preventDefault();
  get("undo").click();
});

get("clear").addEventListener("click", () => pad.reset());
reference.addEventListener("input", changed);
get("skip").addEventListener("click", () => {
  index++;
  showPrompt();
});
get("confirm").addEventListener("click", () => {
  samples.push({ prompt: prompts[index], text: reference.value, strokes: pad.strokes });
  index++;
  showPrompt();
});

function revokeDownload() {
  if (downloadURL) URL.revokeObjectURL(downloadURL);
  downloadURL = null;
}

for (const input of [get("anonymous"), named, evaluation, training]) input.addEventListener("change", () => {
  set(get("name-error"), "");
  consent();
});
nameInput.addEventListener("input", () => {
  set(get("name-error"), "");
  consent();
});

get("export").addEventListener("click", () => {
  revokeDownload();
  set(get("export-error"), "");
  set(get("name-error"), "");
  try {
    downloadURL = URL.createObjectURL(writeCaptureZip({
      list: list.value, device: get("device").value, contributor: contributor(), samples,
    }));
    const link = document.createElement("a");
    link.href = downloadURL;
    link.download = "inkcommons-capture.zip";
    link.click();
  } catch (error) {
    if (/contributor name/.test(error.message)) {
      set(get("name-error"), "capture.name.invalid");
      nameInput.focus();
    } else set(get("export-error"), "capture.zip");
  }
});

get("delete").addEventListener("click", () => {
  if (!window.confirm(t("capture.delete"))) return;
  revokeDownload();
  samples.length = 0;
  index = 0;
  custom.value = "";
  reference.value = "";
  set(get("word"), "");
  chosen = false;
  list.value = window.InkCommonsI18n.lang;
  get("device").value = "unspecified";
  get("anonymous").checked = true;
  nameInput.value = "";
  evaluation.checked = training.checked = false;
  set(get("name-error"), "");
  get("session").hidden = true;
  pad.reset();
  get("setup").hidden = false;
  set(get("position"), "");
  set(get("counts"), "");
  consent();
  set(get("export-error"), "");
  preview();
  list.focus();
});
