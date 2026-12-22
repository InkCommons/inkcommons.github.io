import { gesturePlayer } from "../inputs/gestures/player.js?v=spacing4";

const { set, add } = window.InkCommonsI18n;
add({
  en: {
    "gesture.open": "Gestures",
    "gesture.title": "Editing gestures",
    "gesture.pen": "Write with the pen. Turn off a gesture to keep drawing that shape as ink.",
    "gesture.scratch": "Scratch out",
    "gesture.scratchHint": "Cross the ink three times without lifting. For a wide zigzag, use five passes.",
    "gesture.lasso": "Circle to select",
    "gesture.lassoHint": "Draw a wide, closed loop around whole strokes. Tap outside the selection to release it.",
    "gesture.insert": "Make room",
    "gesture.insertHint": "Draw a caret ∧ in the gap in one stroke to make room for an insertion.",
    "gesture.bridge": "Close gap",
    "gesture.bridgeHint": "Draw a wide, flat-topped bridge across the gap to bring the two sides closer.",
    "gesture.space": "Add space",
    "gesture.spaceHint": "Draw straight down in a gap. Leave off to write absolute values and norms.",
    "gesture.move": "Move",
    "gesture.moveHint": "Drag from inside the frame. Lift to place the selected strokes.",
    "gesture.tap": "Selection actions",
    "gesture.tapHint": "Double-tap inside the frame for more options. Tap the eraser to delete the selection.",
    "gesture.undo": "Undo restores an erasure. Right after a selection, Undo keeps the loop as ink.",
    "gesture.done": "Done",
    "gesture.delete": "Delete selected strokes",
    "gesture.keep": "Keep the loop as ink",
    "gesture.release": "Deselect",
    "gesture.close": "Close",
  },
  fr: {
    "gesture.open": "Gestes",
    "gesture.title": "Gestes d’édition",
    "gesture.pen": "Utilisez le stylo. Décochez un geste pour pouvoir tracer cette forme comme de l’encre.",
    "gesture.scratch": "Raturer",
    "gesture.scratchHint": "Traversez les traits trois fois sans lever la pointe. Pour un zigzag large, faites cinq passages.",
    "gesture.lasso": "Entourer pour sélectionner",
    "gesture.lassoHint": "Tracez une grande boucle fermée autour de traits entiers. Touchez l’extérieur pour désélectionner.",
    "gesture.insert": "Faire de la place",
    "gesture.insertHint": "Tracez un ∧ d’un seul geste entre deux groupes pour les écarter.",
    "gesture.bridge": "Rapprocher",
    "gesture.bridgeHint": "Tracez un pont large à sommet plat au-dessus de l’espace à réduire.",
    "gesture.space": "Écarter",
    "gesture.spaceHint": "Tracez un trait vertical vers le bas dans un espace. Laissez cette case décochée pour écrire des valeurs absolues et des normes.",
    "gesture.move": "Déplacer",
    "gesture.moveHint": "Faites glisser depuis l’intérieur du cadre. Relâchez pour déposer les traits.",
    "gesture.tap": "Actions de la sélection",
    "gesture.tapHint": "Touchez deux fois dans le cadre pour voir les actions. Touchez la gomme pour supprimer la sélection.",
    "gesture.undo": "Annuler restaure les traits effacés. Juste après une sélection, Annuler conserve la boucle comme encre.",
    "gesture.done": "Terminé",
    "gesture.delete": "Supprimer les traits sélectionnés",
    "gesture.keep": "Garder la boucle comme encre",
    "gesture.release": "Désélectionner",
    "gesture.close": "Fermer",
  },
});

function element(tag, label, id) {
  const node = document.createElement(tag);
  if (label) set(node, "gesture." + label);
  if (id) node.id = id;
  if (tag === "button") node.type = "button";
  return node;
}

const spacingKeys = ["insert", "bridge", "space"];
const examples = {
  scratch: "M5 8 L59 13 5 18 59 23 5 28 59 33",
  lasso: "M29 4 C-3 5 -4 37 31 37 C70 37 70 3 33 4",
  insert: "M23 32 L32 10 41 32",
  bridge: "M15 30 L19 14 43 14 48 30",
  space: "M32 6 V36 M25 29 L32 36 39 29",
  move: "M30 21 H58 M50 13 L58 21 50 29",
  tap: "M42 16 a6 6 0 1 1 0 12 a6 6 0 1 1 0 -12 M42 11 a11 11 0 1 1 0 22 a11 11 0 1 1 0 -22",
};

function example(key) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 64 42");
  svg.setAttribute("aria-hidden", "true");
  for (const [i, shape] of [spacingKeys.includes(key) ? "M9 10 V32 M52 10 V32" : "M20 14 Q25 11 29 22 T40 27 M38 12 L21 29", examples[key]].entries()) {
    const path = document.createElementNS(svg.namespaceURI, "path");
    path.setAttribute("d", shape);
    if (!i && (key === "move" || key === "tap")) path.setAttribute("transform", "translate(-13 0)");
    svg.append(path);
  }
  return svg;
}

export function addGestureHelp(pad, settings, actions, movable) {
  function dialog(id, title) {
    const box = element("dialog", null, id);
    box.className = "gesture-dialog";
    box.setAttribute("aria-labelledby", id + "-title");
    box.append(element("h2", title, id + "-title"));
    box.addEventListener("keydown", event => {
      if (box.open) event.stopPropagation();
    });
    actions.after(box);
    return box;
  }
  const help = dialog("gesture-help", "title");
  const open = element("button", "open", "gestures");
  open.prepend(example("lasso"));
  open.setAttribute("aria-haspopup", "dialog");
  const closeHelp = element("button", null, "gesture-close");
  closeHelp.textContent = "×";
  set(closeHelp, "gesture.close", "aria-label");
  closeHelp.onclick = () => help.close();
  help.prepend(closeHelp);
  const player = element("section");
  open.onclick = () => {
    if (pad.drawing) return;
    if (!player.childElementCount) gesturePlayer(player, movable);
    help.showModal();
  };
  settings.querySelector(".guide-size").after(open);
  help.append(element("p", "pen"), player);
  for (const key of ["scratch", "lasso", "move", "tap", ...spacingKeys]) {
    if ((key === "move" || spacingKeys.includes(key)) && !movable) continue;
    const row = element("div");
    const label = element("strong", key);
    const text = element("span");
    text.append(label, element("span", key + "Hint"));
    row.append(example(key), text);
    if (key in pad.gestures) {
      const box = element("input", null, "gesture-" + key);
      box.type = "checkbox";
      const pref = "inkcommons-gesture-" + key;
      try {
        // A previous spacing opt-in covers the caret and bridge only.
        const legacy = (key === "insert" || key === "bridge") && localStorage.getItem("inkcommons-gesture-spacing") === "true";
        const defaultOn = !spacingKeys.includes(key) || legacy;
        pad.gestures[key] = (localStorage.getItem(pref) ?? String(defaultOn)) === "true";
      } catch { /* Optional. */ }
      box.checked = pad.gestures[key];
      box.onchange = () => {
        pad.gestures[key] = box.checked;
        try { localStorage.setItem(pref, String(box.checked)); } catch { /* Page only. */ }
      };
      const target = element("label");
      target.htmlFor = box.id;
      label.replaceWith(target);
      target.append(label);
      row.append(box);
    } else row.id = "gesture-" + key;
    help.append(row);
  }
  const done = element("button", "done", "gestures-done");
  done.onclick = () => help.close();
  help.append(element("p", "undo"), done);

  const menu = dialog("selection-menu", "tap");
  // Some touch browsers retarget the second tap's compatibility click to
  // a button under the finger when the dialog opens during pointerup.
  let pressed = null;
  menu.addEventListener("pointerdown", event => { pressed = event.target; });
  menu.addEventListener("click", event => {
    if (event.detail && pressed !== event.target) {
      event.preventDefault();
      event.stopPropagation();
    }
    pressed = null;
  }, true);
  const bar = element("div", null, "selection-actions");
  bar.hidden = true;
  actions.after(bar);
  const show = element("button", "tap", "selection-open");
  show.setAttribute("aria-haspopup", "dialog");
  const keep = element("button", "keep", "selection-keep");
  show.onclick = () => {
    if (!pad.drawing && !pad.canvas.inert && pad.selection) {
      keep.hidden = !pad.selection.loop;
      pressed = null;
      menu.showModal();
    }
  };
  const remove = element("button", "delete", "selection-delete");
  const release = element("button", "release");
  const dismiss = element("button", "release");
  const close = element("button", "close");
  bar.append(show, release);
  menu.append(keep, dismiss, remove, close);
  remove.onclick = () => pad.deleteSelection();
  keep.onclick = () => pad.undo();
  release.onclick = dismiss.onclick = () => pad.deselect();
  close.onclick = () => menu.close();
  pad.canvas.addEventListener("ink-selection", () => {
    bar.hidden = !pad.selection;
    if (bar.hidden && menu.open) {
      menu.close();
      // The launcher disappears with the selection. Move focus out of the
      // closed dialog immediately so the next Undo reaches the pad.
      actions.querySelector("#pen").focus({preventScroll: true});
    }
  });
  pad.canvas.addEventListener("ink-actions", () => show.click());
}
