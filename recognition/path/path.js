// The contributor path: the seven steps (../path-steps.js), each with what it
// asks, how many prompts, a link to write it on the Evaluate page and, for
// the text steps, the selected prompts written by the cursive player in a
// school hand. A step whose run is kept in My session (the Evaluate page's
// session, in this browser) is marked as written. This page stores nothing.
import { STEPS, stepPrompts, available, writtenSteps } from "../path-steps.js?v=3";
import { newSeed, parseSeed } from "../draw.js";
import { mathml } from "../math-display.mjs";
import { savedSession } from "../evaluate/session.js?v=5";
import { displayText } from "../locale-numbers.mjs";

const get = id => document.getElementById(id);
const { t, set } = window.InkCommonsI18n;
const params = new URLSearchParams(location.search);
const local = params.has("local");
const pageLang = () => window.InkCommonsI18n.lang === "fr" ? "fr" : "en";
let kept = [];
const mode = get("path-mode");
const refresh = get("path-refresh");
const language = get("path-language");
let chosenLanguage = ["en", "fr"].includes(params.get("lang"));
language.value = chosenLanguage ? params.get("lang") : pageLang();
const linked = params.get("series");
let selection = parseSeed(linked) ?? newSeed();
mode.value = linked === "fixed" ? "fixed" : params.get("length") === "long" ? "long" : "varied";
const longPath = () => mode.value === "long";
const series = () => mode.value === "fixed" ? null : selection;

// The cursive player writes up to 128 characters: the step's prompts as
// shown in the page language, as many as fit.
function cursiveLink(prompts) {
  const lang = pageLang();
  let text = "";
  for (const p of prompts) {
    const shown = displayText(p.text, lang, p.language);
    const next = text ? text + "  " + shown : shown;
    if (next.length > 128) break;
    text = next;
  }
  const query = new URLSearchParams({ text, hand: "ecole", ruling: "seyes", autoplay: "1" });
  return "../../cursive/?" + query;
}

const evaluateLink = step => "../evaluate/?" + new URLSearchParams({ path: String(step), lang: language.value,
  ...(series() === null ? {} : { series: String(selection) }), ...(longPath() ? { length: "long" } : {}),
  ...(local ? { local: "" } : {}) });

function example(prompts, maths) {
  const box = document.createElement("div");
  box.className = "path-example";
  const first = prompts[0];
  if (maths) {
    const formula = mathml(first.mathml, { lang: pageLang(), latex: first.text });
    box.append(formula ?? first.text);
  } else {
    box.lang = language.value;
    box.textContent = [first, prompts[1], prompts.at(-1)]
      .map(p => displayText(p.text, pageLang(), p.language)).join("  ·  ");
  }
  return box;
}

function render() {
  const varied = series() !== null;
  const written = writtenSteps({ runs: kept }, series(), language.value, longPath());
  refresh.hidden = !varied;
  set(get("path-description"), "path." + mode.value + ".help");
  const exporter = get("path-export");
  exporter.hidden = !kept.length;
  exporter.querySelector("a").href = "../evaluate/?" + new URLSearchParams({ export: "session", lang: pageLang(), ...(local ? { local: "" } : {}) });
  const last = kept.at(-1);
  const lastSeries = last?.series ?? null;
  const previous = get("previous");
  previous.hidden = !last || (lastSeries === series() && !!last.longPath === longPath() && last.lang === language.value);
  previous.querySelector("a").href = "?" + new URLSearchParams({ series: String(lastSeries ?? "fixed"),
    lang: last?.lang ?? language.value, ...(last?.longPath ? { length: "long" } : {}), ...(local ? { local: "" } : {}) });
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
    // The cards are replaced on every draw and language change. Do not
    // register detached cards for later translations.
    title.textContent = t("path.progress.step", { step, title: t("path.step." + key) });
    const what = document.createElement("p");
    what.textContent = t("path.step." + key + (varied && [1, 2, 4].includes(step) ? ".varied" : ".p"));
    const meta = document.createElement("p");
    meta.className = "path-meta";
    const prompts = stepPrompts(step, language.value, series(), longPath());
    const countKey = (varied ? "path.varied." : "path.count.") + (kind === "maths" ? "formulas" : "prompts");
    meta.textContent = (ready ? t(countKey, { count: prompts.length }) : t("path.unavailable")) +
      (written.has(step) ? " · " + t("path.written") : "");
    item.append(title, what, meta);
    if (ready && varied) item.append(example(prompts, kind === "maths"));
    const actions = document.createElement("div");
    actions.className = "controls";
    if (ready) {
      const start = document.createElement("a");
      start.className = "button" + (written.has(step) ? "" : " primary");
      start.href = evaluateLink(step);
      start.setAttribute("aria-describedby", title.id);
      start.textContent = t(written.has(step) ? "path.again" : "path.start", { step });
      actions.append(start);
    }
    // The prompts written in school cursive, stroke by stroke (the cursive
    // player, autoplay). Formulas: the handwritten formula page.
    const model = document.createElement("a");
    model.className = "button";
    model.href = kind === "maths" ? "../../cursive/formulas/" : cursiveLink(prompts);
    model.setAttribute("aria-describedby", title.id);
    model.textContent = t(kind === "maths" ? "path.model.maths" : "path.model");
    actions.append(model);
    item.append(actions);
    list.append(item);
  }
  const total = STEPS.length, done = STEPS.filter(s => written.has(s.step)).length;
  set(get("progress"), () => t(varied ? "path.progress.varied" : "path.progress", { done, total }));
}

function update() {
  const url = new URL(location.href);
  url.searchParams.set("series", String(series() ?? "fixed"));
  if (longPath()) url.searchParams.set("length", "long");
  else url.searchParams.delete("length");
  if (chosenLanguage) url.searchParams.set("lang", language.value);
  set(get("path-status"), "");
  history.replaceState(history.state, "", url);
  render();
}
mode.addEventListener("change", update);
language.addEventListener("change", () => {
  chosenLanguage = true;
  update();
});
refresh.addEventListener("click", () => {
  selection = (selection + 1) >>> 0;
  update();
  set(get("path-status"), () => t("path.updated", { example: get("steps").querySelector(".path-example").textContent }));
});
window.addEventListener("inkcommons-language", () => {
  if (!chosenLanguage) language.value = pageLang();
  render();
});
render();
// Back navigation can restore an overview from before the last save.
function showSaved() {
  savedSession().then(session => {
    kept = (session?.runs ?? []).filter(run => run.path).map(({ path, series, lang, longPath }) => ({ path, series, lang, longPath }));
    render();
  }, () => {});
}
window.addEventListener("pageshow", event => { if (event.persisted) showSaved(); });
showSaved();

