// The optional writer profile (ADR 0042 in InkCommons Recognition,
// docs/data/writer-profile.md): the language in which the writer learned to
// write, the country where they learned to write (primary school) and the
// hand they write with. Asked once at setup on the Capture and Evaluate
// pages, next to "How are you writing?", summarised before the export.
// Every question is optional and starts at "prefer not to say". The answers
// are kept in this browser (localStorage) for the next visit, can be
// cleared, and leave the device only in the ZIP the writer downloads, as the
// manifest's `writer` object. Never nationality, native language, origin or
// residence. The three questions are independent: each has its own list,
// control and summary part, so one can be dropped without touching the others.

/** Version of the manifest's `writer` object. */
export const VERSION = 1;

/**
 * ISO 639 codes, then "other". Same list as LANGUAGES in
 * crates/eval/src/writer_profile.rs (InkCommons Recognition).
 */
export const LANGUAGES = [
  "am", "ar", "az", "be", "bg", "bn", "br", "bs", "ca", "co", "cs", "da", "de", "el", "en", "es",
  "et", "eu", "fa", "fi", "fil", "fr", "ga", "ha", "he", "hi", "hr", "hu", "hy", "id", "is",
  "it", "ja", "ka", "ko", "lt", "lv", "mk", "ms", "mt", "nl", "no", "oc", "pa", "pl", "pt", "ro",
  "ru", "sk", "sl", "sq", "sr", "sv", "sw", "ta", "th", "tr", "uk", "ur", "vi", "yo", "zh",
  "other",
];

/** The 249 officially assigned ISO 3166-1 alpha-2 codes (iso-codes 4.15.0). */
export const COUNTRIES = (
  "AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS " +
  "BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE " +
  "EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM " +
  "HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC " +
  "LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA " +
  "NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW " +
  "SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO " +
  "TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW"
).split(" ");

/** The writing hand. */
export const HANDS = ["left", "right", "both"];

/** Each question: manifest member and its closed list. */
export const QUESTIONS = { language: LANGUAGES, learnedIn: COUNTRIES, handedness: HANDS };

/**
 * The manifest's `writer` object from answers: version 1, then the answered
 * members only. Throws "invalid capture writer …" on anything else, as the
 * other manifest checks do. Readers call it on a stored object too.
 */
export function writerFor(value) {
  const fail = what => { throw new Error("invalid capture writer" + (what ? " " + what : "")); };
  if (value === null || typeof value !== "object" || Array.isArray(value)) fail();
  if (value.version !== VERSION) fail("version");
  for (const key of Object.keys(value)) if (key !== "version" && !(key in QUESTIONS)) fail("field");
  const writer = { version: VERSION };
  for (const [key, list] of Object.entries(QUESTIONS)) {
    if (!(key in value)) continue;
    if (!list.includes(value[key])) fail(key);
    writer[key] = value[key];
  }
  return writer;
}

const KEY = "inkcommons-writer-profile";

function load() {
  try {
    return writerFor(JSON.parse(localStorage.getItem(KEY) ?? "{}"));
  } catch {
    return { version: VERSION };
  }
}

function store(writer) {
  try {
    if (Object.keys(writer).length > 1) localStorage.setItem(KEY, JSON.stringify(writer));
    else localStorage.removeItem(KEY);
  } catch { /* Private mode: kept for this page. */ }
}

/** The display name of a language or country code in the page language. */
export function nameOf(type, code, lang) {
  try {
    return new Intl.DisplayNames([lang], { type, fallback: "code" }).of(code) ?? code;
  } catch {
    return code;
  }
}

const markup = `
  <legend data-i18n="writer.legend">About your handwriting (optional)</legend>
  <p id="writer-note" data-i18n="writer.note">These answers help us check that the tests cover varied handwriting. They are saved in the file you download.</p>
  <label class="writer-field"><span data-i18n="writer.language">Language in which you learned to write</span>
    <select id="writer-language" autocomplete="off"></select></label>
  <label class="writer-field"><span data-i18n="writer.learnedIn">Country where you learned to write</span>
    <select id="writer-learnedIn" autocomplete="off" aria-describedby="writer-learnedIn-hint"></select></label>
  <p id="writer-learnedIn-hint" class="writer-hint" data-i18n="writer.learnedIn.hint">Where you went to primary school.</p>
  <label class="writer-field"><span data-i18n="writer.handedness">Hand you write with</span>
    <select id="writer-handedness" autocomplete="off"></select></label>
  <button type="button" class="link" id="writer-clear" data-i18n="writer.clear">Clear my answers</button>`;

const summaryMarkup = `
  <p class="writer-line"><span class="writer-written"></span> · <button type="button" class="link writer-change" aria-expanded="false" data-i18n="consent.input.change">Change</button></p>
  <div class="writer-slot"></div>`;

// Fill an empty <fieldset> with the three questions and call changed()
// after every answer.
export function createWriterProfile(fieldset, changed = () => {}) {
  const { t, set, translate } = window.InkCommonsI18n;
  const lang = () => window.InkCommonsI18n.lang ?? document.documentElement.lang ?? "en";
  fieldset.innerHTML = markup;
  fieldset.setAttribute("aria-describedby", "writer-note");
  translate(fieldset);
  const home = { parent: fieldset.parentNode, next: fieldset.nextSibling };
  const selects = Object.fromEntries(Object.keys(QUESTIONS).map(k => [k, fieldset.querySelector("#writer-" + k)]));
  const summaries = [];
  let answers = load();

  const label = (key, code) => key === "handedness" ? t("writer.hand." + code)
    : code === "other" ? t("writer.language.other")
    : nameOf(key === "language" ? "language" : "region", code, lang());

  // Options in the page language, sorted by name; "other" last.
  function options() {
    const collator = new Intl.Collator(lang());
    for (const [key, list] of Object.entries(QUESTIONS)) {
      const select = selects[key];
      const named = list.map(code => [code, label(key, code)]);
      if (key !== "handedness") {
        named.sort((a, b) => Number(a[0] === "other") - Number(b[0] === "other") || collator.compare(a[1], b[1]));
      }
      const skip = new Option(t("writer.skip"), "");
      select.replaceChildren(skip, ...named.map(([code, name]) => new Option(name, code)));
      select.value = answers[key] ?? "";
    }
  }

  // "French, learned in France, right hand", or "not stated".
  function written() {
    const parts = [];
    if (answers.language) parts.push(answers.language === "other" ? t("writer.language.other") : label("language", answers.language));
    if (answers.learnedIn) parts.push(t("writer.summary.learnedIn", { country: label("learnedIn", answers.learnedIn) }));
    if (answers.handedness) parts.push(t("writer.summary.hand." + answers.handedness));
    return t("writer.summary", { answers: parts.length ? parts.join(", ") : t("writer.summary.none") });
  }

  function render() {
    for (const element of summaries) set(element.querySelector(".writer-written"), written);
  }

  function update() {
    store(answers);
    render();
    changed();
  }

  for (const [key, select] of Object.entries(selects)) {
    select.addEventListener("change", () => {
      const next = { ...answers };
      if (select.value) next[key] = select.value;
      else delete next[key];
      answers = writerFor(next);
      update();
    });
  }
  fieldset.querySelector("#writer-clear").addEventListener("click", () => {
    answers = { version: VERSION };
    options();
    update();
  });
  window.addEventListener("inkcommons-language", () => { options(); render(); });

  function goHome() {
    home.parent.insertBefore(fieldset, home.next);
    for (const element of summaries) element.querySelector(".writer-change").setAttribute("aria-expanded", "false");
  }

  options();
  return {
    // The manifest's `writer` object: always written, `{ version: 1 }` when
    // every question is left at "prefer not to say".
    value() {
      return writerFor(answers);
    },
    // Fill an element with "Your handwriting: … · Change". Change shows this
    // same control below the line.
    summary(element) {
      element.innerHTML = summaryMarkup;
      translate(element);
      summaries.push(element);
      const button = element.querySelector(".writer-change");
      button.addEventListener("click", () => {
        if (button.getAttribute("aria-expanded") === "true") return goHome();
        element.querySelector(".writer-slot").append(fieldset);
        button.setAttribute("aria-expanded", "true");
        selects.language.focus();
      });
      render();
    },
    home() {
      goHome();
    },
  };
}
