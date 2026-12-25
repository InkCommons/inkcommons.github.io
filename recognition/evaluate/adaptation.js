// The optional "Adapt to my handwriting" step of the evaluate page, and the
// collapsed "Personal adapter" section. It replaces the former Adapt page.
//
// After a run, the writer can rebuild a personal writer head (ADR 0018) from
// the samples just written (ADR 0019): a quarter of them, rounded up, are
// held out by a seeded draw and never train it, so the "after" score is
// measured on ink the adapter has not seen. Every sample is then read again
// with the adapter, with the same reading type and decoding as before, and
// the page shows both readings and scores side by side. An adapter loaded
// from this browser or an .icwa file was trained on none of these samples:
// they are all held out.
//
// The adapter (.icwa) is personal: it can be downloaded, saved in this
// browser, loaded and reset, but it never goes in a contribution ZIP. Only
// its SHA-256 and each sample's split go there, with the adapted reading.
import { score } from "./score.mjs";
import { deleteAdapters, deleteExamples } from "./adapter-store.js";

const get = id => document.getElementById(id);
const { t, set, number } = window.InkCommonsI18n;
const percent = value => number(value, { style: "percent", maximumFractionDigits: 1 }).replace(" %", " %");

/** Held-out samples for a run of `count` written samples. */
export const holdoutFor = count => Math.ceil(count / 4);
export const MIN_SAMPLES = 4;

/**
 * `run()` returns { lang, samples: [{ prompt, strokes, outputType, reading, language }] }
 * for the written samples of the finished run, in order. `changed()` is
 * called when the adapted readings change (export state).
 */
export function createAdaptation({ local, run, changed }) {
  let worker = null, revision = 0, jobId = null, busy = false;
  // { adapter, trained, split: ["train" | "heldout"], readings: [{ text, decoding }], model }
  let state = null;
  let pending = new Map();

  function request(action, data = {}) {
    if (!worker) {
      worker = new Worker(new URL("./adapt-worker.js?v=page396", import.meta.url), { type: "module" });
      worker.onmessage = receive;
      worker.onerror = () => fail("evaluate.adapt.failed");
    }
    const id = ++revision;
    worker.postMessage({ action, revision: id, ...data });
    return new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
  }

  function receive({ data }) {
    if (data.jobId) return progress(data);
    const waiter = pending.get(data.revision);
    if (!waiter) return;
    pending.delete(data.revision);
    if (data.error) {
      const error = new Error(data.error);
      error.name = data.error;
      waiter.reject(error);
    } else waiter.resolve(data);
  }

  // Start the worker for the run's language: the base model and a fresh head.
  async function ready() {
    await request("start", { local, language: run().lang });
  }

  function controls() {
    const { samples } = run();
    const few = samples.length < MIN_SAMPLES;
    get("adapt").disabled = busy || few;
    get("adapt-cancel").hidden = get("adapt-progress").hidden = !jobId;
    for (const id of ["adapter-export", "adapter-save", "adapter-reset"]) get(id).disabled = busy || !state;
    for (const id of ["adapter-load", "adapter-import", "adapter-delete"]) get(id).disabled = busy;
    const held = holdoutFor(samples.length);
    set(get("adapt-plan"), few ? () => t("evaluate.adapt.few", { min: MIN_SAMPLES }) :
      () => t("evaluate.adapt.plan", { train: samples.length - held, heldout: held }));
  }

  function fail(key) {
    busy = false;
    jobId = null;
    set(get("adapt-status"), key);
    controls();
  }

  function progress(data) {
    if (data.jobId !== jobId) return;
    if (data.progress) {
      const { completed, total, evaluating } = data.progress;
      get("adapt-progress").max = total;
      get("adapt-progress").value = completed;
      set(get("adapt-status"), () => t(evaluating ? "evaluate.adapt.testing" : "evaluate.adapt.training", { completed, total }));
      return;
    }
    jobId = null;
    if (data.error) {
      return fail(data.error === "AbortError" ? "evaluate.adapt.cancelled" :
        data.error === "DuplicateInk" ? "evaluate.adapt.duplicate" : "evaluate.adapt.failed");
    }
    const heldout = new Set(data.report.holdout);
    readWith(data.adapter, true, run().samples.map((_, i) => (heldout.has(i) ? "heldout" : "train")));
  }

  // Read every sample with the current adapter and show before and after.
  async function readWith(adapter, trained, split) {
    busy = true;
    set(get("adapt-status"), "evaluate.adapt.reading");
    controls();
    try {
      const { samples } = run();
      const { readings, model } = await request("read", {
        samples: samples.map(({ strokes, outputType }) => ({ strokes: strokes.map(s => s.points), outputType })),
      });
      state = { adapter, trained, split, readings, model };
      busy = false;
      set(get("adapt-status"), trained ? "evaluate.adapt.done" : "evaluate.adapt.loaded");
      render();
      controls();
    } catch {
      state = null;
      fail("evaluate.adapt.failed");
      render();
    }
    changed();
  }

  // Scores before and after, on the held-out samples (the measure) and on
  // the training samples (for information only: the adapter saw them).
  function scores(part) {
    const { samples } = run();
    const indices = samples.map((_, i) => i).filter(i => state.split[i] === part);
    const items = reading => indices.map(i => ({ truth: samples[i].prompt, reading: reading(i) }));
    return {
      count: indices.length,
      before: score(items(i => samples[i].reading)),
      after: score(items(i => state.readings[i].text)),
    };
  }

  function render() {
    get("adapt-report").hidden = !state;
    const body = get("adapt-table").tBodies[0];
    body.replaceChildren();
    if (!state) {
      changed();
      return;
    }
    const { samples, lang } = run();
    const parts = { heldout: scores("heldout"), train: scores("train") };
    set(get("adapt-split"), state.trained ?
      () => t("evaluate.adapt.split", { train: parts.train.count, heldout: parts.heldout.count }) :
      () => t("evaluate.adapt.split.loaded", { heldout: parts.heldout.count }));
    for (const part of ["heldout", "train"]) {
      const { count, before, after } = parts[part];
      get(`adapt-${part}`).hidden = !count;
      if (!count) continue;
      set(get(`adapt-${part}-before`), () => t("evaluate.adapt.score", { exact: before.exact, count, cer: percent(before.cer) }));
      set(get(`adapt-${part}-after`), () => t("evaluate.adapt.score", { exact: after.exact, count, cer: percent(after.cer) }));
    }
    const { before, after } = parts.heldout;
    set(get("adapt-verdict"), !parts.heldout.count ? "" :
      after.exact > before.exact || (after.exact === before.exact && after.cer < before.cer) ? "evaluate.adapt.better" :
      after.exact === before.exact && after.cer === before.cer ? "evaluate.adapt.same" : "evaluate.adapt.worse");
    samples.forEach((sample, i) => {
      const tr = body.insertRow();
      tr.dataset.split = state.split[i];
      tr.insertCell().textContent = number(i + 1);
      const cell = (text, lang) => {
        const bdi = document.createElement("bdi");
        bdi.lang = lang;
        bdi.textContent = text;
        if (!text) set(bdi, "evaluate.nothing");
        tr.insertCell().append(bdi);
      };
      const language = sample.language === "und" ? "und" : lang;
      cell(sample.prompt, language);
      cell(sample.reading, language);
      cell(state.readings[i].text, language);
      const split = tr.insertCell();
      set(split, "evaluate.adapt.split." + state.split[i]);
      split.className = "split";
    });
    changed();
  }

  get("adapt").addEventListener("click", async () => {
    const { samples } = run();
    if (samples.length < MIN_SAMPLES || busy) return;
    busy = true;
    state = null;
    render();
    set(get("adapt-status"), "evaluate.adapt.preparing");
    controls();
    try {
      await ready();
    } catch {
      return fail("evaluate.adapt.unavailable");
    }
    jobId = crypto.randomUUID();
    get("adapt-progress").removeAttribute("value");
    controls();
    get("adapt-cancel").focus();
    worker.postMessage({
      action: "rebuild", jobId, holdout: holdoutFor(samples.length),
      samples: samples.map(({ strokes, prompt }) => ({ ink: strokes.map(s => s.points), text: prompt })),
    });
  });
  get("adapt-cancel").addEventListener("click", () => {
    if (jobId) worker.postMessage({ action: "cancel", jobId });
  });

  // Personal adapter: download, save, load, import, reset, delete.
  async function act(action, data, done) {
    busy = true;
    set(get("adapter-status"), "");
    controls();
    try {
      await ready();
      const result = await request(action, data);
      busy = false;
      await done(result);
    } catch (error) {
      busy = false;
      set(get("adapter-status"), error.name === "OutdatedAdapter" ? "evaluate.adapter.outdated" : "evaluate.adapter.failed");
    }
    controls();
  }
  get("adapter-export").addEventListener("click", () => act("export", {}, ({ file }) => {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(file);
    link.download = file.name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    set(get("adapter-status"), "evaluate.adapter.exported");
  }));
  get("adapter-save").addEventListener("click", () => act("save", {}, () => set(get("adapter-status"), "evaluate.adapter.saved")));
  get("adapter-load").addEventListener("click", () => act("load", {}, async data => {
    if (data.missing) return set(get("adapter-status"), data.outdated ? "evaluate.adapter.outdated" : "evaluate.adapter.missing");
    await readWith(data.adapter, false, run().samples.map(() => "heldout"));
    set(get("adapter-status"), "evaluate.adapter.loaded");
  }));
  get("adapter-import").addEventListener("click", () => get("adapter-file").click());
  get("adapter-file").addEventListener("change", event => {
    const [file] = event.target.files;
    event.target.value = "";
    if (file) act("import", { file }, async data => {
      await readWith(data.adapter, false, run().samples.map(() => "heldout"));
      set(get("adapter-status"), "evaluate.adapter.imported");
    });
  });
  get("adapter-reset").addEventListener("click", () => act("reset", {}, () => {
    state = null;
    set(get("adapt-status"), "");
    render();
    set(get("adapter-status"), "evaluate.adapter.resetDone");
  }));
  get("adapter-delete").addEventListener("click", async () => {
    if (!confirm(t("evaluate.adapter.confirmDelete"))) return;
    busy = true;
    controls();
    try {
      await Promise.all([deleteAdapters(), deleteExamples()]);
      set(get("adapter-status"), "evaluate.adapter.deleted");
    } catch {
      set(get("adapter-status"), "evaluate.adapter.failed");
    }
    busy = false;
    controls();
  });

  return {
    /** Show the step for a finished run. */
    show() {
      state = null;
      set(get("adapt-status"), "");
      set(get("adapter-status"), "");
      render();
      controls();
    },
    /** End the step: a new run starts without adapter or worker. */
    stop() {
      if (jobId) worker?.postMessage({ action: "cancel", jobId });
      worker?.terminate();
      worker = null;
      jobId = null;
      busy = false;
      state = null;
      for (const { reject } of pending.values()) reject(new Error("stopped"));
      pending = new Map();
    },
    /** The adapted reading fields of sample i (without errors), or null. */
    reading(i) {
      if (!state) return null;
      return { text: state.readings[i].text, decoding: state.readings[i].decoding, model: state.model,
        adapter: state.adapter, split: state.split[i] };
    },
  };
}
