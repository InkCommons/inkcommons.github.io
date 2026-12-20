// Multi-line capture ZIP (« Plusieurs lignes »), read by
// `inkcorpus convert --format multiline-capture` in InkCommons Recognition
// (docs/data/multiline-capture.md, ADR 0037). Same store-only ZIP and InkML
// capture profile as the maths capture (./math-export.mjs); the truth is the
// prompt's text with its line breaks.
import * as multiline from "./multiline-prompts.js";
import { zip, traces, contributorFor, inputFor, pressureRange, guidesFor, publishable, licence } from "./math-export.mjs?v=9";
import { timesOf, timestampXml } from "../writing-time.mjs";
import { writerFor } from "../writer-profile.js";
import { multilineReadingFor } from "../demo/collection.mjs?v=5";

export const { list, prompts } = multiline;
export const zipName = "inkcommons-multiline-capture.zip";
const units = { X: "CSS px", Y: "CSS px", T: "ms from first point of sample", F: "PointerEvent.pressure" };

function check(valid, field) {
  if (!valid) throw new Error("invalid multi-line capture " + field);
}

/** The prompts shown on a page in `lang` ("fr" or "en"), in list order. */
export const promptsFor = lang => prompts.filter(p => p.language === lang);

/**
 * refs.tsv keeps one line per sample: `\` becomes `\\`, a line break `\n`
 * and a tab `\t` (inkcommons_eval::multiline_prompts::escape).
 */
export const escapeTsv = text => text.replaceAll("\\", "\\\\").replaceAll("\n", "\\n").replaceAll("\t", "\\t");

const escapeXml = text => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

function documentXml(traceData, truth, language, prompt, startedAt) {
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
  <annotation type="source">inkcommons-multiline-capture</annotation>
  <annotation type="language">${language}</annotation>
  <annotation type="prompt">${prompt}</annotation>
  <annotation type="inkcommons-profile" encoding="application/json">${JSON.stringify(profile)}</annotation>
${traceData.map((data, i) => `  <trace xml:id="t${i}">${data}</trace>`).join("\n")}
</ink>
`;
}

/**
 * Write confirmed multi-line samples as a capture ZIP. `language` is the page
 * language of the session ("fr" or "en"); each sample is
 * `{ prompt, confirmed, strokes, guides?, startedAt?, endedAt?, reading? }` with a prompt of that
 * language; the times are when it was written, ISO 8601 UTC (../writing-time.mjs), the start also
 * in the InkML. `reading` is what the Evaluate page's model read: `{ text, model, decoding }`, the
 * lines joined by "\n" (multilineReadingFor in ../demo/collection.mjs). Without `input` the
 * method reads as unknown.
 */
export function writeMultilineZip({ language, device = "unspecified", input, contributor, licenceAccepted = false, writer, samples }) {
  check(language === "fr" || language === "en", "language");
  check(["unspecified", "computer", "phone", "tablet"].includes(device), "device");
  check(Array.isArray(samples) && samples.length && samples.length <= 65532, "sample count");
  check(typeof licenceAccepted === "boolean", "licence");
  const byId = new Map(prompts.map(p => [p.id, p]));
  const who = contributorFor(contributor);
  const manifest = {
    version: 1, kind: "multiline", prompts: { ...list }, language, device,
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
    check(prompt && prompt.language === language && sample.confirmed === true, "sample");
    const times = timesOf(sample, check);
    const id = "lines-" + String(i + 1).padStart(4, "0"), file = id + ".inkml";
    files.push([file, documentXml(traces(sample.strokes), prompt.truth, language, prompt.id, times.startedAt)]);
    refs.push(`${id}\t${prompt.id}\t${escapeTsv(prompt.truth)}\n`);
    manifest.samples.push({ id, file, prompt: prompt.id, text: prompt.truth,
      lines: prompt.free ? null : prompt.lines.length, lang: language, ...times, confirmed: true,
      pointerTypes: sample.strokes.map(s => ["pen", "touch", "mouse"].includes(s.pointerType) ? s.pointerType : "unknown"),
      pressure: pressureRange(sample.strokes),
      ...(sample.guides == null ? {} : { guides: guidesFor(sample.guides) }),
      ...(sample.reading == null ? {} : { reading: multilineReadingFor(sample.reading) }) });
  }
  files.push(["refs.tsv", refs.join("")], ["manifest.json", JSON.stringify(manifest, null, 2) + "\n"]);
  return zip(files);
}
