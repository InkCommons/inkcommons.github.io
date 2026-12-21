"use strict";

(async () => {
  const ui = window.InkCommonsI18n;
  const $ = id => document.getElementById(id);
  const label = (key, vars) => ui.t("bi." + key, vars);
  const num = (x, digits = 3) => ui.number(x, {minimumFractionDigits: digits, maximumFractionDigits: digits});
  const pct = (x, digits = 2) => ui.number(x, {style: "percent", minimumFractionDigits: digits, maximumFractionDigits: digits});
  function el(tag, value) {
    const node = document.createElement(tag);
    node.textContent = value;
    return node;
  }
  function table(head, body, titles, data, selected = "") {
    $(head).replaceChildren(...titles.map(s => {
      const cell = el("th", s);
      cell.scope = "col";
      return cell;
    }));
    $(body).replaceChildren(...data.map(row => {
      const tr = document.createElement("tr");
      if (row[0] === selected) tr.className = "active";
      row.forEach((s, i) => {
        const cell = el(i ? "td" : "th", s);
        if (!i) cell.scope = "row";
        else cell.dataset.label = titles[i];
        tr.append(cell);
      });
      return tr;
    }));
  }
  function card(name, value, note) {
    const div = document.createElement("div");
    div.append(el("span", name), el("strong", value), el("small", note));
    return div;
  }
  function plot(kind, pair, share) {
    const roc = kind === "roc";
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    // The accessible names and live values are also in the review table.
    function draw(tag, attrs, text = "") {
      const node = document.createElementNS(svg.namespaceURI, tag);
      for (const [k,v] of Object.entries(attrs)) node.setAttribute(k, String(v));
      node.textContent = text;
      svg.append(node);
    }
    const vertical = label(roc ? "recall" : "precision");
    const horizontal = label(roc ? "false" : "recall");
    svg.setAttribute("viewBox", "0 0 420 300");
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", vertical + " / " + horizontal);
    const x = t => 54 + 344 * t;
    const y = t => 244 - 204 * t;
    const font = {fill:"currentColor", "text-anchor":"middle"};
    draw("text", {...font, x:54, y:19, "text-anchor":"start"}, vertical);
    draw("text", {...font, x:226, y:292}, horizontal);
    for (const n of [0,.25,.5,.75,1]) {
      draw("path", {d:"M54 "+y(n)+"h344 M"+x(n)+" 40v204",stroke:"var(--rule)"});
      draw("text", {...font, x:x(n), y:265}, pct(n,0));
      draw("text", {...font, x:46, y:y(n)+4, "text-anchor":"end"}, pct(n,0));
    }
    if (roc) draw("path", {d:"M54 244L398 40",stroke:"var(--soft)","stroke-dasharray":"3 4"});
    pair.forEach((m, j) => {
      const color = j ? "var(--red)" : "var(--ink)";
      const coords = p => [x(p[roc ? 0 : 1]), y(p[roc ? 1 : 2])];
      if (!roc) draw("path", {d:"M54 "+y(m.prevalence)+"h344",stroke:color,"stroke-dasharray":"3 4"});
      draw("polyline", {points:m.points.map(p => coords(p).join(",")).join(" "),fill:"none",
        stroke:color,"stroke-width":2.5,"stroke-dasharray":j ? "none" : "7 4"});
      const [cx,cy] = coords(m.points[share]);
      draw("circle", {cx,cy,r:j ? 5 : 7,fill:color,stroke:"var(--sheet)","stroke-width":1.5});
    });
    $(kind).replaceChildren(svg);
  }
  try {
    const response = await fetch("./results.json");
    if (!response.ok) throw Error("Results unavailable");
    const {batches, stress, ranking} = await response.json();
    const batch = $("batch"), method = $("method"), share = $("share");
    function review() {
      const {methods} = batches[Number(batch.value)];
      const pair = [methods.pen, methods[method.value]];
      const index = Number(share.value);
      $("percent").textContent = pct(index/100,0);
      $("candidate").textContent = label(method.value);
      plot("roc",pair,index);
      plot("pr",pair,index);
      table("reviewHead","reviewRows",["reader","false","recall","precision","retained"].map(k => label(k)),
        pair.map((m,i) => [label(i ? method.value : "pen"),...m.points[index].map(n => pct(n))]), label(method.value));
    }
    function render() {
      const d = batches[Number(batch.value)];
      const names = Object.keys(d.methods);
      const current = method.value;
      method.replaceChildren(...names.slice(1).map(k => new Option(label(k),k)));
      method.value = names.includes(current) ? current : names.at(-1);
      const selected = method.value;
      const a = d.methods.pen, b = d.methods[selected];
      const delta = d.comparisons[selected+"-pen"];
      $("scope").textContent = label("samples",{n:d.samples,chars:num(d.characters,0),texts:d.prompts,writers:d.writers});
      $("stats").replaceChildren(
        card(label("rate"),pct(b.cer),label("pen")+" · "+pct(a.cer)),
        card(label("gain"),num(delta?.gain ?? (a.cer-b.cer)*100,2)+" pp",
          delta ? label("interval")+" ["+delta.ci.map(v => num(v,2)).join(", ")+"]" : label("change")),
        card(label("auc"),num(b.auc),label("pen")+" · "+num(a.auc))
      );
      $("finding").textContent = label("details");
      table("head","rows",[label("reader"),"CER","WER",label("exact"),label("errors"),label("auc"),"AP"],
        Object.entries(d.methods).map(([k,m]) => [label(k),pct(m.cer),pct(m.wer),pct(1-m.prevalence),pct(m.prevalence),num(m.auc),num(m.ap)]), label(selected));
      const groups = ["fr","en","numeric","robust"];
      table("splitHead","splitRows",["reader",...groups,"sub","del","ins"].map(k => label(k)),
        Object.entries(d.methods).map(([k,m]) => [label(k),...groups.map(g => pct(m.strata[g][1])),...m.edits]), label(selected));
      table("stressHead","stressRows",["condition","penCer","protectedCer","gain"].map(k => label(k)),
        stress.map((d,i) => [label(["native","sparse","delayed","both"][i]),pct(d.methods.pen.cer),
          pct(d.methods.protected.cer),num(d.comparisons["protected-pen"].gain,2)+" pp"]));
      table("rankHead","rankRows",["run","aucPen","aucMix","apPen","apMix"].map(k => label(k)),
        ranking.map(([p,q],i) => [137+i,...[p[0],q[0],p[1],q[1]].map(v => num(v))]));
      review();
    }
    batch.addEventListener("change", () => { method.value = ""; render(); });
    method.addEventListener("change", render);
    share.addEventListener("input", review);
    window.addEventListener("inkcommons-language",render);
    render();
    $("study").hidden = false;
    $("status").hidden = true;
  } catch (error) {
    ui.set($("status"), "bi.failed");
    console.error(error);
  }
})();
