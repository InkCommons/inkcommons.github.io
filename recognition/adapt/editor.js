import { paths } from "./samples.js";

const get = id => document.getElementById(id);
const { t, set, translate } = window.InkCommonsI18n;
// Dictionary keys for the list names.
export const languages = { en: "editor.en", fr: "editor.fr", und: "editor.und" };
const pageSize = 10;

function preview(sample) {
  const strokes = paths(sample);
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (const stroke of strokes) {
    for (const { x, y } of stroke) {
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  const scale = 1 / Math.max((right - left) / 104, (bottom - top) / 48, 0.001);
  const x = p => (60 + (p.x - (left + right) / 2) * scale).toFixed(2);
  const y = p => (32 + (p.y - (top + bottom) / 2) * scale).toFixed(2);
  return strokes.map(s => "M" + s.map(p => x(p) + " " + y(p)).join(" ") + "l0 0").join("");
}

function row(sample, number, change) {
  const item = get("example").content.firstElementChild.cloneNode(true);
  translate(item);
  const find = selector => item.querySelector(selector);
  find("path").setAttribute("d", preview(sample));
  set(find(".meta"), () => [`#${number}`, t(languages[sample.language]), sample.excluded && t("editor.excluded")]
    .filter(Boolean).join(" · "));
  find(".truth").textContent = sample.text;
  find(".truth").lang = sample.language;
  if (sample.base) find(".base-reading bdi").textContent = sample.base;
  else set(find(".base-reading bdi"), sample.base === null ? "editor.unknown" : "editor.none");
  find(".base-reading bdi").lang = sample.language;
  if (sample.related) {
    set(find(".flag"), () => t(sample.conflict ? "editor.conflict" : "editor.repeated", { group: sample.related }));
  }
  set(item, () => t("editor.label", { number, text: sample.text }), "aria-label");
  const edit = find(".edit"), input = find("input");
  find(".rename").onclick = () => {
    input.value = sample.text;
    input.lang = sample.language;
    edit.hidden = false;
    input.select();
  };
  find(".dismiss").onclick = () => {
    edit.hidden = true;
    find(".rename").focus();
  };
  input.oninput = () => input.setCustomValidity("");
  input.onkeydown = event => {
    if (event.key === "Escape") find(".dismiss").click();
    if (event.key === "Enter") find(".apply").click();
  };
  find(".apply").onclick = () => {
    if (!input.value.trim() || /[\u0000-\u001f\ud800-\udfff\ufffe\uffff]/u.test(input.value)) {
      input.setCustomValidity(t("editor.invalid"));
    }
    if (input.reportValidity()) change(sample, "rename", input.value);
  };
  set(find(".toggle"), sample.excluded ? "editor.include" : "editor.exclude");
  find(".toggle").onclick = () => change(sample, "toggle");
  find(".remove").onclick = () => change(sample, "remove");
  return item;
}

export function createEditor(change) {
  let samples = [], page = 0;
  function show() {
    const language = get("language").value;
    const search = get("search").value.normalize().toLowerCase();
    const misread = get("misread").checked;
    const matches = [];
    let included = 0;
    for (const [index, sample] of samples.entries()) {
      if (!sample.excluded) included++;
      if (language && sample.language !== language) continue;
      if (!sample.text.normalize().toLowerCase().includes(search)) continue;
      if (misread && (sample.base === null || sample.text.normalize() === sample.base.normalize())) continue;
      matches.push(index);
    }
    page = Math.max(0, Math.min(page, Math.ceil(matches.length / pageSize) - 1));
    const start = page * pageSize;
    const visible = matches.slice(start, start + pageSize);
    get("examples").replaceChildren(...visible.map(index => row(samples[index], index + 1, change)));
    get("filters").hidden = !samples.length;
    const total = { found: matches.length, all: samples.length, included, excluded: samples.length - included };
    set(get("total"), samples.length ? () => t("editor.total", total) : "editor.empty");
    get("pages").hidden = matches.length <= pageSize;
    get("page").textContent = `${page + 1} / ${Math.ceil(matches.length / pageSize)}`;
    get("previous").disabled = page === 0;
    get("more").disabled = start + pageSize >= matches.length;
  }
  for (const id of ["language", "search", "misread"]) {
    get(id).oninput = () => { page = 0; show(); };
  }
  for (const id of ["previous", "more"]) {
    get(id).onclick = () => {
      page += id === "more" ? 1 : -1;
      show();
      get("review").focus();
    };
  }
  return (next, clear = false) => {
    samples = next;
    if (clear || !next.length) {
      get("search").value = get("language").value = "";
      get("misread").checked = false;
      page = 0;
    }
    show();
  };
}
