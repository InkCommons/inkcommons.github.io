import { loadRecognizer } from "../demo/model.js";
import { exportAdapterFile, importAdapterFile } from "../demo/persistence.mjs";
import { profile, withStore } from "./store.js";

const models = {};
let trainingReader, writer, mirror;
let version = null;
let job;

async function best(reader, strokes, options) {
  const { candidates } = await reader.recognize(strokes, options);
  if (!candidates.length) return null;
  const { text, score } = candidates[0];
  return { text, score };
}

async function run({ action, local, language, strokes, text, file, adapter }) {
  // Both readers can reuse their adapters until the writer changes.
  if (action !== "compare" && mirror) {
    mirror.dispose();
    mirror = null;
  }
  switch (action) {
    case "start":
      // Complete both downloads before showing the pad, even for offline list changes.
      [models.en, models.fr] = await Promise.all([loadRecognizer(local, "en"), loadRecognizer(local, "fr")]);
      trainingReader = models[language].reader;
      writer = await trainingReader.createAdapter();
      return;
    case "compare": {
      const { reader, options } = models[language];
      // Import clears undo and optimiser state. Train only the original writer
      // and copy its current head into the other reader for inference.
      if (reader !== trainingReader && !mirror) {
        const copy = await reader.createAdapter();
        try {
          await copy.importBytes(await writer.exportBytes());
          mirror = copy;
        } catch (error) {
          copy.dispose();
          throw error;
        }
      }
      const adapted = await best(reader === trainingReader ? writer : mirror, strokes, options);
      return { adapted, base: await best(reader, strokes, options) };
    }
    case "confirm":
      await writer.addConfirmed(strokes, text);
      try {
        const { step } = await writer.update();
        return { step, text, model: writer.baseHash, decoder: models[language].options };
      } catch {
        // The rejected update leaves its sample queued. Never mix it
        // with a later confirmation.
        return { pending: true };
      }
    case "rollback":
      if (!await writer.undo()) throw new Error("No update");
      return;
    case "use":
      await writer.importBytes(adapter);
      return;
    case "purge":
      version = null;
      await writer.reset();
      return;
    case "reset":
      await writer.reset();
      return;
    case "save":
      version = await withStore(store => store.save(profile, writer, version));
      return;
    case "load":
      return withStore(async store => {
        version = await store.load(profile, writer);
        if (version !== null) return { missing: false };
        // Adapters are bound to one base model (ADR 0018). Say so when the
        // only saved copies belong to an earlier one.
        const outdated = (await store.list())
          .some(entry => entry.profile === profile && entry.baseHash !== writer.baseHash);
        return { missing: true, outdated };
      });
    case "export":
      return { file: await exportAdapterFile(writer) };
    case "import":
      if (await otherBase(file)) {
        const error = new Error("Adapter for another base model");
        error.name = "OutdatedAdapter";
        throw error;
      }
      await importAdapterFile(writer, file);
      return;
  }
}

// An .icwa v1 file names its base weights at bytes 8–40 (ADR 0018). Only a
// well-formed header for another base counts; anything else gets the usual
// import checks.
async function otherBase(file) {
  if (!(file instanceof Blob) || file.size < 40) return false;
  const head = new Uint8Array(await file.slice(0, 40).arrayBuffer());
  const magic = [0x49, 0x43, 0x57, 0x41, 1, 0, 0, 0]; // "ICWA", version 1
  if (magic.some((byte, i) => head[i] !== byte)) return false;
  const hash = Array.from(head.slice(8, 40), b => b.toString(16).padStart(2, "0")).join("");
  return hash !== writer.baseHash;
}

// A rebuild uses a fresh head. Never touch the live writer or its undo
// history until the user explicitly accepts the evaluated bytes.
async function rebuild({ jobId, samples }, signal) {
  try {
    const report = await trainingReader.rebuildAdapter(samples, {
      seed: 1729, epochs: 1, learningRate: 0.003, returnAdapter: true,
      signal,
      onProgress: progress => self.postMessage({ jobId, progress }),
    });
    self.postMessage({ jobId, report });
  } catch (error) {
    self.postMessage({ jobId, error: error.name });
  } finally {
    if (job?.jobId === jobId) job = null;
  }
}

// Wait for disposal before starting a replacement on the same instance.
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
