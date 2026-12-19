// What the formula pen cannot write yet, named by family, with a link to the
// symbol coverage audit that plans it. Shared by the Formulas page and the
// Formula demo; the strings are in i18n/common.js.
export const COVERAGE_URL =
  "https://github.com/InkCommons/inkcommons-recognition/blob/main/docs/maths-symbol-coverage.md";

const FAMILIES = {
  vectors: ["\\vec", "\\overrightarrow", "\\overleftarrow", "\\lVert", "\\rVert", "\\Vert", "\\|", "\\wedge", "\\perp",
    "\\imath", "\\jmath", "\\begin{pmatrix}", "\\begin{bmatrix}", "\\begin{matrix}"],
  sets: ["\\in", "\\notin", "\\ni", "\\owns", "\\not", "\\cup", "\\cap", "\\subset", "\\subseteq", "\\supset",
    "\\supseteq", "\\complement", "\\emptyset", "\\varnothing", "\\setminus"],
  logic: ["\\exists", "\\nexists", "\\forall", "\\neg", "\\lnot", "\\land", "\\lor", "\\Rightarrow", "\\Leftarrow",
    "\\Leftrightarrow", "\\implies", "\\impliedby", "\\iff", "\\leftarrow", "\\gets", "\\leftrightarrow", "\\larr",
    "\\lArr", "\\rArr", "\\lrArr", "\\Larr", "\\Rarr", "\\mapsto"],
  decorations: ["\\overline", "\\underline", "\\bar", "\\hat", "\\tilde", "\\dot", "\\ddot", "\\widehat"],
  calculus: ["\\partial", "\\iint", "\\iiint", "\\oint", "\\nabla"],
  functions: ["\\arcsin", "\\arccos", "\\arctan", "\\sinh", "\\cosh", "\\tanh", "\\cot", "\\sec", "\\csc"],
  greek: ["\\zeta", "\\eta", "\\iota", "\\kappa", "\\nu", "\\xi", "\\upsilon", "\\chi", "\\psi", "\\omicron",
    "\\varkappa", "\\Gamma", "\\Theta", "\\Lambda", "\\Xi", "\\Upsilon", "\\varUpsilon", "\\Phi", "\\Psi", "\\Kappa"],
  punctuation: [";", ":", "\\colon", "\\Colon"],
};
const BY_TOKEN = new Map(Object.entries(FAMILIES).flatMap(([family, tokens]) => tokens.map(token => [token, family])));

/** The family of an unsupported token ("vectors", "sets", ...), or null. */
export function family(token) {
  return BY_TOKEN.get(String(token).replace(/\s+/g, "")) ?? null;
}

const escape = text => String(text).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

/**
 * The message for an unsupported `token`, as HTML for the "html" slot of the
 * site's i18n `set`: the token, its family when known, and a link to the
 * coverage audit. `t` is the site's translate function.
 */
export function unsupportedHtml(t, token) {
  const known = family(token);
  const link = `<a class="text-link" href="${COVERAGE_URL}" target="_blank" rel="noopener">${escape(t("maths.coverage"))}</a>`;
  const vars = { token: `<code>${escape(token)}</code>`, link, family: known ? escape(t(`maths.family.${known}`)) : "" };
  // Escape the translation itself, then put the markup in.
  const marked = t(known ? "maths.unsupported" : "maths.unsupportedOther", { token: "\u0001", link: "\u0002", family: "\u0003" });
  return escape(marked).replace("\u0001", vars.token).replace("\u0002", vars.link).replace("\u0003", vars.family);
}
