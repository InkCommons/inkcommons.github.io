// Paste, page paste and drop of InkML (recognition/inkml-open.js) on the
// demo and the Evaluate page, in English and French, with a fake worker
// (no model): the Paste button reads the clipboard, or opens a labelled
// dialog where the raw XML is pasted (Esc closes it, focus comes back,
// errors stay in it); Ctrl/Cmd+V on the page opens InkML text or an .inkml
// file and leaves ordinary pastes and text fields alone; an .inkml file
// dropped on the pad opens. A formula (source inkcommons-math-capture) is
// read by the maths module and scored on LaTeX tokens; text InkML as
// before. Malformed and oversized input is refused, nothing is fetched.
//
// fixtures/math-formula-0001.inkml and -0002.inkml are the project's own
// synthetic test data, copied unchanged from InkCommons Recognition
// crates/corpora/tests/data/math-capture/eval/formula-0001.inkml and
// formula-0002.inkml at commit bc5edafba2fb1dd02e8e196005cbf3bdc8152711.
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { chromium } = require("playwright");

const fixture = name => readFileSync(join(__dirname, "fixtures", name), "utf8");
const formula1 = fixture("math-formula-0001.inkml"), formula2 = fixture("math-formula-0002.inkml");
// Generic text InkML: no trace format, no times.
const text = `<?xml version="1.0" encoding="UTF-8"?>
<ink xmlns="http://www.w3.org/2003/InkML">
  <annotation type="truth">il</annotation>
  <trace>10 10, 10 30</trace>
  <trace>14 10, 14 30, 18 30</trace>
</ink>`;
// The fake worker: a formula reading for outputType "formula" (one token
// wrong for the second fixture), "il" otherwise.
const fakeWorker = `
const model = { id: "InkCommons/inkcommons-recognition-preview", revision: "local" };
self.onmessage = ({ data }) => {
  if ("local" in data) { self.postMessage({ ready: true }); return; }
  if (data.outputType === "formula") {
    const latex = data.strokes.length === 9 ? "2 y + 5 \\\\leq 1 3" : "\\\\sqrt { 1 2 } = 2 \\\\sqrt { 2 }";
    self.postMessage({ revision: data.revision, model, decoding: {},
      result: { kind: "math", candidates: [{ latex, mathml: "", score: 1 }] } });
    return;
  }
  self.postMessage({ revision: data.revision, model, decoding: {}, text: "il",
    result: { candidates: [{ text: "il", score: 1 }] } });
};`;
const L = {
  en: { paste: "Paste InkML", dialog: "Paste InkML", pasted: "Pasted InkML", formula: "Expected formula (annotated LaTeX)",
    textTruth: "Expected text (annotated)", exact: "Read exactly.", oneError: /^1 token errors? out of \d+ \(token error rate/,
    xml: "This file isn’t valid InkML. Nothing was loaded.", size: /too large/ },
  fr: { paste: "Coller un InkML", dialog: "Coller un InkML", pasted: "InkML collé", formula: "Formule attendue (LaTeX annoté)",
    textTruth: "Texte attendu (annoté)", exact: "Lu exactement.", oneError: /^1 erreurs? de symbole sur \d+ \(taux d’erreur/,
    xml: "Ce fichier n’est pas un InkML valide. Rien n’a été chargé.", size: /trop gros/ },
};
const until = (page, selector, expected) => page.waitForFunction(([s, e]) =>
  (document.querySelector(s)?.textContent ?? "").trim().includes(e), [selector, expected]);

// Dispatch a paste on `selector`: text, or a file; returns whether the page took it.
const paste = (page, selector, { text, file }) => page.evaluate(([selector, text, file]) => {
  const data = new DataTransfer();
  if (text !== undefined) data.setData("text/plain", text);
  if (file) data.items.add(new File([file.body], file.name, { type: "application/inkml+xml" }));
  const event = new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true });
  document.querySelector(selector).dispatchEvent(event);
  return event.defaultPrevented;
}, [selector, text, file]);

async function newPage(browser, lang, permissions = []) {
  const context = await browser.newContext({ locale: lang === "fr" ? "fr-FR" : "en-US", viewport: { width: 1280, height: 900 } });
  if (permissions.length) await context.grantPermissions(permissions);
  await context.route(/\/recognition\/demo\/worker\.js/, route => route.fulfill({ contentType: "text/javascript", body: fakeWorker }));
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  const errors = [], requests = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("request", request => requests.push(request.method()));
  await page.addInitScript(lang => localStorage.setItem("inkcommons-language", lang), lang);
  return { context, page, errors, requests };
}

async function demo(browser, lang) {
  const l = L[lang];
  // 1. The clipboard allowed: the button opens the formula, read as a formula.
  {
    const { context, page, errors, requests } = await newPage(browser, lang, ["clipboard-read", "clipboard-write"]);
    await page.goto(new URL("recognition/demo/?local", process.argv[2]).href);
    await page.locator("#language:enabled").waitFor();
    const button = page.locator(".inkml-paste");
    assert.equal((await button.textContent()).trim(), l.paste);
    assert.equal(await page.evaluate(() => document.querySelector("#open-inkml").nextElementSibling.nextElementSibling?.className
      ?? document.querySelector("#open-inkml").nextElementSibling.className), "inkml-paste");
    assert.equal(await page.inputValue("#output-type"), "auto");
    await page.evaluate(xml => navigator.clipboard.writeText(xml), formula1);
    await button.click();
    await until(page, "#inkml-status", l.pasted);
    assert.match(await page.textContent("#inkml-status"), /9/);
    assert.equal(await page.inputValue("#output-type"), "formula", "a maths capture InkML is read by the maths module");
    assert.equal((await page.textContent("#truth h3")).trim(), l.formula);
    assert.equal((await page.textContent("#truth-text")).trim(), "2 y + 5 \\leq 1 3");
    await until(page, "#truth-score", l.exact);
    assert.equal((await page.textContent("#formula-latex")).trim(), "2 y + 5 \\leq 1 3");
    // Replace the source document with the pad export and reopen its nine strokes.
    await page.click("#copy-ink");
    await page.waitForFunction(() => document.querySelector("#ink-copy-status").textContent);
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    assert.notEqual(copied, formula1);
    assert.equal(copied.match(/<trace /g)?.length, 9);
    await page.click("#clear");
    await button.click();
    await until(page, "#inkml-status", l.pasted);
    assert.match(await page.textContent("#inkml-status"), /9/);
    // Text InkML opened in the Formula type is read as a formula too.
    await page.evaluate(xml => navigator.clipboard.writeText(xml), text);
    await button.click();
    await page.waitForFunction(() => document.querySelector("#truth-text").textContent === "il");
    assert.equal(await page.inputValue("#output-type"), "formula");
    assert(await page.isDisabled("#copy-ink"), "copy also requires a complete capture");
    if (process.env.INKML_PASTE_SHOT) {
      await page.evaluate(xml => navigator.clipboard.writeText(xml), formula1);
      await button.click();
      await until(page, "#truth-score", l.exact);
      await page.screenshot({ path: `${process.env.INKML_PASTE_SHOT}-demo-${lang}.png`, fullPage: true });
    }
    assert(requests.every(method => method === "GET"), "nothing is uploaded");
    assert.deepEqual(errors, []);
    await context.close();
  }
  // 2. No clipboard permission: the dialog. Then page paste and drop.
  {
    const { context, page, errors } = await newPage(browser, lang);
    await page.goto(new URL("recognition/demo/?local", process.argv[2]).href);
    await page.locator("#language:enabled").waitFor();
    await page.evaluate(() => {
      Object.defineProperty(navigator, "clipboard", { value: { readText: () => Promise.reject(new DOMException("denied", "NotAllowedError")) } });
    });
    const button = page.locator(".inkml-paste");
    await button.click();
    const dialog = page.locator("dialog.inkml-dialog");
    await dialog.waitFor();
    assert.equal(await page.getByRole("dialog", { name: l.dialog }).count(), 1, "the dialog is labelled");
    assert.equal(await page.evaluate(() => document.activeElement.tagName), "TEXTAREA");
    assert.equal(await page.evaluate(() => document.activeElement.labels[0]?.textContent.length > 0), true);
    // Malformed: the error shows in the dialog, which stays open.
    await page.fill("dialog textarea", "<ink><trace>1 2, 3</trace>");
    await page.click("dialog button[type=submit]");
    await until(page, "dialog .inkml-dialog-error", l.xml);
    assert(await dialog.isVisible());
    assert.equal(await page.textContent("#inkml-status"), "", "nothing loaded");
    // Esc closes it and focus returns to the button.
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    assert.equal(await page.evaluate(() => document.activeElement.className), "inkml-paste");
    // The second formula, pasted in the dialog: one token wrong.
    await button.click();
    await page.fill("dialog textarea", formula2);
    await page.click("dialog button[type=submit]");
    await dialog.waitFor({ state: "hidden" });
    assert.equal(await page.inputValue("#output-type"), "formula");
    await page.waitForFunction(re => new RegExp(re[0], re[1]).test(document.querySelector("#truth-score").textContent),
      [l.oneError.source, l.oneError.flags]);

    // Page paste: ordinary text and pastes in text fields are left alone.
    await page.reload();
    await page.locator("#language:enabled").waitFor();
    assert.equal(await paste(page, "body", { text: "hello" }), false);
    assert.equal(await paste(page, "#reference", { text }), false, "a text field keeps its paste");
    assert.equal(await page.textContent("#inkml-status"), "");
    // InkML text on the page: a text ink, read as before.
    assert.equal(await paste(page, "body", { text }), true);
    await until(page, "#inkml-status", l.pasted);
    assert.equal(await page.inputValue("#output-type"), "auto");
    assert.equal((await page.textContent("#truth h3")).trim(), l.textTruth);
    await until(page, "#truth-score", l.exact);
    // An .inkml file on the clipboard.
    assert.equal(await paste(page, "body", { file: { name: "formula-0001.inkml", body: formula1 } }), true);
    await until(page, "#inkml-status", "formula-0001.inkml");
    assert.equal(await page.inputValue("#output-type"), "formula");
    // Oversized: refused with the size message; the pad keeps its ink.
    const before = await page.textContent("#truth-text");
    assert.equal(await page.evaluate(() => {
      const data = new DataTransfer();
      data.setData("text/plain", `<ink xmlns="http://www.w3.org/2003/InkML">${" ".repeat(5 * 1024 * 1024)}</ink>`);
      const event = new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true });
      document.body.dispatchEvent(event);
      return event.defaultPrevented;
    }), true);
    await page.waitForFunction(re => new RegExp(re).test(document.querySelector("#inkml-status").textContent), l.size.source);
    assert.equal(await page.textContent("#truth-text"), before);

    // Drop an .inkml file on the pad.
    await page.reload();
    await page.locator("#language:enabled").waitFor();
    await page.evaluate(xml => {
      const sheet = document.querySelector("#input .sheet");
      const data = new DataTransfer();
      data.items.add(new File([xml], "dropped.inkml", { type: "application/inkml+xml" }));
      sheet.dispatchEvent(new DragEvent("dragover", { dataTransfer: data, bubbles: true, cancelable: true }));
      sheet.dispatchEvent(new DragEvent("drop", { dataTransfer: data, bubbles: true, cancelable: true }));
    }, formula2);
    await until(page, "#inkml-status", "dropped.inkml");
    assert.equal(await page.inputValue("#output-type"), "formula");
    assert.deepEqual(errors, []);
    await context.close();
  }
}

async function explorer(browser, lang) {
  const { context, page, errors, requests } = await newPage(browser, lang);
  await page.goto(new URL("recognition/demo/?local", process.argv[2]).href);
  await page.locator("#language:enabled").waitFor();
  const picker = page.locator(".inkml-file");
  assert.equal(await picker.evaluate(el => el.multiple), true);
  const gallery = page.locator("#ink-explorer");
  const tiles = gallery.locator(".ink-tile");
  const drop = files => page.evaluate(files => {
    const data = new DataTransfer();
    for (const [name, xml] of files) data.items.add(new File([xml], name));
    document.querySelector("#pad").dispatchEvent(new DragEvent("drop", {
      dataTransfer: data, bubbles: true, cancelable: true,
    }));
  }, files);
  await drop([["bad.kml", "<kml/>"], ["a.inkml", text], ["equation.inkml", formula1],
    ["a.inkml", text.replace(">il<", ">word<")]]);
  await until(page, "#inkml-status", "a.inkml");
  assert.equal(await tiles.count(), 4);
  assert(await tiles.first().isDisabled());
  assert.equal(await tiles.nth(1).getAttribute("aria-pressed"), "true");
  assert.equal(await page.locator("#inkml-replay").getAttribute("data-state"), "stopped");
  assert.equal(await gallery.locator("canvas").count(), 3);
  assert(await gallery.locator("canvas").evaluateAll(items => items.every(c =>
    c.getContext("2d").getImageData(0, 0, c.width, c.height).data.some(v => v))));
  assert(await page.locator("#ink-prev").isDisabled());
  await page.locator("#ink-next").click();
  assert.equal(await page.inputValue("#output-type"), "formula");
  await until(page, "#truth-text", "2 y");
  await tiles.last().click();
  assert.equal(await page.inputValue("#output-type"), "auto");
  await until(page, "#truth-text", "word");
  assert(await page.locator("#ink-next").isDisabled());
  await page.keyboard.press("ArrowLeft");
  assert.equal(await tiles.nth(2).getAttribute("aria-pressed"), "true");
  await page.setViewportSize({ width: 360, height: 800 });
  assert(await gallery.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
  const file = (name, body) => ({name, mimeType:"application/inkml+xml", buffer:Buffer.from(body)});
  await picker.setInputFiles([file("one.inkml",text), file("two.kml",text)]);
  await until(page, "#inkml-status", "one.inkml");
  assert.equal(await tiles.count(), 2);
  await page.locator("#ink-close").click();
  assert(await gallery.isHidden());
  assert(await page.locator("#truth-text").isVisible());
  await drop([["new.inkml",text], ["last.inkml",text]]);
  await until(page, "#inkml-status", "new.inkml");
  await picker.setInputFiles(file("single.inkml",text));
  await until(page, "#inkml-status", "single.inkml");
  assert(await gallery.isHidden());
  // A slow batch must never replace a more recent selection.
  await page.evaluate(() => {
    const read = File.prototype.text;
    File.prototype.text = function () {
      if (this.name !== "slow.inkml") return read.call(this);
      return new Promise(resolve => { window.resumeRead = () => resolve(read.call(this)); });
    };
  });
  await drop([["slow.inkml",text], ["stale.inkml",text]]);
  await drop([["fast.inkml",text], ["last.inkml",text]]);
  await until(page, "#inkml-status", "fast.inkml");
  await page.evaluate(() => window.resumeRead());
  await page.waitForTimeout(100);
  assert.match(await gallery.textContent(), /fast\.inkml/);
  await drop(Array.from({ length: 101 }, (_, i) => [i + ".inkml",text]));
  await until(page, "#inkml-status", "100");
  assert.match(await gallery.textContent(), /fast\.inkml/);
  await drop([["invalid.inkml", "<ink/>"], ["<img>.kml", "<kml/>"]]);
  await page.locator(".ink-tile:disabled").first().waitFor();
  assert.equal(await gallery.locator("img").count(), 0);
  assert.equal(await gallery.locator("button.ink-tile:disabled").count(), 2);
  assert.equal(await page.textContent("#truth-text"), "il");
  assert(!requests.some(method => method !== "GET"));
  assert.deepEqual(errors, []);
  await context.close();
}

async function evaluate(browser, lang) {
  const l = L[lang];
  const { context, page, errors } = await newPage(browser, lang);
  await page.goto(new URL("recognition/evaluate/?local", process.argv[2]).href);
  // A formula pasted on the page: read by the maths module, scored on tokens.
  assert.equal(await paste(page, "body", { text: formula1 }), true);
  await until(page, "#inkml-status", l.pasted);
  assert.equal((await page.textContent("#truth h3")).trim(), l.formula);
  await until(page, "#inkml-reading", "2 y + 5 \\leq 1 3");
  await until(page, "#truth-score", l.exact);
  // The dialog, then a text ink: read as text again.
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", { value: { readText: () => Promise.resolve("") } });
  });
  await page.click(".inkml-paste");
  await page.fill("dialog textarea", text);
  await page.click("dialog button[type=submit]");
  await page.locator("dialog.inkml-dialog").waitFor({ state: "hidden" });
  await until(page, "#inkml-reading", "il");
  assert.equal((await page.textContent("#truth h3")).trim(), l.textTruth);
  await until(page, "#truth-score", l.exact);
  if (process.env.INKML_PASTE_SHOT) await page.screenshot({ path: `${process.env.INKML_PASTE_SHOT}-evaluate-${lang}.png`, fullPage: true });
  // During a run the panel is hidden: a page paste is ordinary again.
  await page.evaluate(() => { document.querySelector("#inkml").hidden = true; });
  assert.equal(await paste(page, "body", { text: formula2 }), false);
  assert.deepEqual(errors, []);
  await context.close();
}

(async () => {
  process.argv[2] ||= "http://127.0.0.1:8000/";
  const browser = await chromium.launch();
  try {
    for (const lang of ["en", "fr"]) {
      await explorer(browser, lang);
      await demo(browser, lang);
      await evaluate(browser, lang);
    }
    console.log("Paste InkML: clipboard, dialog (labelled, Esc, focus back), page paste, file paste, batch gallery, selection, stale drops and limits; formulas read and scored as formulas, text as before; malformed and oversized refused; EN and FR.");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
