const get = id => document.getElementById(id);
const percent = value => new Intl.NumberFormat("en", { style: "percent", maximumFractionDigits: 2 }).format(value);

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
      get(id).textContent = "";
    }
    get("override").checked = false;
    get("job").textContent = message;
    controls();
  }

  function selection() {
    const count = active.length;
    const holdout = Math.ceil(count / 5);
    const hint = active.some(s => s.conflict) ? "Resolve conflicting labels by relabeling or excluding repeated ink." :
      count < 2 ? "Include at least two different examples to compare readers." :
      count > 256 ? "Include at most 256 examples. Exclude some to continue." :
      !ready ? "Agree and start above to load the reader." : "";
    blocked = !!hint;
    get("selection").textContent = hint ||
      `Start from the base. Use ${count - holdout} for training and ${holdout} for testing. Filters only change the view.`;
    controls();
  }

  get("rebuild").onclick = () => {
    invalidate("Preparing examples…");
    jobId = crypto.randomUUID();
    get("progress").removeAttribute("value");
    controls();
    get("cancel").focus();
    const samples = active.map(({ ink, strokes, text }) => ({ ink: ink ?? strokes.map(s => s.points), text }));
    send({ action: "rebuild", jobId, samples });
  };
  get("cancel").onclick = () => {
    invalidate("Rebuild cancelled. Your reader is unchanged.");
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
      get("job").textContent = (evaluating ? "Testing" : "Training") + ` · ${completed} of ${total}`;
      return;
    }
    jobId = null;
    if (data.error) {
      invalidate("Couldn’t rebuild. Check references, unsupported characters and long or repeated examples.");
      return;
    }
    const { training, holdout, base, rebuilt, adapter } = data.report;
    candidate = { revision, adapter };
    get("split").textContent = `${training} for training · ${holdout.length} held out`;
    for (const [prefix, result] of [["base", base], ["new", rebuilt]]) {
      get(prefix + "-exact").textContent = percent(result.exactMatchRate);
      get(prefix + "-cer").textContent = percent(result.cer);
    }
    // Require a strict improvement in at least one measure with no
    // regression in the other. Compare counts before rounding for display.
    const better = rebuilt.exactMatches >= base.exactMatches && rebuilt.edits <= base.edits &&
      (rebuilt.exactMatches > base.exactMatches || rebuilt.edits < base.edits);
    get("warning").hidden = better;
    get("verdict").textContent = better ? "The rebuilt reader improved on this holdout." :
      "No clear improvement. We recommend keeping your current reader.";
    get("job").textContent = "Rebuild complete. Your reader is unchanged.";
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
