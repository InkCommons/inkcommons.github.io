// The optional cursive copy of a prompt (recognition/cursive-prompt.js) on
// the capture and evaluate pages: off by default, the engine loaded only
// when it is turned on, the choice remembered, words, held-out lines and
// texts written, formulas left as they were, a note for a character the
// engine does not write, and nothing of it in the export. Synthetic mouse
// strokes only.
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { chromium } = require("playwright");

const read = path => JSON.parse(execFileSync("python3", ["-c", `
import json, sys, zipfile
with zipfile.ZipFile(sys.argv[1]) as archive:
    print(json.dumps({f: archive.read(f).decode() for f in archive.namelist()}))
`, path], { encoding: "utf8" }));

const ready = "#cursive-prompt:is([data-state=ready], [data-state=unavailable])";
// The drawn rows: their count and the first path, to tell prompts apart.
const ink = page => page.$eval("#cursive-prompt", box => ({
  state: box.dataset.state, rows: box.querySelectorAll(".cursive-line").length,
  svgs: box.querySelectorAll("svg").length, hidden: box.hidden,
  path: box.querySelector("path")?.getAttribute("d") ?? "",
  aria: [...box.querySelectorAll("svg")].every(svg => svg.getAttribute("aria-hidden") === "true"),
}));

async function start(page) {
  await page.locator("#input-method input[value=trackpad]").check();
  if (!await page.isChecked("#input-confirm")) await page.check("#input-confirm");
  await page.click("#start");
}

async function capture(browser, root) {
  const page = await browser.newPage({ locale: "en-US", viewport: { width: 1152, height: 900 } });
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const engine = [];
  page.on("request", request => { if (request.url().includes("engine-wasm.mjs")) engine.push(request.url()); });
  await page.goto(new URL("recognition/capture/?set=line-heldout&split=test", root).href);
  const { prompts, list } = await page.evaluate(() => import("./line-heldout-prompts.js")
    .then(m => ({ prompts: m.prompts, list: m.list })));
  const shown = prompts.filter(p => p.split === "test");
  await start(page);

  // Off by default: the toggle only, unpressed, and no engine download.
  assert.equal(await page.innerText("#cursive-toggle"), "Also show in cursive");
  assert.equal(await page.getAttribute("#cursive-toggle", "aria-pressed"), "false");
  assert.equal(await page.getAttribute("#cursive-toggle", "aria-controls"), "cursive-prompt");
  assert(await page.isHidden("#cursive-prompt"));
  assert.deepEqual(engine, []);

  // On: the line in cursive under the printed one, hidden from screen readers.
  await page.click("#cursive-toggle");
  assert.equal(await page.getAttribute("#cursive-toggle", "aria-pressed"), "true");
  await page.waitForSelector(ready);
  const first = await ink(page);
  assert.equal(first.state, "ready");
  assert.equal(first.rows, 1);
  assert(first.svgs >= 1 && first.path.startsWith("M") && first.aria);
  assert.equal(engine.length, 1);
  assert.equal(await page.evaluate(() => localStorage.getItem("inkcommons-cursive-prompt")), "on");
  assert.equal(await page.innerText("#word"), shown[0].text);

  // Write and confirm the first line, skip the second: the next one is drawn.
  const pad = page.locator("#pad");
  await pad.scrollIntoViewIfNeeded();
  const b = await pad.boundingBox();
  await page.mouse.move(b.x + 40, b.y + 80);
  await page.mouse.down();
  await page.mouse.move(b.x + 200, b.y + 90, { steps: 4 });
  await page.mouse.up();
  await page.check("#shown");
  await page.click("#confirm");
  await page.waitForFunction(text => document.getElementById("word").textContent === text, shown[1].text);
  await page.waitForSelector(ready);
  const second = await ink(page);
  assert.equal(second.state, "ready");
  assert.notEqual(second.path, first.path);
  await page.click("#skip");

  // The export is the same as without the copy: no flag, the same prompt list.
  await page.check("#licence");
  await page.check("#evaluation");
  const pending = page.waitForEvent("download");
  await page.click("#export");
  const files = read(await (await pending).path());
  const manifest = JSON.parse(files["manifest.json"]);
  assert.deepEqual(Object.keys(manifest), ["version", "kind", "prompts", "split", "language", "device", "input",
    "units", "contributor", "licence", "publishable", "writer", "confirmation", "samples"]);
  assert.deepEqual(manifest.prompts, { list: "inkcommons-line-heldout", version: 1, sha256: list.sha256 });
  assert.equal(manifest.samples.length, 1);
  for (const [name, body] of Object.entries(files)) assert(!/cursive/i.test(body), `${name} mentions the cursive copy`);

  // Remembered: on after a reload, drawn at the first prompt.
  await page.goto(new URL("recognition/capture/?set=multiline", root).href);
  await start(page);
  assert.equal(await page.getAttribute("#cursive-toggle", "aria-pressed"), "true");
  await page.waitForSelector(ready);
  const text = await page.$$eval("#lines-prompt .prompt-line", rows => rows.length);
  const lines = await ink(page);
  assert.equal(lines.state, "ready");
  assert.equal(lines.rows, text);

  // Formulas keep their own display: no toggle.
  await page.goto(new URL("recognition/capture/", root).href);
  await page.selectOption("#list", "math");
  await start(page);
  assert(await page.isVisible("#formula-math"));
  assert(await page.isHidden("#cursive-toggle"));
  assert(await page.isHidden("#cursive-prompt"));

  // Powers and units now render. An unsupported character still gets a note.
  await page.goto(new URL("recognition/capture/?list=custom", root).href);
  await page.fill("#custom", "x² ± 2 µA\nx☃\nsoc");
  await start(page);
  await page.waitForSelector(ready);
  assert.equal((await ink(page)).state, "ready");
  assert.ok((await ink(page)).path);
  await page.click("#skip");
  await page.waitForSelector("#cursive-prompt[data-state=unavailable]");
  assert.equal((await ink(page)).state, "unavailable");
  assert.equal(await page.innerText("#cursive-prompt"), "This prompt has a character the cursive model doesn’t write.");
  await page.click("#skip");
  await page.waitForFunction(() => document.getElementById("word").textContent === "soc");
  await page.waitForSelector("#cursive-prompt[data-state=ready]");
  await page.click("#cursive-toggle");
  assert.equal(await page.getAttribute("#cursive-toggle", "aria-pressed"), "false");
  assert(await page.isHidden("#cursive-prompt"));
  assert.equal(await page.evaluate(() => localStorage.getItem("inkcommons-cursive-prompt")), "off");
  assert.deepEqual(errors, []);
  await page.close();
}

async function evaluate(browser, root) {
  const context = await browser.newContext({ locale: "fr-FR", viewport: { width: 1152, height: 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(new URL("recognition/evaluate/", root).href);
  await page.evaluate(() => {
    localStorage.setItem("inkcommons-language", "fr");
    localStorage.setItem("inkcommons-cursive-prompt", "on");
  });
  await page.goto(new URL("recognition/evaluate/?set=words", root).href);
  await start(page);
  assert.equal(await page.innerText("#cursive-toggle"), "Afficher aussi en cursive");
  assert.equal(await page.getAttribute("#cursive-toggle", "aria-pressed"), "true");
  await page.waitForSelector(ready);
  assert.equal((await ink(page)).state, "ready");
  assert.deepEqual(errors, []);
  await context.close();
}

(async () => {
  const root = process.argv[2] || "http://127.0.0.1:8000/";
  const browser = await chromium.launch();
  try {
    await capture(browser, root);
    await evaluate(browser, root);
    console.log("Cursive prompt: off by default, loaded on demand, remembered, words, lines and texts drawn, formulas unchanged, nothing exported, on the capture and evaluate pages.");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
