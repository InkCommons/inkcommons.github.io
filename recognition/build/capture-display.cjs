// How prompts are shown on the capture pages, without any model (runs in
// CI), in English and French:
// - a formula is typeset MathML in the vendored STIX Two Math font, served
//   from this site, with a true minus (U+2212) and its LaTeX as text
//   alternative; the LaTeX code itself is folded until asked for;
// - decimals follow the page language (0,001 in French, 0.001 in English)
//   and the exported truth and `lang` match what was shown;
// - the handwritten version is folded at each prompt, opens on request and
//   is recorded per sample (`model_shown`);
// - numbers shown to everyone follow the page language too;
// - Evaluate's scores count a reading with the other decimal separator
//   apart (separator-free score).
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { chromium } = require("playwright");

const T08 = 7; // Set 3, t08: y = -3x + 7.
const T17 = 16; // Set 3, t17: 10^{-3} = 0.001.

async function maths(browser, root, lang) {
  const context = await browser.newContext({ locale: lang === "fr" ? "fr-FR" : "en-US", viewport: { width: 1100, height: 1000 } });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  const errors = [], requests = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("request", request => requests.push(request.url()));
  await page.goto(new URL("recognition/capture/?set=3", root).href);
  await page.check("#input-confirm");
  await page.click("#start");
  const formula = page.locator("#formula-math math");
  for (let i = 0; i < T08; i++) await page.click("#skip");
  // A sign is set against its operand: in y = −3x + 7 the gap between − and
  // 3 is smaller than around the binary +, and smaller than after =.
  assert.equal(await page.textContent("#formula-latex"), "y = -3x + 7");
  const gaps = await formula.evaluate(math => {
    const box = node => node.getBoundingClientRect();
    const [equals, minus, plus] = [...math.querySelectorAll("mo")];
    const three = minus.nextElementSibling, x = three.nextElementSibling;
    return { afterEquals: box(minus).left - box(equals).right, afterMinus: box(three).left - box(minus).right,
      aroundPlus: box(plus).left - box(x).right };
  });
  assert(gaps.afterMinus < 2, `${lang}: no gap after a unary minus (${JSON.stringify(gaps)})`);
  assert(gaps.afterMinus < gaps.aroundPlus - 2 && gaps.afterEquals < gaps.aroundPlus + 2, JSON.stringify(gaps));
  for (let i = T08; i < T17; i++) await page.click("#skip");
  await formula.waitFor();
  const decimal = lang === "fr" ? "0,001" : "0.001";
  const latex = lang === "fr" ? "10^{-3} = 0{,}001" : "10^{-3} = 0.001";

  // Typeset as shown in the page language, with a true minus.
  const shown = await formula.evaluate(math => ({
    text: math.textContent, alt: math.getAttribute("alttext"), display: math.getAttribute("displaystyle"),
    numbers: [...math.querySelectorAll("mn")].map(mn => mn.textContent),
  }));
  assert(shown.text.includes(decimal), `${lang}: ${shown.text} shows ${decimal}`);
  assert(shown.text.includes("−") && !shown.text.includes("-"), `${lang}: the minus is U+2212 (${shown.text})`);
  assert(shown.numbers.includes(decimal), `${lang}: ${decimal} is one number`);
  assert.equal(shown.display, "true");
  // The accessible name: the formula's LaTeX as shown.
  assert.equal(shown.alt, latex);
  // The maths font: loaded, from this site.
  await page.evaluate(() => document.fonts.ready);
  assert(await page.evaluate(() => document.fonts.check('30px "InkCommons STIX Two Math"')), `${lang}: STIX Two Math loaded`);
  assert(await formula.evaluate(math => getComputedStyle(math).fontFamily.includes("InkCommons STIX Two Math")));
  assert(requests.some(url => url.endsWith("/vendor/stix-two-math/STIXTwoMath-Regular.woff2")), `${lang}: font from vendor/`);
  const origin = new URL(root).origin;
  assert.deepEqual(requests.filter(url => !url.startsWith(origin) && !url.startsWith("data:") && !url.startsWith("blob:")), [], "no request leaves the site");

  // The LaTeX code is folded, then shown on request.
  const labels = lang === "fr" ? { code: "Voir le code LaTeX", model: "Voir l’écriture manuscrite" } :
    { code: "Show LaTeX code", model: "Show handwritten version" };
  assert.equal(await page.innerText("#formula-code summary"), labels.code);
  assert.equal(await page.locator("#formula-code").evaluate(d => d.open), false);
  assert(await page.isHidden("#formula-latex"), `${lang}: LaTeX hidden by default`);
  await page.click("#formula-code summary");
  assert(await page.isVisible("#formula-latex"));
  assert.equal(await page.innerText("#formula-latex"), latex);

  // The handwritten version: folded, offered once the engine has written it.
  const model = page.locator("#formula-model");
  await model.waitFor();
  assert.equal(await page.innerText("#formula-model summary"), labels.model);
  assert.equal(await model.evaluate(d => d.open), false, `${lang}: handwritten version folded`);
  assert(await page.isHidden("#formula-model-ink svg"));
  await page.click("#formula-model summary");
  assert(await page.isVisible("#formula-model-ink svg"), `${lang}: handwritten version on request`);
  assert((await page.locator("#formula-model-ink path").count()) > 5);

  // Write t17 with the model seen, then t18 without it.
  const pad = page.locator("#pad");
  const stroke = async () => {
    await pad.scrollIntoViewIfNeeded();
    const box = await pad.boundingBox();
    await page.mouse.move(box.x + 60, box.y + 80);
    await page.mouse.down();
    await page.mouse.move(box.x + 140, box.y + 120, { steps: 4 });
    await page.mouse.up();
  };
  await stroke();
  await page.check("#shown");
  await page.click("#confirm");
  // A new prompt folds both again; the handwritten one is never remembered.
  await page.locator("#formula-model").waitFor();
  assert.equal(await model.evaluate(d => d.open), false, `${lang}: folded again at the next prompt`);
  // One place for the hand: the check, Skip and Confirm on one row, right
  // of the toolbar under the pad, in that tab order.
  const row = await page.evaluate(() => ["#shown", "#skip", "#confirm", "#pad"].map(s => document.querySelector(s).getBoundingClientRect())
    .map(({ top, bottom, left, right }) => ({ top, bottom, left, right })));
  assert(Math.abs(row[0].top + row[0].bottom - row[1].top - row[1].bottom) < 24, `${lang}: the check on the Skip row`);
  assert(row[0].right < row[1].left && row[1].right < row[2].left, `${lang}: check, Skip, Confirm left to right`);
  assert(row[0].top > row[3].bottom && Math.abs(row[2].right - row[3].right) < 8 && row[0].left > row[3].left, `${lang}: under the pad, on the right`);
  await stroke();
  await page.check("#shown");
  await page.focus("#shown");
  await page.keyboard.press("Tab");
  assert.equal(await page.evaluate(() => document.activeElement.id), "skip");
  await page.keyboard.press("Tab");
  assert.equal(await page.evaluate(() => document.activeElement.id), "confirm");
  await page.click("#confirm");

  // At 360 px the check takes its own line above Skip and Confirm, all
  // right-aligned.
  await page.setViewportSize({ width: 360, height: 800 });
  await page.waitForTimeout(100);
  const narrow = await page.evaluate(() => ["#shown-field", "#skip", "#confirm", "#actions"].map(s => document.querySelector(s).getBoundingClientRect())
    .map(({ top, bottom, left, right }) => ({ top, bottom, left, right })));
  assert(narrow[0].bottom <= narrow[1].top + 1, `${lang}: at 360 px the check is above the buttons`);
  assert(Math.abs(narrow[0].right - narrow[3].right) < 2 && Math.abs(narrow[2].right - narrow[3].right) < 2, `${lang}: right-aligned at 360 px`);
  assert(narrow[3].right <= 360, `${lang}: no overflow at 360 px`);
  await page.setViewportSize({ width: 1100, height: 1000 });

  const pending = page.waitForEvent("download");
  await page.click("#export");
  const zip = await (await pending).path();
  const manifest = JSON.parse(execFileSync("unzip", ["-p", zip, "manifest.json"], { encoding: "utf8" }));
  const refs = execFileSync("unzip", ["-p", zip, "refs.tsv"], { encoding: "utf8" });
  const first = manifest.samples[0];
  assert.equal(first.prompt, "t17");
  assert.equal(first.latex, lang === "fr" ? "1 0 ^ { - 3 } = 0 , 0 0 1" : "1 0 ^ { - 3 } = 0 . 0 0 1", "the truth is what was shown");
  assert.equal(first.lang, lang);
  assert.equal(first.model_shown, true);
  assert.equal(manifest.samples[1].model_shown, false);
  assert.equal(manifest.samples[1].lang, lang);
  assert(refs.startsWith(`formula-0001\tt17\t${first.latex}\n`));
  const ink = execFileSync("unzip", ["-p", zip, "formula-0001.inkml"], { encoding: "utf8" });
  assert(ink.includes(`<annotation type="truth">${first.latex}</annotation>`), "the InkML truth is what was shown");
  assert.deepEqual(errors, []);
  await context.close();
}

// Drawn numbers shown to everyone follow the page language; the ZIP keeps
// the text shown and the language, and the site's reader accepts it.
async function numbers(browser, root, lang) {
  const context = await browser.newContext({ locale: lang === "fr" ? "fr-FR" : "en-US", viewport: { width: 1100, height: 1000 } });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  await page.goto(new URL(`recognition/capture/?list=numbers&size=40&seed=7&lang=${lang}`, root).href);
  await page.check("#input-confirm");
  await page.click("#start");
  const items = await page.evaluate(async lang => {
    const { draw } = await import(new URL("../draw.js", location.href).href);
    return draw({ category: "numbers", language: lang, count: 40, seed: 7 });
  }, lang);
  const pad = page.locator("#pad");
  let written = null;
  for (const item of items) {
    const word = await page.innerText("#word");
    if (item.language === "und" && /^-?\d+[.,]\d+$/.test(item.text)) {
      const mark = lang === "fr" ? "," : ".";
      assert.equal(word, item.text.replace(/[.,]/, mark), `${lang}: ${item.id} ${item.text} shows as ${word}`);
      if (!written) {
        written = { id: item.id, text: word };
        await pad.scrollIntoViewIfNeeded();
        const box = await pad.boundingBox();
        await page.mouse.move(box.x + 60, box.y + 80);
        await page.mouse.down();
        await page.mouse.move(box.x + 140, box.y + 120, { steps: 4 });
        await page.mouse.up();
        await page.click("#confirm");
        continue;
      }
    }
    if (/^-?\d{1,3}( \d{3})+$/.test(item.text) && item.language === "und") {
      assert.equal(word, lang === "fr" ? item.text.replace(/ /g, " ") : item.text, `${lang}: ${item.id} thousands`);
    }
    await page.click("#skip");
  }
  assert(written, "the draw has a decimal number");
  const pending = page.waitForEvent("download");
  await page.click("#export");
  const zip = await (await pending).path();
  const manifest = JSON.parse(execFileSync("unzip", ["-p", zip, "manifest.json"], { encoding: "utf8" }));
  assert.equal(manifest.samples[0].prompt, written.text);
  assert.equal(manifest.samples[0].promptId, written.id);
  assert.equal(manifest.samples[0].lang, lang);
  const bytes = [...require("node:fs").readFileSync(zip)];
  const read = await page.evaluate(async bytes => {
    const { readCaptureZip } = await import(new URL("../demo/collection.mjs?v=3", location.href).href);
    const { samples } = await readCaptureZip(new Uint8Array(bytes));
    return { text: samples[0].text, lang: samples[0].lang };
  }, bytes);
  assert.deepEqual(read, { text: written.text, lang });
  await context.close();
}

(async () => {
  const root = process.argv[2] || "http://127.0.0.1:8000/";
  // Separator-free scores: 0,25 read as 0.25 is not exact, but counts apart.
  const { score } = await import(require("node:url").pathToFileURL(require("node:path").join(__dirname, "../evaluate/score.mjs")).href);
  const text = score([{ truth: "0,25", reading: "0.25" }, { truth: "12 500", reading: "12500" }, { truth: "3,14", reading: "3,14" }]);
  assert.equal(text.exact, 1);
  assert.equal(text.separatorFree, 3);
  const browser = await chromium.launch();
  try {
    for (const lang of ["en", "fr"]) {
      await maths(browser, root, lang);
      await numbers(browser, root, lang);
    }
    const page = await browser.newPage();
    await page.goto(new URL("recognition/evaluate/", root).href);
    const formula = await page.evaluate(async () => {
      const { scoreMaths } = await import(new URL("./maths.mjs", location.href).href);
      return scoreMaths([{ truth: "0 , 2 5", reading: "0 . 2 5" }, { truth: "x", reading: "y" }]);
    });
    assert.equal(formula.exact, 0);
    assert.equal(formula.separatorFree, 1);
    await page.close();
    console.log("Capture display: typeset formulas in STIX Two Math, U+2212, alttext, folded LaTeX, page-language decimals in prompts and ZIPs, handwritten version folded per prompt and model_shown, separator-free scores, in English and French.");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
