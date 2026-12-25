// Adapt the model to the writer, on the evaluate page. One writer head
// (ADR 0018) for the run's language: rebuilt from the run's samples with a
// seeded held-out part (ADR 0019), or loaded from this browser or an .icwa
// file. Then read every sample with it, with the same reading type and
// decoding as the evaluate page's base readings, so before and after compare.
import { loadMathReader, loadRecognizer, modelInfo } from "../demo/model.js?v=page396";
import { exportAdapterFile, importAdapterFile } from "../demo/persistence.mjs";
import { profile, withStore } from "./adapter-store.js";

// Rebuild settings, as on the former Adapt page (README, "Rebuild adapter").
export const REBUILD = { seed: 1729, epochs: 1, learningRate: 0.003 };

let local, language, model, writer, mirror = null, version = null, job = null;

async function sha256(blob) {
  const digest = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
}

// The adapter's checksum: SHA-256 of the .icwa file it exports to.
async function checksum() {
  return sha256(await exportAdapterFile(writer));
}

function forget() {
  mirror?.dispose();
  mirror = null;
}

// Same decoding as ../demo/worker.js for each reading type.
function decoding(options, outputType) {
  if (outputType === "auto" || outputType === "text") return { ...options, outputType };
  const { languages, maxCandidates } = options;
  return { languages, maxCandidates, outputType };
}

// Inline maths and alphanumeric read with the maths LM: copy the writer's
// head into an adapter of that reader (import clears only optimiser state).
async function readerFor(outputType) {
  if (outputType !== "inline-math" && outputType !== "alphanumeric") {
    return { reader: writer, languageModel: outputType === "number" ? null : `lm/${language}-4.lm` };
  }
  let math;
  try {
    math = await loadMathReader(local);
  } catch {
    return { reader: writer, languageModel: null };
  }
  if (!mirror) {
    const copy = await math.createAdapter();
    try {
      await copy.importBytes(await writer.exportBytes());
      mirror = copy;
    } catch (error) {
      copy.dispose();
      throw error;
    }
  }
  return { reader: mirror, languageModel: "lm/math-5.lm" };
}

async function run(data) {
  switch (data.action) {
    case "start": {
      if (writer && data.language === language && data.local === local) return { baseHash: writer.baseHash };
      forget();
      writer?.dispose?.();
      local = data.local;
      language = data.language;
      model = await loadRecognizer(local, language);
      writer = await model.reader.createAdapter();
      version = null;
      return { baseHash: writer.baseHash };
    }
    case "read": {
      // Each sample read with the writer's head, as the base read it.
      const readings = [];
      for (const { strokes, outputType } of data.samples) {
        const { reader, languageModel } = await readerFor(outputType);
        const settings = decoding(model.options, outputType);
        const { candidates } = await reader.recognize(strokes, settings);
        readings.push({ text: candidates[0]?.text ?? "", decoding: { ...settings, languageModel } });
      }
      return { readings, model: modelInfo(local) };
    }
    case "reset":
      forget();
      await writer.reset();
      return;
    case "export":
      return { file: await exportAdapterFile(writer) };
    case "save":
      version = await withStore(store => store.save(profile, writer, version));
      return;
    case "load":
      return withStore(async store => {
        const loaded = await store.load(profile, writer);
        if (loaded === null) {
          // Adapters are bound to one base model (ADR 0018).
          const outdated = (await store.list())
            .some(entry => entry.profile === profile && entry.baseHash !== writer.baseHash);
          return { missing: true, outdated };
        }
        version = loaded;
        forget();
        return { missing: false, adapter: await checksum() };
      });
    case "import":
      if (await otherBase(data.file)) {
        const error = new Error("Adapter for another base model");
        error.name = "OutdatedAdapter";
        throw error;
      }
      await importAdapterFile(writer, data.file);
      forget();
      return { adapter: await checksum() };
  }
  throw new Error("Unknown action");
}

// An .icwa v1 file names its base weights at bytes 8–40 (ADR 0018).
async function otherBase(file) {
  if (!(file instanceof Blob) || file.size < 40) return false;
  const head = new Uint8Array(await file.slice(0, 40).arrayBuffer());
  const magic = [0x49, 0x43, 0x57, 0x41, 1, 0, 0, 0]; // "ICWA", version 1
  if (magic.some((byte, i) => head[i] !== byte)) return false;
  const hash = Array.from(head.slice(8, 40), b => b.toString(16).padStart(2, "0")).join("");
  return hash !== writer.baseHash;
}

// Rebuild a fresh head from the run's samples, seeded, holding `holdout` of
// them out (their indices come back in the report). The live writer takes
// the rebuilt head only when the rebuild completes.
async function rebuild({ jobId, samples, holdout }, signal) {
  try {
    const report = await model.reader.rebuildAdapter(samples, {
      ...REBUILD, holdout, returnAdapter: true, signal,
      onProgress: progress => self.postMessage({ jobId, progress }),
    });
    await writer.importBytes(report.adapter);
    forget();
    version = null;
    const { adapter: _, ...summary } = report;
    self.postMessage({ jobId, report: summary, adapter: await checksum() });
  } catch (error) {
    // The rebuild refuses the same ink twice (ADR 0019): say so.
    const duplicate = /same ink|duplicate sample/.test(error.message);
    self.postMessage({ jobId, error: duplicate ? "DuplicateInk" : error.name });
  } finally {
    if (job?.jobId === jobId) job = null;
  }
}

let rebuilding = Promise.resolve();
self.onmessage = async ({ data }) => {
  const { action, revision } = data;
  if (action === "cancel") {
    if (job?.jobId === data.jobId) job.controller.abort();
    return;
  }
  if (action === "rebuild") {
    const controller = new AbortController();
    job = { jobId: data.jobId, controller };
    rebuilding = rebuilding.then(() => rebuild(data, controller.signal));
    return;
  }
  try {
    const result = await run(data);
    self.postMessage({ action, revision, ...result });
  } catch (error) {
    self.postMessage({ action, revision, error: error.name });
  }
};
