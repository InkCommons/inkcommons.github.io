import { readCaptureZip, writeCaptureZip } from "../demo/collection.mjs";
import { collectionTransaction, readCollection, deleteAdapters } from "./store.js";
import { record, append, relabel, review } from "./samples.js";
import { createEditor, languages } from "./editor.js";
import { createRebuild } from "./rebuild.js";

const get = id => document.getElementById(id);
const temporary = () => ({ samples: [], revision: crypto.randomUUID() });
function groupName({ language, device }) {
  return languages[language] + (device === "unspecified" ? "" : " · " + device);
}

export function createCollection({ send, apply, purge, download, controls }) {
  const tabs = "BroadcastChannel" in window ? new BroadcastChannel("inkcommons-examples") : null;
  const rebuild = createRebuild(send, apply);
  const show = createEditor(edit);
  let current = temporary();
  let changing = false, locked = false;
  let generation = 0;
  let refreshPending = false;

  function buttons() {
    get("keep").disabled = changing || locked;
    get("erase").disabled = changing || locked;
    get("editor").inert = changing || locked;
  }

  function render(next, clear = false) {
    current = next;
    get("keep").checked = !!next.token;
    get("retention").textContent = next.token ?
      "Saving learned and imported examples in this browser. Turning this off erases all examples and adapters and stops adaptation in every tab." :
      "Off. ZIP imports stay in this tab. Turning this on also saves imported examples.";
    get("erase").hidden = !next.token && !next.samples.length;
    get("erase-note").hidden = get("erase").hidden;
    const groups = new Set(next.samples.filter(s => !s.excluded).map(groupName));
    const select = get("group");
    const previous = select.value;
    select.replaceChildren(...Array.from(groups, name => new Option(name, name)));
    if (groups.has(previous)) select.value = previous;
    select.hidden = groups.size < 2;
    get("export-note").textContent = groups.size ?
      "ZIPs contain all included examples, even those hidden by filters." +
      (select.hidden ? "" : " Choose one list and device per export.") : "";
    get("to-build").hidden = !next.samples.length;
    get("export-zip").disabled = !groups.size || next.samples.some(s => s.conflict);
    show(next.samples, clear);
    rebuild.update(next);
  }

  function error(message) {
    get("collection-error").textContent = message;
  }

  // Invalidate reports at the start of an edit, before hashing or IDB.
  async function change(run) {
    const at = ++generation;
    changing = true;
    controls();
    rebuild.invalidate();
    error("");
    get("changes").textContent = "";
    try {
      await run(() => at === generation);
    } catch (reason) {
      if (at !== generation) return;
      get("keep").checked = !!current.token;
      error(reason.name === "VersionError" ?
        "Another tab changed the collection. Review the examples and retry." :
        "Couldn’t save the collection change. Check browser storage. You can still work in this tab.");
      await refresh();
    } finally {
      changing = false;
      controls();
      if (refreshPending) {
        refreshPending = false;
        refresh();
      }
    }
  }

  // Appends can safely follow concurrent additions. Other edits require
  // the exact revision the writer reviewed.
  async function update(mutate, valid, adding = false) {
    const { token, revision } = current;
    function applyEdit(saved) {
      if (!valid() || saved?.token !== token || (!adding && saved.revision !== revision)) {
        throw new DOMException("Collection changed", "VersionError");
      }
      mutate(saved.samples);
      review(saved.samples);
      return saved;
    }
    const next = token ? await collectionTransaction(applyEdit) : applyEdit(structuredClone(current));
    if (!token) next.revision = crypto.randomUUID();
    if (token) tabs?.postMessage("refresh");
    if (valid()) render(next, next.samples.length < current.samples.length);
  }

  async function refresh() {
    const at = generation;
    try {
      const saved = await readCollection();
      if (at !== generation || current.revision === saved?.revision) return;
      if (current.token && current.token !== saved?.token) {
        purge(true);
        render(temporary(), true);
      }
      if (saved && !current.token && current.samples.length) {
        error("Another tab enabled retention. Your imports are still private to this tab. Turn retention on here to merge them with the saved examples.");
        return;
      }
      if (saved) render(saved);
    } catch {
      if (at !== generation) return;
      if (current.token) forget();
      error("Couldn’t check saved examples. Check browser storage and try again.");
    }
  }

  function forget() {
    generation++;
    purge(true);
    render(temporary(), true);
    get("changes").textContent = "";
    get("zips").value = "";
  }

  tabs?.addEventListener("message", ({ data }) => {
    if (data === "purge" || data === "revoke") forget();
    if (data === "revoke") return; // A refresh follows once deletion commits.
    if (changing) refreshPending = true;
    else refresh();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) return;
    if (changing) refreshPending = true;
    else refresh();
  });
  window.addEventListener("pageshow", event => {
    if (event.persisted) refresh();
  });

  async function removeHeads(stop) {
    purge(stop);
    tabs?.postMessage(stop ? "revoke" : "purge");
    try {
      await deleteAdapters();
    } catch {
      error("Couldn’t verify adapter deletion. Retry with Delete adapters under Your adapter.");
    }
  }

  get("keep").onchange = () => change(async valid => {
    if (get("keep").checked) {
      if (current.samples.length && !confirm("Save these imported examples with any saved examples from the same writer?")) {
        get("keep").checked = false;
        return;
      }
      const saved = await collectionTransaction(previous => {
        if (!valid()) throw new DOMException("Cancelled", "AbortError");
        const next = previous || { token: crypto.randomUUID(), samples: [] };
        append(next.samples, structuredClone(current.samples));
        review(next.samples);
        return next;
      });
      tabs?.postMessage("refresh");
      if (valid()) render(saved);
    } else {
      const deletion = removeHeads(true);
      await collectionTransaction(() => undefined);
      tabs?.postMessage("refresh");
      render(temporary(), true);
      await deletion;
      get("changes").textContent = "Retention off. All examples deleted. Downloads remain.";
    }
  });

  get("erase").onclick = () => change(async valid => {
    await update(samples => { samples.length = 0; }, valid);
    if (!valid()) return;
    await removeHeads(false);
    get("changes").textContent = "All examples deleted. Downloads remain.";
  });

  function edit(sample, action, text) {
    if (action === "remove" && !confirm("Delete this example, reset the reader and delete all saved pilot adapters? Downloads remain.")) return;
    const focus = [...get("examples").children].findIndex(row => row.contains(document.activeElement));
    change(async valid => {
      const replacement = action === "rename" ? await relabel(sample, text) : null;
      if (!valid()) return;
      await update(samples => {
        const index = samples.findIndex(s => s.id === sample.id);
        if (action === "remove") {
          samples.splice(index, 1);
          return;
        }
        const edited = replacement || { ...sample, excluded: !sample.excluded };
        samples[index] = edited;
        // Correcting a conflict to the same spelling keeps just one active copy.
        if (!edited.excluded) {
          for (const other of samples) {
            if (other !== edited && other.key === edited.key) other.excluded = true;
          }
        }
      }, valid);
      if (!valid()) return;
      if (action === "remove") await removeHeads(false);
      get("changes").textContent = action === "remove" ? "Example deleted." :
        action === "rename" ? "Reference updated." : sample.excluded ? "Example included." : "Example excluded.";
    }).then(() => {
      const row = get("examples").children[focus];
      (row?.querySelector(action === "toggle" ? ".toggle" : ".rename") || get("review")).focus({ preventScroll: true });
    });
  }

  get("merge").onclick = () => get("zips").click();
  get("zips").onchange = () => {
    const files = Array.from(get("zips").files);
    get("zips").value = "";
    if (!files.length || !confirm("Confirm that all these ZIPs and the current examples are from the same writer.")) return;
    change(async valid => {
      const incoming = [];
      let rejected = 0, duplicates = 0;
      for (const file of files) {
        try {
          const { samples, device } = await readCaptureZip(file);
          const batch = [];
          for (const sample of samples) {
            if (!valid()) return;
            batch.push(await record({ ...sample, device }));
          }
          for (const sample of batch) incoming.push(sample);
        } catch {
          rejected++;
        }
      }
      if (!valid()) return;
      if (incoming.length) await update(samples => { duplicates = append(samples, incoming); }, valid, true);
      if (valid()) get("changes").textContent =
        `${incoming.length - duplicates} added · ${duplicates} duplicates · ${rejected} ZIPs rejected.` +
        (duplicates ? " Duplicates kept but excluded." : "") +
        (rejected ? " Keep the originals. Only unmodified capture-format ZIPs are supported." : "");
    });
  };

  get("export-zip").onclick = () => {
    const samples = current.samples.filter(s => !s.excluded && groupName(s) === get("group").value);
    const { language, device } = samples[0];
    const list = language === "und" ? "custom" : language;
    try {
      const zip = writeCaptureZip({ list, device, samples });
      download(new File([zip], `inkcommons-${list}-${device}.zip`, { type: zip.type }));
    } catch {
      error("Couldn’t export this group. Check the references or select fewer examples.");
    }
  };

  render(current);
  return {
    refresh, rebuild,
    get changing() { return changing; },
    get token() { return current.token; },
    state(started, busy) {
      locked = busy;
      buttons();
      rebuild.state(started, busy || changing);
    },
    learn(source, token) {
      if (!token || token !== current.token) return;
      return change(async valid => {
        const sample = await record(source);
        if (valid()) await update(samples => append(samples, [sample]), valid, true);
      });
    },
  };
}
