// Numbers in prompts shown to every writer (language "und"), in the page
// language's convention. One canonical prompt is stored; the shown form is
// derived from it, and the truth a capture or Evaluate exports is exactly
// the shown form, with the page language:
//
// - French: a decimal comma (3,14) and thousands grouped by a narrow
//   no-break space, U+202F (12 500), never a comma;
// - English: a decimal point (3.14); its thousands with a comma (1,000) are
//   English-only prompts and stay as they are.
//
// Only a separator between digits changes: a phone number such as 555 0123
// or text around the number stays as written.

const NARROW = " ";

/** The text of a prompt of `language` ("und" or a language) shown in `lang`. */
export function displayText(text, lang, language = "und") {
  if (language !== "und" || typeof text !== "string") return text;
  // A grouped integer: 1 000, 25 000, 1 234 567.
  if (/^-?\d{1,3}([  ]\d{3})+$/.test(text)) return lang === "fr" ? text.replace(/[  ]/g, NARROW) : text;
  // A decimal: 3,14 or 3.14, -0,5, 99.9.
  if (/^-?\d+[.,]\d+$/.test(text)) return text.replace(/[.,]/, lang === "fr" ? "," : ".");
  return text;
}
