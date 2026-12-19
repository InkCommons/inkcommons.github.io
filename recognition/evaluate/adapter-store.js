import { openAdapterStore } from "../demo/persistence.mjs";

// One local profile for personal adapters, across base model revisions.
// "demo" since the former Adapt pilot, so adapters saved there still load.
export const profile = "demo";

export async function withStore(run) {
  const store = await openAdapterStore();
  try {
    return await run(store);
  } finally {
    store.close();
  }
}

export async function deleteAdapters() {
  await withStore(async store => {
    // Deleting an entry also deletes its previous snapshot. Recheck if a
    // save committed in another tab while we were ending sessions.
    for (let attempt = 0; attempt < 3; attempt++) {
      const entries = (await store.list()).filter(entry => entry.profile === profile);
      if (!entries.length) return;
      for (const entry of entries) {
        try {
          await store.delete(entry);
        } catch (error) {
          if (error.name !== "VersionError") throw error;
        }
      }
    }
    throw new Error("Concurrent saves");
  });
}

// The former Adapt page could keep the writer's examples (ink and text) in
// this database (ADR 0019). The page is now part of Evaluate, which keeps no
// examples: let the writer delete any left from before.
const examples = "inkcommons-examples";
export async function deleteExamples() {
  if (indexedDB.databases && !(await indexedDB.databases()).some(db => db.name === examples)) return;
  await new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase(examples);
    request.onsuccess = () => resolve(undefined);
    request.onerror = () => reject(request.error);
    // Another tab still has it open: it closes on the next change.
    request.onblocked = () => resolve(undefined);
  });
}
