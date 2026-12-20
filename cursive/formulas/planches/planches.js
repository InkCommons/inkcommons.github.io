// Formula review sheets: numbered formulas by category, each with its LaTeX,
// a typeset reference and the ink of the pinned formula engine (the same as
// the Formulas page) in the joined and the detached hand, for two seeds. The
// list follows inkcommons-cursive's review_sheet example, so a number means
// the same formula on this page and on a local sheet.
import { HANDS, loadFormulaEngine, writeFormula, placeInk, formulaSvg } from "../formula-ink.js";

const { t, set } = window.InkCommonsI18n;

/** The formulas by category, numbered in this order from 1. */
export const SHEET = [
  ["fractions", ["\\frac{a}{b}", "\\frac{3}{4+2}", "\\frac{x^{2}+1}{3}", "\\frac{1}{x}", "\\frac{a+b}{c-d}",
    "\\frac{\\frac{1}{2}}{3}", "\\frac{1}{1+\\frac{1}{x}}", "\\frac{2x-1}{x+3}=0", "\\frac{a}{b}+\\frac{c}{d}=\\frac{ad+bc}{bd}"]],
  ["powers", ["x^{2}+1", "x^{2}+y^{2}=1", "a_{n}", "u_{n+1}=2u_{n}", "e^{-x}", "x_{1}^{2}", "2^{10}=1024",
    "(a+b)^{2}=a^{2}+2ab+b^{2}", "A^{2}+B^{2}"]],
  ["roots", ["\\sqrt{2}", "\\sqrt{x^{2}+1}>x", "\\sqrt[3]{8}=2", "\\sqrt{a^{2}+b^{2}}", "\\frac{\\sqrt{x^2+1}}{3\\sqrt{x}}",
    "\\sqrt{\\frac{a}{b}}", "x=\\frac{-b+\\sqrt{\\Delta}}{2a}"]],
  ["integrals", ["\\int_0^1x\\,\\mathrm{d}x=\\frac{1}{2}", "\\int_0^{\\infty}\\!f\\left(x\\right)\\,\\mathrm{d}x",
    "\\int_{a}^{b}f(t)\\,\\mathrm{d}t", "\\int_{0}^{1}\\frac{1}{1+x^{2}}\\,\\mathrm{d}x", "\\int x^{2}\\,\\mathrm{d}x=\\frac{x^{3}}{3}",
    "\\int_{-1}^{1}|x|\\,\\mathrm{d}x=1", "\\frac{\\sqrt{x^2+1}}{3\\sqrt{x}}.\\int_0^{\\infty}\\!f\\left(x\\right)\\,\\mathrm{d}x"]],
  ["sums", ["\\sum_{i=1}^{n}i=\\frac{n(n+1)}{2}", "\\sum_{k=1}^{n}k^{2}", "\\prod_{i=1}^{n}a_{i}", "\\lim_{x\\to0}\\frac{\\sin x}{x}=1",
    "\\lim_{n\\to\\infty}u_{n}=0", "\\sum_{n=0}^{\\infty}\\frac{1}{2^{n}}=2", "\\lim_{x\\to+\\infty}e^{-x}=0"]],
  ["functions", ["\\sin x", "\\cos^{2}x+\\sin^{2}x=1", "\\ln(xy)=\\ln x+\\ln y", "\\exp(x)=e^{x}", "\\log_{10}(100)=2",
    "\\tan\\theta", "f(x)=3x^{2}-2x+1", "f'(x)=6x-2", "\\cos(2x)"]],
  ["greek", ["\\alpha+\\beta=\\gamma", "\\Delta=b^{2}-4ac", "2\\pi r", "\\sigma^{2}", "\\omega t+\\phi", "\\epsilon>0", "\\lambda\\mu"]],
  ["relations", ["a=b", "x\\leq3", "y\\geq0", "x\\neq0", "\\pi\\approx3,14", "a<b", "0\\leq x\\leq1", "|2x+1|\\le5"]],
  ["brackets", ["(x+1)(x-1)", "[0;1]", "\\{1,2,3\\}", "f\\left(\\frac{1}{x}\\right)", "2(3+(4-1))",
    "\\left(\\frac{a}{b}\\right)^{2}", "[a,b]"]],
  ["absolute", ["|x|", "|x-1|<2", "\\left|\\frac{a}{b}\\right|", "|x|=\\sqrt{x^{2}}"]],
  ["arrows", ["u_{n}\\to0", "x\\to+\\infty", "\\vec{u}"]],
  ["units", ["3,5\\,\\mathrm{cm}", "g=9,81", "U=RI", "E=mc^{2}", "P=UI", "0,5\\times4=2"]],
  ["long", ["(a+b)^{3}=a^{3}+3a^{2}b+3ab^{2}+b^{3}", "x^{2}-5x+6=(x-2)(x-3)",
    "\\frac{1}{2}+\\frac{1}{4}+\\frac{1}{8}+\\frac{1}{16}=\\frac{15}{16}"]],
  // Added categories go last, so that a formula keeps its number.
  ["greekVariants", ["\\phi\\varphi\\Phi", "\\epsilon\\varepsilon", "\\theta\\vartheta\\Theta", "\\rho\\varrho",
    "\\sigma\\varsigma\\Sigma", "\\pi\\varpi\\Pi", "\\omega\\Omega", "\\delta\\Delta", "\\gamma\\Gamma",
    "\\lambda\\Lambda", "\\psi\\Psi", "\\alpha\\beta\\mu\\tau"]],
  ["integralsContinued", ["\\int_0^{\\infty}\\!x^2\\,\\mathrm{d}x", "\\int_0^{\\infty}x^2\\,\\mathrm{d}x"]],
  ["derivatives", ["f'(x)", "f''(x)", "y'", "u'v+uv'", "(f\\circ g)'",
    "f^{\\prime}\\left(x\\right)=\\frac{d}{\\differentialD x}\\sin\\left(x\\right)"]],
  ["vectors", [
    "\\vec{u}", "\\vec{k}+\\vec{F}", "\\vec{e}_x", "\\overrightarrow{OM}",
    "\\overrightarrow{AB}=\\overrightarrow{AC}+\\overrightarrow{CB}", "\\overleftarrow{AB}", "\\overline{z}",
    "\\underline{x}", "\\lVert\\vec{u}\\rVert", "\\left\\Vert\\vec{u}\\right\\Vert", "\\vec{u}\\cdot\\vec{v}",
    "\\vec{u}\\wedge\\vec{v}", "\\vec{u}\\perp\\vec{v}", "\\vec{i}+\\vec{j}", "(x\\,;y)", "a:b", "2*3",
    "\\mathrm{abs}(x)"]],
  ["logic", [
    "A\\Rightarrow B", "P\\Leftarrow Q", "a=b\\Leftrightarrow b=a", "x\\leftarrow 0", "f:x\\mapsto x^2",
    "u\\leftrightarrow v", "\\forall x\\in E", "\\exists n\\in\\mathbb{N}", "\\nexists x", "\\neg p\\vee q",
    "x\\notin A", "E\\ni x", "A\\cup B", "A\\cap B", "A\\subset B", "A\\subseteq E", "\\complement_E A",
    "A\\cap B=\\emptyset"]],
  ["calculus", [
    "\\frac{\\partial f}{\\partial x}", "\\frac{\\partial^2 f}{\\partial x\\partial y}", "\\iint_D f(x,y)\\,dx\\,dy",
    "\\iiint_V f\\,dV", "\\arcsin x", "\\arccos\\left(\\frac{1}{2}\\right)", "\\arctan x", "\\sin^{-1}x", "\\cosh x",
    "\\lim_{x\\to\\infty}\\frac{1}{x}=0", "\\lim_{n\\to+\\infty}u_n"]],
  ["greekContinued", [
    "\\zeta\\eta\\iota\\kappa", "\\varkappa\\kappa", "\\nu\\xi\\upsilon\\chi", "\\omicron o", "\\Xi\\Upsilon",
    "\\eta=\\frac{1}{\\zeta}", "\\chi^2", "\\xi_n\\to\\nu"]],
  ["matrices", [
    "\\begin{pmatrix}1\\\\2\\end{pmatrix}", "\\vec{u}\\begin{pmatrix}x\\\\y\\\\z\\end{pmatrix}",
    "\\overrightarrow{AB}\\begin{pmatrix}x_B-x_A\\\\y_B-y_A\\end{pmatrix}",
    "\\begin{pmatrix}\\frac{1}{2}\\\\-3\\end{pmatrix}", "\\begin{pmatrix}a&b\\\\c&d\\end{pmatrix}",
    "\\begin{bmatrix}1&0\\\\0&1\\end{bmatrix}", "\\begin{vmatrix}a&b\\\\c&d\\end{vmatrix}=ad-bc"]],
  ["numberSets", [
    "\\mathbb{N}\\subset\\mathbb{Z}\\subset\\mathbb{D}\\subset\\mathbb{Q}\\subset\\mathbb{R}\\subset\\mathbb{C}",
    "x\\in\\mathbb{R}\\setminus\\{0\\}", "\\forall n\\in\\mathbb{N}", "\\bar{z}=a-ib", "\\hat{u}", "\\widehat{ABC}",
    "\\tilde{x}", "\\dot{x}=v", "\\ddot{x}=-\\omega^2x", "\\oint_C f\\,dz", "\\nabla f",
    "\\sec x=\\frac{1}{\\cos x}", "\\csc x", "\\Kappa\\kappa", "\\char\"0391+\\char\"03A9", "\\char\"0190", "a:b\\Colon c:d", "A\\not\\subset B", "x\\not\\leq y",
    "P\\not\\Rightarrow Q", "\\vec{u}+\\vec{v}=\\overrightarrow{AB}"]],
  ["quantifiers", [
    "\\forall x \\in \\mathbb{R},\\ x^{2} \\geqslant 0",
    "\\nexists x \\in \\mathbb{Q},\\ x^{2} = 2",
    "\\exists!\\, x \\in \\mathbb{R},\\ e^{x} = 2",
    "\\forall x \\in \\mathbb{R},\\ \\exists n \\in \\mathbb{N},\\ n > x",
    "\\exists M \\in \\mathbb{R},\\ \\forall x \\in \\mathbb{R},\\ |f(x)| \\leqslant M",
    "\\forall y \\in F,\\ \\exists x \\in E,\\ f(x) = y",
    "\\forall (x, y) \\in E^{2},\\ f(x) = f(y) \\Rightarrow x = y",
    "\\forall \\varepsilon > 0,\\ \\exists N \\in \\mathbb{N},\\ \\forall n \\geqslant N,\\ |u_{n} - \\ell| < \\varepsilon",
    "\\forall \\varepsilon > 0,\\ \\exists \\delta > 0,\\ \\forall x \\in I,\\ |x - a| < \\delta \\Rightarrow |f(x) - f(a)| < \\varepsilon",
    "\\forall (a, b) \\in \\mathbb{R}^{2},\\ a < b \\Rightarrow \\exists q \\in \\mathbb{Q},\\ a < q < b",
    "\\forall n \\in \\mathbb{N},\\ n^{2} \\text{ pair} \\Leftrightarrow n \\text{ pair}",
    "\\forall x \\in \\mathbb{R}_{+}^{*},\\ \\ln x < x"]],  ["integralSpacing", [
    "\\int_{0}^{\\frac{\\pi}{2}}\\cos tdt = 1",
    "\\frac{1}{T}\\int_{0}^{T}\\cos(\\omega t)dt = 0",
    "\\int_{0}^{\\frac{\\pi}{2}}\\cos t\\,dt = 1",
    "\\int_{0}^{1}t\\,\\mathrm{d}t=\\frac{1}{2}",
    "\\int_{0}^{1}e^{t}\\, dt",
    "\\int_{a}^{b}f(\\theta)\\,d\\theta",
    "\\int f(x)dx+C",
    "\\int_{0}^{\\frac{\\pi}{2}}\\sin^{2}t\\,dt=\\frac{\\pi}{4}",
    "\\iint_{D}f(x,y)\\,dx\\,dy",
    "\\oint_{C}f\\,dz",
    "\\iiint_{V}f\\,dV",
    "\\sum_{k=1}^{\\frac{n}{2}}\\frac{1}{k}",
    "\\prod_{i=1}^{n}\\frac{1}{i}",
    "\\lim_{x\\to\\frac{\\pi}{2}}\\cos x=0",
    "2\\sin x\\cos x=\\sin(2x)",
    "\\ln x+\\exp x",
    "\\cos^{2}t",
    "a+d",
    "dt",
    "\\frac{dy}{dx}",
    "\\frac{\\mathrm{d}f}{\\mathrm{d}x}"]],
];
/** The joined and the detached hand. */
export const SHEET_HANDS = ["connected", "manuscript"];
export const SEEDS = [7, 11];
// CSS px per engine unit.
const SIZE = 34;

const sheet = document.getElementById("sheet");
const status = document.getElementById("status");

/** The ink as SVG markup with its baseline, or null when the engine can't write it. */
function ink(engine, latex, hand, seed) {
  const written = writeFormula(engine, latex, { seed, hand: HANDS.indexOf(hand) });
  if (written.error) return { error: written.error, at: written.at + 1, token: written.token };
  const placed = placeInk(written.strokes, { size: SIZE, margin: 0.3 * SIZE });
  const { width, baseline } = placed.frame;
  const svg = formulaSvg(placed, { width: 1.8 })
    .replace(/<g /, `<line x1="0" x2="${width}" y1="${baseline}" y2="${baseline}" stroke-width="0.6"/><g `);
  return { svg, strokes: written.strokes.length };
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

async function build() {
  const [engine, mathlive] = await Promise.all([
    loadFormulaEngine(),
    import(new URL("../../../vendor/mathlive/mathlive.min.mjs", import.meta.url).href),
  ]);
  let number = 0;
  let unsupported = 0;
  const sections = [];
  for (const [category, formulas] of SHEET) {
    const section = element("section", "category");
    section.dataset.category = category;
    const heading = element("h2");
    set(heading, `planches.category.${category}`);
    section.append(heading);
    for (const latex of formulas) {
      number++;
      const row = element("div", "row");
      row.id = `f${number}`;
      row.dataset.latex = latex;
      row.append(element("span", "number", `#${number}`), element("code", "", latex));
      const reference = element("div", "reference");
      try {
        reference.innerHTML = `<math display="block">${mathlive.convertLatexToMathMl(latex)}</math>`;
      } catch {
        reference.textContent = latex;
      }
      row.append(reference);
      const inks = element("div", "inks");
      for (const hand of SHEET_HANDS) {
        for (const seed of SEEDS) {
          const figure = element("figure");
          figure.dataset.hand = hand;
          figure.dataset.seed = String(seed);
          const written = ink(engine, latex, hand, seed);
          if (written.error) {
            const error = element("p", "error");
            set(error, () => t(`formulas.error.${written.error}`, { at: written.at, token: written.token }));
            figure.append(error);
          } else {
            figure.insertAdjacentHTML("afterbegin", written.svg);
          }
          const caption = element("figcaption");
          set(caption, () => `${t(`formulas.hand.${hand}`)} · ${t("planches.seed", { seed })}`);
          figure.append(caption);
          inks.append(figure);
        }
      }
      if (inks.querySelector(".error")) unsupported++;
      row.append(inks);
      section.append(row);
    }
    sections.push(section);
  }
  sheet.replaceChildren(...sections);
  set(status, () => t("planches.written", { count: number, unsupported }));
  document.documentElement.dataset.planchesReady = String(number);
  // A link to #f12 lands on its row once the rows exist.
  if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
}

build().catch(error => {
  console.error(error);
  set(status, "formulas.unavailable");
});
