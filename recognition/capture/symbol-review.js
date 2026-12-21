import { separator } from "../math-display.mjs";
import { readReviewZip } from "./review-import.mjs?v=2";
import { canSuggest, makeReview, readReview, readSuggestions } from "./review-data.mjs";
// Confirm whole traces on the writer's own device, one symbol at a time.
// Only use the bundled prompt MathML, before display-specific regrouping.
const get = id => document.getElementById("review-" + id);
const { t, set } = window.InkCommonsI18n;

export function createReview() {
  const panel = get("panel"), dialog = get("dialog"), picker = get("sample");
  const save = get("save"), next = get("next"), undo = get("undo");
  const workspace = get("archive"), zipInput = get("zip"), jsonInput = get("json");
  const suggestionsInput = get("suggestions"), suggestionsLabel = get("suggestions-label");
  const setup = document.getElementById("setup");
  const home = panel.previousElementSibling;
  let reviewed = new Map(), suggestions = new Map(), dirty = false, revision = 0;
  let samples = [], prompts, archive, url, current;

  function update() {
    save.disabled = !archive || !reviewed.size;
    set(get("progress"), samples.length ?
      () => t("review.progress", { done: reviewed.size, total: samples.length }) : "");
    for (const [i, option] of Array.from(picker.options).entries()) {
      option.textContent = (reviewed.has(i) ? "✓ " : "") + (i + 1) + " · " + samples[i].prompt;
    }
  }

  function bind(zip) {
    revision++;
    if (url) URL.revokeObjectURL(url);
    url = null;
    archive = zip;
    get("error").hidden = true;
    update();
  }

  function show(items, list) {
    samples = items;
    prompts = list;
    panel.hidden = !items.length;
    if (!items.length) {
      clearSelection();
      reviewed.clear();
      suggestions.clear();
      dirty = false;
      if (dialog.open) dialog.close();
      cleanup();
      picker.replaceChildren();
    }
    while (picker.length < items.length) picker.add(new Option());
    picker.selectedIndex = items.length - 1;
    bind(null);
  }

  // Keep archived ink out of the recording, consent and ZIP export flow.
  // Only the symbol editor moves between the two views.
  const load = get("load"), error = get("load-error");
  let chosen;
  function choose() {
    error.hidden = true;
    load.disabled = !chosen;
  }
  function clearSelection() {
    chosen = null;
    // Clearing the ZIP input also invalidates a read still in flight below.
    zipInput.value = jsonInput.value = suggestionsInput.value = "";
    suggestionsLabel.hidden = true;
    choose();
  }
  jsonInput.onchange = suggestionsInput.onchange = choose;
  zipInput.onchange = async () => {
    chosen = null;
    suggestionsInput.value = "";
    suggestionsLabel.hidden = true;
    choose();
    const zip = zipInput.files[0];
    if (!zip) return;
    try {
      const { samples, prompts } = await readReviewZip(zip);
      if (zip !== zipInput.files[0]) return;
      chosen = { zip, samples, prompts };
      suggestionsLabel.hidden = !canSuggest(samples, prompts);
      choose();
    } catch {
      if (zip === zipInput.files[0]) error.hidden = false;
    }
  };
  load.onclick = async () => {
    if (!chosen || setup.hidden) return;
    const { zip, samples: items, prompts: list } = chosen;
    const sidecar = jsonInput.files[0], hints = suggestionsInput.files[0];
    setup.inert = true;
    load.disabled = true;
    error.hidden = true;
    try {
      const restored = sidecar ? await readReview(sidecar, zip, items, list) : new Map();
      const proposed = hints ? await readSuggestions(hints, zip, items, list) : new Map();
      show(items, list);
      reviewed = restored;
      suggestions = proposed;
      bind(zip);
      picker.selectedIndex = Math.max(0, items.findIndex((_, i) => !reviewed.has(i)));
      get("work").append(panel);
      get("note").hidden = true;
      panel.open = true;
      setup.hidden = true;
      workspace.hidden = false;
      clearSelection();
      get("heading").focus();
    } catch {
      error.hidden = false;
    } finally {
      setup.inert = false;
      load.disabled = !chosen;
    }
  };
  get("close").onclick = () => {
    if (dirty && !window.confirm(t("review.discard"))) return;
    show([], []);
    home.after(panel);
    panel.open = false;
    get("note").hidden = false;
    workspace.hidden = true;
    setup.hidden = false;
    zipInput.focus();
  };

  function restoreSelection() {
    const { index, groups } = current;
    const previous = (reviewed.get(index) ?? suggestions.get(index))?.[groups.length];
    const used = new Set(groups.flat());
    current.selected = new Set(previous?.traces.map(id => Number(id.slice(1))).filter(i => !used.has(i)));
  }

  function cleanup() {
    current = null;
    get("unconfirmed").hidden = true;
    for (const id of ["formula","ink","traces","position"]) get(id).replaceChildren();
  }
  dialog.addEventListener("close", () => { if (!dialog.open) cleanup(); });
  get("cancel").onclick = () => dialog.close();

  get("open").onclick = () => {
    cleanup();
    const index = picker.selectedIndex, sample = samples[index];
    const prompt = prompts.find(p => p.id === sample.prompt);
    const root = new DOMParser().parseFromString(prompt.mathml, "application/xml").documentElement;
    const math = document.importNode(root,true);
    for (const mo of math.querySelectorAll("mo")) {
      if (mo.textContent === "." && mo.previousElementSibling?.localName === "mn"
          && mo.nextElementSibling?.localName === "mn") mo.textContent = separator(sample.lang);
    }
    const nodes = [...math.querySelectorAll("[data-symbol]")].sort((a,b) =>
      Number(a.getAttribute("data-symbol")) - Number(b.getAttribute("data-symbol")));
    if (!nodes.length || nodes.some((n,i) => n.getAttribute("data-symbol") !== String(i))) {
      get("error").hidden = false;
      return;
    }
    get("formula").replaceChildren(math);
    current = { index, nodes, groups: [], selected: new Set(), marks: [] };
    get("unconfirmed").hidden = reviewed.has(index) || !suggestions.has(index);
    restoreSelection();
    const svg = get("ink");
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
    for (const [i,{points}] of sample.strokes.entries()) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = String(i+1);
      const path = document.createElementNS(svg.namespaceURI, "path");
      const d = points.map(({x,y}) => {
        left = Math.min(left,x); top = Math.min(top,y);
        right = Math.max(right,x); bottom = Math.max(bottom,y);
        return x+" "+y;
      });
      // A repeated endpoint also makes a single-point stroke visible.
      path.setAttribute("d","M"+d[0]+" L"+d.join(" "));
      button.onclick = () => {
        if (current.selected.has(i)) current.selected.delete(i);
        else current.selected.add(i);
        draw();
      };
      path.onclick = () => button.click();
      get("traces").append(button);
      svg.append(path);
      current.marks.push({button,path});
    }
    svg.setAttribute("viewBox",[left-8,top-8,right-left+16,bottom-top+16].join(" "));
    draw();
    dialog.showModal();
  };

  function draw() {
    const { nodes, marks, groups, selected } = current;
    const used = new Set(groups.flat());
    const node = nodes[groups.length];
    const glyph = ({mfrac:"―",msqrt:"√",mroot:"√"})[node.localName] ?? node.textContent;
    get("position").textContent = t("review.position",{number:groups.length+1,total:nodes.length})+" · "+glyph;
    for (const n of nodes) n.classList.toggle("target", n === node);
    marks.forEach(({button,path}, i) => {
      button.disabled = used.has(i);
      button.setAttribute("aria-pressed",String(selected.has(i)));
      path.classList.toggle("assigned",used.has(i));
      path.classList.toggle("selected",selected.has(i));
    });
    undo.disabled = !groups.length;
    const left = marks.length-used.size-selected.size;
    const remaining = nodes.length-groups.length-1;
    next.disabled = !selected.size || left < remaining || (!remaining && left !== 0);
    get("warning").hidden = !((selected.size && !remaining && left) || left < remaining);
  }

  undo.onclick = () => {
    current.selected = new Set(current.groups.pop());
    draw();
  };

  next.onclick = () => {
    const {groups,selected,nodes,index} = current;
    groups.push([...selected].sort((a,b)=>a-b));
    if (groups.length < nodes.length) {
      restoreSelection();
      return draw();
    }
    reviewed.set(index,groups.map((group,symbol)=>({symbol,traces:group.map(i=>"t"+i)})));
    dirty = true;
    revision++;
    update();
    if (!workspace.hidden) {
      const pending = samples.findIndex((_, i) => !reviewed.has(i));
      if (pending >= 0) picker.selectedIndex = pending;
    }
    dialog.close();
  };

  save.onclick = async () => {
    const token = revision;
    try {
      const data = await makeReview(archive, samples, reviewed);
      if (revision !== token) return;
      if (url) URL.revokeObjectURL(url);
      url = URL.createObjectURL(new Blob([JSON.stringify(data)],{type:"application/json"}));
      const link = document.createElement("a");
      link.download = "inkcommons-symbol-review.json";
      link.href = url;
      link.click();
      dirty = false;
      get("error").hidden = true;
    } catch {
      if (revision === token) get("error").hidden = false;
    }
  };
  return { show, clearSelection, bind(zip) { if (workspace.hidden) bind(zip); } };
}
