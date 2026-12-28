// The Formula demo's Edit mode (ADR 0036 of InkCommons Recognition). A
// toggle next to the pad. Outside it, strokes go to the pad as
// before. In it, each finished stroke is first tested as a gesture
// (formula-gestures.mjs), against the best reading of exactly the ink on
// the pad:
// - a scratch-out deletes the symbols it covers or crosses, as one Undo
//   step, and is never ink. Over no symbol it deletes nothing and is dropped.
// - a caret or a vertical bar in a gap between symbols, or before or after
//   them all, opens an insertion point, shown by a marker. The strokes
//   written next go in there: the symbols to the right on the same band move
//   right as the new ink grows. The insertion is one Undo step and ends with
//   the toggle, Esc, another gesture or a pause of PAUSE ms. A caret or a
//   bar written over its two neighbours or between them is ink (a 1, a |).
//   It takes every other stroke too, also one over a symbol.
// - any other stroke, or a caret or a bar in no gap, whose box overlaps one
//   symbol's ink box by OVERLAP of the smaller box replaces that symbol: its
//   ink goes, the stroke stays. The strokes that follow within FOLLOW ms
//   (pen up) over the same box join it, a caret or a bar too (the | of a
//   +); a scratch-out never does. The replacement is one Undo step and ends
//   with the pause, the toggle, Esc, or a stroke elsewhere, which is then
//   resolved as any other. A stroke over a symbol written less than SETTLE
//   ms before continues that symbol and is ink.
// Any other stroke is ink: the pad's own gestures (Gestures dialog) are
// suspended while the mode is on, and come back as the writer set them.
import { EDIT_GESTURES, resolveEdit, gestureShape, insertionStrokes, inZone, overReplaced, union, box } from "./formula-gestures.mjs?v=replace1";

const { set, t } = window.InkCommonsI18n;

// Do two lists hold the same strokes, in the same order?
const same = (a, b) => a.length === b.length && a.every((s, i) => s === b[i]);

/**
 * `button` toggles the mode (aria-pressed), `status` says what a gesture
 * did, `marker` shows the insertion point over the pad. `reading()` returns
 * the best reading the gestures resolve against: `{ ink, symbols,
 * relations }`, `ink` the strokes that were read, or null. `onEdit` runs
 * after an edit changed the ink, `onChange(on)` when the mode changes. The
 * page calls `sync()` whenever the pad's ink changes.
 */
export function createEditMode({ pad, button, status, marker, reading, onEdit = () => {}, onChange = on => {} }) {
  let on = false;
  // The open insertion: what openInsertion returned, with the strokes
  // written into it (`inserted`), how far its right side moved (`shift`)
  // and the pad's ink after its last step (`expected`).
  let insertion = null;
  // The open replacement: its h, the box of the replaced symbol with the
  // strokes written over it (`box`), how many there are (`count`) and the
  // pad's ink after its last step (`expected`).
  let replacement = null;
  let pause = 0;
  const say = (key, vars) => {
    status.dataset.result = key ? key.split(".").at(-1) : "";
    set(status, key ? () => t(key, vars) : "");
  };

  // Show the marker where the next ink goes, across the band.
  function place() {
    const view = insertion && pad.transform;
    marker.hidden = !view;
    if (!view) return;
    const { canvas } = pad;
    marker.style.left = `${canvas.offsetLeft + view.left + (insertion.x + insertion.shift) * view.scale}px`;
    marker.style.top = `${canvas.offsetTop + view.top + insertion.band.top * view.scale}px`;
    marker.style.height = `${(insertion.band.bottom - insertion.band.top) * view.scale}px`;
  }
  new ResizeObserver(place).observe(pad.canvas);

  // The pause: counted while the pen is up, from the last stroke.
  function arm() {
    clearTimeout(pause);
    pause = setTimeout(() => {
      pause = 0;
      if (pad.drawing) return;
      close();
      release();
    }, insertion ? EDIT_GESTURES.insert.PAUSE : EDIT_GESTURES.replace.FOLLOW);
  }
  pad.canvas.addEventListener("pointerdown", event => {
    if (event.button !== 0) return;
    clearTimeout(pause);
    pause = 0;
  });

  /**
   * End the insertion. Without `key`, the status says what went in; with
   * one, it says that; with null, nothing (the caller says what follows).
   */
  function close(key) {
    if (!insertion) return;
    const count = insertion.inserted.length;
    insertion = null;
    clearTimeout(pause);
    pause = 0;
    marker.hidden = true;
    delete status.dataset.inserted;
    delete status.dataset.gesture;
    if (key === undefined) {
      if (count) status.dataset.inserted = String(count);
      say(count ? "demo.edit.inserted" : "demo.edit.closed", { count });
    } else if (key) say(key);
  }

  /**
   * End the replacement: the next stroke over its box is a new one. With
   * `key`, the status says that.
   */
  function release(key) {
    if (!replacement) return;
    replacement = null;
    clearTimeout(pause);
    pause = 0;
    if (key) say(key);
  }

  function toggle(next) {
    next = Boolean(next);
    if (next === on) return;
    on = next;
    if (!on) {
      close(null);
      release();
    }
    button.setAttribute("aria-pressed", String(on));
    pad.canvas.classList.toggle("editing", on);
    // The pad's own scratch and circle to select wait while the mode is on,
    // so its scratch-out is the only erasure. The stored choices stay.
    pad.gesturesSuspended = on;
    status.hidden = !on;
    delete status.dataset.deleted;
    delete status.dataset.replaced;
    say(on ? "demo.edit.hint" : "");
    onChange(on);
  }
  button.setAttribute("aria-pressed", "false");
  button.addEventListener("click", () => {
    if (!pad.drawing) toggle(!on);
  });
  document.addEventListener("keydown", event => {
    if (event.key !== "Escape" || pad.drawing) return;
    if (insertion) close();
    else release();
  });

  // A gesture against the reading of exactly this ink, stroke for stroke.
  // During an insertion, h without that reading is the insertion's.
  function resolve(stroke, ink, scale) {
    const read = reading();
    const fresh = !!read && same(read.ink, ink);
    const edit = resolveEdit(stroke.points, {
      ink, symbols: fresh ? read.symbols : null, relations: fresh ? read.relations : null, scale, fallback: insertion?.h,
    });
    return edit && { ...edit, fresh };
  }

  // One more stroke into the open insertion: the right side makes room.
  function insert(stroke) {
    insertion.inserted.push(stroke);
    const { strokes, shift } = insertionStrokes(insertion, insertion.inserted);
    insertion.shift = shift;
    insertion.expected = strokes.slice();
    arm();
    if (insertion.inserted.length === 1) queueMicrotask(onEdit);
    return { strokes, amend: insertion.inserted.length > 1 };
  }

  // One more stroke over the open replacement: it joins the same Undo step.
  function follow(stroke, ink) {
    const strokes = [...ink, stroke];
    replacement.box = union(replacement.box, box(stroke.points));
    replacement.expected = strokes.slice();
    status.dataset.replaced = String(++replacement.count);
    arm();
    return { strokes, amend: true };
  }

  function apply(edit, ink, stroke) {
    delete status.dataset.deleted;
    delete status.dataset.replaced;
    if (edit.gesture === "replace") {
      const strokes = [...edit.strokes, stroke];
      replacement = { h: edit.h, box: union(edit.box, box(stroke.points)), count: 1, expected: strokes.slice() };
      status.dataset.replaced = "1";
      say("demo.edit.replaced");
      arm();
      queueMicrotask(onEdit);
      return { strokes };
    }
    if (edit.gesture === "scratch") {
      if (!edit.deleted.length) {
        say(edit.fresh || !ink.length ? "demo.edit.none" : "demo.edit.wait");
        return {};
      }
      status.dataset.deleted = String(edit.deleted.length);
      say("demo.edit.deleted", { count: edit.deleted.length });
      queueMicrotask(onEdit);
      return { strokes: edit.strokes };
    }
    if (!edit.insertion) {
      say("demo.edit.waitInsert");
      return {};
    }
    insertion = { ...edit.insertion, gesture: edit.gesture, inserted: [], shift: 0, expected: ink.slice() };
    status.dataset.gesture = edit.gesture;
    say("demo.edit.insert");
    arm();
    queueMicrotask(place);
    return {};
  }

  pad.editGesture = (stroke, ink, scale) => {
    if (!on) return null;
    // The ink changed since the open edit's last step (Undo, Clear…): it is over.
    if (insertion && !same(ink, insertion.expected)) close("demo.edit.hint");
    if (replacement && !same(ink, replacement.expected)) release("demo.edit.hint");
    if (insertion) {
      const shape = gestureShape(stroke.points, insertion.h);
      // Over the insertion's neighbours or between them, a caret or a bar is ink.
      if (!shape || (shape.gesture !== "scratch" && inZone(insertion, shape.x, insertion.shift))) return insert(stroke);
      // Elsewhere, a gesture ends the insertion and does what it does. A
      // caret or a bar in no gap is ink there, also over a symbol.
      const edit = resolve(stroke, ink, scale);
      if (!edit || edit.gesture === "replace") return insert(stroke);
      close(null);
      return apply(edit, ink, stroke);
    }
    if (replacement) {
      // Over the replaced box, a stroke joins it, a caret or a bar too (the
      // | of a +). A scratch-out, or a stroke elsewhere, ends it first.
      const shape = gestureShape(stroke.points, replacement.h);
      if (shape?.gesture !== "scratch" && overReplaced(stroke.points, replacement.box)) return follow(stroke, ink);
      release();
    }
    const edit = resolve(stroke, ink, scale);
    return edit && apply(edit, ink, stroke);
  };

  return {
    get on() { return on; },
    set: toggle,
    /** The pad's ink changed: follow it with the marker, or end the open edit. */
    sync() {
      if (pad.drawing) return;
      if (replacement && !same(pad.strokes, replacement.expected)) release("demo.edit.hint");
      if (insertion && !same(pad.strokes, insertion.expected)) close("demo.edit.hint");
      if (insertion) place();
      // A stroke that was cancelled stopped the pause: count it again.
      if ((insertion || replacement) && !pause) arm();
    },
  };
}
