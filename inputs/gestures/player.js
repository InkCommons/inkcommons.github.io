import { parseInkml } from "../../recognition/inkml-open.js";
import { bounds, classify } from "../../recognition/ink-gestures.js";

const { set, add } = window.InkCommonsI18n;
add({
  en: {
    "example.name": "Editing gestures",
    "example.intro": "Use the pen. Cross the x three times in one stroke to erase it, or draw a closed loop around it to select it. Double-tap the selection for actions. Try a wider zigzag if you need more room. Undo restores the erased ink.",
    "example.choose": "Gesture example", "example.short": "Short scratch", "example.slanted": "Slanted scratch",
    "example.vertical": "Vertical scratch", "example.loop": "Lasso",
    "example.play": "Play", "example.pause": "Pause", "example.replay": "Replay",
    "example.erased": "Only the x is erased.", "example.selected": "Only the x is selected.",
    "example.guide": "Synthetic InkML. The red line shows the pen movement.",
    "example.error": "Could not load this example.",
  },
  fr: {
    "example.name": "Gestes d’édition",
    "example.intro": "Avec le stylo, traversez le x trois fois sans lever la pointe pour l’effacer, ou entourez-le pour le sélectionner. Touchez deux fois la sélection pour afficher les actions. Une rature plus large peut demander davantage de passages. Annuler restaure l’encre effacée.",
    "example.choose": "Exemple de geste", "example.short": "Rature courte", "example.slanted": "Rature oblique",
    "example.vertical": "Rature verticale", "example.loop": "Lasso",
    "example.play": "Lire", "example.pause": "Pause", "example.replay": "Rejouer",
    "example.erased": "Seul le x est effacé.", "example.selected": "Seul le x est sélectionné.",
    "example.guide": "InkML synthétique. Le trait rouge montre le geste.",
    "example.error": "Impossible de charger cet exemple.",
  },
});

function svgNode(tag, attrs, parent) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  parent.append(node);
  return node;
}

// A static preview until Play. Only the last stroke is a command. Its
// outcome is computed by the same classifier as on the writing pad.
export function gesturePlayer(host) {
  host.classList.add("gesture-player");
  const select = document.createElement("select");
  set(select, "example.choose", "aria-label");
  for (const key of ["short", "slanted", "vertical", "loop"]) {
    const option = new Option("", key);
    set(option, "example." + key);
    select.add(option);
  }
  const play = document.createElement("button");
  play.type = "button";
  const download = document.createElement("a");
  download.textContent = "↓ InkML";
  download.download = "";
  const controls = document.createElement("div");
  controls.append(select, play, download);
  const note = document.createElement("span");
  note.setAttribute("role", "status");
  const svg = svgNode("svg", {"aria-hidden": true}, host);
  host.append(controls, note);
  let frame, elapsed = 0, draw, duration, revision = 0;
  function pause() {
    cancelAnimationFrame(frame);
    frame = null;
    set(play, elapsed >= duration ? "example.replay" : "example.play");
  }
  async function load() {
    const token = ++revision;
    elapsed = 0;
    pause();
    play.disabled = true;
    svg.replaceChildren();
    set(note, "example.guide");
    const file = new URL(select.value + ".inkml", import.meta.url);
    download.href = file.href;
    try {
      const response = await fetch(file);
      if (!response.ok) throw new Error("Missing gesture example");
      const {strokes, frame: size} = parseInkml(await response.text());
      if (token !== revision) return;
      const outcome = classify(strokes, 1, {scratch: true, lasso: true});
      if (!outcome) throw new Error("Unrecognised example");
      svg.setAttribute("viewBox", [0, (size.height - 100) / 2, size.width, 100].join(" "));
      const paths = strokes.map(() => svgNode("path", {}, svg));
      paths.at(-1).setAttribute("class", "gesture-path");
      const tip = svgNode("circle", {r: 4}, svg);
      const mark = svgNode("rect", {rx: 4}, svg);
      if (outcome.selected) {
        const {left, top, right, bottom} = bounds(outcome.selected);
        mark.setAttribute("x", left - 6);
        mark.setAttribute("y", top - 6);
        mark.setAttribute("width", right - left + 12);
        mark.setAttribute("height", bottom - top + 12);
      }
      const start = strokes.at(-1).points[0].t;
      duration = strokes.at(-1).points.at(-1).t - start + 350;
      draw = ms => {
        const done = ms >= duration;
        mark.style.display = done && outcome.selected ? "" : "none";
        tip.style.display = done || ms === null ? "none" : "";
        strokes.forEach((stroke, i) => {
          const gesture = i === strokes.length - 1;
          const hidden = done && (gesture || (outcome.kept && !outcome.kept.includes(stroke)));
          paths[i].style.display = hidden ? "none" : "";
          if (hidden) return;
          let last = stroke.points[0], d = "M" + last.x + " " + last.y;
          for (const p of stroke.points.slice(1)) {
            const time = ms === null ? Infinity : start + ms;
            if (p.t > time) {
              const k = (time - last.t) / (p.t - last.t);
              last = {x: last.x + k * (p.x - last.x), y: last.y + k * (p.y - last.y)};
              d += "L" + last.x + " " + last.y;
              break;
            }
            d += "L" + p.x + " " + p.y;
            last = p;
          }
          paths[i].setAttribute("d", d);
          if (gesture) {
            tip.setAttribute("cx", last.x);
            tip.setAttribute("cy", last.y);
          }
        });
      };
      draw(null);
      play.disabled = false;
    } catch {
      if (token === revision) set(note, "example.error");
    }
  }
  select.onchange = load;
  play.onclick = () => {
    if (frame != null) return pause();
    if (elapsed >= duration) elapsed = 0;
    set(note, "example.guide");
    set(play, "example.pause");
    const start = performance.now() - elapsed;
    function tick(now) {
      elapsed = Math.max(0, now - start);
      draw(elapsed);
      if (elapsed < duration) frame = requestAnimationFrame(tick);
      else {
        pause();
        set(note, select.value === "loop" ? "example.selected" : "example.erased");
      }
    }
    frame = requestAnimationFrame(tick);
  };
  host.closest("dialog")?.addEventListener("close", pause);
  load();
}

const docs = document.querySelector("#gesture-examples");
if (docs) {
  set(document.querySelector("#gestures"), "example.name");
  set(document.querySelector("#gesture-intro"), "example.intro");
  gesturePlayer(docs);
}
