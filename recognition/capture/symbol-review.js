import { separator } from "../math-display.mjs";
// Confirm whole traces on the writer's own device. No inferred segmentation.
// Only use the bundled prompt MathML, before display-specific regrouping.
const get = id => document.getElementById("review-" + id);
const { t } = window.InkCommonsI18n;

export function createReview() {
  const panel = get("panel"), dialog = get("dialog"), picker = get("sample");
  const save = get("save"), next = get("next"), undo = get("undo");
  const reviewed = new Map();
  let samples = [], prompts, archive, url, current;

  function update() {
    save.disabled = !archive || !reviewed.size;
    for (const [i, option] of Array.from(picker.options).entries()) {
      option.textContent = (reviewed.has(i) ? "✓ " : "") + (i + 1) + " · " + samples[i].prompt;
    }
  }

  function bind(zip) {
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
      reviewed.clear();
      if (dialog.open) dialog.close();
      cleanup();
      picker.replaceChildren();
    }
    while (picker.length < items.length) picker.add(new Option());
    picker.selectedIndex = items.length - 1;
    bind(null);
  }

  function cleanup() {
    current = null;
    for (const id of ["formula","ink","traces","position"]) get(id).replaceChildren();
  }
  dialog.addEventListener("close", cleanup);
  get("cancel").onclick = () => dialog.close();

  get("open").onclick = () => {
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
    selected.clear();
    if (groups.length < nodes.length) return draw();
    reviewed.set(index,groups.map((group,symbol)=>({symbol,traces:group.map(i=>"t"+i)})));
    update();
    dialog.close();
  };

  save.onclick = async () => {
    const zip = archive;
    try {
      const hash = new Uint8Array(await crypto.subtle.digest("SHA-256",await zip.arrayBuffer()));
      if (archive !== zip) return;
      const zipSha256 = Array.from(hash,b=>b.toString(16).padStart(2,"0")).join("");
      const rows = samples.flatMap(({prompt},i)=>reviewed.has(i) ? [{
        id:"formula-"+String(i+1).padStart(4,"0"), prompt, symbols:reviewed.get(i)
      }] : []);
      const data = { format:"inkcommons-symbol-review/1",zipSha256,samples:rows };
      if (url) URL.revokeObjectURL(url);
      url = URL.createObjectURL(new Blob([JSON.stringify(data)],{type:"application/json"}));
      const link = document.createElement("a");
      link.download = "inkcommons-symbol-review.json";
      link.href = url;
      link.click();
    } catch {
      if (archive === zip) get("error").hidden = false;
    }
  };
  return {show,bind};
}
