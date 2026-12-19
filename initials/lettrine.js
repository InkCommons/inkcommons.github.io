// Shared by the generator and the wall: the choices the engine accepts and
// the deterministic parameters of a wall cell.

export const LETTERS = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"];

// Engine names, in the order of the swatches. Colours: field, frame, letter.
export const PALETTES = [
  { id: "azur", colors: ["#153b6a", "#ad3828", "#fff2cf"] },
  { id: "vermillon", colors: ["#ad3828", "#153b6a", "#fff2cf"] },
  { id: "vert-de-gris", colors: ["#17645d", "#153b6a", "#fff2cf"] },
  { id: "or", colors: ["#232c48", "#17645d", "#edbd57"] },
];

// Ornament families, in the engine's argument order.
export const FAMILIES = ["vines", "filigree", "poisson", "braid"];

export const SEED_MAX = 0xffffffff;

// The four switches as a comma list for links, and back.
export function familiesParam(families) {
  return FAMILIES.filter((_, i) => families[i]).join(",");
}

export function parseFamilies(value) {
  const names = value.split(",").map(s => s.trim()).filter(Boolean);
  if (!names.every(name => FAMILIES.includes(name))) return null;
  return FAMILIES.map(name => names.includes(name));
}

export function parseSeed(value) {
  if (!/^\d{1,10}$/.test(value ?? "")) return null;
  const seed = Number(value);
  return seed <= SEED_MAX ? seed : null;
}

// Base name shared by the SVG and its InkML companion, as in the engine's examples.
export function baseName({ letter, palette, seed }) {
  return `${letter}-${palette}-${seed}`;
}

// A 32-bit integer hash of two integers and a salt (murmur3 finaliser).
function mix(x, y, salt) {
  let h = Math.imul(x | 0, 0x9e3779b1) ^ Math.imul(y | 0, 0x85ebca77) ^ Math.imul(salt, 0xc2b2ae35);
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

// Every cell of the wall is a fixed function of its column and row, so the
// same place always shows the same lettrine.
export function cell(x, y) {
  return {
    letter: LETTERS[mix(x, y, 1) % LETTERS.length],
    palette: PALETTES[mix(x, y, 2) % PALETTES.length].id,
    seed: mix(x, y, 3),
    families: [true, true, true, true],
  };
}

// Start the shared worker and return a function that renders one lettrine.
// The worker keeps a queue: `cancel` drops jobs that are no longer needed and
// a lower `priority` runs first.
export function engine() {
  const worker = new Worker(new URL("worker.js", import.meta.url), { type: "module" });
  const pending = new Map();
  let next = 1;
  let failure = null;
  const fail = error => {
    failure = error;
    for (const { reject } of pending.values()) reject(error);
    pending.clear();
  };
  worker.onmessage = ({ data }) => {
    if (data.fatal) return fail(new Error(data.fatal));
    const job = pending.get(data.id);
    if (!job) return;
    pending.delete(data.id);
    if (data.error) job.reject(new Error(data.error));
    else job.resolve(data);
  };
  worker.onerror = event => fail(new Error(event.message || "worker"));
  return {
    render(params, { priority = 0, companion = true } = {}) {
      if (failure) return { id: 0, promise: Promise.reject(failure) };
      const id = next++;
      const promise = new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
      worker.postMessage({ type: "render", id, priority, companion, ...params });
      return { id, promise };
    },
    // Lower the priority of queued jobs, or drop them.
    prioritize(id, priority) {
      worker.postMessage({ type: "priority", id, priority });
    },
    cancel(ids) {
      const dropped = ids.filter(id => pending.delete(id));
      if (dropped.length) worker.postMessage({ type: "cancel", ids: dropped });
    },
  };
}
