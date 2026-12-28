// The Formula demo's Edit mode (ADR 0036 of InkCommons Recognition, phase
// 1). A toggle next to the pad. Outside it, strokes go to the pad as
// before. In it, each finished stroke is first tested as a gesture
// (formula-gestures.mjs): a scratch-out deletes the symbols of the best
// reading it covers or crosses, as one Undo step, and is never ink. A
// scratch-out over no symbol deletes nothing and is dropped. Any other
// stroke is ink: the pad's own gestures (Gestures dialog) are suspended
// while the mode is on, and come back as the writer set them.
import { resolveEdit } from "./formula-gestures.mjs";

const { set, t } = window.InkCommonsI18n;

/**
 * `button` toggles the mode (aria-pressed), `status` says what a gesture
 * did. `reading()` returns the best reading the gestures resolve against:
 * `{ ink, symbols }`, `ink` the strokes that were read, or null. `onEdit`
 * runs after an edit changed the ink, `onChange(on)` when the mode changes.
 */
export function createEditMode({ pad, button, status, reading, onEdit = () => {}, onChange = on => {} }) {
  let on = false;
  const say = (key, vars) => {
    status.dataset.result = key ? key.split(".").at(-1) : "";
    set(status, key ? () => t(key, vars) : "");
  };

  function toggle(next) {
    next = Boolean(next);
    if (next === on) return;
    on = next;
    button.setAttribute("aria-pressed", String(on));
    pad.canvas.classList.toggle("editing", on);
    // The pad's own scratch and circle to select wait while the mode is on,
    // so its scratch-out is the only erasure. The stored choices stay.
    pad.gesturesSuspended = on;
    status.hidden = !on;
    delete status.dataset.deleted;
    say(on ? "demo.edit.hint" : "");
    onChange(on);
  }
  button.setAttribute("aria-pressed", "false");
  button.addEventListener("click", () => {
    if (!pad.drawing) toggle(!on);
  });

  pad.editGesture = (stroke, ink, scale) => {
    if (!on) return null;
    // The reading must be of exactly this ink, stroke for stroke.
    const read = reading();
    const fresh = !!read && read.ink.length === ink.length && read.ink.every((s, i) => s === ink[i]);
    const edit = resolveEdit(stroke.points, { ink, symbols: fresh ? read.symbols : null, scale });
    if (!edit) return null;
    if (!edit.deleted.length) {
      delete status.dataset.deleted;
      say(fresh || !ink.length ? "demo.edit.none" : "demo.edit.wait");
      return {};
    }
    status.dataset.deleted = String(edit.deleted.length);
    say("demo.edit.deleted", { count: edit.deleted.length });
    queueMicrotask(onEdit);
    return { strokes: edit.strokes };
  };

  return {
    get on() { return on; },
    set: toggle,
  };
}
