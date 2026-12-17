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

// The ordered collection and its consent token commit together. Never
// create a database just to find out whether someone has opted in.
const database = "inkcommons-examples";
export async function readCollection() {
  if (indexedDB.databases && !(await indexedDB.databases()).some(db => db.name === database)) return;
  return collectionTransaction();
}

// Changes run against the latest committed order, including other tabs'
// additions. A delayed write cannot recreate a revoked collection.
export function collectionTransaction(change) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(database, 1);
    open.onerror = () => reject(open.error);
    open.onupgradeneeded = () => {
      if (!change) {
        open.onerror = () => resolve(undefined);
        open.transaction.abort();
        return;
      }
      open.result.createObjectStore("collections");
    };
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction("collections", change ? "readwrite" : "readonly");
      db.close();
      const store = tx.objectStore("collections");
      const read = store.get(profile);
      let result, failure;
      read.onsuccess = () => {
        try {
          result = change ? change(read.result) : read.result;
          if (!change) return;
          if (result) {
            result.revision = crypto.randomUUID();
            store.put(result, profile);
          } else store.delete(profile);
        } catch (error) {
          failure = error;
          tx.abort();
        }
      };
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(failure || tx.error);
    };
  });
}
