// Renders lettrines off the main thread with the pinned InkCommons Initials
// engine. One job runs per task so that cancellations arrive between jobs.
import init, { Nib, ductus_inkml_all } from "./engine/initials.js";

const ready = (async () => {
  await init({ module_or_path: new URL("engine/initials_bg.wasm", import.meta.url) });
  const response = await fetch(new URL("engine/lombardes.json", import.meta.url));
  if (!response.ok) throw new Error("lombardes.json " + response.status);
  // Sample the whole alphabet once: one InkML gesture per capital.
  const letters = new Map(JSON.parse(ductus_inkml_all(await response.text())).map(r => [r.letter, r]));
  // The pointed pen of the engine's examples and of the 26 lombardes plate.
  return { letters, nib: Nib.pointed(1.4, 18) };
})();

const queue = new Map();
let scheduled = false;

function schedule() {
  if (!scheduled && queue.size) {
    scheduled = true;
    setTimeout(pump, 0);
  }
}

async function pump() {
  let engine;
  try {
    engine = await ready;
  } catch (error) {
    queue.clear();
    postMessage({ fatal: String(error?.message ?? error) });
    return;
  } finally {
    scheduled = false;
  }
  let job = null;
  for (const candidate of queue.values()) if (!job || candidate.priority < job.priority) job = candidate;
  if (!job) return;
  queue.delete(job.id);
  try {
    const gesture = engine.letters.get(job.letter);
    if (!gesture) throw new Error("Unknown letter " + job.letter);
    const master = `ductus-v1/lombardes/${job.letter}/${gesture.variant}`;
    const [vines, filigree, poisson, braid] = job.families.map(Boolean);
    const svg = engine.nib.ornamented_with(master, gesture.inkml, job.palette, job.seed >>> 0,
      vines, filigree, poisson, braid);
    postMessage({ id: job.id, svg, master, inkml: job.companion ? gesture.inkml : null });
  } catch (error) {
    postMessage({ id: job.id, error: String(error?.message ?? error) });
  }
  schedule();
}

onmessage = ({ data }) => {
  if (data.type === "render") queue.set(data.id, data);
  else if (data.type === "priority") {
    const job = queue.get(data.id);
    if (job) job.priority = data.priority;
  } else if (data.type === "cancel") for (const id of data.ids) queue.delete(id);
  schedule();
};
