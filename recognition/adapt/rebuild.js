const get = id => document.getElementById(id);
const { t, set, number } = window.InkCommonsI18n;
const percent = value => number(value, { style: "percent", maximumFractionDigits: 2 });

export function createRebuild(send, apply) {
  let active = [], revision, jobId, candidate;
  let ready = false, locked = false, blocked = false;

  function controls() {
    get("rebuild").disabled = !ready || locked || blocked || !!jobId;
    get("cancel").hidden = get("progress").hidden = !jobId;
    get("use").disabled = locked || !candidate || !(get("warning").hidden || get("override").checked);
  }

  function invalidate(message = "") {
    if (jobId) send({ action: "cancel", jobId });
    jobId = candidate = null;
    get("report").hidden = true;
    for (const id of ["split", "base-exact", "base-cer", "new-exact", "new-cer", "verdict"]) {
      set(get(id), "");
    }
    get("override").checked = false;
    // Pass a dictionary key, or "" for no message.
    set(get("job"), message);
    controls();
  }

  function selection() {
    const count = active.length;
    const holdout = Math.ceil(count / 5);
    const hint = active.some(s => s.conflict) ? "rebuild.conflict" :
      count < 2 ? "rebuild.few" :
      count > 256 ? "rebuild.many" :
      !ready ? "rebuild.start" : "";
    blocked = !!hint;
    const split = { training: count - holdout, holdout };
    set(get("selection"), hint || (() => t("rebuild.selection", split)));
    controls();
  }

  get("rebuild").onclick = () => {
    invalidate("rebuild.preparing");
    jobId = crypto.randomUUID();
    get("progress").removeAttribute("value");
    controls();
    get("cancel").focus();
    const samples = active.map(({ ink, strokes, text }) => ({ ink: ink ?? strokes.map(s => s.points), text }));
    send({ action: "rebuild", jobId, samples });
  };
  get("cancel").onclick = () => {
    invalidate("rebuild.cancelled");
    get("rebuild").focus();
  };
  get("override").onchange = controls;
  get("use").onclick = () => {
    if (!get("use").disabled && candidate.revision === revision) apply(candidate.adapter);
  };

  function receive(data) {
    if (data.jobId !== jobId) return;
    if (data.progress) {
      const { completed, total, evaluating } = data.progress;
      get("progress").max = total;
      get("progress").value = completed;
      set(get("job"), () => t(evaluating ? "rebuild.testing" : "rebuild.training", { completed, total }));
      return;
    }
    jobId = null;
    if (data.error) {
      invalidate("rebuild.failed");
      return;
    }
    const { training, holdout, base, rebuilt, adapter } = data.report;
    candidate = { revision, adapter };
    const held = holdout.length;
    set(get("split"), () => t("rebuild.split", { training, holdout: held }));
    for (const [prefix, result] of [["base", base], ["new", rebuilt]]) {
      set(get(prefix + "-exact"), () => percent(result.exactMatchRate));
      set(get(prefix + "-cer"), () => percent(result.cer));
    }
    // Require a strict improvement in at least one measure with no
    // regression in the other. Compare counts before rounding for display.
    const better = rebuilt.exactMatches >= base.exactMatches && rebuilt.edits <= base.edits &&
      (rebuilt.exactMatches > base.exactMatches || rebuilt.edits < base.edits);
    get("warning").hidden = better;
    set(get("verdict"), better ? "rebuild.better" : "rebuild.worse");
    set(get("job"), "rebuild.complete");
    get("report").hidden = false;
    controls();
    if (document.activeElement === get("cancel") || document.activeElement === document.body) {
      get("split").focus({ preventScroll: true });
      get("build-title").scrollIntoView({ block: "start" });
    }
  }

  return {
    receive, invalidate,
    update(collection) {
      invalidate();
      revision = collection.revision;
      active = collection.samples.filter(s => !s.excluded);
      get("build").hidden = !collection.samples.length;
      selection();
    },
    state(started, busy) {
      locked = busy;
      if (ready === started) return controls();
      ready = started;
      selection();
    },
  };
}
