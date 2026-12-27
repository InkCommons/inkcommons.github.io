// Maths capture ZIP (M8.14), read by `inkcorpus convert --format math-capture`
// in InkCommons Recognition (docs/data/math-capture.md). Same store-only ZIP32
// dialect and InkML capture profile as ../demo/collection.mjs (ADR 0019), with
// the prompt ID, the canonical LaTeX truth and the CC BY 4.0 licence choice.
import * as set1 from "./math-prompts.js";
import * as set2 from "./math-prompts-v2.js";
import * as set3 from "./math-prompts-v3.js";
import * as set4 from "./math-prompts-v4.js";
import * as set5 from "./math-prompts-v5.js";
import * as set6 from "./math-prompts-v6.js";
import * as set7 from "./math-prompts-v7.js";
import * as evaluate from "../evaluate/math-eval-prompts.js";
import { mathReadingFor } from "../demo/collection.mjs?v=5";
import { displayLatex } from "../math-display.mjs";
import { timesOf, timestampXml } from "../writing-time.mjs";
import { writerFor } from "../writer-profile.js";

const encoder = new TextEncoder();
const maxBytes = 64 * 1024 * 1024;
const units = { X: "CSS px", Y: "CSS px", T: "ms from first point of sample", F: "PointerEvent.pressure" };
export const licence = { id: "CC-BY-4.0", url: "https://creativecommons.org/licenses/by/4.0/legalcode.en" };
// Set 1 is the M8.11 test list, set 2 the dev list, set 3 the M8.11b test
// list, set 4 the M8.11e held-out list and set 5 the quantified sentences
// (maths vocabulary v2), whose prompts each carry their own split (dev or
// test). Set 6 is the M8.17 test list: every prompt is a test prompt. Set 7 is
// the M8.18d dev list, 300 dev prompts written in six parts of 50. The loader splits by the manifest's prompt list
// version, and for sets 4 and 5 by each prompt's split, so each ZIP holds one set. "eval" is the Evaluate page's own list (math-eval-v1): its
// sessions go to the split eval-extra, never test or dev.
export const sets = { 1: set1, 2: set2, 3: set3, 4: set4, 5: set5, 6: set6, 7: set7, eval: evaluate };
/** Download name, e.g. inkcommons-math-capture-set2-dev.zip or, for a part of
 * set 7, inkcommons-math-capture-set7-part3-dev.zip. */
export const zipName = (set, step = null, part = null) => set === "eval" ? "inkcommons-evaluate-maths.zip" :
  `inkcommons-math-capture-set${set}${step ? `-step${step}` : ""}${part ? `-part${part}` : ""}-${set === 2 || set === 7 ? "dev" : set === 4 || set === 5 ? "dev-test" : "test"}.zip`;
const maxName = 64;
const namePattern = /^[\p{L}\p{N}\p{P}\p{S}][\p{L}\p{M}\p{N}\p{P}\p{S}]*(?: [\p{L}\p{N}\p{P}\p{S}][\p{L}\p{M}\p{N}\p{P}\p{S}]*)*$/u;

function check(valid, field) {
  if (!valid) throw new Error("invalid maths capture " + field);
}

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return ~crc >>> 0;
}

export function zip(files) {
  const entries = [], directory = [];
  let offset = 0, size = 0;
  for (const [filename, text] of files) {
    const name = encoder.encode(filename), data = encoder.encode(text);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 10, true);
    local.setUint16(12, 0x21, true); // Fixed 1980-01-01. No capture date.
    local.setUint32(14, crc32(data), true);
    local.setUint32(18, data.length, true);
    local.setUint32(22, data.length, true);
    local.setUint16(26, name.length, true);
    const central = new DataView(new ArrayBuffer(46));
    central.setUint32(0, 0x02014b50, true);
    central.setUint16(4, 10, true);
    new Uint8Array(central.buffer, 6).set(new Uint8Array(local.buffer, 4));
    central.setUint32(42, offset, true);
    entries.push(new Uint8Array(local.buffer), name, data);
    directory.push(new Uint8Array(central.buffer), name);
    offset += 30 + name.length + data.length;
    size += 46 + name.length;
    check(offset + size + 22 <= maxBytes, "size");
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, size, true);
  end.setUint32(16, offset, true);
  return new Blob([...entries, ...directory, new Uint8Array(end.buffer)], { type: "application/zip" });
}

const escape = text => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

export function documentXml(traces, latex, prompt, startedAt) {
  const traceIds = traces.map((_, i) => "t" + i);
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
  <annotation type="truth">${escape(latex)}</annotation>
  <annotation type="source">inkcommons-math-capture</annotation>
  <annotation type="language">und</annotation>
  <annotation type="prompt">${prompt}</annotation>
  <annotation type="inkcommons-profile" encoding="application/json">${JSON.stringify(profile)}</annotation>
${traces.map((data, i) => `  <trace xml:id="t${i}">${data}</trace>`).join("\n")}
</ink>
`;
}

export function traces(strokes) {
  check(Array.isArray(strokes) && strokes.length, "strokes");
  const start = strokes[0].points[0]?.t;
  return strokes.map(({ points }) => {
    check(Array.isArray(points) && points.length, "trace");
    return points.map(({ x, y, t, pressure }) => {
      check([x, y, t, pressure].every(Number.isFinite), "point");
      return `${x} ${y} ${t - start} ${pressure}`;
    }).join(", ");
  });
}

// Credit and uses from ../consent.js (ADR 0025). Only the form of a name is checked.
export function contributorFor(value) {
  const uses = value?.uses;
  check(uses && typeof uses.evaluation === "boolean" && typeof uses.training === "boolean" &&
    (uses.evaluation || !uses.training) && ["anonymous", "named"].includes(value.credit), "contributor");
  const contributor = { version: 1, credit: value.credit };
  if (value.credit === "named") {
    const name = typeof value.name === "string" ? value.name.normalize("NFC") : "";
    check([...name].length <= maxName && namePattern.test(name), "contributor name");
    contributor.name = name;
  }
  contributor.uses = { evaluation: uses.evaluation, training: uses.training };
  return contributor;
}

// The input method the writer confirmed, as in ../demo/collection.mjs:
// { method, detail (only with "other"), guessed }. No device model or brand.
export const inputMethods = ["finger", "stylus-screen", "pen-tablet", "mouse", "trackpad", "other"];
export function inputFor(value) {
  const fields = Object.keys(value ?? {});
  check(value && typeof value === "object" && fields.every(k => ["method", "detail", "guessed"].includes(k)) &&
    inputMethods.includes(value.method) && inputMethods.includes(value.guessed) &&
    (value.method === "other") === ("detail" in value), "input");
  const input = { method: value.method };
  if (value.method === "other") {
    const detail = typeof value.detail === "string" ? value.detail.trim().replace(/\s+/gu, " ").normalize("NFC") : "";
    check([...detail].length <= maxName && namePattern.test(detail), "input detail");
    input.detail = detail;
  }
  input.guessed = value.guessed;
  return input;
}

// Lowest and highest pressure of the written ink, as in the word capture:
// equal values flag a device that reported none, such as a pen reaching the
// browser as a mouse. The loader checks it against the InkML.
// Lift points, with pressure 0 (a PointerEvent reports 0 when no button is
// pressed, as at pen up), are left out; only-zero ink gives 0 to 0. Same rule
// as pressureOf in ../demo/collection.mjs and Ink::pressure_range in Rust.
export function pressureRange(strokes) {
  const values = strokes.flatMap(s => s.points.map(p => p.pressure)).filter(f => f !== 0);
  return values.length ? { min: Math.min(...values), max: Math.max(...values) } : { min: 0, max: 0 };
}

// The pad's guides under the ink, in the frame of its X and Y (CSS px; see
// pad.js for what each value measures), as in
// ../demo/collection.mjs: { xHeight, lineHeight, baselineY, unit }, and
// optionally the paper behind the pad: `paper` (none, baseline, lines, grid or
// seyes), `paperSize` (not for none) and the Seyès `margin`, 0 to 3 squares.
export function guidesFor(value) {
  const fine = (v, lo, hi) => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;
  const paper = value?.paper;
  const ruled = paper !== undefined && paper !== "none";
  check(value && typeof value === "object" &&
    Object.keys(value).every(k => ["xHeight", "lineHeight", "baselineY", "unit", "paper", "paperSize", "margin"].includes(k)) &&
    value.unit === "CSS px" && fine(value.xHeight, 1e-3, 1e4) && fine(value.lineHeight, 1e-3, 1e4) &&
    value.xHeight <= value.lineHeight && fine(value.baselineY, -1e6, 1e6) &&
    (paper === undefined || ["none", "baseline", "lines", "grid", "seyes"].includes(paper)) &&
    (value.paperSize === undefined || (ruled && fine(value.paperSize, 1e-3, 1e4))) &&
    (value.margin === undefined || (paper === "seyes" && Number.isInteger(value.margin) && value.margin >= 0 && value.margin <= 3)),
    "guides");
  return { xHeight: value.xHeight, lineHeight: value.lineHeight, baselineY: value.baselineY, unit: "CSS px",
    ...(paper === undefined ? {} : { paper }),
    ...(value.paperSize === undefined ? {} : { paperSize: value.paperSize }),
    ...(value.margin === undefined ? {} : { margin: value.margin }) };
}

/** Publishable only with CC BY 4.0 accepted and evaluation ticked. */
export function publishable(contributor, accepted) {
  return accepted === true && contributor?.uses?.evaluation === true;
}

/**
 * Write confirmed formulas as a maths capture ZIP. Each sample is
 * `{ prompt, strokes, guides?, lang?, modelShown?, startedAt?, endedAt?, reading? }` with a prompt ID of the chosen set
 * (1, 2, 3 or "eval"); the truth is the list's canonical LaTeX as shown in the page language `lang`
 * ("fr" or "en", math-display.mjs), and `modelShown` whether the writer opened the handwritten
 * version (`model_shown` in the manifest). `startedAt` and `endedAt` are when it was written, ISO 8601
 * UTC (../writing-time.mjs); the InkML context records the start as its timestamp. `reading` is what the Evaluate page's maths model read
 * (mathReadingFor in ../demo/collection.mjs). Without `input` the method reads as unknown.
 */
export function writeMathZip({ set = 2, device = "unspecified", input, contributor, licenceAccepted = false, writer, samples }) {
  check(Object.hasOwn(sets, set), "set");
  const { list: promptList, prompts } = sets[set];
  const byId = new Map(prompts.map(p => [p.id, p]));
  check(["unspecified", "computer", "phone", "tablet"].includes(device), "device");
  check(Array.isArray(samples) && samples.length && samples.length <= 65532, "sample count");
  check(typeof licenceAccepted === "boolean", "licence");
  const who = contributorFor(contributor);
  const manifest = {
    version: 1, kind: "math", prompts: { ...promptList }, language: "und", device,
    ...(input == null || input.method === "unknown" ? {} : { input: inputFor(input) }), units,
    contributor: who, licence: { ...licence, accepted: licenceAccepted },
    publishable: publishable(who, licenceAccepted),
    // The optional writer profile (../writer-profile.js).
    ...(writer == null ? {} : { writer: writerFor(writer) }),
    confirmation: "formula", samples: [],
  };
  const files = [], refs = [];
  for (const [i, sample] of samples.entries()) {
    const prompt = byId.get(sample.prompt);
    check(prompt && sample.confirmed === true, "sample");
    // The truth is the formula as shown, in the page language (`lang`):
    // a French writer saw 0{,}001 where the prompt stores 0.001.
    check(sample.lang === undefined || sample.lang === "fr" || sample.lang === "en", "sample language");
    check(sample.modelShown === undefined || typeof sample.modelShown === "boolean", "sample model");
    const latex = displayLatex(prompt.latex, sample.lang);
    const times = timesOf(sample, check);
    const id = "formula-" + String(i + 1).padStart(4, "0"), file = id + ".inkml";
    files.push([file, documentXml(traces(sample.strokes), latex, prompt.id, times.startedAt)]);
    refs.push(`${id}\t${prompt.id}\t${latex}\n`);
    manifest.samples.push({ id, file, prompt: prompt.id, latex, confirmed: true,
      ...(sample.lang === undefined ? {} : { lang: sample.lang }),
      // Whether the writer opened the handwritten version of the formula.
      ...(sample.modelShown === undefined ? {} : { model_shown: sample.modelShown }),
      ...times,
      pointerTypes: sample.strokes.map(s => ["pen", "touch", "mouse"].includes(s.pointerType) ? s.pointerType : "unknown"),
      pressure: pressureRange(sample.strokes),
      ...(sample.guides == null ? {} : { guides: guidesFor(sample.guides) }),
      ...(sample.reading == null ? {} : { reading: mathReadingFor(sample.reading, latex) }) });
  }
  files.push(["refs.tsv", refs.join("")], ["manifest.json", JSON.stringify(manifest, null, 2) + "\n"]);
  return zip(files);
}
