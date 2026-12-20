// Every maths prompt of every list is typeset: the capture sets (1, 2, …),
// the Evaluate page's list, and any prompt module added later next to them.
// math-display.mjs returns null for MathML it does not trust, and a page
// then shows an empty space above its LaTeX: this check fails first.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");

const site = path.join(__dirname, "..", "..");
// Generated prompt modules: math-prompts*.js, math-eval-prompts.js, ….
const modules = ["recognition/capture", "recognition/evaluate"].flatMap(dir =>
  fs.readdirSync(path.join(site, dir)).filter(name => /^math-.*prompts.*\.js$/.test(name)).map(name => "/" + dir + "/" + name));

async function check(browser) {
  const root = process.argv[2] || "http://127.0.0.1:8000/";
  const page = await browser.newPage({ viewport: { width: 1152, height: 900 } });
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(new URL("recognition/capture/?lang=en", root).href);
  assert(modules.length >= 6, modules.join(" "));

  const report = await page.evaluate(async modules => {
    const { mathml } = await import("/recognition/math-display.mjs");
    const { sets } = await import("/recognition/capture/math-export.mjs?v=9");
    const lists = new Map(Object.entries(sets).map(([key, set]) => [set.prompts, "set " + key]));
    const unregistered = [];
    for (const file of modules) {
      const module = await import(file);
      if (!module.prompts?.some(prompt => prompt.mathml)) continue;
      // A prompt module the capture page cannot open is a list nobody writes.
      if (!lists.has(module.prompts)) unregistered.push(file);
      lists.set(module.prompts, lists.get(module.prompts) ?? file);
    }
    const blank = [], flat = [];
    let checked = 0;
    const box = document.createElement("div");
    document.body.append(box);
    for (const [prompts, name] of lists) {
      for (const prompt of prompts) {
        for (const lang of ["en", "fr"]) {
          checked++;
          const math = mathml(prompt.mathml, { lang, latex: prompt.latex, display: true });
          if (!math || !math.textContent.trim()) {
            blank.push(`${name} ${prompt.id} (${lang})`);
            continue;
          }
          box.replaceChildren(math);
          const size = math.getBoundingClientRect();
          if (size.width < 4 || size.height < 4) blank.push(`${name} ${prompt.id} (${lang}): ${size.width}x${size.height}`);
          // An arrow or bar over a group spans the whole group, not one letter.
          for (const over of math.querySelectorAll("mover, munder")) {
            const [base, mark] = [over.children[0].getBoundingClientRect(), over.children[1].getBoundingClientRect()];
            if (mark.width < 0.8 * base.width) flat.push(`${name} ${prompt.id} (${lang}): ${mark.width} over ${base.width}`);
          }
        }
      }
    }
    box.remove();
    return { checked, blank, flat, unregistered, accents: lists.size };
  }, modules);
  assert.deepEqual(report.unregistered, [], "prompt modules missing from math-export.mjs sets");
  assert.deepEqual(report.blank, [], "prompts without a typeset formula");
  assert.deepEqual(report.flat, [], "accents narrower than their group");
  assert(report.checked > 500, String(report.checked));

  // The page itself: step 7 of set 5 (sentences, then vectors and sets) shows
  // a typeset formula above the LaTeX of every prompt, the vectors included.
  await page.goto(new URL("recognition/capture/?lang=en&set=5&step=7", root).href);
  const sentences = await page.evaluate(() => import("/recognition/capture/math-prompts-v5.js")
    .then(m => m.prompts.filter(prompt => prompt.step === 7).map(prompt => prompt.mathml.includes("<mover"))));
  assert(sentences.filter(Boolean).length >= 3);
  await page.getByRole("radio", { name: "Other" }).check();
  await page.fill("#input-detail", "Mouse");
  await page.click("#start");
  for (const [index, vector] of sentences.entries()) {
    const math = await page.evaluate(() => {
      const math = document.querySelector("#formula-math math");
      return math && { text: math.textContent.trim(), over: math.querySelectorAll("mover").length, width: math.getBoundingClientRect().width };
    });
    assert(math && math.text && math.width > 4, "formula " + (index + 1) + " of step 7 is blank");
    assert.equal(math.over > 0, vector);
    if (index + 1 < sentences.length) await page.click("#skip");
  }
  assert.deepEqual(errors, []);
  console.log(`Maths prompts: ${report.checked / 2} prompts in ${report.accents} lists typeset in English and French, accents over their whole group.`);
}

(async () => {
  const browser = await chromium.launch();
  try { await check(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
