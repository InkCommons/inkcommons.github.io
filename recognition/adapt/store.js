import { openAdapterStore } from "../demo/persistence.mjs";

// One local profile for the pilot, across base model revisions.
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
