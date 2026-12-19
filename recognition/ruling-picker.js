// A grouped Paper picker fed by the InkCommons Core rulings catalogue
// (vendor/inkcommons-core-rulings.js): the most common papers first, then
// "More rulings…", which reveals every ruling grouped by country or script
// and ordered by school level. The pads' unified Paper control and the
// notebook atlas share it, so they offer the same rulings as the catalogue.
//
// Values: the common keys below, or a ruling id ("fr-seyes-2"). `rulingFor`
// turns a value into a ruling descriptor, or undefined for the papers the
// host draws itself (none, baseline, writing lines, grid).
import * as R from "./vendor/inkcommons-core-rulings.js";

const { t, set } = window.InkCommonsI18n;
window.InkCommonsI18n.add({
  en: {
    "picker.none": "No paper",
    "picker.baseline": "Baseline",
    "picker.lines": "Writing lines",
    "picker.grid": "Grid",
    "picker.seyes": "Seyès ruling",
    "picker.more": "More rulings…",
    "picker.fewer": "Fewer rulings",
    "picker.label": "Paper",
    "picker.pdf": "Print or download a blank sheet (PDF)",
  },
  fr: {
    "picker.none": "Sans papier",
    "picker.baseline": "Ligne de base",
    "picker.lines": "Lignes d’écriture",
    "picker.grid": "Quadrillage",
    "picker.seyes": "Seyès (grands carreaux)",
    "picker.more": "Plus de réglures…",
    "picker.fewer": "Moins de réglures",
    "picker.label": "Papier",
    "picker.pdf": "Imprimer ou télécharger une feuille vierge (PDF)",
  },
});

/** The short list, in this order. "seyes" is the standard 2 mm Seyès ruling. */
export const COMMON = ["none", "baseline", "lines", "grid", "seyes"];
const MORE = "more", FEWER = "fewer";
const SEYES = "fr-seyes-2";

/** The ruling descriptor of a picker value, or undefined for a host-drawn paper. */
export function rulingFor(value) {
  return R.getRuling(value === "seyes" ? SEYES : value);
}

/** The address of the atlas page of a value's ruling (its print dialog), relative to the site root. */
export function atlasLink(value, root = "../../") {
  const r = rulingFor(value);
  return r ? `${root}papers/?r=${encodeURIComponent(r.id)}#print` : null;
}

const lang = () => (document.documentElement.lang === "fr" ? "fr" : "en");

/**
 * A <select> listing `common` keys, then the catalogue behind "More
 * rulings…". `onChange(value)` runs when the user picks a paper (not when
 * the list expands). The select keeps following the interface language.
 * `label` gives the i18n key of a common entry; `catalogue: false` offers
 * the common entries only (the capture pages).
 */
export function rulingPicker({ value = "lines", common = COMMON, expanded = false, catalogue = true, label = key => `picker.${key}`, onChange = () => {} } = {}) {
  const select = document.createElement("select");
  select.className = "ruling-picker";
  set(select, "picker.label", "aria-label");
  let open = catalogue && (expanded || (!common.includes(value) && !!R.getRuling(value)));
  let current = value;

  function build() {
    const options = common.map(key => {
      const option = new Option("", key);
      set(option, label(key));
      return option;
    });
    select.replaceChildren(...options);
    if (open) {
      for (const { region, rulings } of R.rulingGroups()) {
        const group = document.createElement("optgroup");
        group.label = region.names[lang()];
        group.append(...rulings.map(r => new Option(`${r.names[lang()]} — ${r.level[lang()]}`, r.id)));
        select.append(group);
      }
      if (common.length && !expanded) {
        const fewer = new Option("", FEWER);
        set(fewer, "picker.fewer");
        select.append(fewer);
      }
    } else if (catalogue) {
      const more = new Option("", MORE);
      set(more, "picker.more");
      select.append(more);
    }
    select.value = current;
  }

  select.addEventListener("change", () => {
    if (select.value === MORE || select.value === FEWER) {
      open = select.value === MORE;
      build();
      select.focus();
      return;
    }
    current = select.value;
    onChange(current);
  });
  window.addEventListener("inkcommons-language", build);
  build();
  Object.defineProperty(select, "paper", { get: () => current, set: v => { current = v; open ||= catalogue && !common.includes(v); build(); } });
  return select;
}
