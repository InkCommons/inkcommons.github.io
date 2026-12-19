// Short evaluation sets. Words come from the capture prompt lists so a
// contribution from this page matches capture ZIPs from the same list.
import { lists } from "../prompts.js";

// Every fifth word of a capture list: ten words spread over the whole list,
// always the same ones so two runs can be compared.
const pick = words => words.filter((_, i) => i % 5 === 0).slice(0, 10);

// Digits and numbers, read with the demo's Number type. Language neutral, so
// an export uses the capture page's "custom" list (language "und").
const numbers = ["7", "0", "13", "42", "58", "100", "365", "1789", "2026", "31415"];

// Each set names its demo output type and its capture list for export.
// Maths is a hook for the M8 formula reader on the demo. Mark it available
// and give it the demo's formula output type once that lands; it will also
// need the maths capture export (../capture/math-export.mjs), not the word one.
export const sets = {
  words: { outputType: "text", prompts: lang => pick(lists[lang]), list: lang => lang },
  numbers: { outputType: "number", prompts: () => numbers, list: () => "custom" },
  maths: { available: false },
};
