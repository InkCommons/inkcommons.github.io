// "My session" on Evaluate recognition: the finished runs the writer chains
// one after another, kept in this browser (IndexedDB) so a reload restores
// them, and nothing else. Nothing is sent anywhere. Each run keeps what its
// own export needs (the inputs of writeCaptureZip, writeMathZip or
// writeMultilineZip, minus the contributor, licence, device and input
// method), so a later session export writes each run as the single-run
// export does.
//
// The writer can remove a sample or a whole run, after a confirmation, and
// undo the last removal until the next change. A removed item is dropped
// from the stored session at once: it lives only in this tab's memory for
// the undo, never in the database. The session keeps only how many runs and
// samples were removed (`removed`, every deleted sample counted, those of a
// deleted run too), and each kept run how many of its samples. A run left
// without samples is removed with its last one.
// "Clear session" deletes the database. At setup, the panel also exports the
// whole session (session-export.mjs).
const NAME = "inkcommons-evaluate-session";
const STORE = "session";
const KEY = "current";

const done = request => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

// Open the database only when a session was saved, so a visit that chains
// nothing stores nothing.
async function stored() {
  if (!indexedDB.databases) return true;
  return (await indexedDB.databases()).some(db => db.name === NAME);
}

async function open() {
  const request = indexedDB.open(NAME, 1);
  request.onupgradeneeded = () => request.result.createObjectStore(STORE);
  const db = await done(request);
  db.onversionchange = () => db.close();
  return db;
}

async function load() {
  if (!(await stored())) return null;
  const db = await open();
  try {
    return (await done(db.transaction(STORE).objectStore(STORE).get(KEY))) ?? null;
  } finally {
    db.close();
  }
}

async function save(session) {
  const db = await open();
  try {
    const transaction = db.transaction(STORE, "readwrite");
    transaction.objectStore(STORE).put(session, KEY);
    await new Promise((resolve, reject) => {
      transaction.oncomplete = () => resolve(undefined);
      transaction.onerror = transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}

async function destroy() {
  if (!(await stored())) return;
  await new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase(NAME);
    request.onsuccess = () => resolve(undefined);
    request.onerror = () => reject(request.error);
    // Another tab still has it open: it closes on the version change.
    request.onblocked = () => resolve(undefined);
  });
}

/** The session saved in this browser, or null. Opens nothing when none was saved. */
export const savedSession = () => load();

/** A random session id: 16 lowercase hexadecimal digits. */
export function sessionId() {
  return [...crypto.getRandomValues(new Uint8Array(8))].map(b => b.toString(16).padStart(2, "0")).join("");
}

const NS = "http://www.w3.org/2000/svg";

// A small drawing of the ink, scaled into its box, decorative: the prompt
// and the reading next to it say what it is.
function thumbnail(strokes) {
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("class", "session-ink");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (const stroke of strokes) {
    for (const point of stroke.points) {
      left = Math.min(left, point.x);
      top = Math.min(top, point.y);
      right = Math.max(right, point.x);
      bottom = Math.max(bottom, point.y);
    }
  }
  if (!Number.isFinite(left)) return svg;
  const width = right - left, height = bottom - top;
  const pad = Math.max(width, height, 1) * 0.06 + 2;
  svg.setAttribute("viewBox", `${left - pad} ${top - pad} ${width + 2 * pad} ${height + 2 * pad}`);
  svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
  for (const stroke of strokes) {
    const line = document.createElementNS(NS, "polyline");
    // A dot is a stroke of one point: draw it as a short line.
    const list = stroke.points.length === 1 ? [stroke.points[0], stroke.points[0]] : stroke.points;
    line.setAttribute("points", list.map(p => `${p.x},${p.y}`).join(" "));
    line.setAttribute("vector-effect", "non-scaling-stroke");
    svg.append(line);
  }
  return svg;
}

/**
 * The session panel. `elements` are the panel's nodes; `view` gives what the
 * page knows: `prompt(sample, run)` (a node, or null for the plain text), `setName(run)`, `languageName(lang)`, `summary(run)` (the run's
 * score line, as its results screen words it), `exact(sample)`,
 * `sign(exact)`, `reading(sample)`, and optional `rendered()` (the panel was
 * drawn again) and `changed()` (the session changed).
 */
export function createSession(elements, view) {
  const { t } = window.InkCommonsI18n;
  const { panel, title, total, runs, message, undo, clear, dialog, question, confirm, cancel, exporter } = elements;
  let session = null;
  // A results preview never joins the saved runs or their export until Add.
  let preview = null, selected = null;
  // Whether the panel offers the session export (at setup).
  let exporting = false;
  // Hidden while the writer writes a run.
  let visible = true;
  // The last removal, for Undo, until the next change. Only here, in memory.
  let pending = null;
  let failed = false;
  // Saves and deletions run one after another, in order.
  let queue = Promise.resolve();
  const persist = () => {
    view.changed?.();
    queue = queue.then(() => (session ? save(session) : destroy())).then(() => {
      if (failed) say("evaluate.session.saved");
      failed = false;
    }, () => {
      failed = true;
      say("evaluate.session.unsaved");
    });
    return queue;
  };

  let said = null;
  function say(key, extra) {
    said = key ? { key, extra } : null;
    message.textContent = key ? t(key, extra) : "";
    undo.hidden = !pending;
  }

  const samplesOf = () => session?.runs.flatMap(run => run.samples) ?? [];

  function render() {
    const has = !!session?.runs.length;
    panel.hidden = !visible || (!has && !preview && !said && !pending);
    clear.hidden = !session;
    if (said) message.textContent = t(said.key, said.extra);
    undo.hidden = !pending;
    const samples = samplesOf();
    const parts = [t("evaluate.session.total", { runs: session?.runs.length ?? 0, samples: samples.length,
      exact: samples.filter(view.exact).length })];
    const removed = session?.removed;
    if (removed && (removed.runs || removed.samples)) parts.push(t("evaluate.session.removed", removed));
    total.textContent = session ? parts.join(" · ") : "";
    if (session && preview) total.textContent = t("evaluate.session.kept", { total: total.textContent });
    renderTabs();
    if (exporter) exporter.hidden = !exporting || !has;
    view.rendered?.();
  }

  function renderTabs() {
    const entries = [...(session?.runs ?? [])];
    if (preview) entries.push(preview);
    runs.replaceChildren();
    if (!visible || !entries.length) return;
    const tabs = document.createElement("div");
    tabs.className = "session-tabs";
    tabs.setAttribute("role", "tablist");
    tabs.setAttribute("aria-labelledby", title.id);
    const panels = entries.map((run, i) => {
      const current = run === preview;
      const key = current ? "current" : run.number;
      const item = document.createElement("article");
      item.className = "session-run";
      item.dataset.run = String(key);
      const tab = document.createElement("button");
      tab.type = "button";
      tab.id = "session-tab-" + key;
      tab.setAttribute("role", "tab");
      tab.textContent = current ? t("evaluate.session.current") : t("evaluate.session.tab", { number: key });
      tab.title = view.setName(run);
      item.id = "session-panel-" + key;
      item.setAttribute("role", "tabpanel");
      item.setAttribute("aria-labelledby", tab.id);
      item.tabIndex = 0;
      tab.setAttribute("aria-controls", item.id);
      tab.addEventListener("click", () => select(i, true));
      tab.addEventListener("keydown", event => {
        const n = entries.length;
        const next = { ArrowLeft: (i + n - 1) % n, ArrowRight: (i + 1) % n, Home: 0, End: n - 1 }[event.key];
        if (next === undefined) return;
        event.preventDefault();
        select(next, true);
      });
      tabs.append(tab);
      return item;
    });
    function select(index, focus) {
      selected = entries[index].number ?? "current";
      panels.forEach((item, i) => {
        // Only the visible run needs SVGs, including on long writing paths.
        item.hidden = i !== index;
        if (item.hidden) item.replaceChildren();
        else if (!item.hasChildNodes()) renderRun(item, entries[i], entries[i] === preview ? null : i);
        tabs.children[i].setAttribute("aria-selected", String(i === index));
        tabs.children[i].tabIndex = i === index ? 0 : -1;
      });
      if (focus) tabs.children[index].focus();
    }
    runs.append(tabs, ...panels);
    const active = entries.findIndex(run => (run.number ?? "current") === selected);
    select(active < 0 ? entries.length - 1 : active, false);
  }

  function renderRun(item, run, runIndex) {
    const current = runIndex === null;
    const heading = document.createElement("h3");
    heading.id = `session-run-${item.dataset.run}`;
    heading.textContent = current ? view.setName(run) : t("evaluate.session.run", { number: run.number, set: view.setName(run),
      lang: view.languageName(run.lang) });
    const summary = document.createElement("p");
    summary.className = "session-summary";
    summary.textContent = run.samples.length ? view.summary(run) : t("evaluate.session.empty");
    const when = document.createElement("p");
    when.className = "session-meta";
    when.textContent = current ? t("evaluate.session.preview", { action: view.keepLabel() }) :
      t("evaluate.session.meta", { count: run.samples.length, at: dateTime(run.finishedAt),
        removed: run.removed });
    const list = document.createElement("ol");
    list.className = "session-samples";
    list.setAttribute("aria-labelledby", heading.id);
    list.append(...run.samples.map((sample, i) => renderSample(run, runIndex, sample, i)));
    item.append(heading, summary, when, list);
    if (current) return;
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "session-remove-run";
    remove.textContent = t("evaluate.session.removeRun");
    remove.setAttribute("aria-describedby", heading.id);
    remove.addEventListener("click", () => ask(t("evaluate.session.confirmRun", { number: run.number, count: run.samples.length }),
      remove, () => removeRun(runIndex)));
    item.append(remove);
  }

  function renderSample(run, runIndex, sample, index) {
    const row = document.createElement("li");
    row.className = "session-sample";
    const prompt = document.createElement("bdi");
    prompt.className = "session-prompt";
    prompt.lang = sample.item.language === "und" ? "und" : run.lang;
    prompt.append(view.prompt?.(sample, run) ?? sample.prompt);
    const reading = document.createElement("p");
    reading.className = "session-reading";
    const text = document.createElement("bdi");
    text.lang = prompt.lang;
    text.dir = "auto";
    text.textContent = view.reading(sample) || t("evaluate.nothing");
    reading.append(view.sign(view.exact(sample)), text);
    const time = document.createElement("time");
    time.className = "session-time";
    if (sample.times?.startedAt) {
      time.dateTime = sample.times.startedAt;
      time.textContent = dateTime(sample.times.startedAt);
    }
    const body = document.createElement("div");
    body.className = "session-text";
    body.append(prompt, reading, time);
    row.append(thumbnail(sample.strokes ?? []), body);
    if (runIndex === null) return row;
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "session-remove";
    remove.textContent = t("evaluate.session.remove");
    remove.setAttribute("aria-label", t("evaluate.session.removeSample", { number: index + 1, run: run.number, prompt: sample.prompt }));
    remove.addEventListener("click", () => ask(t("evaluate.session.confirmSample", { prompt: sample.prompt }),
      remove, () => removeSample(runIndex, index)));
    row.append(remove);
    return row;
  }

  function dateTime(iso) {
    if (!iso) return "";
    return new Intl.DateTimeFormat(window.InkCommonsI18n.lang, { dateStyle: "short", timeStyle: "short" }).format(new Date(iso));
  }

  // The confirmation: a modal dialog, Cancel first and focused, Escape cancels.
  let confirmed = null, opener = null;
  function ask(text, from, action, button = "evaluate.session.confirm") {
    question.textContent = text;
    confirm.textContent = t(button);
    confirmed = action;
    opener = from;
    dialog.showModal();
    cancel.focus();
  }
  // The action runs on the click itself. Closing any other way (Cancel,
  // Escape) gives the focus back. The close event comes later, as a task:
  // one from a dialog already open again is ignored.
  confirm.addEventListener("click", () => {
    const action = confirmed;
    confirmed = opener = null;
    dialog.close();
    action?.();
  });
  cancel.addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => {
    if (dialog.open) return;
    confirmed = null;
    if (opener?.isConnected) opener.focus();
    opener = null;
  });

  // Removed counts follow ADR 0038 (session capture): `removed.samples`
  // counts every deleted sample, those of a deleted run included; a run's
  // own `removed` counts the samples deleted from it while it is kept. A
  // run whose last sample is deleted goes with it, as a deleted run: a
  // session run always has a sample.
  function removeSample(runIndex, index) {
    const run = session.runs[runIndex];
    const [sample] = run.samples.splice(index, 1);
    session.removed.samples++;
    if (!run.samples.length) {
      session.runs.splice(runIndex, 1);
      session.removed.runs++;
      pending = { undo() {
        run.samples.splice(index, 0, sample);
        session.runs.splice(runIndex, 0, run);
        session.removed.samples--;
        session.removed.runs--;
      } };
      return changed("evaluate.session.lastRemoved", { number: run.number });
    }
    run.removed++;
    pending = { undo() {
      run.samples.splice(index, 0, sample);
      run.removed--;
      session.removed.samples--;
    } };
    changed("evaluate.session.sampleRemoved");
  }

  function removeRun(runIndex) {
    const [run] = session.runs.splice(runIndex, 1);
    const count = run.samples.length;
    session.removed.runs++;
    session.removed.samples += count;
    pending = { undo() {
      session.runs.splice(runIndex, 0, run);
      session.removed.runs--;
      session.removed.samples -= count;
    } };
    changed("evaluate.session.runRemoved");
  }

  function changed(key, extra) {
    persist();
    say(key, extra);
    render();
    (pending ? undo : title).focus();
  }

  undo.addEventListener("click", () => {
    if (!pending) return;
    const { undo: restore } = pending;
    pending = null;
    restore();
    persist();
    say("evaluate.session.restored");
    render();
    title.focus();
  });

  clear.addEventListener("click", () => ask(t("evaluate.session.confirmClear"), clear, () => {
    session = null;
    pending = null;
    persist();
    say("evaluate.session.cleared");
    render();
    title.focus();
  }, "evaluate.session.clearButton"));

  window.addEventListener("inkcommons-language", render);

  return {
    /** Restore the saved session, if any. */
    async restore() {
      try {
        const saved = await load();
        if (saved && !session) session = saved;
      } catch {
        failed = true;
        say("evaluate.session.unsaved");
      }
      render();
    },
    /** Keep a finished run; a new session starts with the first one. */
    add(run) {
      preview = null;
      pending = null;
      session ??= { version: 1, session: sessionId(), createdAt: new Date().toISOString(), next: 1, runs: [],
        removed: { runs: 0, samples: 0 } };
      selected = session.next;
      session.runs.push({ ...run, number: session.next++, removed: 0 });
      persist();
      say("evaluate.session.added", { number: session.next - 1 });
      render();
    },
    /** Show the panel (at setup and on the results), or hide it while writing. */
    show(on, current = null) {
      preview = current;
      if (preview) {
        selected = "current";
        if (said?.key === "evaluate.session.added") say(null);
      }
      visible = on;
      render();
    },
    /** Offer the session export in the panel (at setup), or not. */
    exporting(on) {
      exporting = on;
      render();
    },
    /** True only after the last queued write succeeded. */
    async saved() {
      await queue;
      return !failed;
    },
    /** For checks: the session as stored, once every save has finished. */
    async settled() {
      await queue;
      return session;
    },
    get current() {
      return session;
    },
  };
}
