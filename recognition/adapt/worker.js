import { loadRecognizer, options } from "../demo/model.js";
import { exportAdapterFile, importAdapterFile } from "../demo/persistence.mjs";
import { profile, withStore } from "./store.js";

let reader, writer;
let version = null;

async function best(model, strokes) {
  const { candidates } = await model.recognize(strokes, options);
  if (!candidates.length) return null;
  const { text, score } = candidates[0];
  return { text, score };
}

async function run({ action, local, strokes, text, file }) {
  switch (action) {
    case "start":
      reader = await loadRecognizer(local);
      writer = await reader.createAdapter();
      return;
    case "compare":
      return { base: await best(reader, strokes), adapted: await best(writer, strokes) };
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
