import { loadRecognizer } from "../demo/model.js";
import { exportAdapterFile, importAdapterFile } from "../demo/persistence.mjs";
import { profile, withStore } from "./store.js";

let model, trainingReader, writer, mirror;
let version = null;

async function best(reader, strokes) {
  const { candidates } = await reader.recognize(strokes, model.options);
  if (!candidates.length) return null;
  const { text, score } = candidates[0];
  return { text, score };
}

async function run({ action, local, language, strokes, text, file }) {
  // A run of comparisons can reuse the copy until the reader or writer changes.
  if (action !== "compare" && mirror) {
    mirror.dispose();
    mirror = null;
  }
  switch (action) {
    case "start":
      model = await loadRecognizer(local, language);
      trainingReader = model.reader;
      writer = await trainingReader.createAdapter();
      return;
    case "list":
      model = await loadRecognizer(local, language);
      return;
    case "compare":
      // Import clears undo and optimiser state. Train only the original writer
      // and copy its current head into the other reader for inference.
      if (model.reader !== trainingReader && !mirror) {
        const copy = await model.reader.createAdapter();
        try {
          await copy.importBytes(await writer.exportBytes());
          mirror = copy;
        } catch (error) {
          copy.dispose();
          throw error;
        }
      }
      return { base: await best(model.reader, strokes), adapted: await best(mirror ?? writer, strokes) };
    case "confirm":
      await writer.addConfirmed(strokes, text);
      try {
        const { step } = await writer.update();
        return { step };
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
