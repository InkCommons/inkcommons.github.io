"use strict";

// Choose the interface language before the first paint. Only the preference
// is stored. The HTML is English: elements carry data-i18n keys and English
// stays in the markup, so the French dictionary holds every page key while
// the English one only needs the strings that scripts build with t().
//
//   data-i18n="key"          text content
//   data-i18n-html="key"     trusted markup from our own dictionaries
//   data-i18n-title="key"    also aria-label, placeholder, alt, content, label
//
// Scripts call t(key, vars) and set(element, key or function, attribute) so a
// change of language re-renders their text without a reload. Scripts that keep
// their English inline, like the markup, call text(key, english) instead.
(() => {
  const key = "inkcommons-language";
  const languages = ["en", "fr"];
  const attributes = ["title", "aria-label", "placeholder", "alt", "content", "label"];
  const selector = ["[data-i18n]", "[data-i18n-html]", ...attributes.map(a => `[data-i18n-${a}]`)].join();
  const root = document.documentElement;
  // Pages that are only in English keep lang="en" and show a short note.
  const untranslated = root.hasAttribute("data-i18n-untranslated");
  const dictionaries = { en: {}, fr: {} };
  const originals = new WeakMap();
  const bound = new Map();
  const missing = new Set();
  const choices = new Map();
  let preference = "system";
  let lang = "en";
  let ready = false;

  // Built-in strings for the two switches and the note, so that the
  // standalone pages need nothing but this file.
  add({
    en: {
      "lang.group": "Language",
      "lang.system": "System",
      "lang.system.label": "System language",
      "lang.system.title": "Use system language",
      "lang.note": "This page is only available in English.",
    },
    fr: {
      "lang.group": "Langue",
      "lang.system": "Système",
      "lang.system.label": "Langue du système",
      "lang.system.title": "Utiliser la langue du système",
      "lang.note": "Cette page n’est disponible qu’en anglais.",
      "theme.group": "Thème de couleur",
      "theme.system": "Système",
      "theme.dark": "Sombre",
      "theme.light": "Clair",
      "theme.system.title": "Utiliser le thème du système",
      "theme.dark.title": "Thème sombre",
      "theme.light.title": "Thème clair",
    },
  });

  function add(entries) {
    for (const language of languages) Object.assign(dictionaries[language], entries[language]);
  }

  function system() {
    for (const tag of navigator.languages?.length ? navigator.languages : [navigator.language || ""]) {
      const primary = String(tag).toLowerCase().split("-")[0];
      if (languages.includes(primary)) return primary;
    }
    return "en";
  }

  function lookup(name, language = lang) {
    const value = dictionaries[language][name];
    if (value === undefined) missing.add(language + ":" + name);
    return value;
  }

  function fill(value, vars) {
    if (typeof value === "function") return value(vars || {});
    if (!vars) return value;
    return value.replace(/\{(\w+)\}/g, (match, name) => (name in vars ? vars[name] : match));
  }

  function t(name, vars) {
    const value = lookup(name) ?? (lang === "en" ? undefined : dictionaries.en[name]);
    return value === undefined ? name : fill(value, vars);
  }

  function text(name, english) {
    if (lang === "en") return english;
    const value = lookup(name);
    return value === undefined ? english : fill(value);
  }

  function number(value, options) {
    return new Intl.NumberFormat(lang, options).format(value);
  }

  function read(element, slot) {
    if (slot === "text") return element.textContent;
    if (slot === "html") return element.innerHTML;
    return element.getAttribute(slot);
  }

  function write(element, slot, value) {
    if (slot === "text") element.textContent = value;
    else if (slot === "html") element.innerHTML = value;
    else element.setAttribute(slot, value);
  }

  // English comes from the markup, captured before the first replacement.
  function swap(element, slot, name) {
    let saved = originals.get(element);
    if (!saved) originals.set(element, (saved = {}));
    if (!(slot in saved)) saved[slot] = read(element, slot);
    const value = lang === "en" ? saved[slot] : lookup(name);
    if (value !== undefined && value !== null) write(element, slot, fill(value));
  }

  function translate(scope = document) {
    const nodes = [...scope.querySelectorAll(selector)];
    if (scope.matches?.(selector)) nodes.unshift(scope);
    for (const element of nodes) {
      if (element.dataset.i18n) swap(element, "text", element.dataset.i18n);
      if (element.dataset.i18nHtml) swap(element, "html", element.dataset.i18nHtml);
      for (const attribute of attributes) {
        const name = element.getAttribute("data-i18n-" + attribute);
        if (name) swap(element, attribute, name);
      }
    }
  }

  // Keep a rendering for each element so it follows the next language change.
  function set(element, value, slot = "text") {
    let slots = bound.get(element);
    if (value === null || value === "") {
      slots?.delete(slot);
      if (value === "") write(element, slot, "");
      return;
    }
    if (!slots) bound.set(element, (slots = new Map()));
    slots.set(slot, value);
    write(element, slot, typeof value === "function" ? value() : t(value));
  }

  function rerender() {
    for (const [element, slots] of bound) {
      // Forget detached elements. A script that reattaches one calls set again.
      if (!element.isConnected) {
        bound.delete(element);
        continue;
      }
      for (const [slot, value] of slots) write(element, slot, typeof value === "function" ? value() : t(value));
    }
  }

  function note() {
    let element = document.querySelector(".lang-note");
    if (lang === "en") return element?.remove();
    if (!element) {
      element = document.createElement("p");
      element.className = "lang-note";
      element.setAttribute("role", "note");
      element.dataset.i18n = "lang.note";
      element.textContent = dictionaries.en["lang.note"];
      element.lang = "fr";
      const header = document.querySelector("body > header, .topbar");
      if (header) header.after(element);
      else document.body.prepend(element);
    }
  }

  function apply(value) {
    preference = languages.includes(value) ? value : "system";
    for (const [mode, radio] of choices) radio.checked = preference === mode;
    const next = preference === "system" ? system() : preference;
    const changed = next !== lang;
    lang = next;
    root.lang = untranslated ? "en" : lang;
    if (!ready) return;
    if (untranslated) note();
    for (const group of document.querySelectorAll(".theme-switch")) group.lang = lang;
    translate();
    if (changed) {
      rerender();
      window.dispatchEvent(new Event("inkcommons-language"));
    }
  }

  function restore() {
    try {
      apply(localStorage.getItem(key));
    } catch {
      apply(preference);
    }
  }

  restore();
  // Hold the first paint only when French replaces the English markup.
  if (lang !== "en" && !untranslated) root.setAttribute("data-i18n-pending", "");
  window.addEventListener("languagechange", () => apply(preference));
  window.addEventListener("storage", event => {
    if (event.key === key || event.key === null) restore();
  });
  window.addEventListener("pageshow", event => {
    if (event.persisted) restore();
  });

  function build() {
    const group = document.createElement("div");
    group.className = "theme-switch lang-switch";
    group.setAttribute("role", "radiogroup");
    group.setAttribute("aria-label", "Language");
    group.dataset.i18nAriaLabel = "lang.group";
    const icon = "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z M3 12h18 M12 3c2.5 2.6 3.7 5.6 3.7 9s-1.2 6.4-3.7 9c-2.5-2.6-3.7-5.6-3.7-9s1.2-6.4 3.7-9Z";
    for (const [mode, text, short] of [["system", "System", ""], ["en", "English", "EN"], ["fr", "Français", "FR"]]) {
      const label = document.createElement("label");
      const radio = document.createElement("input");
      radio.type = "radio";
      radio.name = "language";
      radio.value = mode;
      radio.checked = mode === preference;
      choices.set(mode, radio);
      radio.addEventListener("change", () => {
        apply(mode);
        try {
          localStorage.setItem(key, mode);
        } catch {
          // Private or restricted contexts can still switch for this page.
        }
      });
      const face = document.createElement("span");
      const name = document.createElement("span");
      name.className = "label";
      name.textContent = mode === "system" ? text : short;
      if (mode === "system") {
        label.title = "Use system language";
        label.dataset.i18nTitle = "lang.system.title";
        radio.setAttribute("aria-label", "System language");
        radio.dataset.i18nAriaLabel = "lang.system.label";
        name.dataset.i18n = "lang.system";
        const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        svg.setAttribute("viewBox", "0 0 24 24");
        svg.setAttribute("aria-hidden", "true");
        const path = document.createElementNS(svg.namespaceURI, "path");
        path.setAttribute("d", icon);
        svg.append(path);
        face.append(svg);
      } else {
        // Each language names itself, whatever the interface language.
        label.title = text;
        label.lang = radio.lang = mode;
        radio.setAttribute("aria-label", text);
        face.classList.add("code");
      }
      face.append(name);
      label.append(radio, face);
      group.append(label);
    }
    const nav = document.querySelector(".topbar nav") || document.querySelector("header nav");
    nav?.append(group);
  }

  document.addEventListener("DOMContentLoaded", () => {
    try {
      build();
      ready = true;
      apply(preference);
    } finally {
      root.removeAttribute("data-i18n-pending");
    }
  });

  window.InkCommonsI18n = {
    get lang() {
      return lang;
    },
    get preference() {
      return preference;
    },
    missing,
    add,
    t,
    text,
    set,
    number,
    translate,
    has: (language, name) => Object.hasOwn(dictionaries[language], name),
    keys: language => Object.keys(dictionaries[language]),
  };
})();
