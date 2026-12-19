// Vendored from InkCommons/inkcommons-core (MIT), dist/rulings.js at commit
// 519a15adac5a9232f39b0653c02a7ca47c52f320 (notebook rulings). The code below this header is
// unchanged. SHA-256 of that code: 7c421b1cafe5acbfa883f62f9297bf80fc40c4a479c8e4c3dc29974c729fbf6e
// Update it from the core repo, never by hand (papers/build/atlas.cjs checks it).
// src/rulings/catalog/latin.ts
var W = { thin: 0.13, main: 0.2, rule: 0.16, guide: 0.16, margin: 0.24 };
var DOTTED = [0.5, 1];
var DASHED = [1.5, 1.2];
var L = (fr, en) => ({ fr, en });
var line = (y, role, colour, weight, dash) => dash ? { y, role, colour, weight, dash } : { y, role, colour, weight };
var margin = (distance, side = "start", opposite) => opposite ? { side, distance, opposite, colour: "margin", weight: W.margin } : { side, distance, colour: "margin", weight: W.margin };
var page = (top, bottom, note) => note ? { top, bottom, note } : { top, bottom };
function ruledLines(_pitch, colour = "rule") {
  return [line(0, "rule", colour, W.rule)];
}
function ruledZones(pitch) {
  const x = Math.round(pitch * 0.36 * 100) / 100;
  return { baseline: pitch, xHeight: x, ascender: Math.round(x * 2 * 100) / 100, descender: Math.round(x * 0.9 * 100) / 100 };
}
function grid(step) {
  return { lines: [line(0, "grid", "grid", W.thin)], verticals: [{ spacing: step, colour: "grid", weight: W.thin, role: "grid" }] };
}
var S = {
  wikiReglureFr: { title: "R\xE9glure (Wikip\xE9dia, fr)", url: "https://fr.wikipedia.org/wiki/R%C3%A9glure" },
  wikiRuledEn: { title: "Ruled paper (Wikipedia, en)", url: "https://en.wikipedia.org/wiki/Ruled_paper" },
  eduscol: {
    title: "Minist\xE8re de l\u2019\xC9ducation nationale, Document d\u2019accompagnement des mod\xE8les d\u2019\xE9criture scolaire (2013), p. 11\u201313",
    url: "https://eduscol.education.gouv.fr/sites/default/files/document/documentaccompagnementpolicesdecaracterescursivesv2295059pdf-76290.pdf",
    note: "Loops rise to the third interline, d and t to the second; Sey\xE8s patented in 1892."
  },
  graphopedagogie: {
    title: "Graphop\xE9dagogie 76, \xAB Quel cahier, quel lignage ? \xBB (2019)",
    url: "https://graphopedagogie76.com/2019/07/13/quel-cahier-quel-lignage/",
    note: "Lowercase 1 interline, loops 3, descenders 2 below the line."
  },
  seyes3: {
    title: "School supplier product sheet: Sey\xE8s 3 mm interlines, 12 \xD7 12 mm squares",
    url: "https://www.rentreediscount.com/Cahier-maternelle-17-22-32p-seyes-3-interlignes-3mm-Tres-grands-carreaux-12mm-par-12mm-3255098.html"
  },
  wikiLineatur: { title: "Lineatur (Wikipedia, de), after DIN 16552-1:2005 \xAB Lineaturen f\xFCr Handschrift \xBB", url: "https://de.wikipedia.org/wiki/Lineatur" },
  din16552: { title: "DIN 16552-1:2005-05, Lineaturen f\xFCr Handschrift \u2013 Teil 1 (listing)", url: "https://www.en-standard.eu/din-16552-1-lineaturen-fur-handschrift-teil-1-allgemeine-lineaturen/" },
  diktat: { title: "Lineatur Klasse 1 templates (gap between line systems)", url: "https://diktatheld.de/lineatur/klasse-1" },
  codeKnacker: { title: "Lineaturen overview (writing width 155 mm on A4 for 27/28)", url: "https://www.code-knacker.de/lineaturen.htm" },
  itMeasured: { title: "Measured Italian notebook rulings (PDF, 2011)", url: "https://robitex.wordpress.com/wp-content/uploads/2011/01/righequadri3.pdf" },
  itGuide: { title: "Guida ai quaderni di scuola: rigature A, B, C", url: "https://portalebambini.it/blog-quaderni-scuola/" },
  itGuide2: { title: "Rigature dei quaderni: quale quaderno per quale classe", url: "https://www.ingroscart.it/rigature-dei-quaderni-quale-quaderno-per-quale-classe.html" },
  esPauta: { title: "Guide to Spanish guide-lined notebooks (pauta, squares with guide lines)", url: "https://www.materialescolar.es/blog/la-guia-de-los-cuadernos-pautados/" },
  esTypes: { title: "Tipos de cuadernos: gu\xEDa para elegir", url: "https://www.tintasytonercompatibles.es/blog/tipos-de-cuadernos-guia-para-elegir-el-que-necesitas/" },
  gost: {
    title: "GOST 12063-89 \xAB \u0422\u0435\u0442\u0440\u0430\u0434\u0438 \u0448\u043A\u043E\u043B\u044C\u043D\u044B\u0435. \u0422\u0435\u0445\u043D\u0438\u0447\u0435\u0441\u043A\u0438\u0435 \u0443\u0441\u043B\u043E\u0432\u0438\u044F \xBB, table 1 and appendix (cancelled in Russia in 2023, still the reference geometry)",
    url: "https://files.stroyinf.ru/Index/11/11094.htm"
  },
  usPrimaryHalf: { title: "Handwriting paper product sheet: \xBD in ruling, \xBC in dotted midline, \xBC in skip, red baseline", url: "https://www.rainbowresource.com/product/sku/007353" },
  tradeprint: { title: "Line spacing for notebooks (6.35 / 7.1 / 8.7 mm)", url: "https://help.tradeprint.co.uk/line-spacing-for-notebooks" },
  ukHandwriting: { title: "UK handwriting book: 4 mm feint lines centred on 15 mm red lines", url: "https://countysuppliesonline.hants.gov.uk/premium-handwriting-book.html" },
  skyGrass: { title: "Sky, grass and ground line guide (teaching resource)", url: "https://www.twinkl.com/resource/t-l-478-line-guide-ground-grass-and-sky---images" },
  skyGrass2: { title: "Sky\u2013grass\u2013dirt paper (therapy resource)", url: "https://www.yourtherapysource.com/product/sky-grass-dirt-paper/" },
  bda: { title: "British Dyslexia Association, Dyslexia Style Guide (cream or pastel paper, matt)", url: "https://www.wigan.gov.uk/Docs/PDF/Business/Professionals/SEN/HEFA/Dyslexia-Style-Guide.pdf" },
  highlighted: { title: "Adapted (highlighted) handwriting paper, occupational-therapy practice", url: "https://www.yourtherapysource.com/product/adapted-handwriting-paper/" }
};
function seyes(i, step, level, extra = {}) {
  const P = 4 * i;
  const label = String(i).replace(".", ",");
  return {
    id: `fr-seyes-${i}`,
    family: "fr-seyes",
    variant: L(`interligne ${label} mm`, `${i} mm interline`),
    names: { fr: i === 2 ? "Sey\xE8s (grands carreaux)" : `Sey\xE8s agrandi ${label} mm`, en: i === 2 ? "Sey\xE8s ruling" : `Enlarged Sey\xE8s, ${i} mm`, native: i === 2 ? "Sey\xE8s, grands carreaux" : `Sey\xE8s ${label} mm`, nativeLang: "fr" },
    region: "FR",
    countries: ["FR", "BE", "CH", "LU", "MA", "TN", "SN", "CI"],
    level,
    progression: { id: "fr", step },
    script: "latin",
    direction: "ltr",
    period: P,
    lines: [line(0, "major", "major", W.main), line(i, "minor", "minor", W.thin), line(2 * i, "minor", "minor", W.thin), line(3 * i, "minor", "minor", W.thin)],
    verticals: [{ spacing: P, colour: "vertical", weight: W.thin }],
    margin: margin(4 * P),
    zones: {
      baseline: P,
      xHeight: i,
      ascender: 3 * i,
      descender: 2 * i,
      unit: { mm: i, name: L("interligne", "interline"), xHeight: 1, ascender: 3, descender: 2 }
    },
    layout: page(2 * P, P, L("Deux carreaux d\u2019en-t\xEAte, comme les cahiers\u202F; la marge et les verticales s\u2019alignent.", "Two squares of header, as in notebooks; the margin lies on a vertical.")),
    description: L(
      `Lignes principales tous les ${String(P).replace(".", ",")} mm, chaque bande partag\xE9e en 4 interlignes de ${label} mm par 3 lignes fines\u202F; verticales tous les ${String(P).replace(".", ",")} mm. Minuscules sur 1 interligne, boucles (l, b, h) sur 3 au-dessus de la ligne, jambages sur 2 en dessous.`,
      `Main lines every ${P} mm, each band split into 4 interlines of ${i} mm by 3 thin lines; verticals every ${P} mm. Lowercase letters take 1 interline, loops (l, b, h) 3 above the baseline, descenders 2 below.`
    ),
    history: L(
      "R\xE9glure d\xE9pos\xE9e en 1892 par Jean-Alexandre Sey\xE8s, libraire-papetier \xE0 Pontoise\u202F: un carreau de 8 mm partag\xE9 en quatre bandes de 2 mm. Les versions \xAB agrandies \xBB (3 et 2,5 mm) gardent les m\xEAmes proportions pour les d\xE9butants.",
      "Ruling filed in 1892 by Jean-Alexandre Sey\xE8s, a stationer in Pontoise: an 8 mm square split into four 2 mm bands. The enlarged versions (3 and 2.5 mm) keep the proportions for beginners."
    ),
    sources: [S.wikiReglureFr, S.eduscol, S.graphopedagogie, ...i === 3 ? [S.seyes3] : [], S.wikiRuledEn],
    approximate: ["margin", "layout"],
    phase: 1,
    ...extra
  };
}
var france = [
  seyes(3, 1, { fr: "Maternelle (GS) et CP", en: "Kindergarten and first grade", ages: [5, 6] }),
  seyes(2.5, 2, { fr: "CP et CE1", en: "First and second grade", ages: [6, 8] }),
  seyes(2, 3, { fr: "Du CE1 au lyc\xE9e", en: "Second grade onwards", ages: [7, 18] }, { common: true, approximate: ["margin", "layout"] }),
  {
    id: "fr-petits-carreaux-5",
    family: "fr-squares",
    names: { fr: "Petits carreaux 5 \xD7 5", en: "Small squares, 5 mm", native: "petits carreaux", nativeLang: "fr" },
    region: "FR",
    countries: ["FR", "BE", "CH"],
    level: { fr: "Coll\xE8ge et lyc\xE9e", en: "Secondary school", ages: [11, 18] },
    progression: { id: "fr", step: 4 },
    script: "any",
    direction: "ltr",
    period: 5,
    ...grid(5),
    margin: margin(25),
    layout: page(10, 5),
    description: L("Quadrillage de 5 mm, avec ou sans marge\u202F; math\xE9matiques au coll\xE8ge puis tous usages.", "5 mm squares, with or without a margin; maths in secondary school, then everything."),
    sources: [S.wikiReglureFr],
    approximate: ["margin", "layout"],
    phase: 1,
    common: true
  },
  {
    id: "fr-ligne-8",
    family: "fr-ruled",
    names: { fr: "Lign\xE9 8 mm", en: "Lined, 8 mm", native: "lign\xE9", nativeLang: "fr" },
    region: "FR",
    countries: ["FR"],
    level: { fr: "Coll\xE8ge et lyc\xE9e", en: "Secondary school", ages: [11, 18] },
    script: "latin",
    direction: "ltr",
    period: 8,
    lines: ruledLines(8),
    margin: margin(25),
    zones: ruledZones(8),
    layout: page(20, 10),
    description: L("Lignes simples\u202F; 8 mm est l\u2019\xE9cart courant, de 7 \xE0 10 mm selon les cahiers.", "Single lines; 8 mm is the usual spacing, 7 to 10 mm depending on the notebook."),
    sources: [S.wikiReglureFr, S.wikiRuledEn],
    approximate: ["period", "margin", "layout", "zones"],
    phase: 1
  }
];
function fourLine(up, mid, down, gap, colours = { guide: "guide", base: "major" }) {
  return {
    period: up + mid + down + gap,
    lines: [
      line(0, "ascender", colours.guide, W.guide),
      line(up, "midline", colours.guide, W.guide),
      line(up + mid, "baseline", colours.base, W.main),
      line(up + mid + down, "descender", colours.guide, W.guide)
    ],
    zones: { baseline: up + mid, xHeight: mid, ascender: up + mid, descender: down }
  };
}
var deLevel = (n2) => ({ fr: `Classe ${n2} (${n2 === 1 ? "1re" : `${n2}e`} ann\xE9e)`, en: `Year ${n2}`, ages: [5 + n2, 6 + n2] });
var germany = [
  {
    id: "de-lineatur-1",
    family: "de-lineatur",
    variant: L("Lineatur 1", "Lineatur 1"),
    names: { fr: "Lineatur 1 (4 lignes, 5 mm)", en: "Lineatur 1 (four lines, 5 mm)", native: "Lineatur 1", nativeLang: "de" },
    region: "DE",
    countries: ["DE", "AT"],
    level: deLevel(1),
    progression: { id: "de", step: 1 },
    script: "latin",
    direction: "ltr",
    ...fourLine(5, 5, 5, 5),
    bands: [{ from: 5, to: 10, colour: "band" }],
    layout: page(10, 8),
    description: L("Syst\xE8me de quatre lignes \xE0 5 mm (hampes, bande m\xE9diane, jambages), bande m\xE9diane color\xE9e pour la 1re ann\xE9e.", "Four-line system at 5 mm (ascenders, middle band, descenders), with a coloured middle band for year 1."),
    sources: [S.wikiLineatur, S.din16552, S.diktat],
    approximate: ["gap between systems", "band colour (many products use a coloured contrast ruling instead)", "layout"],
    phase: 1
  },
  {
    id: "de-lineatur-2",
    family: "de-lineatur",
    variant: L("Lineatur 2", "Lineatur 2"),
    names: { fr: "Lineatur 2 (4 lignes, 4 mm)", en: "Lineatur 2 (four lines, 4 mm)", native: "Lineatur 2", nativeLang: "de" },
    region: "DE",
    countries: ["DE", "AT"],
    level: deLevel(2),
    progression: { id: "de", step: 2 },
    script: "latin",
    direction: "ltr",
    ...fourLine(4, 4, 4, 4),
    layout: page(10, 8),
    description: L("Quatre lignes \xE0 4 mm\u202F: les interlignes r\xE9tr\xE9cissent en 2e ann\xE9e.", "Four lines at 4 mm: the interlines narrow in year 2."),
    sources: [S.wikiLineatur, S.din16552],
    approximate: ["gap between systems", "layout"],
    phase: 1
  },
  {
    id: "de-lineatur-3",
    family: "de-lineatur",
    variant: L("Lineatur 3", "Lineatur 3"),
    names: { fr: "Lineatur 3 (bande m\xE9diane 3,5 mm)", en: "Lineatur 3 (3.5 mm middle band)", native: "Lineatur 3", nativeLang: "de" },
    region: "DE",
    countries: ["DE", "AT"],
    level: deLevel(3),
    progression: { id: "de", step: 3 },
    script: "latin",
    direction: "ltr",
    period: 12.5,
    lines: [line(0, "midline", "guide", W.guide), line(3.5, "baseline", "major", W.main)],
    zones: { baseline: 3.5, xHeight: 3.5, ascender: 7, descender: 3.5 },
    layout: page(12, 8),
    description: L("Deux lignes encadrant une bande m\xE9diane de 3,5 mm\u202F; hampes et jambages sans ligne.", "Two lines framing a 3.5 mm middle band; ascenders and descenders without lines."),
    sources: [S.wikiLineatur, S.din16552],
    approximate: ["gap between systems (9 mm)", "ascender and descender heights", "layout"],
    phase: 1
  },
  {
    id: "de-lineatur-4",
    family: "de-lineatur",
    variant: L("Lineatur 4", "Lineatur 4"),
    names: { fr: "Lineatur 4 (lignes simples, 10 mm)", en: "Lineatur 4 (single lines, 10 mm)", native: "Lineatur 4", nativeLang: "de" },
    region: "DE",
    countries: ["DE", "AT"],
    level: deLevel(4),
    progression: { id: "de", step: 4 },
    script: "latin",
    direction: "ltr",
    period: 10,
    lines: ruledLines(10),
    zones: { baseline: 10, xHeight: 3.3, ascender: 6.6, descender: 3.3 },
    layout: page(12, 8),
    description: L("Lignes simples espac\xE9es de 10 mm, en 4e ann\xE9e.", "Single lines 10 mm apart, in year 4."),
    sources: [S.wikiLineatur, S.din16552],
    approximate: ["zones", "layout"],
    phase: 1
  },
  {
    id: "de-lineatur-27",
    family: "de-ruled",
    names: { fr: "Lineatur 27 (lignes 9 mm, deux marges)", en: "Lineatur 27 (9 mm lines, two margins)", native: "Lineatur 27", nativeLang: "de" },
    region: "DE",
    countries: ["DE", "AT"],
    level: { fr: "Classe 5 et au-del\xE0", en: "Year 5 onwards", ages: [10, 18] },
    progression: { id: "de", step: 5 },
    script: "latin",
    direction: "ltr",
    period: 9,
    lines: ruledLines(9),
    margin: margin(20, "start", 35),
    zones: ruledZones(9),
    layout: page(15, 10),
    description: L("Lignes \xE0 9 mm avec marge \xE0 gauche et marge de correction \xE0 droite.", "9 mm lines with a left margin and a correction margin on the right."),
    sources: [S.wikiLineatur, S.codeKnacker],
    approximate: ["margin widths (155 mm writing width on A4)", "layout", "zones"],
    phase: 1
  },
  {
    id: "de-lineatur-28",
    family: "de-squares",
    names: { fr: "Lineatur 28 (carreaux 5 mm, deux marges)", en: "Lineatur 28 (5 mm squares, two margins)", native: "Lineatur 28", nativeLang: "de" },
    region: "DE",
    countries: ["DE", "AT"],
    level: { fr: "Classe 5 et au-del\xE0", en: "Year 5 onwards", ages: [10, 18] },
    progression: { id: "de", step: 6 },
    script: "any",
    direction: "ltr",
    period: 5,
    ...grid(5),
    margin: margin(20, "start", 35),
    layout: page(15, 10),
    description: L("Quadrillage de 5 mm avec marges \xE0 gauche et \xE0 droite.", "5 mm squares with left and right margins."),
    sources: [S.wikiLineatur, S.codeKnacker],
    approximate: ["margin widths", "layout"],
    phase: 1
  }
];
function italianBand(band, space) {
  return {
    period: band + space,
    lines: [line(0, "baseline", "major", W.main), line(space, "midline", "guide", W.guide)],
    zones: { baseline: band + space, xHeight: band, ascender: band + space, descender: space }
  };
}
var italy = [
  {
    id: "it-rigatura-a",
    family: "it-rigatura",
    variant: L("rigatura A", "ruling A"),
    names: { fr: "Rigatura A (1re\u20132e)", en: "Ruling A (years 1\u20132)", native: "rigatura A", nativeLang: "it" },
    region: "IT",
    countries: ["IT"],
    level: { fr: "1re et 2e ann\xE9e du primaire", en: "Primary years 1\u20132", ages: [6, 8] },
    progression: { id: "it", step: 1 },
    script: "latin",
    direction: "ltr",
    ...italianBand(5, 7),
    verticals: [{ spacing: 28, colour: "vertical", weight: W.thin }],
    margin: margin(18, "start", 22),
    layout: page(27.5, 10),
    description: L("Bandes de 5 mm pour les minuscules s\xE9par\xE9es d\u2019espaces de 7 mm, verticales tous les 28 mm, marges rouges.", "5 mm bands for lowercase letters separated by 7 mm spaces, verticals every 28 mm, red margins."),
    sources: [S.itMeasured, S.itGuide, S.itGuide2],
    approximate: ["band 4\u20135 mm", "vertical spacing", "margins", "layout"],
    phase: 1
  },
  {
    id: "it-rigatura-b",
    family: "it-rigatura",
    variant: L("rigatura B", "ruling B"),
    names: { fr: "Rigatura B (3e)", en: "Ruling B (year 3)", native: "rigatura B", nativeLang: "it" },
    region: "IT",
    countries: ["IT"],
    level: { fr: "3e ann\xE9e du primaire", en: "Primary year 3", ages: [8, 9] },
    progression: { id: "it", step: 2 },
    script: "latin",
    direction: "ltr",
    ...italianBand(3.5, 4.5),
    margin: margin(18, "start", 22),
    layout: page(25, 10),
    description: L("Version resserr\xE9e de la rigatura A (pas de 8 mm), avec marge et sans verticales.", "A narrower ruling A (8 mm pitch), with a margin and no verticals."),
    sources: [S.itGuide, S.itGuide2],
    approximate: ["band height", "margins", "layout"],
    phase: 1
  },
  {
    id: "it-rigatura-c",
    family: "it-rigatura",
    variant: L("rigatura C", "ruling C"),
    names: { fr: "Rigatura C (4e\u20135e)", en: "Ruling C (years 4\u20135)", native: "rigatura C", nativeLang: "it" },
    region: "IT",
    countries: ["IT"],
    level: { fr: "4e et 5e ann\xE9e du primaire", en: "Primary years 4\u20135", ages: [9, 11] },
    progression: { id: "it", step: 3 },
    script: "latin",
    direction: "ltr",
    period: 7,
    lines: ruledLines(7),
    margin: margin(18, "start", 22),
    zones: ruledZones(7),
    layout: page(25, 10),
    description: L("Lignes simples \xE0 7 mm avec marges.", "Single lines 7 mm apart with margins."),
    sources: [S.itGuide, S.itGuide2],
    approximate: ["period 7\u20138 mm", "margins", "layout", "zones"],
    phase: 1
  },
  {
    id: "it-quadretti-10",
    family: "it-quadretti",
    variant: L("1 cm", "1 cm"),
    names: { fr: "Quadretti 1 cm", en: "1 cm squares", native: "quadretti da 1 cm", nativeLang: "it" },
    region: "IT",
    countries: ["IT"],
    level: { fr: "1re ann\xE9e (math\xE9matiques)", en: "Year 1 (maths)", ages: [6, 7] },
    progression: { id: "it-math", step: 1 },
    script: "any",
    direction: "ltr",
    period: 10,
    ...grid(10),
    margin: margin(20),
    layout: page(20, 10),
    description: L("Grands carreaux de 1 cm pour compter et \xE9crire les chiffres.", "Large 1 cm squares for counting and writing digits."),
    sources: [S.itGuide, S.itGuide2],
    approximate: ["margin", "layout"],
    phase: 1
  },
  {
    id: "it-quadretti-5",
    family: "it-quadretti",
    variant: L("5 mm", "5 mm"),
    names: { fr: "Quadretti 5 mm", en: "5 mm squares", native: "quadretti da 5 mm", nativeLang: "it" },
    region: "IT",
    countries: ["IT"],
    level: { fr: "2e \xE0 5e ann\xE9e (math\xE9matiques)", en: "Years 2\u20135 (maths)", ages: [7, 11] },
    progression: { id: "it-math", step: 2 },
    script: "any",
    direction: "ltr",
    period: 5,
    ...grid(5),
    margin: margin(20),
    layout: page(20, 10),
    description: L("Quadrillage de 5 mm\u202F; 4 mm en fin de primaire et au coll\xE8ge.", "5 mm squares; 4 mm at the end of primary and in middle school."),
    sources: [S.itGuide, S.itGuide2],
    approximate: ["margin", "layout"],
    phase: 1
  }
];
function pauta(x, pitch) {
  return {
    period: pitch,
    lines: [line(pitch - x, "midline", "guide", W.guide), line(0, "baseline", "major", W.main)],
    zones: { baseline: pitch, xHeight: x, ascender: 2 * x, descender: Math.min(x, pitch - 2 * x + x) }
  };
}
var spain = [
  {
    id: "es-pauta-3.5",
    family: "es-pauta",
    variant: L("3,5 mm", "3.5 mm"),
    names: { fr: "Pauta double ligne 3,5 mm", en: "Double-line guide, 3.5 mm", native: "pauta doble l\xEDnea 3,5 mm", nativeLang: "es" },
    region: "ES",
    countries: ["ES"],
    level: { fr: "1re\u20132e ann\xE9e du primaire", en: "Primary years 1\u20132", ages: [6, 8] },
    progression: { id: "es", step: 1 },
    script: "latin",
    direction: "ltr",
    ...pauta(3.5, 10.5),
    margin: margin(20),
    layout: page(20, 10),
    description: L("Deux lignes rapproch\xE9es encadrent le corps des lettres (3,5 mm)\u202F; hampes et jambages dans l\u2019espace libre.", "Two close lines frame the letter body (3.5 mm); ascenders and descenders in the free space."),
    sources: [S.esPauta, S.esTypes],
    approximate: ["row pitch", "margin", "layout"],
    phase: 1
  },
  {
    id: "es-pauta-2.5",
    family: "es-pauta",
    variant: L("2,5 mm", "2.5 mm"),
    names: { fr: "Pauta double ligne 2,5 mm", en: "Double-line guide, 2.5 mm", native: "pauta doble l\xEDnea 2,5 mm", nativeLang: "es" },
    region: "ES",
    countries: ["ES"],
    level: { fr: "3e\u20134e ann\xE9e du primaire", en: "Primary years 3\u20134", ages: [8, 10] },
    progression: { id: "es", step: 2 },
    script: "latin",
    direction: "ltr",
    ...pauta(2.5, 7.5),
    margin: margin(20),
    layout: page(20, 10),
    description: L("La m\xEAme pauta, corps de 2,5 mm, vers 9\u201310 ans.", "The same guide with a 2.5 mm body, around ages 9\u201310."),
    sources: [S.esPauta, S.esTypes],
    approximate: ["row pitch", "margin", "layout"],
    phase: 1
  },
  {
    id: "es-pauta-4-lines-5",
    family: "es-pauta",
    variant: L("4 lignes, 5 mm", "four lines, 5 mm"),
    names: { fr: "Pauta \xE0 quatre lignes 5 mm", en: "Four-line guide, 5 mm", native: "pauta de cuatro l\xEDneas 5 mm", nativeLang: "es" },
    region: "ES",
    countries: ["ES"],
    level: { fr: "Infantil et d\xE9but du primaire", en: "Early years and year 1", ages: [5, 7] },
    progression: { id: "es", step: 0 },
    script: "latin",
    direction: "ltr",
    ...fourLine(5, 5, 5, 5),
    margin: margin(20),
    layout: page(20, 10),
    description: L("Pauta triple\u202F: trois zones de 5 mm (hampes, corps, jambages).", "Triple guide: three 5 mm zones (ascenders, body, descenders)."),
    sources: [S.esPauta],
    approximate: ["gap between systems", "margin", "layout"],
    phase: 1
  },
  ...[3, 4].map((q, step) => ({
    id: `es-squares-guides-${q}`,
    family: "es-squares-guides",
    variant: L(`${q} mm`, `${q} mm`),
    names: { fr: `Quadrillage ${q} mm avec lignes guides`, en: `Squares with guide lines, ${q} mm`, native: `cuadr\xEDcula con pauta ${q} mm`, nativeLang: "es" },
    region: "ES",
    countries: ["ES"],
    level: { fr: q === 4 ? "1re\u20132e ann\xE9e du primaire" : "3e\u20134e ann\xE9e du primaire", en: q === 4 ? "Primary years 1\u20132" : "Primary years 3\u20134", ages: q === 4 ? [6, 8] : [8, 10] },
    progression: { id: "es-squares-guides", step: 2 - step },
    script: "latin",
    direction: "ltr",
    period: 3 * q,
    lines: [line(0, "grid", "grid", W.thin), line(q, "midline", "major", W.main), line(2 * q, "baseline", "major", W.main)],
    verticals: [{ spacing: q, colour: "grid", weight: W.thin, role: "grid" }],
    margin: margin(5 * q),
    zones: { baseline: 2 * q, xHeight: q, ascender: 2 * q, descender: q },
    layout: page(5 * q, 3 * q),
    description: L(`Quadrillage de ${q} mm travers\xE9 de lignes plus marqu\xE9es qui encadrent le corps des lettres, une ligne d\u2019\xE9criture tous les trois carreaux.`, `${q} mm squares crossed by darker lines that frame the letter body, a writing line every three squares.`),
    sources: [S.esPauta, S.esTypes],
    approximate: ["rows every three squares (not published)", "margin", "layout"],
    phase: 1
  })),
  {
    id: "es-cuadricula-4",
    family: "es-cuadricula",
    names: { fr: "Cuadr\xEDcula 4 \xD7 4", en: "4 mm squares", native: "cuadr\xEDcula 4 \xD7 4", nativeLang: "es" },
    region: "ES",
    countries: ["ES"],
    level: { fr: "Fin du primaire, ESO et bachillerato", en: "Upper primary and secondary", ages: [10, 18] },
    progression: { id: "es", step: 3 },
    script: "any",
    direction: "ltr",
    period: 4,
    ...grid(4),
    margin: margin(20),
    layout: page(16, 8),
    description: L("Le quadrillage courant du secondaire espagnol\u202F; 3 mm en dessin technique.", "The usual Spanish secondary-school grid; 3 mm for technical work."),
    sources: [S.esTypes],
    approximate: ["margin", "layout"],
    phase: 1
  }
];
var postSoviet = ["RU", "BY", "UA", "KZ", "UZ", "KG", "TJ", "AM", "AZ", "MD"];
var gostLayout = (top, bottom) => page(top, bottom, L("Marges du GOST\u202F: haut, bas, et marge de 20 mm sur le bord ext\xE9rieur (\xE0 droite au recto).", "GOST margins: top, bottom and a 20 mm margin on the outer edge (right on a recto)."));
var russia = [
  {
    id: "ru-kosaya-lineyka",
    family: "ru-lineyka",
    names: { fr: "Ligne oblique (kosaya lineyka)", en: "Slanted guide lines (kosaya lineyka)", native: "\u043A\u043E\u0441\u0430\u044F \u043B\u0438\u043D\u0435\u0439\u043A\u0430", nativeLang: "ru" },
    region: "RU",
    countries: postSoviet,
    level: { fr: "1re ann\xE9e", en: "Year 1", ages: [6, 8] },
    progression: { id: "ru", step: 1 },
    script: "cyrillic",
    direction: "ltr",
    period: 12,
    lines: [line(0, "midline", "guide", 0.15), line(4, "baseline", "major", W.main)],
    slant: [{ angle: 65, spacing: 27, colour: "slant", weight: 0.15 }],
    margin: margin(20, "end"),
    zones: { baseline: 4, xHeight: 4, ascender: 8, descender: 4 },
    layout: gostLayout(13, 12),
    description: L("Bande de 4 mm pour le corps des lettres, 8 mm entre les bandes, obliques \xE0 65\xB0 tous les 27 mm pour la pente de la cursive. 15 lignes par page.", "A 4 mm band for the letter body, 8 mm between bands, slant lines at 65\xB0 every 27 mm for the cursive slope. 15 rows a page."),
    history: L("Fix\xE9e par le GOST sovi\xE9tique des cahiers d\u2019\xE9cole\u202F; la ligne du haut est plus fine que la ligne de base.", "Set by the Soviet school-notebook GOST; the top line is thinner than the baseline."),
    sources: [S.gost],
    approximate: ["ascender and descender heights", "margin side on verso (mirrored)"],
    phase: 1
  },
  {
    id: "ru-uzkaya-lineyka",
    family: "ru-lineyka",
    names: { fr: "Ligne \xE9troite (uzkaya lineyka)", en: "Narrow ruled (uzkaya lineyka)", native: "\u0443\u0437\u043A\u0430\u044F \u043B\u0438\u043D\u0435\u0439\u043A\u0430", nativeLang: "ru" },
    region: "RU",
    countries: postSoviet,
    level: { fr: "\xC0 partir de la 2e ann\xE9e", en: "Year 2 onwards", ages: [8, 17] },
    progression: { id: "ru", step: 2 },
    script: "cyrillic",
    direction: "ltr",
    period: 8,
    lines: ruledLines(8),
    margin: margin(20, "end"),
    zones: ruledZones(8),
    layout: gostLayout(16, 13),
    description: L("Lignes simples \xE0 8 mm, 23 par page, marge rouge de 20 mm.", "Single lines 8 mm apart, 23 a page, 20 mm red margin."),
    sources: [S.gost],
    approximate: ["zones"],
    phase: 1
  },
  {
    id: "ru-kletka-5",
    family: "ru-kletka",
    names: { fr: "Carreaux 5 mm (kletka)", en: "5 mm squares (kletka)", native: "\u043A\u043B\u0435\u0442\u043A\u0430", nativeLang: "ru" },
    region: "RU",
    countries: postSoviet,
    level: { fr: "Math\xE9matiques, d\xE8s la 1re ann\xE9e", en: "Maths, from year 1", ages: [6, 17] },
    progression: { id: "ru", step: 3 },
    script: "any",
    direction: "ltr",
    period: 5,
    ...grid(5),
    margin: margin(20, "end"),
    layout: gostLayout(16, 13),
    description: L("Quadrillage de 5 mm (le GOST pr\xE9voit aussi 7 mm), marge sur le bord ext\xE9rieur.", "5 mm squares (the GOST also has 7 mm), margin on the outer edge."),
    sources: [S.gost],
    approximate: ["margin (not set by the GOST for squares)", "layout"],
    phase: 1
  }
];
function primary(rulingMm) {
  const x = rulingMm / 2;
  return {
    period: rulingMm + x,
    lines: [line(0, "ascender", "blue", W.guide), line(x, "midline", "blue", W.guide, DOTTED), line(rulingMm, "baseline", "red", W.main)],
    zones: { baseline: rulingMm, xHeight: x, ascender: rulingMm, descender: x }
  };
}
var usRuled = (id, pitch, fr, en, inch, level, step, common = false) => ({
  id,
  family: "us-ruled",
  variant: L(inch, inch),
  names: { fr, en },
  region: "US",
  countries: ["US", "CA"],
  level,
  progression: { id: "us", step },
  script: "latin",
  direction: "ltr",
  period: pitch,
  lines: ruledLines(pitch),
  margin: margin(31.75),
  zones: ruledZones(pitch),
  layout: page(25.4, 12.7, L("Marge \xE0 1\xBC in du bord gauche\u202F; un pouce d\u2019en-t\xEAte environ.", "Margin 1\xBC in from the left edge; about an inch of header.")),
  description: L(`Lignes tous les ${inch} (${String(Math.round(pitch * 100) / 100).replace(".", ",")} mm), lignes bleu clair et marge rouge ou rose \xE0 1\xBC in.`, `Lines every ${inch} (${Math.round(pitch * 100) / 100} mm), light blue lines and a red or pink margin 1\xBC in from the edge.`),
  sources: [S.wikiRuledEn, S.tradeprint],
  approximate: ["header band", "zones"],
  phase: 1,
  ...common ? { common } : {}
});
var english = [
  {
    id: "us-primary-5-8",
    family: "us-primary",
    variant: L("\u215D in", "\u215D in"),
    names: { fr: "Papier d\u2019\xE9criture primaire \u215D in", en: "Primary handwriting paper, \u215D in", native: "primary ruled paper" },
    region: "US",
    countries: ["US", "CA"],
    level: { fr: "Maternelle et 1re ann\xE9e", en: "Kindergarten and grade 1", ages: [5, 7] },
    progression: { id: "us", step: 1 },
    script: "latin",
    direction: "ltr",
    ...primary(15.875),
    layout: page(15, 10),
    description: L("Ligne du haut, ligne m\xE9diane pointill\xE9e et ligne de base rouge, puis un espace libre\u202F; convient aux m\xE9thodes de script droit (\xAB b\xE2ton et cercle \xBB) comme aux m\xE9thodes de script inclin\xE9.", "Top line, dotted midline and red baseline, then a skip space; suits both upright ball-and-stick print methods and slanted print methods."),
    sources: [S.wikiRuledEn, S.usPrimaryHalf],
    approximate: ["\u215D in from product listings, not a standard", "colours vary", "layout"],
    phase: 1
  },
  {
    id: "us-primary-1-2",
    family: "us-primary",
    variant: L("\xBD in", "\xBD in"),
    names: { fr: "Papier d\u2019\xE9criture primaire \xBD in", en: "Primary handwriting paper, \xBD in", native: "primary ruled paper" },
    region: "US",
    countries: ["US", "CA"],
    level: { fr: "2e ann\xE9e", en: "Grade 2", ages: [7, 8] },
    progression: { id: "us", step: 2 },
    script: "latin",
    direction: "ltr",
    ...primary(12.7),
    layout: page(15, 10),
    description: L("La m\xEAme r\xE9glure en plus petit : \xBC in pour les minuscules, \xBC in d\u2019espace libre.", "The same ruling, smaller: \xBC in for lowercase, \xBC in skip space."),
    sources: [S.usPrimaryHalf, S.wikiRuledEn],
    approximate: ["colours vary", "layout"],
    phase: 1
  },
  usRuled("us-wide-ruled", 25.4 * 11 / 32, "Lign\xE9 large (wide ruled)", "Wide ruled", "11/32 in", { fr: "Primaire", en: "Elementary school", ages: [7, 11] }, 3),
  usRuled("us-college-ruled", 25.4 * 9 / 32, "Lign\xE9 \xAB college \xBB", "College ruled", "9/32 in", { fr: "Coll\xE8ge, lyc\xE9e, universit\xE9", en: "Middle school onwards", ages: [11, 22] }, 4, true),
  usRuled("us-narrow-ruled", 25.4 / 4, "Lign\xE9 \xE9troit (narrow ruled)", "Narrow ruled", "\xBC in", { fr: "Adultes", en: "Adults", ages: [14, 99] }, 5),
  {
    id: "gb-handwriting-15",
    family: "gb-handwriting",
    names: { fr: "Cahier d\u2019\xE9criture britannique (4 lignes)", en: "UK handwriting book (four lines)", native: "handwriting exercise book" },
    region: "GB",
    countries: ["GB", "IE"],
    level: { fr: "Primaire (Key Stage 1\u20132)", en: "Primary (Key Stages 1\u20132)", ages: [5, 11] },
    progression: { id: "gb", step: 1 },
    script: "latin",
    direction: "ltr",
    period: 15,
    lines: [line(0, "ascender", "red", W.guide), line(5.5, "midline", "rule", W.thin), line(9.5, "baseline", "rule", W.main)],
    zones: { baseline: 9.5, xHeight: 4, ascender: 9.5, descender: 5.5 },
    layout: page(15, 10),
    description: L("Deux lignes fines \xE0 4 mm pour les minuscules, centr\xE9es entre des lignes rouges espac\xE9es de 15 mm qui bornent hampes et jambages.", "Two feint lines 4 mm apart for lowercase letters, centred between red lines 15 mm apart that bound ascenders and descenders."),
    sources: [S.ukHandwriting, S.wikiRuledEn],
    approximate: ["which lines are red (grey and red, or blue and red)", "layout"],
    phase: 1
  },
  {
    id: "gb-wide-feint",
    family: "gb-feint",
    variant: L("8 mm", "8 mm"),
    names: { fr: "Lign\xE9 fin large 8 mm (wide feint)", en: "Wide feint, 8 mm", native: "wide feint and margin" },
    region: "GB",
    countries: ["GB", "IE"],
    level: { fr: "Primaire et secondaire", en: "Primary and secondary", ages: [7, 18] },
    progression: { id: "gb", step: 2 },
    script: "latin",
    direction: "ltr",
    period: 8,
    lines: ruledLines(8),
    margin: margin(25),
    zones: ruledZones(8),
    layout: page(27, 10),
    description: L("Lignes fines \xE0 8 mm et marge, la r\xE9glure scolaire la plus courante au Royaume-Uni.", "Feint lines 8 mm apart with a margin, the most common UK school ruling."),
    sources: [S.wikiRuledEn],
    approximate: ["margin 25 mm and header 27 mm (one listing)", "zones"],
    phase: 1
  },
  {
    id: "gb-narrow-feint",
    family: "gb-feint",
    variant: L("6 mm", "6 mm"),
    names: { fr: "Lign\xE9 fin \xE9troit 6 mm (narrow feint)", en: "Narrow feint, 6 mm", native: "narrow feint and margin" },
    region: "GB",
    countries: ["GB", "IE"],
    level: { fr: "Secondaire et adultes", en: "Secondary and adults", ages: [11, 99] },
    progression: { id: "gb", step: 3 },
    script: "latin",
    direction: "ltr",
    period: 6,
    lines: ruledLines(6),
    margin: margin(25),
    zones: ruledZones(6),
    layout: page(27, 10),
    description: L("Lignes fines \xE0 6 mm et marge.", "Feint lines 6 mm apart with a margin."),
    sources: [S.wikiRuledEn],
    approximate: ["margin", "layout", "zones"],
    phase: 1
  }
];
var india = [
  {
    id: "in-four-line",
    family: "in-lines",
    variant: L("4 lignes", "four lines"),
    names: { fr: "Cahier quatre lignes (rouge et bleu)", en: "Four-line notebook (red and blue)", native: "four-line notebook" },
    region: "IN",
    countries: ["IN", "PK", "BD", "LK", "NP"],
    level: { fr: "Maternelle et d\xE9but du primaire (anglais)", en: "Kindergarten and early primary (English)", ages: [4, 8] },
    progression: { id: "in", step: 1 },
    script: "latin",
    direction: "ltr",
    ...fourLine(4, 4, 4, 5, { guide: "red", base: "blue" }),
    lines: [line(0, "ascender", "red", W.guide), line(4, "midline", "blue", W.guide), line(8, "baseline", "blue", W.main), line(12, "descender", "red", W.guide)],
    layout: page(15, 10),
    description: L("Deux lignes bleues encadrent les minuscules, deux lignes rouges bornent hampes et jambages\u202F; trois zones \xE9gales.", "Two blue lines frame the lowercase letters and two red lines bound ascenders and descenders; three equal zones."),
    sources: [S.wikiRuledEn],
    approximate: ["every dimension (no published spacing found)", "colour order"],
    phase: 1
  },
  {
    id: "in-two-line",
    family: "in-lines",
    variant: L("2 lignes", "two lines"),
    names: { fr: "Cahier deux lignes", en: "Two-line notebook", native: "two-line notebook" },
    region: "IN",
    countries: ["IN", "PK", "BD", "LK", "NP"],
    level: { fr: "Primaire", en: "Primary", ages: [6, 9] },
    progression: { id: "in", step: 2 },
    script: "latin",
    direction: "ltr",
    period: 12,
    lines: [line(0, "midline", "blue", W.guide), line(4, "baseline", "red", W.main)],
    zones: { baseline: 4, xHeight: 4, ascender: 8, descender: 4 },
    layout: page(15, 10),
    description: L("Une paire de lignes pour le corps des lettres, sans ligne pour hampes et jambages.", "A pair of lines for the letter body, no line for ascenders and descenders."),
    sources: [S.wikiRuledEn],
    approximate: ["every dimension"],
    phase: 1
  },
  {
    id: "in-single-line",
    family: "in-lines",
    variant: L("1 ligne", "single line"),
    names: { fr: "Cahier une ligne", en: "Single-line notebook", native: "single-line notebook" },
    region: "IN",
    countries: ["IN", "PK", "BD", "LK", "NP"],
    level: { fr: "\xC0 partir du primaire sup\xE9rieur", en: "Upper primary onwards", ages: [9, 18] },
    progression: { id: "in", step: 3 },
    script: "latin",
    direction: "ltr",
    period: 8,
    lines: ruledLines(8),
    margin: margin(25),
    zones: ruledZones(8),
    layout: page(20, 10),
    description: L("Lignes simples, 8 mm courant.", "Single lines, commonly 8 mm."),
    sources: [S.wikiRuledEn],
    approximate: ["margin", "layout", "zones"],
    phase: 1
  }
];
var pedagogy = [
  {
    id: "int-sky-grass-earth",
    family: "int-pedagogy",
    names: { fr: "Bandes color\xE9es ciel / herbe / terre", en: "Sky / grass / earth coloured bands" },
    region: "INT",
    countries: [],
    level: { fr: "Maternelle et CP", en: "Kindergarten and year 1", ages: [4, 7] },
    script: "latin",
    direction: "ltr",
    period: 22,
    lines: [line(0, "ascender", "blue", W.guide), line(6, "midline", "red", W.guide, DASHED), line(12, "baseline", "major", W.main), line(18, "descender", "guide", W.guide)],
    bands: [{ from: 0, to: 6, colour: "sky" }, { from: 6, to: 12, colour: "grass" }, { from: 12, to: 18, colour: "earth" }],
    zones: { baseline: 12, xHeight: 6, ascender: 12, descender: 6 },
    layout: page(15, 10),
    description: L("Le ciel (bleu) re\xE7oit les hampes, l\u2019herbe (vert) le corps des lettres, la terre (brun) les jambages. Pratique de classe r\xE9pandue en maternelle.", "The sky (blue) takes ascenders, the grass (green) the letter body, the earth (brown) descenders. A common early-years classroom practice."),
    sources: [S.skyGrass, S.skyGrass2],
    approximate: ["every dimension and colour (a teaching practice, not a standard)"],
    phase: 1
  },
  {
    id: "int-dys-highlighted",
    family: "int-pedagogy",
    names: { fr: "Papier surlign\xE9 (dys)", en: "Highlighted paper (dys-friendly)" },
    region: "INT",
    countries: [],
    level: { fr: "Tous \xE2ges, sur besoin", en: "Any age, as needed", ages: [5, 99] },
    script: "latin",
    direction: "ltr",
    period: 20,
    lines: [line(0, "ascender", "guide", W.guide), line(12, "baseline", "major", 0.45)],
    bands: [{ from: 6, to: 12, colour: "alternate" }],
    zones: { baseline: 12, xHeight: 6, ascender: 12, descender: 6 },
    layout: page(15, 10),
    description: L("Une bande jaune marque la zone des minuscules \xE0 la place de la ligne m\xE9diane, sur une ligne de base \xE9paissie. \xC0 combiner avec la palette sans reflet (fond cr\xE8me) et l\u2019option lignes altern\xE9es, disponibles pour toutes les r\xE9glures.", "A yellow band marks the lowercase zone instead of a midline, over a thicker baseline. Combine with the non-glare palette (cream sheet) and the alternating lines option, available for every ruling."),
    sources: [S.highlighted, S.bda],
    approximate: ["every dimension (occupational-therapy practice, not a standard)"],
    phase: 1
  }
];
var LATIN_RULINGS = [...france, ...germany, ...italy, ...spain, ...russia, ...english, ...india, ...pedagogy];

// src/rulings/catalog/calligraphy.ts
var W2 = { thin: 0.13, main: 0.2, guide: 0.16, slant: 0.12 };
var L2 = (fr, en) => ({ fr, en });
var line2 = (y, role, colour, weight, dash) => dash ? { y, role, colour, weight, dash } : { y, role, colour, weight };
var fmt = (v) => String(Math.round(v * 100) / 100);
var fmtFr = (v) => fmt(v).replace(".", ",");
var S2 = {
  slant: { title: "Slant (handwriting), Wikipedia (en): slant table", url: "https://en.wikipedia.org/wiki/Slant_(handwriting)", note: "Roundhand about 55\xB0." },
  tugboat: { title: "TUGboat 4 (1983), article on pointed-pen script geometry", url: "https://tug.org/TUGboat/tb04-1/tb07tobin.pdf", note: "A slant of about 54\xB0." },
  spencerKey: { title: "P. R. Spencer, Spencerian Key to Practical Penmanship (1869), excerpt", url: "https://history.hanover.edu/courses/excerpts/234spencer.html", note: "52\xB0 with the horizontal line, the regular slant for all written letters." },
  spencer1873: { title: "Payson, Dunton and Scribner manual of penmanship (1873), p. 43\u201344: the scale of thirds", url: "https://archive.org/details/paysonduntonscri00paysrich", note: "One space for short letters, stems 2, loops 3 above; stems 1.5 and loops 2 below." },
  italic: { title: "Society for Italic Handwriting, history of italic", url: "https://italic-handwriting.org/history", note: "x-height about 5 pen widths, ascenders and descenders of a similar height, pen angle about 45\xB0." },
  italicSlant: { title: "Society for Italic Handwriting, simple geometric aspects of italic", url: "https://www.italic-handwriting.org/magazine/articles/technique/simple-geometric-aspects-of-italic", note: "Slope not more than 10\xB0 from the vertical." },
  johnston: { title: "E. Johnston, Writing & Illuminating, & Lettering (1906), fig. 50", url: "https://archive.org/details/writingilluminat00john_0", note: "o about four thick strokes high; lines about three times the o height apart." },
  bookhands: { title: "bookhands package documentation (CTAN): proportions measured from manuscripts", url: "https://tug.ctan.org/fonts/bookhands/uncial/uncial.dtx", note: "Textura 3\u20135 nib widths, pen angle 30\u201345\xB0." },
  copybook: { title: "Copybook (education), Wikipedia (en)", url: "https://en.wikipedia.org/wiki/Copybook_(education)", note: "A model at the top of the page, then lines the pupil fills by copying it." },
  seyesHistory: { title: "Guichet du savoir (Lyon municipal library): history of the Sey\xE8s ruling", url: "https://www.guichetdusavoir.org/question/voir/8503" },
  graphisme: { title: "Eduscol, Graphisme et \xE9criture : rep\xE8res", url: "https://eduscol.education.fr/document/13549/download", note: "Large spaces first, then reduced spaces." },
  colmar: { title: "Circonscription de Colmar, progressivit\xE9 du geste d\u2019\xE9criture en maternelle (2018)", url: "https://circ-ien-colmar.site.ac-strasbourg.fr/wpi/wp-content/uploads/2018/10/Proposition_progressivite_geste_d_ecriture_EM.pdf" }
};
function pointedPen(x, ratio, slant) {
  const up = x * ratio[0], down = x * ratio[1];
  return {
    period: up + x + down,
    // The descender line of a row is the ascender line of the next.
    lines: [line2(0, "ascender", "guide", W2.guide), line2(up, "midline", "minor", W2.thin), line2(up + x, "baseline", "major", W2.main)],
    zones: { baseline: up + x, xHeight: x, ascender: up + x, descender: down }
  };
}
function broadPen(nib, nibs) {
  const x = nibs.x * nib, up = nibs.up * nib, down = nibs.down * nib, gap = nibs.gap * nib;
  return {
    period: up + x + down + gap,
    lines: [
      line2(0, "ascender", "guide", W2.thin, [1, 1]),
      line2(up, "midline", "minor", W2.guide),
      line2(up + x, "baseline", "major", W2.main),
      line2(up + x + down, "descender", "guide", W2.thin, [1, 1])
    ],
    zones: {
      baseline: up + x,
      xHeight: x,
      ascender: up + x,
      descender: down,
      unit: { mm: nib, name: L2("largeur de bec", "nib width"), xHeight: nibs.x, ascender: nibs.x + nibs.up, descender: nibs.down }
    }
  };
}
var base = { region: "CAL", countries: [], script: "latin", direction: "ltr", phase: 2 };
var adult = { fr: "Calligraphie, adolescents et adultes", en: "Calligraphy, teenagers and adults", ages: [12, 99] };
function copperplate(x) {
  return {
    ...base,
    id: `cal-copperplate-${fmt(x)}`,
    family: "cal-copperplate",
    variant: L2(`hauteur d\u2019x ${fmtFr(x)} mm`, `${fmt(x)} mm x-height`),
    names: { fr: `Anglaise (copperplate), x = ${fmtFr(x)} mm`, en: `Copperplate (English roundhand), x = ${fmt(x)} mm` },
    level: adult,
    progression: { id: "cal-copperplate", step: x },
    ...pointedPen(x, [1.5, 1.5], 55),
    slant: [{ angle: 55, spacing: x, colour: "slant", weight: W2.slant }],
    layout: { top: 15, bottom: 10 },
    description: L2(
      `Plume pointue : hampes, corps et jambages dans le rapport 3 : 2 : 3, obliques \xE0 55\xB0 (r\xE9glables). Corps de ${fmtFr(x)} mm.`,
      `Pointed pen: ascenders, body and descenders in the ratio 3 : 2 : 3, slant guides at 55\xB0 (adjustable). ${fmt(x)} mm body.`
    ),
    history: L2("L\u2019anglaise des ma\xEEtres d\u2019\xE9criture anglais du XVIIIe si\xE8cle, grav\xE9e sur cuivre dans les manuels d\u2019alors, d\u2019o\xF9 son nom anglais.", "The roundhand of 18th-century English writing masters, engraved on copper plates in their copybooks, hence its name."),
    sources: [S2.slant, S2.tugboat],
    approximate: ["ratio 3 : 2 : 3 (a convention; 2 : 1 : 2 is also taught)", "slant 52\u201355\xB0", "x-height (practice sheets 3\u201315 mm)"]
  };
}
function spencerian(x) {
  const up = 2 * x, down = 2 * x;
  return {
    ...base,
    id: `cal-spencerian-${fmt(x)}`,
    family: "cal-spencerian",
    variant: L2(`espace de ${fmtFr(x)} mm`, `${fmt(x)} mm space`),
    names: { fr: `\xC9criture spenc\xE9rienne, espace de ${fmtFr(x)} mm`, en: `Spencerian script, ${fmt(x)} mm space` },
    level: adult,
    progression: { id: "cal-spencerian", step: x },
    period: up + x + down,
    lines: [line2(0, "ascender", "guide", W2.thin, [1, 1]), line2(x, "top", "minor", W2.thin), line2(up, "midline", "minor", W2.guide), line2(up + x, "baseline", "major", W2.main), line2(up + 2 * x, "bottom", "minor", W2.thin)],
    slant: [{ angle: 52, spacing: x, colour: "slant", weight: W2.slant }],
    zones: { baseline: up + x, xHeight: x, ascender: up + x, descender: down, unit: { mm: x, name: L2("espace", "space"), xHeight: 1, ascender: 3, descender: 2 } },
    layout: { top: 15, bottom: 10 },
    description: L2("L\u2019\xE9chelle des tiers : lettres courtes sur un espace, hampes droites sur deux et boucles sur trois au-dessus de la ligne, jambages sur deux en dessous, pente de 52\xB0.", "The scale of thirds: short letters one space high, stems two and loops three above the line, descenders two below, a 52\xB0 slant."),
    history: L2("\xC9criture commerciale am\xE9ricaine du XIXe si\xE8cle, enseign\xE9e dans les \xE9coles jusqu\u2019au d\xE9but du XXe.", "The 19th-century American business hand, taught in schools until the early 20th century."),
    sources: [S2.spencerKey, S2.spencer1873],
    approximate: ["space size in mm"]
  };
}
var broad = (id, family, names, nibs, slant, description, history, sources, approximate) => (nib) => ({
  ...base,
  id: `${id}-${fmt(nib)}`,
  family,
  variant: L2(`bec de ${fmtFr(nib)} mm`, `${fmt(nib)} mm nib`),
  names: { fr: `${names.fr}, bec de ${fmtFr(nib)} mm`, en: `${names.en}, ${fmt(nib)} mm nib` },
  level: adult,
  progression: { id: family, step: nib },
  ...broadPen(nib, nibs),
  ...slant ? { slant: [{ angle: slant, spacing: nibs.x * nib, colour: "slant", weight: W2.slant }] } : {},
  layout: { top: 15, bottom: 10 },
  description,
  history,
  sources,
  approximate
});
var italic = broad(
  "cal-italic",
  "cal-italic",
  L2("Italique", "Italic"),
  { x: 5, up: 5, down: 5, gap: 1 },
  82,
  L2("Plume large tenue \xE0 45\xB0 environ : corps de 5 largeurs de bec, hampes et jambages d\u2019autant, pente de 8\xB0 par rapport \xE0 la verticale (au plus 10\xB0).", "Broad pen held at about 45\xB0: a body of 5 nib widths, ascenders and descenders as much again, a slope of 8\xB0 from upright (10\xB0 at most)."),
  L2("La chanceli\xE8re de la Renaissance italienne, remise \xE0 l\u2019honneur au XXe si\xE8cle.", "The chancery hand of the Italian Renaissance, revived in the 20th century."),
  [S2.italic, S2.italicSlant],
  ["gap between rows", "nib width"]
);
var gothic = broad(
  "cal-gothic",
  "cal-gothic",
  L2("Gothique (textura)", "Gothic (textura)"),
  { x: 5, up: 2, down: 2, gap: 2 },
  void 0,
  L2("Plume large, droite : corps de 5 largeurs de bec, hampes et jambages courts de 2.", "Broad pen, upright: a body of 5 nib widths, short ascenders and descenders of 2."),
  L2("L\u2019\xE9criture des livres du Moyen \xC2ge tardif, serr\xE9e et anguleuse.", "The book hand of the late Middle Ages, dense and angular."),
  [S2.bookhands],
  ["every proportion (measured hands vary from 3 to 5 nib widths)"]
);
var foundational = broad(
  "cal-foundational",
  "cal-foundational",
  L2("\xC9criture fondamentale", "Foundational hand"),
  { x: 4, up: 3, down: 3, gap: 2 },
  void 0,
  L2("Plume large, droite : corps de 4 largeurs de bec, hampes et jambages de 3.", "Broad pen, upright: a body of 4 nib widths, ascenders and descenders of 3."),
  L2("\xC9criture d\u2019apprentissage de la plume large, tir\xE9e en 1906 d\u2019un manuscrit du Xe si\xE8cle ; lignes espac\xE9es d\u2019environ trois fois la hauteur du o.", "A teaching hand for the broad pen, drawn in 1906 from a 10th-century manuscript; lines about three times the height of o apart."),
  [S2.johnston],
  ["ascenders and descenders of 3 nib widths (secondary sources)"]
);
var copybook = (r) => ({ ...base, ...r });
var COPYBOOKS = [
  copybook({
    id: "hist-copybook-roundhand",
    family: "hist-copybook",
    names: { fr: "Cahier d\u2019exemples anglais (XVIIIe\u2013XIXe si\xE8cle)", en: "English roundhand copybook (18th\u201319th century)" },
    level: { fr: "\xC9cole, XVIIIe\u2013XIXe si\xE8cle", en: "School, 18th\u201319th century", ages: [7, 14] },
    progression: { id: "hist", step: 1 },
    ...pointedPen(4, [1.5, 1.5], 55),
    slant: [{ angle: 55, spacing: 8, colour: "slant", weight: W2.slant }],
    layout: { top: 15, bottom: 10, model: { rows: 1 } },
    description: L2("Une ligne mod\xE8le en t\xEAte de page (la \xAB copie \xBB grav\xE9e), puis des lignes d\u2019exercice r\xE9gl\xE9es pour l\u2019anglaise, avec obliques.", "A model line at the head of the page (the engraved \u201Ccopy\u201D), then practice lines ruled for roundhand, with slant guides."),
    history: L2("Les \xE9l\xE8ves recopiaient ligne apr\xE8s ligne la maxime grav\xE9e en t\xEAte de page.", "Pupils copied the engraved maxim at the head of the page, line after line."),
    sources: [S2.copybook, S2.slant],
    approximate: ["every dimension (copybooks varied)"]
  }),
  copybook({
    id: "hist-cahier-ecriture-fr",
    family: "hist-copybook",
    names: { fr: "Cahier d\u2019\xE9criture \xE0 ligne mod\xE8le (France, vers 1900)", en: "French writing book with a model line (around 1900)" },
    level: { fr: "\xC9cole primaire, IIIe R\xE9publique", en: "Primary school, around 1900", ages: [6, 12] },
    region: "FR",
    countries: ["FR"],
    progression: { id: "hist", step: 2 },
    period: 10,
    lines: [line2(0, "major", "major", W2.main), line2(2.5, "minor", "minor", W2.thin), line2(5, "minor", "minor", W2.thin), line2(7.5, "minor", "minor", W2.thin)],
    verticals: [{ spacing: 10, colour: "vertical", weight: W2.thin }],
    margin: { side: "start", distance: 30, colour: "margin", weight: 0.24 },
    zones: { baseline: 10, xHeight: 2.5, ascender: 7.5, descender: 5, unit: { mm: 2.5, name: L2("interligne", "interline"), xHeight: 1, ascender: 3, descender: 2 } },
    layout: { top: 20, bottom: 10, model: { rows: 1 } },
    description: L2("R\xE9glure Sey\xE8s agrandie ; la premi\xE8re ligne re\xE7oit le mod\xE8le \xE9crit par le ma\xEEtre, que l\u2019\xE9l\xE8ve reproduit sur les lignes suivantes.", "Enlarged Sey\xE8s ruling; the first line takes the teacher\u2019s model, which the pupil copies on the lines below."),
    history: L2("Pratique de la copie de mod\xE8le dans l\u2019\xE9cole primaire fran\xE7aise de la fin du XIXe si\xE8cle.", "Model copying in French primary schools at the end of the 19th century."),
    sources: [S2.seyesHistory, S2.copybook],
    approximate: ["the model line written by the teacher (classroom practice, no published layout)", "interline (2.5 mm here)", "margin", "layout"]
  }),
  copybook({
    id: "hist-copybook-spencerian",
    family: "hist-copybook",
    names: { fr: "Cahier d\u2019exemples spenc\xE9rien (\xC9tats-Unis, XIXe si\xE8cle)", en: "Spencerian copybook (United States, 19th century)" },
    level: { fr: "\xC9cole, XIXe si\xE8cle", en: "School, 19th century", ages: [8, 14] },
    region: "CAL",
    progression: { id: "hist", step: 3 },
    ...(({ period, lines, zones }) => ({ period, lines, zones }))(spencerian(3)),
    sources: [S2.spencer1873, S2.copybook],
    slant: [{ angle: 52, spacing: 6, colour: "slant", weight: W2.slant }],
    layout: { top: 15, bottom: 10, model: { rows: 1 } },
    description: L2("Ligne mod\xE8le imprim\xE9e, puis lignes d\u2019exercice spenc\xE9riennes avec obliques \xE0 52\xB0.", "A printed model line, then Spencerian practice lines with 52\xB0 slant guides."),
    history: L2("Les cahiers d\u2019exemples am\xE9ricains imprimaient une ligne mod\xE8le au-dessus des lignes \xE0 recopier.", "American copybooks printed a model line above the lines to copy."),
    approximate: ["space size in mm"]
  })
];
var prewriting = (band, step) => ({
  ...base,
  region: "FR",
  countries: ["FR", "BE", "CH"],
  id: `fr-graphisme-${band}`,
  family: "fr-graphisme",
  variant: L2(`bandes de ${band} mm`, `${band} mm bands`),
  names: { fr: `Bandes de graphisme, ${band} mm`, en: `Pre-writing bands, ${band} mm`, native: "lignes de graphisme", nativeLang: "fr" },
  level: { fr: "Maternelle", en: "Nursery and kindergarten", ages: [3, 6] },
  progression: { id: "fr-graphisme", step },
  period: band * 1.5,
  lines: [line2(0, "top", "guide", 0.3), line2(band, "baseline", "major", 0.3)],
  bands: [{ from: 0, to: band, colour: "band" }],
  zones: { baseline: band, xHeight: band, ascender: band, descender: band / 2 },
  layout: { top: 15, bottom: 10 },
  description: L2(`Bandes de ${band} mm entre deux lignes \xE9paisses, pour tracer des motifs avant l\u2019\xE9criture ; elles se resserrent \xE0 mesure que le geste s\u2019affine.`, `${band} mm bands between two thick lines, for drawing patterns before writing; they narrow as the gesture gets finer.`),
  sources: [S2.graphisme, S2.colmar],
  approximate: ["every dimension (the official guidance says only large spaces, then reduced ones)"]
});
var CALLIGRAPHY_RULINGS = [
  prewriting(30, 1),
  prewriting(20, 2),
  prewriting(10, 3),
  ...COPYBOOKS,
  copperplate(4),
  copperplate(5),
  copperplate(7),
  spencerian(3),
  spencerian(4),
  italic(2),
  italic(3),
  italic(3.8),
  gothic(2),
  gothic(3.8),
  foundational(3),
  foundational(3.8)
];

// src/rulings/palette.ts
var PALETTE_IDS = ["colour", "mono", "high-contrast", "non-glare"];
var colourLight = {
  background: "#ffffff",
  colours: {
    major: "#6a70c8",
    minor: "#ccd6ee",
    rule: "#8ea6d4",
    grid: "#b7c3d8",
    vertical: "#b4bde6",
    guide: "#7f95c9",
    midline: "#8e9ad0",
    slant: "#c9d0e4",
    margin: "#de6f7b",
    red: "#d9534f",
    blue: "#4f7cc9",
    band: "#e3f1d6",
    sky: "#dcecfb",
    grass: "#e0f0d2",
    earth: "#f0e1cf",
    alternate: "#fff3c4"
  }
};
var colourDark = {
  background: "#222528",
  colours: {
    major: "#9aa3f5",
    minor: "#363f56",
    rule: "#5d73a0",
    grid: "#46526a",
    vertical: "#3f4a6c",
    guide: "#6d82b8",
    midline: "#6874ad",
    slant: "#3a4258",
    margin: "#ff7f93",
    red: "#ff7b72",
    blue: "#79a2ef",
    band: "#26361f",
    sky: "#1d3046",
    grass: "#21361f",
    earth: "#3b2d20",
    alternate: "#3a3420"
  }
};
var monoLight = {
  background: "#ffffff",
  colours: {
    major: "#4a4a4a",
    minor: "#cccccc",
    rule: "#8a8a8a",
    grid: "#b4b4b4",
    vertical: "#c2c2c2",
    guide: "#7a7a7a",
    midline: "#9a9a9a",
    slant: "#d0d0d0",
    margin: "#6a6a6a",
    red: "#5a5a5a",
    blue: "#8a8a8a",
    band: "#ececec",
    sky: "#f3f3f3",
    grass: "#e8e8e8",
    earth: "#dcdcdc",
    alternate: "#f0f0f0"
  }
};
var monoDark = {
  background: "#222222",
  colours: {
    major: "#c4c4c4",
    minor: "#3e3e3e",
    rule: "#7a7a7a",
    grid: "#505050",
    vertical: "#474747",
    guide: "#8a8a8a",
    midline: "#6e6e6e",
    slant: "#424242",
    margin: "#a8a8a8",
    red: "#b0b0b0",
    blue: "#7a7a7a",
    band: "#303030",
    sky: "#2c2c2c",
    grass: "#333333",
    earth: "#3b3b3b",
    alternate: "#363636"
  }
};
var contrastLight = {
  background: "#ffffff",
  colours: {
    major: "#1d2486",
    minor: "#8592c4",
    rule: "#1f4f9e",
    grid: "#566479",
    vertical: "#7b86b8",
    guide: "#24408a",
    midline: "#2f3f99",
    slant: "#8f97b5",
    margin: "#b0001a",
    red: "#b0001a",
    blue: "#123f9c",
    band: "#c9e8b0",
    sky: "#bfdcf7",
    grass: "#c4e6aa",
    earth: "#e3c6a3",
    alternate: "#ffe680"
  }
};
var contrastDark = {
  background: "#000000",
  colours: {
    major: "#e0e4ff",
    minor: "#5a6488",
    rule: "#a9c2ff",
    grid: "#8a96ad",
    vertical: "#6a76a6",
    guide: "#b9c8ff",
    midline: "#a3adf0",
    slant: "#5e6680",
    margin: "#ff6b81",
    red: "#ff6b6b",
    blue: "#9cbcff",
    band: "#1f3318",
    sky: "#172b44",
    grass: "#1e3419",
    earth: "#36281a",
    alternate: "#363012"
  }
};
var glareLight = {
  background: "#fbf5e6",
  colours: {
    major: "#6c6aa8",
    minor: "#d6d3e2",
    rule: "#9aa6c2",
    grid: "#c4c3cc",
    vertical: "#c3c2da",
    guide: "#8c93b8",
    midline: "#9a9bc2",
    slant: "#d5d2dd",
    margin: "#c98282",
    red: "#c46a5e",
    blue: "#6f84b5",
    band: "#e6ecd0",
    sky: "#e1e7ee",
    grass: "#e3ebd2",
    earth: "#ecdcc6",
    alternate: "#f6e7b8"
  }
};
var glareDark = {
  background: "#25231f",
  colours: {
    major: "#b3afe0",
    minor: "#3f3c46",
    rule: "#6a7290",
    grid: "#4b4a50",
    vertical: "#45435a",
    guide: "#7c81a6",
    midline: "#6f7096",
    slant: "#3e3c44",
    margin: "#d99595",
    red: "#d98a80",
    blue: "#8b9cc8",
    band: "#2e3424",
    sky: "#28303a",
    grass: "#2b3323",
    earth: "#3a3024",
    alternate: "#3b3523"
  }
};
var PALETTES = {
  colour: { light: colourLight, dark: colourDark },
  mono: { light: monoLight, dark: monoDark },
  "high-contrast": { light: contrastLight, dark: contrastDark },
  "non-glare": { light: glareLight, dark: glareDark }
};
function palette(id = "colour", theme = "light") {
  return (PALETTES[id] ?? PALETTES.colour)[theme === "dark" ? "dark" : "light"];
}
function luminance(hex) {
  const v = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!v) return NaN;
  const c = [0, 2, 4].map((i) => parseInt(v[1].slice(i, i + 2), 16) / 255).map((x) => x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
function contrast(a, b) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

// src/rulings/geometry.ts
var EPS = 1e-6;
var MAX_SEGMENTS = 5e4;
var Z = { minor: 1, grid: 1, vertical: 2, slant: 2, rule: 3, top: 3, bottom: 3, ascender: 3, descender: 3, midline: 3, header: 3, major: 4, baseline: 4, margin: 5 };
function resolveMargin(r, option) {
  if (option === false || !r.margin) return void 0;
  const o = typeof option === "object" ? option : {};
  const logical = o.side ?? r.margin.side;
  const side = logical === "left" || logical === "right" ? logical : logical === "start" === (r.direction === "ltr") ? "left" : "right";
  const distance = Number.isFinite(o.distance) && o.distance >= 0 ? o.distance : r.margin.distance;
  return r.margin.opposite ? { side, distance, opposite: r.margin.opposite } : { side, distance };
}
function rulingGeometry(r, frame, options = {}) {
  const pal = palette(options.palette, options.theme);
  const colour = (role) => pal.colours[role];
  const x0 = frame.x, x1 = frame.x + frame.width, y0 = frame.y, y1 = frame.y + frame.height;
  const strokes = /* @__PURE__ */ new Map();
  const fills = /* @__PURE__ */ new Map();
  let count = 0;
  const add = (role, colourRole, weight, dash, seg) => {
    if (count++ > MAX_SEGMENTS) return;
    const key = `${Z[role] ?? 3}|${role}|${colourRole}|${weight}|${dash?.join(",") ?? ""}`;
    let g = strokes.get(key);
    if (!g) strokes.set(key, g = { role, colourRole, colour: colour(colourRole), weight, ...dash?.length ? { dash: [...dash] } : {}, segments: [] });
    g.segments.push(seg);
  };
  const fill = (role, colourRole, rect) => {
    const key = `${role}|${colourRole}`;
    let g = fills.get(key);
    if (!g) fills.set(key, g = { role, colourRole, colour: colour(colourRole), rects: [] });
    g.rects.push(rect);
  };
  const margin2 = resolveMargin(r, options.margin);
  const edges = options.edges ?? { left: x0, right: x1 };
  const marginX = margin2 ? margin2.side === "left" ? edges.left + margin2.distance : edges.right - margin2.distance : void 0;
  const ox = options.origin?.x ?? marginX ?? x0;
  const oy = options.origin?.y ?? y0;
  const P = r.period;
  const kFirst = Math.floor((y0 - oy) / P) - 1, kLast = Math.ceil((y1 - oy) / P) + 1;
  const zones = r.zones;
  const inY = (y) => y >= y0 - EPS && y <= y1 + EPS;
  const clipRect = (x, y, w, h) => {
    const a = Math.max(x, x0), b = Math.max(y, y0), c = Math.min(x + w, x1), d = Math.min(y + h, y1);
    if (c - a > EPS && d - b > EPS) return [a, b, c - a, d - b];
  };
  for (let k = kFirst; k <= kLast; k++) {
    const top = oy + k * P;
    if (options.dys?.alternate && (k % 2 + 2) % 2 === 1) {
      const rect = clipRect(x0, top, x1 - x0, P);
      if (rect) fill("alternate", "alternate", rect);
    }
    if (options.bands !== false) {
      for (const b of r.bands ?? []) {
        const rect = clipRect(x0, top + b.from, x1 - x0, b.to - b.from);
        if (rect) fill("band", b.colour, rect);
      }
    }
  }
  const thick = options.dys?.thickBaseline && zones;
  for (let k = kFirst; k <= kLast; k++) {
    for (const l of r.lines) {
      if (l.y >= P - EPS) continue;
      const y = oy + k * P + l.y;
      if (!inY(y)) continue;
      const isBaseline = thick && Math.abs(((l.y - zones.baseline) % P + P) % P) < EPS;
      const weight = isBaseline ? Math.max(l.weight * 2.5, 0.45) : l.weight;
      add(isBaseline ? "baseline" : l.role, isBaseline ? "major" : l.colour, weight, isBaseline ? void 0 : l.dash, [x0, y, x1, y]);
    }
  }
  for (const v of r.verticals ?? []) {
    const start = ox + (v.offset ?? 0);
    const first = Math.ceil((x0 - start) / v.spacing - EPS), last = Math.floor((x1 - start) / v.spacing + EPS);
    for (let i = first; i <= last; i++) {
      const x = start + i * v.spacing;
      if (marginX !== void 0 && Math.abs(x - marginX) < EPS) continue;
      add(v.role ?? "vertical", v.colour, v.weight, v.dash, [x, y0, x, y1]);
    }
  }
  if (options.slant !== false) {
    for (const s of r.slant ?? []) {
      const angle = typeof options.slant === "number" && options.slant >= 30 && options.slant <= 150 ? options.slant : s.angle;
      const dx = 1 / Math.tan(angle * Math.PI / 180);
      const bands = [];
      if (s.from === void 0 && s.to === void 0) bands.push([y0, y1]);
      else for (let k = kFirst; k <= kLast; k++) bands.push([oy + k * P + (s.from ?? 0), oy + k * P + (s.to ?? P)]);
      for (const [ta, tb] of bands) {
        const a = Math.max(ta, y0), b = Math.min(tb, y1);
        if (b - a <= EPS) continue;
        const h = tb - ta;
        const iFirst = Math.floor((x0 - ox - Math.max(0, dx) * h) / s.spacing) - 1;
        const iLast = Math.ceil((x1 - ox - Math.min(0, dx) * h) / s.spacing) + 1;
        for (let i = iFirst; i <= iLast; i++) {
          const xb = ox + i * s.spacing;
          const seg = clipSegment([xb + dx * (tb - b), b, xb + dx * (tb - a), a], x0, a, x1, b);
          if (seg) add("slant", s.colour, s.weight, s.dash, seg);
        }
      }
    }
  }
  if (r.margin && margin2) {
    const xs = [marginX];
    if (margin2.opposite) xs.push(margin2.side === "left" ? edges.right - margin2.opposite : edges.left + margin2.opposite);
    for (const x of xs) if (x >= x0 - EPS && x <= x1 + EPS) add("margin", r.margin.colour, r.margin.weight, r.margin.dash, [x, y0, x, y1]);
  }
  const order = (g) => Z[g.role] ?? 3;
  return {
    background: pal.background,
    fills: [...fills.values()].sort((a, b) => (a.role === "alternate" ? -1 : 0) - (b.role === "alternate" ? -1 : 0)),
    strokes: [...strokes.values()].sort((a, b) => order(a) - order(b))
  };
}
function clipSegment([ax, ay, bx, by], xmin, ymin, xmax, ymax) {
  let t0 = 0, t1 = 1;
  const dx = bx - ax, dy = by - ay;
  for (const [p, q] of [[-dx, ax - xmin], [dx, xmax - ax], [-dy, ay - ymin], [dy, ymax - ay]]) {
    if (Math.abs(p) < EPS) {
      if (q < -EPS) return void 0;
      continue;
    }
    const t = q / p;
    if (p < 0) {
      if (t > t1) return void 0;
      if (t > t0) t0 = t;
    } else {
      if (t < t0) return void 0;
      if (t < t1) t1 = t;
    }
  }
  if (t1 - t0 < EPS) return void 0;
  return [ax + t0 * dx, ay + t0 * dy, ax + t1 * dx, ay + t1 * dy];
}
function rulingRows(r, frame, origin = {}) {
  const z = r.zones;
  if (!z) return [];
  const oy = origin.y ?? frame.y, P = r.period;
  const rows = [];
  for (let k = Math.floor((frame.y - oy) / P) - 1; k <= Math.ceil((frame.y + frame.height - oy) / P); k++) {
    const b = oy + k * P + z.baseline;
    if (b - z.ascender < frame.y - EPS || b + z.descender > frame.y + frame.height + EPS) continue;
    rows.push({ baseline: b, xHeight: b - z.xHeight, ascender: b - z.ascender, descender: b + z.descender, ...z.capHeight ? { capHeight: b - z.capHeight } : {} });
  }
  return rows;
}

// src/rulings/render.ts
var PX_PER_MM = 96 / 25.4;
var n = (v) => String(Math.round(v * 1e3) / 1e3);
function frameOf(r, box, options) {
  const s = Number.isFinite(options.pxPerMm) && options.pxPerMm > 0 ? options.pxPerMm : PX_PER_MM;
  const frame = { x: box.x / s, y: box.y / s, width: box.width / s, height: box.height / s };
  const origin = options.origin && { x: options.origin.x === void 0 ? void 0 : options.origin.x / s, y: options.origin.y === void 0 ? void 0 : options.origin.y / s };
  const geometry = rulingGeometry(r, frame, { ...options, origin });
  return { s, geometry };
}
function rulingSvg(r, box, options = {}) {
  if (![box.x, box.y, box.width, box.height].every(Number.isFinite) || box.width <= 0 || box.height <= 0) return "";
  const { s, geometry } = frameOf(r, box, options);
  const parts = [];
  if (options.background) parts.push(`<rect class="ic-ruling-sheet" x="${n(box.x)}" y="${n(box.y)}" width="${n(box.width)}" height="${n(box.height)}" fill="${geometry.background}"/>`);
  for (const f2 of geometry.fills) {
    const d = f2.rects.map(([x, y, w, h]) => `M${n(x * s)} ${n(y * s)}h${n(w * s)}v${n(h * s)}h${n(-w * s)}z`).join("");
    parts.push(`<path class="ic-ruling-${f2.role}" d="${d}" fill="${f2.colour}"/>`);
  }
  for (const g of geometry.strokes) {
    const d = g.segments.map(([a, b, c, e]) => `M${n(a * s)} ${n(b * s)}L${n(c * s)} ${n(e * s)}`).join("");
    const dash = g.dash ? ` stroke-dasharray="${g.dash.map((v) => n(v * s)).join(" ")}"` : "";
    parts.push(`<path class="ic-ruling-${g.role}" d="${d}" fill="none" stroke="${g.colour}" stroke-width="${n(g.weight * s)}"${dash}/>`);
  }
  return `<g class="ic-ruling" data-ruling="${r.id}" pointer-events="none">${parts.join("")}</g>`;
}
function drawRuling(ctx, r, box, options = {}) {
  if (![box.x, box.y, box.width, box.height].every(Number.isFinite) || box.width <= 0 || box.height <= 0) return;
  const { s, geometry } = frameOf(r, box, options);
  ctx.save();
  if (options.background) {
    ctx.fillStyle = geometry.background;
    ctx.beginPath();
    ctx.rect(box.x, box.y, box.width, box.height);
    ctx.fill();
  }
  for (const f2 of geometry.fills) {
    ctx.fillStyle = f2.colour;
    ctx.beginPath();
    for (const [x, y, w, h] of f2.rects) ctx.rect(x * s, y * s, w * s, h * s);
    ctx.fill();
  }
  ctx.lineCap = "butt";
  for (const g of geometry.strokes) {
    ctx.strokeStyle = g.colour;
    ctx.lineWidth = g.weight * s;
    ctx.setLineDash(g.dash ? g.dash.map((v) => v * s) : []);
    ctx.beginPath();
    for (const [a, b, c, e] of g.segments) {
      ctx.moveTo(a * s, b * s);
      ctx.lineTo(c * s, e * s);
    }
    ctx.stroke();
  }
  ctx.restore();
}

// src/rulings/pdf.ts
var PAGE_SIZES = {
  A4: [210, 297],
  A5: [148, 210],
  Letter: [215.9, 279.4],
  Legal: [215.9, 355.6]
};
var PT_PER_MM = 72 / 25.4;
var SCALE_BAR_MM = 100;
var BOTTOM_EXTRAS_MM = 12;
function pdfPagePlan(r, options = {}, index = 0) {
  const [pw, ph] = PAGE_SIZES[options.page ?? "A4"] ?? PAGE_SIZES.A4;
  const [width, height] = options.orientation === "landscape" ? [ph, pw] : [pw, ph];
  const model = r.layout.model;
  const sections = options.sections?.length ? options.sections : model && model.rows > 0 ? [{ ruling: r, height: model.rows * r.period }, { ruling: r }] : [{ ruling: r }];
  const top = sections[0].ruling.layout.top;
  const last = sections[sections.length - 1].ruling;
  const bottom = Math.max(last.layout.bottom, options.footer || options.scaleBar ? BOTTOM_EXTRAS_MM : 0);
  let y = top;
  const out = [];
  sections.forEach((s, i) => {
    const rest = height - bottom - y;
    const h = i === sections.length - 1 || !(s.height > 0) ? rest : Math.min(s.height, rest);
    if (h <= 0) return;
    let side = resolveMargin(s.ruling, options.margin)?.side;
    if (side && options.mirror && index % 2 === 1) side = side === "left" ? "right" : "left";
    out.push({ ruling: s.ruling, frame: { x: 0, y, width, height: h }, ...side ? { marginSide: side } : {} });
    y += h;
  });
  const separators = !options.sections?.length && model && out.length > 1 ? [out[1].frame.y] : [];
  return { width, height, sections: out, separators };
}
var f = (v) => {
  const s = (Math.round(v * 1e3) / 1e3).toFixed(3).replace(/\.?0+$/, "");
  return s === "-0" ? "0" : s;
};
var rgb = (hex) => [1, 3, 5].map((i) => f(parseInt(hex.slice(i, i + 2), 16) / 255)).join(" ");
var FRACTIONS = { "\u215B": "1/8", "\u215C": "3/8", "\u215D": "5/8", "\u215E": "7/8", "\u2153": "1/3", "\u2154": "2/3" };
function pdfText(text) {
  let out = "(";
  for (const ch of text.replace(/[⅛⅜⅝⅞⅓⅔]/g, (f2) => FRACTIONS[f2])) {
    const c = ch.codePointAt(0);
    if (ch === "(" || ch === ")" || ch === "\\") out += "\\" + ch;
    else if (c >= 32 && c <= 126) out += ch;
    else if (c >= 160 && c <= 255) out += "\\" + c.toString(8).padStart(3, "0");
    else if (c === 8217) out += "'";
    else if (c === 8211 || c === 8212) out += "-";
    else out += "?";
  }
  return out + ")";
}
function pageContent(plan, options) {
  const H = plan.height, k = PT_PER_MM;
  const X = (x) => f(x * k), Y = (y) => f((H - y) * k);
  const ops = ["0 J 0 j"];
  const draw = (g) => {
    for (const fl of g.fills) {
      ops.push(`${rgb(fl.colour)} rg`);
      for (const [x, y, w, h] of fl.rects) ops.push(`${X(x)} ${Y(y + h)} ${f(w * k)} ${f(h * k)} re`);
      ops.push("f");
    }
    for (const s of g.strokes) {
      ops.push(`${f(s.weight * k)} w [${(s.dash ?? []).map((d) => f(d * k)).join(" ")}] 0 d ${rgb(s.colour)} RG`);
      for (const [a, b, c, d] of s.segments) ops.push(`${X(a)} ${Y(b)} m ${X(c)} ${Y(d)} l`);
      ops.push("S");
    }
  };
  for (const s of plan.sections) {
    const margin2 = options.margin === false ? false : s.marginSide ? { ...typeof options.margin === "object" ? options.margin : {}, side: s.marginSide } : options.margin;
    draw(rulingGeometry(s.ruling, s.frame, { ...options, theme: "light", margin: margin2, origin: { y: s.frame.y }, edges: { left: 0, right: plan.width } }));
  }
  for (const y of plan.separators) {
    ops.push(`0.5 w [] 0 d ${rgb(palette(options.palette).colours.major)} RG ${X(0)} ${Y(y)} m ${X(plan.width)} ${Y(y)} l S`);
  }
  if (options.trace) {
    const tr = options.trace;
    const inset = tr.inset ?? 4;
    let left = 0;
    ops.push(`${rgb(tr.colour ?? "#b8b8b8")} rg`);
    for (const s of plan.sections) {
      const m = resolveMargin(s.ruling, options.margin);
      const side = s.marginSide ?? m?.side;
      left = m && side === "left" ? m.distance : 0;
      const rows = rulingRows(s.ruling, s.frame, { y: s.frame.y }).slice(0, tr.rows ?? Infinity);
      for (const row of rows) {
        const x = left + inset, top = row.baseline - tr.baseline;
        ops.push(`q ${f(tr.widthMm * k)} 0 0 ${f(tr.heightMm * k)} ${X(x)} ${Y(top + tr.heightMm)} cm /Trace Do Q`);
      }
    }
  }
  const grey = rgb("#808080");
  if (options.scaleBar) {
    const x0 = 10, y = H - 6;
    ops.push(`0.25 w [] 0 d ${grey} RG ${X(x0)} ${Y(y)} m ${X(x0 + SCALE_BAR_MM)} ${Y(y)} l`);
    for (let i = 0; i <= 10; i++) ops.push(`${X(x0 + i * 10)} ${Y(y)} m ${X(x0 + i * 10)} ${Y(y - (i % 5 === 0 ? 2.5 : 1.5))} l`);
    ops.push("S", `BT /F1 6 Tf ${grey} rg ${X(x0 + SCALE_BAR_MM + 2)} ${Y(y + 0.8)} Td (10 cm) Tj ET`);
  }
  if (options.footer) {
    const x = options.scaleBar ? 10 + SCALE_BAR_MM + 16 : 10;
    ops.push(`BT /F1 6.5 Tf ${grey} rg ${X(x)} ${Y(H - 5.2)} Td ${pdfText(options.footer)} Tj ET`);
  }
  return ops.join("\n");
}
function validTrace(t) {
  return Number.isInteger(t.width) && Number.isInteger(t.height) && t.width > 0 && t.height > 0 && t.width <= 2e4 && t.height <= 2e4 && t.bits instanceof Uint8Array && t.bits.length === Math.ceil(t.width / 8) * t.height && [t.widthMm, t.heightMm, t.baseline].every(Number.isFinite) && t.widthMm > 0 && t.heightMm > 0 && (t.colour === void 0 || /^#[0-9a-f]{6}$/i.test(t.colour));
}
function binary(bytes) {
  let out = "";
  for (let i = 0; i < bytes.length; i += 8192) out += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return out;
}
function rulingPdf(r, options = {}) {
  const count = Math.max(1, Math.min(200, Math.floor(options.pages ?? 1) || 1));
  const objects = [];
  const add = (body) => objects.push(body);
  const catalog = add(""), pages = add(""), font = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  const info = add(`<< /Title ${pdfText(options.title ?? r.names.en)} /Producer (InkCommons rulings) >>`);
  const tr = options.trace && validTrace(options.trace) ? options.trace : void 0;
  const image = tr ? add(`<< /Type /XObject /Subtype /Image /Width ${tr.width} /Height ${tr.height} /ImageMask true /BitsPerComponent 1 /Decode [1 0] /Length ${tr.bits.length} >>
stream
${binary(tr.bits)}
endstream`) : 0;
  const resources = `<< /Font << /F1 ${font} 0 R >>${image ? ` /XObject << /Trace ${image} 0 R >>` : ""} >>`;
  const contentOptions = tr ? options : { ...options, trace: void 0 };
  const kids = [];
  for (let i = 0; i < count; i++) {
    const plan = pdfPagePlan(r, options, i);
    const content = pageContent(plan, contentOptions);
    const stream = add(`<< /Length ${content.length} >>
stream
${content}
endstream`);
    kids.push(add(`<< /Type /Page /Parent ${pages} 0 R /MediaBox [0 0 ${f(plan.width * PT_PER_MM)} ${f(plan.height * PT_PER_MM)}] /Resources ${resources} /Contents ${stream} 0 R >>`));
  }
  objects[catalog - 1] = `<< /Type /Catalog /Pages ${pages} 0 R /ViewerPreferences << /PrintScaling /None >> >>`;
  objects[pages - 1] = `<< /Type /Pages /Kids [${kids.map((id) => `${id} 0 R`).join(" ")}] /Count ${kids.length} >>`;
  let out = "%PDF-1.6\n%\xE2\xE3\xCF\xD3\n";
  const offsets = [];
  objects.forEach((body, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj
${body}
endobj
`;
  });
  const xref = out.length;
  out += `xref
0 ${objects.length + 1}
0000000000 65535 f 
${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n 
`).join("")}`;
  out += `trailer
<< /Size ${objects.length + 1} /Root ${catalog} 0 R /Info ${info} 0 R >>
startxref
${xref}
%%EOF
`;
  const bytes = new Uint8Array(out.length);
  for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i);
  return bytes;
}

// src/rulings/index.ts
var RULINGS = [...LATIN_RULINGS, ...CALLIGRAPHY_RULINGS];
var byId = new Map(RULINGS.map((r) => [r.id, r]));
function getRuling(id) {
  return byId.get(id);
}
function rulingFamily(family) {
  return RULINGS.filter((r) => r.family === family).sort((a, b) => (a.progression?.step ?? 0) - (b.progression?.step ?? 0));
}
var REGIONS = [
  { id: "US", names: { fr: "\xC9tats-Unis et Canada", en: "United States and Canada" }, scripts: ["latin"], map: [18, 34] },
  { id: "GB", names: { fr: "Royaume-Uni et Irlande", en: "United Kingdom and Ireland" }, scripts: ["latin"], map: [44, 22] },
  { id: "FR", names: { fr: "France et francophonie", en: "France and French-speaking countries" }, scripts: ["latin"], map: [46, 30] },
  { id: "ES", names: { fr: "Espagne", en: "Spain" }, scripts: ["latin"], map: [43, 36] },
  { id: "DE", names: { fr: "Allemagne et Autriche", en: "Germany and Austria" }, scripts: ["latin"], map: [52, 26] },
  { id: "IT", names: { fr: "Italie", en: "Italy" }, scripts: ["latin"], map: [53, 34] },
  { id: "RU", names: { fr: "Russie et pays post-sovi\xE9tiques", en: "Russia and post-Soviet countries" }, scripts: ["cyrillic"], map: [66, 22] },
  { id: "AR", names: { fr: "Monde arabe", en: "Arab world" }, scripts: ["arabic"], map: [58, 44] },
  { id: "IN", names: { fr: "Inde et Asie du Sud", en: "India and South Asia" }, scripts: ["latin", "devanagari"], map: [70, 46] },
  { id: "CN", names: { fr: "Chine", en: "China" }, scripts: ["cjk"], map: [79, 36] },
  { id: "KR", names: { fr: "Cor\xE9e", en: "Korea" }, scripts: ["cjk"], map: [85, 33] },
  { id: "JP", names: { fr: "Japon", en: "Japan" }, scripts: ["cjk"], map: [89, 35] },
  { id: "INT", names: { fr: "P\xE9dagogie internationale", en: "International pedagogy" }, scripts: ["latin"], map: [50, 58] },
  { id: "CAL", names: { fr: "Calligraphie et cahiers anciens", en: "Calligraphy and historical copybooks" }, scripts: ["latin"], map: [30, 58] }
];
var SCRIPT_NAMES = {
  latin: { fr: "Latin", en: "Latin" },
  cyrillic: { fr: "Cyrillique", en: "Cyrillic" },
  devanagari: { fr: "Devanagari", en: "Devanagari" },
  arabic: { fr: "Arabe", en: "Arabic" },
  cjk: { fr: "Chinois, japonais, cor\xE9en", en: "Chinese, Japanese, Korean" },
  any: { fr: "Toutes \xE9critures (quadrillages)", en: "Any script (grids)" }
};
function rulingGroups(rulings = RULINGS) {
  return REGIONS.map((region) => ({
    region,
    rulings: rulings.filter((r) => r.region === region.id).sort((a, b) => Number(!a.progression) - Number(!b.progression) || (a.progression?.id ?? "").localeCompare(b.progression?.id ?? "") || (a.progression?.step ?? 0) - (b.progression?.step ?? 0) || (a.level.ages?.[0] ?? 0) - (b.level.ages?.[0] ?? 0))
  })).filter((g) => g.rulings.length > 0);
}
function rulingGuides(r, pxPerMm) {
  const k = (v) => Math.round(v * pxPerMm * 1e3) / 1e3;
  const z = r.zones;
  return { ruling: r.id, pxPerMm: Math.round(pxPerMm * 1e4) / 1e4, pitch: k(r.period), ...z ? { xHeight: k(z.xHeight), ascender: k(z.ascender), descender: k(z.descender) } : {} };
}
function pxPerMmForXHeight(r, xHeight) {
  return r.zones ? xHeight / r.zones.xHeight : xHeight / r.period;
}
export {
  PAGE_SIZES,
  PALETTES,
  PALETTE_IDS,
  PT_PER_MM,
  PX_PER_MM,
  REGIONS,
  RULINGS,
  SCRIPT_NAMES,
  contrast,
  copperplate,
  drawRuling,
  foundational,
  getRuling,
  gothic,
  italic,
  luminance,
  palette,
  pdfPagePlan,
  pxPerMmForXHeight,
  resolveMargin,
  rulingFamily,
  rulingGeometry,
  rulingGroups,
  rulingGuides,
  rulingPdf,
  rulingRows,
  rulingSvg,
  spencerian
};
