// How a maths prompt is shown, the same on the capture pages, Evaluate and
// the demo: MathML set in STIX Two Math (vendor/stix-two-math, recognition/
// pad.css), with the page language's decimal separator. One canonical prompt
// is stored (space-separated LaTeX tokens, a point for decimals); the shown
// form is derived from it, and the truth a capture exports is exactly the
// shown form, with the page language:
//
// - French writes a decimal comma: canonical tokens `0 , 0 0 1` (the
//   recognition canonical form; written LaTeX `0{,}001`), shown 0,001 with no extra space; English keeps 0.001.
// - Relations show as in French classrooms: ⩽ and ⩾, never ≦ ≧.
// - Digits and their decimal separator form one number, so 10 and 0,001
//   are set as numbers, not as spaced digits.
// - A differential d after an integral gets a thin space before it, and a
//   function name (sin, cos, tan, ln…) one after it.
// - A unit after a number (9,81 m/s², 340 m/s) is upright, with a thin
//   space before it.
// - The minus is U+2212 (the MathML of the prompts already has it).
//
// Readings and prompts only keep MathML elements with the module's own
// attributes and boolean accent flags, so they can never add script, links
// or styles to the page.

const MATHML = "http://www.w3.org/1998/Math/MathML";
/** The French decimal comma as canonical LaTeX tokens. */
export const FRENCH_DECIMAL = ",";
const RELATIONS = { "≤": "⩽", "≥": "⩾" };
const digit = token => /^[0-9]$/.test(token);

/** The page languages with their own decimal separator. */
export const separator = lang => lang === "fr" ? "," : ".";

/**
 * The LaTeX tokens shown to a writer of `lang`: in French each decimal point
 * between two digits becomes `,`. Other text is unchanged.
 */
export function displayLatex(latex, lang) {
  if (lang !== "fr" || !latex) return latex ?? "";
  const tokens = latex.split(" ");
  return tokens.map((token, i) => token === "." && digit(tokens[i - 1] ?? "") && digit(tokens[i + 1] ?? "") ?
    FRENCH_DECIMAL : token).join(" ");
}

// Binary operators and relations: a space on each side in written LaTeX.
const SPACED = new Set(["=", "+", "-", "<", ">", "\\leq", "\\geq", "\\le", "\\ge", "\\neq", "\\approx",
  "\\times", "\\pm", "\\to", "\\cdot", "\\div", "\\equiv", "\\in", "\\notin", "\\Rightarrow",
  "\\Leftarrow", "\\Leftrightarrow", "\\leqslant", "\\geqslant"]);
// After these a minus or plus is unary (a sign): -3x, (-1), = -5.
const OPENING = new Set(["(", "[", "{", "^", "_", ",", "|"]);
// Relations written as in French classrooms, as the MathML shows them (⩽ ⩾).
const SLANTED = { "\\leq": "\\leqslant", "\\le": "\\leqslant", "\\geq": "\\geqslant", "\\ge": "\\geqslant" };

/**
 * The indices of the unit letters of `tokens`, by the rule the MathML
 * follows (units, below): after a number or a power of ten, a run of unit
 * letters, each with an optional power, joined by "/", that ends the row.
 */
function unitLetters(tokens) {
  const letters = new Set();
  const numberBefore = i => {
    if (digit(tokens[i - 1] ?? "")) return true;
    if (tokens[i - 1] !== "}") return false;
    const open = tokens.lastIndexOf("{", i - 1);
    return tokens[open - 1] === "^" && digit(tokens[open - 2] ?? "");
  };
  for (let i = 0; i < tokens.length; i++) {
    if (!UNITS.has(tokens[i]) || !numberBefore(i)) continue;
    const run = [];
    let j = i;
    for (;;) {
      if (!UNITS.has(tokens[j])) { run.length = 0; break; }
      run.push(j++);
      if (tokens[j] === "^" && tokens[j + 1] === "{") j = tokens.indexOf("}", j) + 1;
      if (j > 0 && tokens[j] === "/") { j++; continue; }
      break;
    }
    if (run.length && (j === tokens.length || tokens[j] === "}")) run.forEach(k => letters.add(k));
  }
  return letters;
}

/**
 * LaTeX tokens written as a person would type them: `y = -3x + 7`, with a
 * space around relations and binary operators, none inside numbers, scripts
 * or after a sign. Relations are the slanted ⩽ and ⩾ (`\leqslant`), and a
 * unit after a number is upright after a thin space: `0{,}25\,\mathrm{s}`,
 * `25\,\mathrm{m}/\mathrm{s}`, as the MathML shows them.
 */
export function compactLatex(latex) {
  let out = "", previous = null;
  const tokens = (latex ?? "").split(" ").filter(Boolean).map(token => SLANTED[token] ?? token);
  const units = unitLetters(tokens);
  for (const [i, token] of tokens.entries()) {
    if (units.has(i)) {
      out += (tokens[i - 1] === "/" ? "" : "\\,") + `\\mathrm{${token}}`;
      previous = token;
      continue;
    }
    const sign = (token === "-" || token === "+") && (previous === null || OPENING.has(previous) || SPACED.has(previous));
    const spaced = SPACED.has(token) && !sign;
    // A decimal comma is written {,} so LaTeX sets no space after it.
    if (token === "," && digit(previous ?? "") && digit(tokens[i + 1] ?? "")) { out += "{,}"; previous = token; continue; }
    // Any other comma ends a clause or separates a pair: a space after it,
    // \forall x \in E, f(x) = 0.
    if (token === ",") { out += ", "; previous = token; continue; }
    if (spaced && out) out += " ";
    // A command name followed by a letter needs its space.
    else if (/\\[A-Za-z]+$/.test(out) && /^[A-Za-z]/.test(token)) out += " ";
    out += token;
    if (spaced) out += " ";
    previous = token;
  }
  return out.trim();
}

/**
 * A safe MathML element from `source`, or null. With `lang`, decimals use
 * its separator; with `latex` (the canonical prompt), the element carries
 * the shown LaTeX as its text alternative (`alttext`); `display` sets it in
 * display style, as a prompt.
 */
export function mathml(source, { lang, latex, display = false } = {}) {
  if (!source) return null;
  const root = new DOMParser().parseFromString(source, "application/xml").documentElement;
  const safe = root.namespaceURI === MATHML && root.localName === "math" &&
    [root, ...root.querySelectorAll("*")].every(element => element.namespaceURI === MATHML &&
      [...element.attributes].every(attribute => allowed(element, attribute)));
  if (!safe) return null;
  const math = document.importNode(root, true);
  for (const mo of math.getElementsByTagNameNS(MATHML, "mo")) {
    if (RELATIONS[mo.textContent]) mo.textContent = RELATIONS[mo.textContent];
    // A minus or plus at the start, after a relation, an operator or an
    // opening bracket is a sign: no gap between it and its operand
    // (y = −3x + 7, not y =  − 3x).
    if (/^[−+-]$/.test(mo.textContent) && unary(mo)) {
      mo.setAttribute("form", "prefix");
      mo.setAttribute("lspace", "0");
      mo.setAttribute("rspace", "0");
    }
    // Bars of an absolute value sit tight against what they enclose.
    if (mo.textContent === "|") {
      mo.setAttribute("stretchy", "false");
      mo.setAttribute("lspace", "0");
      mo.setAttribute("rspace", "0");
    }
  }
  fences(math);
  arrows(math);
  if (lang) numbers(math, separator(lang));
  differentials(math);
  functions(math);
  units(math);
  if (latex !== undefined) math.setAttribute("alttext", compactLatex(displayLatex(latex, lang)));
  // A prompt is set in display style: full-size fractions, limits under lim.
  if (display) math.setAttribute("displaystyle", "true");
  return math;
}

// The attributes a prompt or a reading may carry: the module's own, and the
// accent flags of the generator's decorations (\vec, \overline as
// <mover accent="true">, \underline as <munder accentunder="true">), with a
// boolean value only. Anything else rejects the whole element.
const ACCENTS = { mover: ["accent"], munder: ["accentunder"], munderover: ["accent", "accentunder"] };
function allowed(element, { name, value }) {
  if (name === "xmlns" || name === "data-symbol" || name === "alttext") return true;
  return (ACCENTS[element.localName] ?? []).includes(name) && (value === "true" || value === "false");
}

// Whether a minus or plus is a sign: first in its row, or after a relation,
// another operator or an opening bracket.
function unary(mo) {
  const before = mo.previousElementSibling;
  if (!before) return true;
  if (before.localName !== "mo") return false;
  return !/^[)\]|!′]$/.test(before.textContent);
}

// A vector arrow (→ or ←) over two letters or more (AB, BC): Chromium does not
// stretch an operator sideways, so → keeps the width of one letter. The long
// arrow ⟶ of the maths font spans the group; browsers that stretch (Firefox)
// stretch it as well. The text alternative keeps \overrightarrow.
const LONG = { "→": "⟶", "←": "⟵" };
function arrows(math) {
  for (const over of math.getElementsByTagNameNS(MATHML, "mover")) {
    const [base, mark] = over.children;
    if (mark?.localName === "mo" && LONG[mark.textContent] && base?.localName === "mrow" && base.children.length > 1) {
      mark.textContent = LONG[mark.textContent];
    }
  }
}

// Elements whose children read in a row. In the others (mfrac, msup,
// msubsup, munderover…) each child has its own place and is never joined.
const ROWS = new Set(["math", "mrow", "msqrt", "mstyle", "mtd", "menclose", "mpadded", "mphantom"]);
const rows = math => [math, ...math.querySelectorAll("*")].filter(element => ROWS.has(element.localName));
const thin = () => {
  const space = document.createElementNS(MATHML, "mspace");
  space.setAttribute("width", "0.1667em");
  return space;
};

// The prompts' parentheses are flat siblings in a row: stretched as they
// are, they would grow to the row's tallest part (an integral, a limit).
// Each matched pair goes into an mrow of its own, so it stretches to what it
// encloses. A closing parenthesis with an exponent, (1 + 1/n)ⁿ, is the base
// of an msup: the pair becomes that base.
function fences(math) {
  const paren = (node, c) => node?.localName === "mo" && node.textContent === c;
  for (const parent of rows(math).reverse()) {
    const opens = [];
    for (const child of [...parent.children]) {
      if (paren(child, "(")) { opens.push(child); continue; }
      const scripted = ["msup", "msub", "msubsup"].includes(child.localName) && paren(child.firstElementChild, ")");
      if (!paren(child, ")") && !scripted) continue;
      const open = opens.pop();
      if (!open) continue;
      const group = document.createElementNS(MATHML, "mrow");
      open.before(group);
      let node = open;
      while (node && node !== child) {
        const next = node.nextElementSibling;
        group.append(node);
        node = next;
      }
      if (scripted) {
        child.firstElementChild.before(group);
        group.append(group.nextElementSibling);
      } else group.append(child);
      // Around a fraction or a large operator they stretch; otherwise they
      // keep the text size, so f(x) is not set f ( x ).
      if (!group.querySelector("mfrac, munder, munderover, msqrt")) {
        for (const mo of [group.firstElementChild, group.lastElementChild]) mo.setAttribute("stretchy", "false");
      }
    }
  }
}

// Join each run of <mn> digits, with a decimal point between digits, into
// one <mn>, written with the page's separator.
function numbers(math, mark) {
  for (const parent of rows(math)) {
    let run = [];
    const flush = () => {
      // A run ends on digits: a trailing point is punctuation, not a decimal.
      while (run.length && run.at(-1).localName !== "mn") run.pop();
      if (run.length > 1) {
        run[0].textContent = run.map(node => node.localName === "mn" ? node.textContent : mark).join("");
        for (const node of run.slice(1)) node.remove();
      }
      run = [];
    };
    for (const child of [...parent.children]) {
      const isDigits = child.localName === "mn" && /^[0-9]+$/.test(child.textContent);
      const isPoint = child.localName === "mo" && child.textContent === "." && run.at(-1)?.localName === "mn";
      if (isDigits || isPoint) run.push(child);
      else flush();
    }
    flush();
  }
}

// A thin space before the d of dx when an integral precedes it.
function differentials(math) {
  for (const parent of rows(math)) {
    let integral = false;
    for (const child of [...parent.children]) {
      if (/[∫∬∭∮]/.test(child.textContent) && child.localName !== "mi") integral = true;
      const next = child.nextElementSibling;
      if (integral && child.localName === "mi" && child.textContent === "d" && next?.localName === "mi") {
        child.before(thin());
        integral = false;
      }
    }
  }
}

// A thin space after a function name followed by its argument: sin x,
// tan α, but not sin(x) nor the name alone. A name with a power (sin² θ)
// or a base (log₁₀ 1000) is an msup or msub whose base is the name.
const FUNCTIONS = new Set(["sin", "cos", "tan", "cot", "ln", "log", "exp", "arcsin", "arccos", "arctan", "sinh", "cosh", "tanh"]);
function functions(math) {
  for (const parent of rows(math)) {
    for (const child of [...parent.children]) {
      const name = child.localName === "mi" ? child : ["msup", "msub"].includes(child.localName) ? child.firstElementChild : null;
      const next = child.nextElementSibling;
      const opening = next?.localName === "mrow" ? next.firstElementChild : next;
      if (name?.localName === "mi" && FUNCTIONS.has(name.textContent) && next && next.localName !== "mspace" &&
        !(opening?.localName === "mo" && /^[()=+\-−]$/.test(opening.textContent))) child.after(thin());
    }
  }
}

// After a number (or a power of ten), a unit letter that ends the row or
// comes before "/" starts a unit: m, m/s, m/s². It is set upright, with a
// thin space before it.
const UNITS = new Set(["m", "s", "g", "kg", "km", "h", "N", "J", "W", "V", "A", "Hz", "K", "L", "mol", "Pa"]);
function units(math) {
  const numeric = node => node?.localName === "mn" || (node?.localName === "msup" && node.firstElementChild?.localName === "mn");
  const unit = node => node?.localName === "mi" ? node : node?.localName === "msup" && node.firstElementChild?.localName === "mi" ? node.firstElementChild : null;
  for (const parent of rows(math)) {
    for (const child of [...parent.children]) {
      const first = unit(child);
      if (!first || !UNITS.has(first.textContent) || !numeric(child.previousElementSibling)) continue;
      const next = child.nextElementSibling;
      if (next && !(next.localName === "mo" && next.textContent === "/")) continue;
      child.before(thin());
      for (let node = child; node; node = node.nextElementSibling) {
        const letter = unit(node);
        if (letter && UNITS.has(letter.textContent)) letter.setAttribute("mathvariant", "normal");
        else if (!(node.localName === "mo" && node.textContent === "/")) break;
      }
    }
  }
}
