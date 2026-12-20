// The contributor path: the seven steps (../path-steps.js), each with what it
// asks, how many prompts, a link to write it on the Evaluate page and, for
// the text steps, the step's prompts written by the cursive player in a
// school hand. A step whose run is kept in My session (the Evaluate page's
// session, in this browser) is marked as written. This page stores nothing.
import { STEPS, stepPrompts, available, writtenSteps } from "../path-steps.js";
import { savedSession } from "../evaluate/session.js?v=5";
import { displayText } from "../locale-numbers.mjs";

const get = id => document.getElementById(id);
const { t, set } = window.InkCommonsI18n;
const local = new URLSearchParams(location.search).has("local");
const pageLang = () => window.InkCommonsI18n.lang === "fr" ? "fr" : "en";
let written = new Set();

// The cursive player writes up to 128 characters: the step's prompts as
// shown in the page language, as many as fit.
function cursiveLink(step) {
  const lang = pageLang();
  let text = "";
  for (const p of stepPrompts(step, lang)) {
    const shown = displayText(p.text, lang, p.language);
    const next = text ? text + "  " + shown : shown;
    if (next.length > 128) break;
    text = next;
  }
  const query = new URLSearchParams({ text, hand: "ecole", ruling: "seyes", autoplay: "1" });
  return "../../cursive/?" + query;
}

const evaluateLink = step => "../evaluate/?" + new URLSearchParams({ path: String(step), lang: pageLang(), ...(local ? { local: "" } : {}) });

function render() {
  const exporter = get("path-export");
  exporter.hidden = !written.size;
  exporter.querySelector("a").href = "../evaluate/?" + new URLSearchParams({ export: "session", lang: pageLang(), ...(local ? { local: "" } : {}) });
  const list = get("steps");
  list.replaceChildren();
  for (const { step, key, kind } of STEPS) {
    const item = document.createElement("li");
    item.className = "path-step";
    item.dataset.step = String(step);
    const ready = available(step);
    item.classList.toggle("unavailable", !ready);
    item.classList.toggle("written", written.has(step));
    const title = document.createElement("h3");
    title.id = "step-" + step;
    set(title, () => t("path.progress.step", { step, title: t("path.step." + key) }));
    const what = document.createElement("p");
    set(what, "path.step." + key + ".p");
    const meta = document.createElement("p");
    meta.className = "path-meta";
    const count = stepPrompts(step, pageLang()).length;
    set(meta, () => (ready ? t(kind === "maths" ? "path.count.formulas" : "path.count.prompts", { count }) : t("path.unavailable")) +
      (written.has(step) ? " · " + t("path.written") : ""));
    item.append(title, what, meta);
    const actions = document.createElement("div");
    actions.className = "controls";
    if (ready) {
      const start = document.createElement("a");
      start.className = "button" + (written.has(step) ? "" : " primary");
      start.href = evaluateLink(step);
      start.setAttribute("aria-describedby", title.id);
      set(start, () => t(written.has(step) ? "path.again" : "path.start", { step }));
      actions.append(start);
    }
    // The prompts written in school cursive, stroke by stroke (the cursive
    // player, autoplay). Formulas: the handwritten formula page.
    const model = document.createElement("a");
    model.className = "button";
    model.href = kind === "maths" ? "../../cursive/formulas/" : cursiveLink(step);
    model.setAttribute("aria-describedby", title.id);
    set(model, kind === "maths" ? "path.model.maths" : "path.model");
    actions.append(model);
    item.append(actions);
    list.append(item);
  }
  const total = STEPS.length, done = STEPS.filter(s => written.has(s.step)).length;
  set(get("progress"), () => t("path.progress", { done, total }));
}

window.addEventListener("inkcommons-language", render);
render();
// The steps kept in My session, read once; nothing is written.
savedSession().then(session => {
  written = writtenSteps(session);
  render();
}, () => {});

