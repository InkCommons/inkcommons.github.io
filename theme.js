"use strict";

// Resolve the palette before the first paint. Only the preference is stored.
(() => {
  const key = "inkcommons-theme";
  const system = matchMedia("(prefers-color-scheme: dark)");
  const modes = {
    system: "M3 4h18v12H3z M12 16v4 M8 20h8",
    dark: "M20.8 14.2A9 9 0 0 1 9.8 3.2a9 9 0 1 0 11 11Z",
    light:
      "M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5M17.5 17.5 19 19M5 19l1.5-1.5M17.5 6.5 19 5",
  };
  const root = document.documentElement;
  const meta = document.querySelector('meta[name="theme-color"]');
  let preference = "system";
  const choices = new Map();

  function apply(value) {
    preference = Object.hasOwn(modes, value) ? value : "system";
    for (const [mode, radio] of choices) radio.checked = preference === mode;
    const palette =
      preference === "system"
        ? system.matches
          ? "dark"
          : "light"
        : preference;
    if (root.dataset.theme === palette) return;
    root.dataset.theme = palette;
    meta.content = palette === "dark" ? "#191b1d" : "#f8f5ed";
    window.dispatchEvent(new Event("inkcommons-theme"));
  }

  function restore() {
    try {
      apply(localStorage.getItem(key));
    } catch {
      apply(preference);
    }
  }

  restore();
  system.addEventListener("change", () => apply(preference));
  window.addEventListener("storage", (event) => {
    if (event.key === key || event.key === null) restore();
  });
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) restore();
  });

  document.addEventListener("DOMContentLoaded", () => {
    const group = document.createElement("div");
    group.className = "theme-switch";
    group.setAttribute("role", "radiogroup");
    group.setAttribute("aria-label", "Color theme");
    // lang.js translates these labels when French is selected.
    group.dataset.i18nAriaLabel = "theme.group";
    for (const [mode, path] of Object.entries(modes)) {
      const label = document.createElement("label");
      const title = mode[0].toUpperCase() + mode.slice(1);
      label.title = mode === "system" ? "Use system theme" : title + " theme";
      label.dataset.i18nTitle = "theme." + mode + ".title";
      const radio = document.createElement("input");
      radio.type = "radio";
      radio.name = "theme";
      radio.value = mode;
      radio.checked = mode === preference;
      radio.setAttribute("aria-label", title);
      radio.dataset.i18nAriaLabel = "theme." + mode;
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
      const icon = document.createElementNS(
        "http://www.w3.org/2000/svg",
        "svg",
      );
      icon.setAttribute("viewBox", "0 0 24 24");
      icon.setAttribute("aria-hidden", "true");
      const lines = document.createElementNS(icon.namespaceURI, "path");
      lines.setAttribute("d", path);
      icon.append(lines);
      const name = document.createElement("span");
      name.className = "label";
      name.textContent = title;
      name.dataset.i18n = "theme." + mode;
      face.append(icon, name);
      label.append(radio, face);
      group.append(label);
    }
    document.querySelector(".topbar nav").append(group);
  });
})();
