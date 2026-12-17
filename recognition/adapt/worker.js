import { loadRecognizer } from "../demo/model.js";
import { exportAdapterFile, importAdapterFile } from "../demo/persistence.mjs";
import { profile, withStore } from "./store.js";

const models = {};
let trainingReader, writer, mirror;
let version = null;

async function best(reader, strokes, options) {
  const { candidates } = await reader.recognize(strokes, options);
  if (!candidates.length) return null;
  const { text, score } = candidates[0];
  return { text, score };
}

async function run({ action, local, language, strokes, text, file }) {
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
        return { step, text };
      } catch {
        // The rejected update leaves its sample queued. Never mix it
        // with a later confirmation.
        return { pending: true };
      }
    case "rollback":
      if (!await writer.undo()) throw new Error("No update");
      return;
    case "reset":
      await writer.reset();
      return;
    case "save":
      version = await withStore(store => store.save(profile, writer, version));
      return;
    case "load":
      version = await withStore(store => store.load(profile, writer));
      return { missing: version === null };
    case "export":
      return { file: await exportAdapterFile(writer) };
    case "import":
      await importAdapterFile(writer, file);
      return;
  }
}

// The page permits one mutation at a time. Only comparisons can be superseded.
self.onmessage = async ({ data }) => {
  const { action, revision } = data;
  try {
    const result = await run(data);
    self.postMessage({ action, revision, ...result });
  } catch (error) {
    self.postMessage({ action, revision, error: error.name });
  }
};
