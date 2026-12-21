// Check the English and French interface on every page with a local server.
const assert = require("node:assert/strict");
const { readFileSync, readdirSync } = require("node:fs");
const { join } = require("node:path");
const vm = require("node:vm");
const { chromium } = require("playwright");

const site = join(__dirname, "../..");
const pages = ["", "inputs/", "core/", "obsidian/", "cursive/", "cursive/formulas/", "cursive/formulas/planches/", "recognition/", "recognition/bimodal/", "recognition/progress/", "recognition/demo/",
  "recognition/capture/", "recognition/evaluate/", "recognition/path/", "recognition/school/", "initials/", "initials/wall/", "methods/"];
const english = ["cursive/fonts/", "cursive/opentype/", "cursive/writing-systems/", "cursive/atlas/",
  ...["hands", "local", "atlas", "opentype", "icgs"].map(name => "cursive/guides/" + name + "/")];
const note = "Cette page n’est disponible qu’en anglais.";

// Dictionaries: every English script string has French, and French follows
// the typography rules: thin no-break spaces, curly apostrophes, no long dash.
function dictionaries() {
  const all = { en: {}, fr: {} };
  for (const file of readdirSync(join(site, "i18n"))) {
    const window = { InkCommonsI18n: { add: entries => {
      for (const lang of ["en", "fr"]) {
        for (const key of Object.keys(entries[lang])) assert(!(key in all[lang]), "Duplicate key " + key);
        Object.assign(all[lang], entries[lang]);
      }
    } } };
    vm.runInNewContext(readFileSync(join(site, "i18n", file), "utf8"), { window });
  }
  for (const key of Object.keys(all.en)) assert(key in all.fr, "No French for " + key);
  for (const [key, value] of Object.entries(all.fr)) {
    // Check the text a function returns, not its expressions.
    const source = typeof value !== "function" ? value :
      [...value.toString().matchAll(/"([^"]*)"|`([^`]*)`/g)].map(m => (m[1] ?? m[2]).replace(/\$\{[^}]*\}/g, "")).join("\n");
    const text = source.replace(/<[^>]+>/g, "");
    assert(!text.includes("—"), key + " uses a long dash");
    assert(!/[A-Za-zÀ-ÿ]'[A-Za-zÀ-ÿ]/.test(text), key + " needs a curly apostrophe");
    assert(!/[ \u00a0][;:!?»]/.test(text), key + " needs a thin no-break space before punctuation");
    assert(!/«[^\u202f]/.test(text), key + " needs a thin no-break space after «");
  }
  return all;
}

// Every key literal in the recognition scripts must exist in both languages.
function scriptKeys(all) {
  const files = [];
  const walk = dir => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) { if (entry.name !== "build") walk(path); }
      else if (/\.m?js$/.test(entry.name)) files.push(path);
    }
  };
  walk(join(site, "recognition"));
  let count = 0;
  for (const file of files) {
    const source = readFileSync(file, "utf8");
    // Markup built by a script keeps its English inline, like the HTML.
    for (const [, markup, key] of source.matchAll(/(data-i18n[\w-]*=)?"((?:demo|school|capture|consent|adapt|collection|editor|rebuild|evaluate|prompt|path)\.[\w.-]+)"/g)) {
      if (/\.$/.test(key)) continue;
      assert(key in all.fr && (markup || key in all.en), "Missing key " + key + " in " + file);
      count++;
    }
  }
  return count;
}

async function check(browser) {
  const root = new URL(process.argv[2] || "http://127.0.0.1:8000/");
  const all = dictionaries();
  const keys = scriptKeys(all);
  const errors = [];
  const contexts = {};
  for (const [lang, locale] of [["en", "en-US"], ["fr", "fr-FR"]]) {
    const context = await browser.newContext({ locale, reducedMotion: "reduce" });
    // Keep the large model out of the check. The demo reports it as unavailable.
    await context.route(/huggingface\.co/, route => route.abort());
    contexts[lang] = context;
  }

  for (const [lang, context] of Object.entries(contexts)) {
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    page.on("pageerror", e => errors.push(e.message));
    for (const route of [...pages, ...english]) {
      await page.goto(new URL(route, root).href);
      await page.locator(".lang-switch").waitFor();
      const state = await page.evaluate(() => {
        const i18n = window.InkCommonsI18n;
        const nodes = [...document.querySelectorAll("*"),
          ...[...document.querySelectorAll("template")].flatMap(t => [...t.content.querySelectorAll("*")])];
        const keys = new Set();
        for (const node of nodes) {
          for (const { name, value } of node.attributes) if (name.startsWith("data-i18n") && value) keys.add(value);
        }
        return {
          lang: document.documentElement.lang,
          pending: document.documentElement.hasAttribute("data-i18n-pending"),
          ui: i18n.lang,
          missing: [...i18n.missing],
          absent: [...keys].filter(key => !i18n.has("fr", key)),
          radios: [...document.querySelectorAll('.lang-switch input[type="radio"]')].map(r => [r.value, r.checked]),
          role: document.querySelector(".lang-switch").getAttribute("role"),
          label: document.querySelector(".lang-switch").getAttribute("aria-label"),
          note: document.querySelector(".lang-note")?.textContent ?? null,
          translated: keys.size,
        };
      });
      const where = lang + " " + (route || "home");
      const translated = pages.includes(route);
      assert.equal(state.ui, lang, where);
      assert.equal(state.lang, translated ? lang : "en", where + " html lang");
      assert.equal(state.pending, false, where);
      assert.deepEqual(state.missing, [], where + " missing keys");
      assert.deepEqual(state.absent, [], where + " keys without French");
      assert.deepEqual(state.radios, [["system", true], ["en", false], ["fr", false]], where);
      assert.equal(state.role, "radiogroup", where);
      assert.equal(state.label, lang === "fr" ? "Langue" : "Language", where);
      assert.equal(state.note, !translated && lang === "fr" ? note : null, where);
      if (translated) assert(state.translated > 5, where + " has no translations");
      if (route === "recognition/demo/") {
        await page.getByText(lang === "fr" ? /n’a pas pu se charger/ : /couldn’t load/).waitFor();
        assert.equal(await page.inputValue("#language"), lang);
      }
      if (route === "recognition/capture/") assert.equal(await page.inputValue("#list"), lang);
    }
    await page.close();
  }

  // Live switching, keyboard use, storage across pages and the two separate
  // language settings on the demo.
  const page = await contexts.en.newPage();
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(new URL("recognition/school/", root).href);
  await page.locator(".play").waitFor();
  const h1 = page.locator("h1");
  assert.equal(await h1.innerText(), "The model gesture.");
  await page.getByRole("radio", { name: "Français" }).check();
  await page.waitForFunction(() => document.documentElement.lang === "fr");
  assert.equal(await h1.innerText(), "Le geste modèle.");
  assert.equal(await page.innerText(".play"), "Lire");
  assert.equal(await page.getByRole("radio", { name: "Sombre" }).count(), 1);
  assert.equal(await page.locator("#hand optgroup").first().getAttribute("label"), "Modèles scolaires");
  await page.getByRole("radio", { name: "Français" }).focus();
  await page.keyboard.press("ArrowLeft");
  await page.waitForFunction(() => document.documentElement.lang === "en");
  assert(await page.getByRole("radio", { name: "English" }).isChecked());
  assert.equal(await h1.innerText(), "The model gesture.");
  assert.equal(await page.innerText(".play"), "Play");
  const outline = await page.evaluate(() => getComputedStyle(document.activeElement.nextElementSibling).outlineStyle);
  assert.equal(outline, "solid", "Visible focus on the language switch");
  await page.keyboard.press("ArrowRight");
  await page.waitForFunction(() => document.documentElement.lang === "fr");
  await page.goto(new URL("recognition/demo/", root).href);
  assert.equal(await page.evaluate(() => document.documentElement.lang), "fr");
  assert(await page.getByRole("radio", { name: "Français" }).isChecked());
  await page.getByText(/n’a pas pu se charger/).waitFor();
  assert.equal(await page.inputValue("#language"), "fr");
  await page.getByRole("radio", { name: "English" }).check();
  await page.getByText(/couldn’t load/).waitFor();
  assert.equal(await page.inputValue("#language"), "en");
  await page.selectOption("#language", "fr");
  await page.getByText(/couldn’t load/).waitFor();
  await page.getByRole("radio", { name: "System language" }).check();
  assert.equal(await page.inputValue("#language"), "fr", "A chosen recognition language stays");
  assert.equal(await page.evaluate(() => localStorage.getItem("inkcommons-language")), "system");

  for (const context of Object.values(contexts)) await context.close();
  assert.deepEqual(errors, []);
  console.log(pages.length + english.length, "pages in English and French,", Object.keys(all.fr).length,
    "French strings and", keys, "script keys checked.");
}

(async () => {
  const browser = await chromium.launch();
  try { await check(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error.message.slice(0, 1200)); process.exitCode = 1; });
