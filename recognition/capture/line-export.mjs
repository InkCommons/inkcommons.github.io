// Held-out line capture ZIP (« Lignes de contrôle »), read by inkinbox in
// InkCommons Recognition (docs/data/line-heldout-capture.md, kind "line").
// Same store-only ZIP and InkML capture profile as the multi-line capture
// (./multiline-export.mjs): one short French line per sample, from the
// prompts of one split of line-heldout-v1. No reading: the page does not read
// the ink.
import * as heldout from "./line-heldout-prompts.js";
import { zip, traces, contributorFor, inputFor, pressureRange, guidesFor, publishable, licence } from "./math-export.mjs?v=9";
import { timesOf, timestampXml } from "../writing-time.mjs";
import { writerFor } from "../writer-profile.js";

export const { list, prompts } = heldout;
export const zipName = "inkcommons-line-heldout-capture.zip";
export const SPLITS = ["dev", "test"];
const units = { X: "CSS px", Y: "CSS px", T: "ms from first point of sample", F: "PointerEvent.pressure" };

function check(valid, field) {
  if (!valid) throw new Error("invalid held-out line capture " + field);
}

/** The prompts of `split` ("dev" or "test"), in list order. */
export const promptsFor = split => prompts.filter(p => p.split === split);

const escapeXml = text => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

function documentXml(traceData, truth, prompt, startedAt) {
  const traceIds = traceData.map((_, i) => "t" + i);
  const profile = { version: 1, traceIds, truthSpans: [], recognition: null };
  return `<?xml version="1.0" encoding="UTF-8"?>
<ink xmlns="http://www.w3.org/2003/InkML">
  <context>
    <traceFormat>
      <channel name="X" type="decimal"/>
      <channel name="Y" type="decimal"/>
      <channel name="T" type="decimal" units="ms"/>
      <channel name="F" type="decimal"/>
    </traceFormat>${timestampXml(startedAt)}
  </context>
  <annotation type="truth">${escapeXml(truth)}</annotation>
  <annotation type="source">inkcommons-line-heldout-capture</annotation>
  <annotation type="language">${list.language}</annotation>
  <annotation type="prompt">${prompt}</annotation>
  <annotation type="inkcommons-profile" encoding="application/json">${JSON.stringify(profile)}</annotation>
${traceData.map((data, i) => `  <trace xml:id="t${i}">${data}</trace>`).join("\n")}
</ink>
`;
}

/**
 * Write confirmed held-out line samples as a capture ZIP. `split` is the
 * session's ("dev" or "test"); each sample is
 * `{ prompt, confirmed, strokes, guides?, startedAt?, endedAt? }` with a
 * prompt of that split; the times are when it was written, ISO 8601 UTC
 * (../writing-time.mjs), the start also in the InkML. Without `input` the
 * method reads as unknown.
 */
export function writeLineZip({ split, device = "unspecified", input, contributor, licenceAccepted = false, writer, samples }) {
  check(SPLITS.includes(split), "split");
  check(["unspecified", "computer", "phone", "tablet"].includes(device), "device");
  check(Array.isArray(samples) && samples.length && samples.length <= 65532, "sample count");
  check(typeof licenceAccepted === "boolean", "licence");
  const byId = new Map(prompts.map(p => [p.id, p]));
  const who = contributorFor(contributor);
  const language = list.language;
  const manifest = {
    version: 1, kind: "line",
    prompts: { list: list.list, version: list.version, sha256: list.sha256 }, split, language, device,
    ...(input == null || input.method === "unknown" ? {} : { input: inputFor(input) }), units,
    contributor: who, licence: { ...licence, accepted: licenceAccepted },
    publishable: publishable(who, licenceAccepted),
    // The optional writer profile (../writer-profile.js).
    ...(writer == null ? {} : { writer: writerFor(writer) }),
    confirmation: "sample", samples: [],
  };
  const files = [], refs = [];
  for (const [i, sample] of samples.entries()) {
    const prompt = byId.get(sample.prompt);
    check(prompt && prompt.split === split && sample.confirmed === true, "sample");
    const times = timesOf(sample, check);
    const id = "line-" + String(i + 1).padStart(4, "0"), file = id + ".inkml";
    files.push([file, documentXml(traces(sample.strokes), prompt.text, prompt.id, times.startedAt)]);
    refs.push(`${id}\t${prompt.id}\t${prompt.text}\n`);
    manifest.samples.push({ id, file, prompt: prompt.id, text: prompt.text, category: prompt.category,
      outputType: prompt.outputType, lang: language, ...times, confirmed: true,
      pointerTypes: sample.strokes.map(s => ["pen", "touch", "mouse"].includes(s.pointerType) ? s.pointerType : "unknown"),
      pressure: pressureRange(sample.strokes),
      ...(sample.guides == null ? {} : { guides: guidesFor(sample.guides) }) });
  }
  files.push(["refs.tsv", refs.join("")], ["manifest.json", JSON.stringify(manifest, null, 2) + "\n"]);
  return zip(files);
}
