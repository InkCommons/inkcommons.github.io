import { zip } from "./zip.js";

function inkml({ truth, strokes }, language) {
  const text = truth.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  const start = strokes[0].points[0].t;
  const traceIds = strokes.map((_, i) => "t" + i);
  const profile = { version: 1, traceIds, truthSpans: [], recognition: null };
  const traces = strokes.map(({ points }, i) => {
    const data = points.map(p => `${p.x} ${p.y} ${p.t - start} ${p.pressure}`).join(", ");
    return `  <trace xml:id="${traceIds[i]}">${data}</trace>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<ink xmlns="http://www.w3.org/2003/InkML">
  <context>
    <traceFormat>
      <channel name="X" type="decimal"/>
      <channel name="Y" type="decimal"/>
      <channel name="T" type="decimal" units="ms"/>
      <channel name="F" type="decimal"/>
    </traceFormat>
  </context>
  <annotation type="truth">${text}</annotation>
  <annotation type="source">inkcommons-capture</annotation>
  <annotation type="language">${language}</annotation>
  <annotation type="inkcommons-profile" encoding="application/json">${JSON.stringify(profile)}</annotation>
${traces.join("\n")}
</ink>
`;
}

export function archive(samples, list, device) {
  const language = list === "custom" ? "und" : list;
  const manifest = {
    version: 1, list, language, device,
    units: { X: "CSS px", Y: "CSS px", T: "ms from first point of sample", F: "PointerEvent.pressure" },
    samples: [],
  };
  const files = [];
  const references = [];
  samples.forEach((sample, i) => {
    const id = "word-" + String(i + 1).padStart(4, "0");
    const file = id + ".inkml";
    files.push([file, inkml(sample, language)]);
    references.push(id + "\t" + sample.truth + "\n");
    manifest.samples.push({
      id, file, prompt: sample.prompt, corrected: sample.truth !== sample.prompt,
      pointerTypes: sample.strokes.map(stroke => stroke.pointerType),
    });
  });
  files.push(["refs.tsv", references.join("")], ["manifest.json", JSON.stringify(manifest, null, 2) + "\n"]);
  return zip(files);
}
