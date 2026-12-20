// The session ZIP of Evaluate recognition (ADR 0038 of the recognition
// repository, docs/data/session-capture.md there): the runs of "My session"
// in one ZIP, under one consent block.
//
// Each run is first written by its own single-run export (collection.mjs,
// math-export.mjs or multiline-export.mjs), so it is checked by the same
// code and holds the same files. Its files then move to `run-NN/`, and its
// manifest leaves out the six shared keys, stated once in the session
// manifest. Removed samples and runs are not in the ZIP: only their counts.
import { zip } from "../capture/math-export.mjs?v=9";

export const sessionZipName = "inkcommons-evaluate-session.zip";

/** The manifest keys a session states once for all its runs. */
export const SHARED = ["device", "input", "units", "contributor", "licence", "publishable"];
/**
 * Shared keys a session may leave out: the writer profile (ADR 0042). When
 * the runs state it, they state the same one, written once in the session.
 */
export const OPTIONAL_SHARED = ["writer"];
/** The run kinds of a session manifest: `words` is the capture format without a `kind`. */
export const KINDS = ["words", "math", "multiline", "line"];
const MAX_RUNS = 64;
// The licence of a contribution, stated even when the writer did not accept
// it: a words manifest leaves it out then, a session always has it.
const licence = { id: "CC-BY-4.0", url: "https://creativecommons.org/licenses/by/4.0/legalcode.en" };

function check(valid, field) {
  if (!valid) throw new Error("invalid session " + field);
}

const decoder = new TextDecoder("utf-8", { fatal: true });

// The files of a ZIP written by this site (store only, no directory
// entries), in order: name and text.
async function entries(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const view = new DataView(bytes.buffer);
  const files = [];
  let at = 0;
  while (at + 4 <= bytes.length && view.getUint32(at, true) === 0x04034b50) {
    check(view.getUint16(at + 8, true) === 0, "run ZIP");
    const size = view.getUint32(at + 18, true), length = view.getUint16(at + 26, true);
    const start = at + 30 + length + view.getUint16(at + 28, true);
    files.push([decoder.decode(bytes.subarray(at + 30, at + 30 + length)), decoder.decode(bytes.subarray(start, start + size))]);
    at = start + size;
  }
  check(files.length > 0, "run ZIP");
  return files;
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Write the session ZIP. `session` is the 16-digit id, `removed` the
 * session's `{ runs, samples }`, and `runs` the kept runs in order, each
 * `{ kind, removed, zip }`: its kind as in `KINDS`, how many of its samples
 * were removed, and its single-run ZIP (a Blob). Resolves to a Blob.
 */
export async function writeSessionZip({ session, removed, runs }) {
  check(typeof session === "string" && /^[0-9a-f]{16}$/.test(session), "id");
  const count = v => Number.isInteger(v) && v >= 0 && v <= 100000;
  check(removed && count(removed.runs) && count(removed.samples), "removed");
  check(Array.isArray(runs) && runs.length >= 1 && runs.length <= MAX_RUNS, "runs");
  const shared = {};
  const files = [], listed = [];
  let inRuns = 0;
  for (const [i, run] of runs.entries()) {
    check(KINDS.includes(run.kind) && count(run.removed ?? 0), "run");
    const dir = "run-" + String(i + 1).padStart(2, "0");
    const own = await entries(run.zip);
    const named = new Map(own);
    check(named.size === own.length && named.has("manifest.json"), "run files");
    const manifest = JSON.parse(named.get("manifest.json"));
    check((manifest.kind ?? "words") === run.kind, "run kind");
    // One answer for the whole session: every run states the same.
    for (const key of [...SHARED, ...OPTIONAL_SHARED]) {
      if (OPTIONAL_SHARED.includes(key)) check(i === 0 || (key in shared) === (key in manifest), key);
      if (!(key in manifest)) continue;
      check(!(key in shared) || same(shared[key], manifest[key]), key);
      shared[key] = manifest[key];
      delete manifest[key];
    }
    for (const [name, text] of own) {
      files.push([`${dir}/${name}`, name === "manifest.json" ? JSON.stringify(manifest, null, 2) + "\n" : text]);
    }
    listed.push({ dir, kind: run.kind, ...(run.removed ? { removed: run.removed } : {}) });
    inRuns += run.removed ?? 0;
  }
  shared.licence ??= { ...licence, accepted: false };
  check(SHARED.every(key => key in shared) && shared.publishable === (shared.licence.accepted === true &&
    shared.contributor?.uses?.evaluation === true), "shared keys");
  check(removed.samples >= inRuns, "removed count");
  const stated = [...SHARED, ...OPTIONAL_SHARED.filter(k => k in shared)];
  const manifest = { version: 1, kind: "session", session, ...Object.fromEntries(stated.map(k => [k, shared[k]])),
    removed: { runs: removed.runs, samples: removed.samples }, runs: listed };
  files.push(["manifest.json", JSON.stringify(manifest, null, 2) + "\n"]);
  return zip(files);
}
