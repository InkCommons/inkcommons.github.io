import { createPad } from "../pad.js";
import { lists } from "../prompts.js";
import { writeCaptureZip } from "../demo/collection.mjs";

const get = id => document.getElementById(id);
const list = get("list");
const custom = get("custom");
const reference = get("reference");
const pad = createPad(get("pad"), changed);
let prompts = [];
let index = 0;
const samples = [];
let downloadURL;

// Keep references on a single TSV line and reject characters outside XML 1.0.
const invalid = /[\u0000-\u001f\ud800-\udfff\ufffe\uffff]/u;

function preview() {
  const pasted = list.value === "custom";
  get("paste").hidden = !pasted;
  prompts = pasted ? custom.value.split(/[,\n]/).map(s => s.trim()).filter(Boolean) : lists[list.value];
  const count = prompts.length;
  const error = prompts.some(word => invalid.test(word)) ? "Remove tabs and control characters." :
    count > 65532 ? "Use a shorter list for ZIP export." : "";
  get("start").disabled = !!error || !count;
  const first = prompts.slice(0, 5).join(" · ");
  const summary = count === 1 ? "1 word" : `${count} words`;
  get("preview").textContent = error || (first && `${summary} · ${first}${count > 5 ? " …" : ""}`);
}

function changed() {
  const canEdit = pad.strokes.length > 0 && !pad.drawing;
  const error = invalid.test(reference.value) ? "Remove tabs and control characters." :
    !reference.value.trim() && canEdit ? "Enter the word you wrote." : "";
  get("error").textContent = error;
  get("undo").disabled = get("clear").disabled = !canEdit;
  get("confirm").disabled = !canEdit || !!error;
  get("skip").disabled = pad.drawing;
}

function showPrompt() {
  const done = index === prompts.length;
  get("editor").hidden = done;
  get("position").textContent = done ? "" : `Word ${index + 1} of ${prompts.length} · Write`;
  get("word").textContent = done ? "List complete" : prompts[index];
  get("word").lang = done ? "en" : list.value === "custom" ? "und" : list.value;
  reference.value = prompts[index] ?? "";
  pad.reset();
  get("counts").textContent = `${samples.length} confirmed · ${index - samples.length} skipped`;
  get("export").disabled = !samples.length;
  get("task").focus();
}

list.addEventListener("change", preview);
custom.addEventListener("input", preview);
preview();
get("start").addEventListener("click", () => {
  get("setup").hidden = true;
  get("session").hidden = false;
  showPrompt();
});
get("undo").addEventListener("click", pad.undo);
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

get("export").addEventListener("click", () => {
  revokeDownload();
  get("export-error").textContent = "";
  try {
    downloadURL = URL.createObjectURL(writeCaptureZip({
      list: list.value, device: get("device").value, samples,
    }));
    const link = document.createElement("a");
    link.href = downloadURL;
    link.download = "inkcommons-capture.zip";
    link.click();
  } catch {
    get("export-error").textContent = "Couldn’t create the ZIP. Your session is still here.";
  }
});

get("delete").addEventListener("click", () => {
  if (!window.confirm("Delete all ink, references and custom prompts in this tab? Downloads will remain.")) return;
  revokeDownload();
  samples.length = 0;
  index = 0;
  custom.value = "";
  reference.value = "";
  get("word").textContent = "";
  list.value = "fr";
  get("device").value = "unspecified";
  get("session").hidden = true;
  pad.reset();
  get("setup").hidden = false;
  get("position").textContent = "";
  get("counts").textContent = "";
  get("export").disabled = true;
  get("export-error").textContent = "";
  preview();
  list.focus();
});
