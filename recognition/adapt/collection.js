import { readCaptureZip, writeCaptureZip } from "../demo/collection.mjs";
import { collectionTransaction, readCollection, deleteAdapters } from "./store.js";
import { record, append, relabel, review } from "./samples.js";
import { createEditor, languages } from "./editor.js";
import { createRebuild } from "./rebuild.js";
import { createConsent } from "../consent.js";
import { methodLabel } from "../input-method.js";

const get = id => document.getElementById(id);
const { t, set } = window.InkCommonsI18n;
const temporary = () => ({ samples: [], revision: crypto.randomUUID() });
// Group exports by a stable value and show a translated name. The input
// method uses the same labels as "How are you writing?" on every page, so
// each exported ZIP has one method.
const groupId = ({ language, device, input }) => language + "|" + device + "|" + (input?.method ?? "unknown");
function groupName(id) {
  const [language, device, method] = id.split("|");
  const devices = { phone: "collection.phone", tablet: "collection.tablet", computer: "collection.computer" };
  return t(languages[language]) + (devices[device] ? " · " + t(devices[device]) : "") +
    (method !== "unknown" ? " · " + methodLabel(method) : "");
}

export function createCollection({ send, apply, purge, download, controls }) {
  const tabs = "BroadcastChannel" in window ? new BroadcastChannel("inkcommons-examples") : null;
  const rebuild = createRebuild(send, apply);
  const show = createEditor(edit);
  // Credit and uses written into exported ZIPs. Anonymous with no use ticked
  // by default, which keeps an export personal. Only this tab remembers them.
  const consent = createConsent(get("consent"), exportState, { contribute: false });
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
    // Choices made for one set of examples don't carry over to the next.
    const emptied = current.samples.length && !next.samples.length;
    current = next;
    if (emptied) consent.reset();
    get("keep").checked = !!next.token;
    set(get("retention"), next.token ? "collection.on" : "collection.off");
    get("erase").hidden = !next.token && !next.samples.length;
    get("erase-note").hidden = get("erase").hidden;
    const groups = new Set(next.samples.filter(s => !s.excluded).map(groupId));
    const select = get("group");
    const previous = select.value;
    select.replaceChildren(...Array.from(groups, id => {
      const option = new Option("", id);
      set(option, () => groupName(id));
      return option;
    }));
    if (groups.has(previous)) select.value = previous;
    select.hidden = groups.size < 2;
    const several = !select.hidden;
    set(get("export-note"), groups.size ?
      () => t("collection.note") + (several ? " " + t("collection.choose") : "") : "");
    get("to-build").hidden = !next.samples.length;
    get("consent").hidden = get("export-personal").hidden = !groups.size;
    exportState();
    show(next.samples, clear);
    rebuild.update(next);
  }

  function exportState() {
    const exportable = !get("consent").hidden && !current.samples.some(s => s.conflict);
    set(get("export-hint"), exportable && consent.missing ? "consent.missing" : "");
    get("export-zip").disabled = !exportable || consent.missing;
  }

  // Pass a dictionary key, or "" for no message.
  function error(key) {
    set(get("collection-error"), key);
  }

  // Invalidate reports at the start of an edit, before hashing or IDB.
  async function change(run) {
    const at = ++generation;
    changing = true;
    controls();
    rebuild.invalidate();
    error("");
    set(get("changes"), "");
    try {
      await run(() => at === generation);
    } catch (reason) {
      if (at !== generation) return;
      get("keep").checked = !!current.token;
      error(reason.name === "VersionError" ? "collection.version" : "collection.unsaved");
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
        error("collection.elsewhere");
        return;
      }
      if (saved) render(saved);
    } catch {
      if (at !== generation) return;
      if (current.token) forget();
      error("collection.unchecked");
    }
  }

  function forget() {
    generation++;
    purge(true);
    render(temporary(), true);
    set(get("changes"), "");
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
      error("collection.undeleted");
    }
  }

  get("keep").onchange = () => change(async valid => {
    if (get("keep").checked) {
      if (current.samples.length && !confirm(t("collection.confirm.keep"))) {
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
      set(get("changes"), "collection.retentionOff");
    }
  });

  get("erase").onclick = () => change(async valid => {
    await update(samples => { samples.length = 0; }, valid);
    if (!valid()) return;
    await removeHeads(false);
    set(get("changes"), "collection.erased");
  });

  function edit(sample, action, text) {
    if (action === "remove" && !confirm(t("collection.confirm.remove"))) return;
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
      set(get("changes"), action === "remove" ? "collection.removed" :
        action === "rename" ? "collection.renamed" : sample.excluded ? "collection.included" : "collection.excluded");
    }).then(() => {
      const row = get("examples").children[focus];
      (row?.querySelector(action === "toggle" ? ".toggle" : ".rename") || get("review")).focus({ preventScroll: true });
    });
  }

  get("merge").onclick = () => get("zips").click();
  get("zips").onchange = () => {
    const files = Array.from(get("zips").files);
    get("zips").value = "";
    if (!files.length || !confirm(t("collection.confirm.merge"))) return;
    change(async valid => {
      const incoming = [], contributors = new Set();
      let rejected = 0, duplicates = 0;
      for (const file of files) {
        try {
          const { samples, device, input, contributor } = await readCaptureZip(file);
          const batch = [];
          // Keep the input method a ZIP records, not what a model read on the
          // evaluate page nor the drawn prompt ids: Adapt exports carry no draw.
          const method = input.method === "unknown" ? {} : { input };
          for (const { reading, promptId, category, outputType, pressure, ...sample } of samples) {
            if (!valid()) return;
            batch.push(await record({ ...sample, device, ...method }));
          }
          for (const sample of batch) incoming.push(sample);
          contributors.add(JSON.stringify(contributor));
        } catch {
          rejected++;
        }
      }
      if (!valid()) return;
      if (incoming.length) await update(samples => { duplicates = append(samples, incoming); }, valid, true);
      if (!valid()) return;
      // Show the credit and uses the ZIPs carry. ZIPs that disagree,
      // or a v1 ZIP without choices, give a personal export.
      const before = JSON.stringify(consent.contributor());
      if (contributors.size) consent.restore(contributors.size === 1 ? JSON.parse([...contributors][0]) : undefined);
      const restored = JSON.stringify(consent.contributor()) === before ? "" :
        contributors.size > 1 ? "collection.mixed" : "collection.restored";
      const counts = { added: incoming.length - duplicates, duplicates, rejected };
      set(get("changes"), () => t("collection.merged", counts) +
        (duplicates ? " " + t("collection.duplicates") : "") +
        (rejected ? " " + t("collection.rejected") : "") +
        (restored ? " " + t(restored) : ""));
    });
  };

  get("export-zip").onclick = () => {
    const samples = current.samples.filter(s => !s.excluded && groupId(s) === get("group").value);
    const { language, device } = samples[0];
    const list = language === "und" ? "custom" : language;
    error("");
    consent.clearError();
    try {
      // A group has one method (or none, for older examples): write the first sample's answer.
      const input = samples[0].input ?? null;
      const zip = writeCaptureZip({ list, device, input, contributor: consent.contributor(), samples });
      download(new File([zip], `inkcommons-${list}-${device}.zip`, { type: zip.type }));
    } catch (reason) {
      if (!consent.rejected(reason)) error("collection.export");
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
