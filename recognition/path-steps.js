// The contributor path (/recognition/path/): seven steps. A numeric series
// selects a short or long varied path. The original ?path=N links still provide
// the complete reference path. Steps 1 to 4 of that path write path-v1
// (path-prompts.js, generated in InkCommons Recognition from
// data/prompts/path-v1.toml, CC0), in list order, read by the line model.
// Steps 5 to 7 write the formulas of the broad maths diagnostic list (the
// capture page's set MATHS_SET), each step its own prompts (`step`), read by
// the maths model. The held-out lists (line-heldout-v1, maths set 4) are
// never part of the path. See docs/data/path-prompts.md there.
import { pool, steps as textSteps, prompts as textPrompts } from "./path-prompts.js";
import { sets } from "./capture/math-export.mjs?v=8";
import { drawRecord } from "./draw.js";
import { variedText, variedMaths, usesEvaluationList } from "./path-series.js?v=2";

export { pool };
/** The diagnostic list for the reference path and varied maths steps. */
export const MATHS_SET = 5;
const MATHS_STEPS = [[5, "simple"], [6, "structured"], [7, "sentences"]];

/** Every step in order: `{ step, key, kind }`, kind "text" or "maths". */
export const STEPS = [
  ...textSteps.map(({ step, key, category, parts }) => ({ step, key, kind: "text", category, parts })),
  ...MATHS_STEPS.map(([step, key]) => ({ step, key, kind: "maths" })),
];

/** The step of a link's `path` value ("1" to "7"), or null. */
export function stepOf(value) {
  return STEPS.find(s => String(s.step) === value) ?? null;
}

// The maths step's formulas, in writing order, in the shape of an Evaluate
// prompt read as a formula, with their split: a test formula's reading is
// shown only once the step is finished, never before its ink is final.
function mathsPrompts(step, series, long) {
  const set = mathsSetOf(step, series);
  const candidates = sets[set].prompts.filter(p => set === "eval" || p.step === step);
  const selected = series === null ? candidates : variedMaths(step, series, candidates, long);
  return selected.map(p => ({
    id: p.id, text: p.latex, mathml: p.mathml, category: p.category ?? p.topic, outputType: "formula", language: "und",
    split: p.split,
  }));
}

/**
 * The prompts of a step in a language ("en" or "fr"), in writing order:
 * a numeric series selects a varied set. Omit it for the original list.
 */
export function stepPrompts(step, language, series = null, long = false) {
  const found = STEPS.find(s => s.step === step);
  if (!found) return [];
  if (found.kind === "maths") return mathsPrompts(step, series, long);
  if (series !== null) return variedText(step, language, series, long);
  return textPrompts.filter(p => p.step === step && (p.language === "und" || p.language === language))
    .map(({ id, category, language: lang, outputType, text, part }) => ({ id, category, language: lang, outputType, text, part }));
}

/** Whether a step can be written on this site: it has prompts. */
export const available = step => stepPrompts(step, "en").length > 0;

/** The maths set a maths step exports to, or null for a text step. */
export function mathsSetOf(step, series = null) {
  if (STEPS.find(s => s.step === step)?.kind !== "maths") return null;
  return usesEvaluationList(step, series) ? "eval" : MATHS_SET;
}

/**
 * The manifest's record of a text step's run (writeCaptureZip `draw`): the
 * actual pool, category, seed and all ids, including skipped prompts.
 * Only the complete reference steps use the path-v1 contract.
 */
export function pathDrawRecord(step, prompts, series = null) {
  const { category } = STEPS.find(s => s.step === step);
  if (series !== null) return drawRecord({ category, seed: series }, prompts);
  return { pool: pool.pool, version: pool.version, sha256: pool.sha256, category, seed: 0,
    count: prompts.length, ids: prompts.map(p => p.id) };
}

/** The run's `set` in the manifest's run summary: `path-<key>`. */
export const runSet = (step, series = null, long = false) => "path-" + STEPS.find(s => s.step === step).key +
  (series === null ? "" : long ? "-long" : "-varied");

/**
 * Fill an <ol> with the seven steps: the current one marked with
 * aria-current, those with a run kept in My session on this device marked
 * as written. `link(step)` gives each step's address, or null for none.
 */
export function renderProgress(list, { current = null, written = new Set(), link = () => null }) {
  const { set, t } = window.InkCommonsI18n;
  list.replaceChildren();
  for (const { step, key } of STEPS) {
    const item = document.createElement("li");
    item.dataset.step = String(step);
    if (written.has(step)) item.classList.add("written");
    const href = link(step);
    const label = document.createElement(href && step !== current ? "a" : "span");
    if (href && step !== current) label.href = href;
    if (step === current) label.setAttribute("aria-current", "step");
    set(label, () => t("path.progress.step", { step, title: t("path.step." + key) }) +
      (written.has(step) ? " " + t("path.progress.written") : ""));
    item.append(label);
    list.append(item);
  }
}

/** Older sessions have no series and belong to the full reference path. */
export const writtenSteps = (session, series = null, language = null, long = false) => new Set((session?.runs ?? [])
  .filter(run => run.path && (run.series ?? null) === series && !!run.longPath === long &&
    (series === null || !language || run.path >= 5 || run.lang === language)).map(run => run.path));
