"use strict";

// Loop: write the whole text, hold it, rub it out with the player's eraser,
// pause on the blank sheet, then write it again until the reader stops it.
// Links carry the settings as loop, hold and blank (link.js, README "Deep
// links"). Reduced motion shows the finished text until the reader starts
// the loop. A hidden tab pauses it.

// Seconds: the smallest, the largest and the default value.
const loopLimits = { hold: [0.5, 60, 3], blank: [0, 10, 1] };
const loopAfter = { write: "hold", hold: "erase", erase: "blank", blank: "write" };
// The running loop, or null. phase: write, hold, erase or blank. paused:
// null, "reader" or "hidden". A timer ends hold and blank; left is the time
// it still had when paused. forced: started by the reader despite reduced motion.
let looping = null,
  loopQueued = false;

const loopOn = () => $("#loop").checked;

function loopSeconds(name) {
  const [min, max, fallback] = loopLimits[name];
  const value = $("#loop-" + name).valueAsNumber;
  return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
}

// The whole text goes at the pace of a long deletion, a little longer for
// each extra row, and never more than 8 s.
const loopEraseTime = (count, rows) => Math.min(8000, eraseTime(count) * Math.sqrt(rows));

// The label of Play while the loop option is on, or null for the usual one.
function loopLabel() {
  if (!loopOn() || !scene) return null;
  if (!looping) return tr("loop.start", "Start the loop");
  return looping.paused ? tr("loop.resume", "Resume") : tr("pause", "Pause");
}

function loopShow() {
  const on = loopOn();
  $("#loop-times").hidden = !on;
  for (const id of ["#loop-stop", "#letter-loop-stop"]) $(id).hidden = !looping;
  // Reduced motion: the finished text stays until the reader starts the loop.
  const still = on && !looping && !!scene && reducedMotion.matches;
  for (const id of ["#loop-note", "#letter-loop-note"]) $(id).hidden = !still;
  const root = document.documentElement;
  if (looping) root.dataset.loop = looping.paused ? "paused" : looping.phase;
  else delete root.dataset.loop;
  play.textContent =
    loopLabel() || (scene && elapsed < scene.end ? tr("play", "Play") : tr("replay", "Replay"));
}

function loopRun() {
  previous = performance.now();
  clock = document.hidden && projection && !projection.win.closed ? projection.win : window;
  frame = clock.requestAnimationFrame(tick);
}

function loopWait(ms) {
  looping.due = performance.now() + ms;
  const phase = looping.phase;
  looping.timer = setTimeout(() => loopNext(phase), ms);
}

function loopPhase(phase) {
  clearTimeout(looping.timer);
  Object.assign(looping, { phase, left: null });
  if (frame !== null || erasing) stop();
  letterPage = null;
  if (phase === "write") {
    elapsed = 0;
    loopRun();
  } else if (phase === "erase") {
    const now = performance.now(),
      count = text.value.normalize("NFC").length;
    // The player's eraser, over every letter, left to right and row by row.
    erasing = startErase(scene, 0, count, 1, now);
    if (!erasing) return loopPhase("blank");
    erasing.loop = true;
    erasing.deadline = now + loopEraseTime(count, scene.rows.length);
    erasing.line = 0;
    // The sheet is blank once the eraser has passed.
    elapsed = 0;
    loopRun();
  } else {
    elapsed = phase === "hold" ? scene.end : 0;
    redraw();
    loopWait(loopSeconds(phase) * 1000);
  }
  loopShow();
}

// Called when a phase ends: the replay (player.js), the eraser or a timer.
function loopNext(done) {
  if (!looping || looping.phase !== done || looping.paused) return;
  loopPhase(loopAfter[done]);
}

function loopBegin(forced = false) {
  clearTimeout(looping?.timer);
  looping = null;
  if (scene && (forced || !reducedMotion.matches)) {
    finishTyping();
    looping = { phase: null, paused: null, timer: 0, forced };
    loopPhase("write");
    if (document.hidden && !(projection && !projection.win.closed)) loopPause("hidden");
  } else if (scene) {
    // Reduced motion: show the finished text, as autoplay does.
    finishTyping();
    stop();
    elapsed = scene.end;
    redraw();
  }
  loopShow();
}

function loopPause(reason) {
  if (!looping) return;
  if (looping.paused) {
    if (reason === "reader") looping.paused = reason;
    return loopShow();
  }
  looping.paused = reason;
  looping.at = performance.now();
  if (looping.phase === "hold" || looping.phase === "blank") {
    clearTimeout(looping.timer);
    looping.left = Math.max(0, looping.due - looping.at);
  } else {
    // Keep the replay position or the half-erased sheet as it is.
    clock.cancelAnimationFrame(frame);
    frame = null;
  }
  loopShow();
}

function loopResume() {
  if (!looping?.paused) return;
  const now = performance.now(),
    shift = now - looping.at;
  looping.paused = null;
  letterPage = null;
  if (looping.phase === "hold" || looping.phase === "blank") loopWait(looping.left);
  else if (looping.phase === "erase" && !erasing) return loopPhase("erase");
  else {
    // The eraser carries on where it stopped.
    if (erasing) {
      erasing.start += shift;
      erasing.deadline += shift;
      if (erasing.fadeStart !== null) erasing.fadeStart += shift;
      for (const plan of erasing.sides.values()) for (const crumb of plan.crumbs) crumb.born += shift;
    }
    loopRun();
  }
  loopShow();
}

// Stop the loop. `show`: leave the finished text on the sheet. Without it,
// the reader took over (typing, the slider, a t-bar) and the player goes on.
function loopStop(show = true) {
  if (!looping) return loopShow();
  clearTimeout(looping.timer);
  looping = null;
  if (erasing?.loop) stop();
  if (show && scene) {
    stop();
    elapsed = scene.end;
    letterPage = null;
    redraw();
  }
  loopShow();
}

// Play, the letter's Play and Space: start, pause or resume the loop.
function loopPress() {
  if (!looping) loopBegin(true);
  else if (looping.paused) loopResume();
  else loopPause("reader");
}

// After update(): typing stops the loop. Any other new layout (a setting,
// an example, the language, a resize) writes the text again, or keeps a
// pause with the whole text on the sheet. Once, after the caller finishes.
function loopUpdated(event) {
  if (!looping) return;
  if (event?.target === text || event?.type === "compositionend") return loopStop(false);
  if (loopQueued) return;
  loopQueued = true;
  queueMicrotask(() => {
    loopQueued = false;
    if (!looping) return;
    if (!scene) return loopStop(false);
    if (!looping.paused) return loopPhase("write");
    clearTimeout(looping.timer);
    if (frame !== null || erasing) stop();
    Object.assign(looping, { phase: "hold", left: loopSeconds("hold") * 1000 });
    elapsed = scene.end;
    redraw();
    loopShow();
  });
}

function setupLoop() {
  const box = $("#loop");
  box.addEventListener("change", () => (box.checked ? loopBegin() : loopStop()));
  for (const name of Object.keys(loopLimits)) {
    const input = $("#loop-" + name);
    // Out-of-range or empty values snap back into range.
    input.addEventListener("change", () => (input.value = String(loopSeconds(name))));
  }
  play.onclick = () => (loopOn() && scene ? loopPress() : toggle());
  $("#letter-play").onclick = () => {
    letterPage = null;
    play.onclick();
  };
  const replay = $("#letter-replay").onclick;
  $("#letter-replay").onclick = () => {
    if (!looping) return replay();
    looping.paused = null;
    loopPhase("write");
  };
  for (const id of ["#loop-stop", "#letter-loop-stop"]) $(id).onclick = () => loopStop();
  // The reader takes over the pen.
  slider.addEventListener("input", () => loopStop(false));
  $("#watch").addEventListener("click", () => loopStop(false), true);
  $("#guide").addEventListener("change", () => loopUpdated());
  document.addEventListener("visibilitychange", () => {
    if (!looping) return;
    if (document.hidden && !(projection && !projection.win.closed)) loopPause("hidden");
    else if (looping.paused === "hidden") loopResume();
  });
  reducedMotion.addEventListener("change", () =>
    reducedMotion.matches && looping && !looping.forced ? loopStop() : loopShow());
  window.addEventListener("inkcommons-language", loopShow);
  // Space pauses and resumes, Escape stops the loop (a second Escape leaves
  // the full-screen letter). Fields and buttons keep their own keys.
  window.addEventListener("keydown", (event) => {
    if (!loopOn() || !scene || event.defaultPrevented || $("#unlock").open) return;
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === "Escape" && looping) {
      event.preventDefault();
      event.stopImmediatePropagation();
      loopStop();
      return;
    }
    const field = event.target instanceof Element &&
      event.target.closest("input, textarea, select, button, a, summary, [contenteditable]");
    if (event.key === " " && !field && !event.repeat) {
      event.preventDefault();
      loopPress();
    }
  }, true);
  loopShow();
}
