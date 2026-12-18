// Serve the ignored model directory as described in README.md.
// Debug mode of the demo with synthetic ink: letter boxes, a delayed
// accent, the normalised ink, frames, the score table and timings.
// Set DEBUG_SHOTS to a directory to keep screenshots.
const assert = require("node:assert/strict");
const { mkdirSync } = require("node:fs");
const { join } = require("node:path");
const { chromium } = require("playwright");
const { ete } = require("./ink.cjs");

const shots = process.env.DEBUG_SHOTS;
if (shots) mkdirSync(shots, { recursive: true });
const shot = (page, name) => shots && page.screenshot({ path: join(shots, name + ".png"), fullPage: true });

// « été » with the first accent written after the whole word: e, t stem,
// t bar, e, then both accents. The recogniser moves the late accent back.
function late() {
  const [e1, accent1, stem, bar, e2, accent2] = ete();
  return [e1, stem, bar, e2, accent1, accent2];
}

async function draw(page, strokes) {
  const pad = page.locator("#pad");
  await pad.scrollIntoViewIfNeeded();
  const { x, y } = await pad.boundingBox();
  for (const [[startX, startY], ...rest] of strokes) {
    await page.mouse.move(x + startX, y + startY);
    await page.mouse.down();
    for (const [dx, dy] of rest) await page.mouse.move(x + dx, y + dy);
    await page.mouse.up();
  }
}

const painted = locator => locator.evaluate(canvas => {
  const { data } = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
  for (let i = 3; i < data.length; i += 4) if (data[i]) return true;
  return false;
});

async function check(browser) {
  const root = process.argv[2] || "http://127.0.0.1:8000/";
  const context = await browser.newContext({ locale: "en-US", viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const toggle = page.locator("#debug-mode");
  const panel = page.locator("#debug");
  const content = page.locator("#debug-content");
  const readings = page.locator("#candidates bdi");

  await page.goto(new URL("recognition/demo/?local", root).href);
  await page.getByText(/Readings update/).waitFor();
  // Off by default: no panel, no overlay, nothing asked of the recogniser.
  assert.equal(await toggle.isChecked(), false);
  assert(await panel.isHidden());
  assert(await page.locator("#debug-overlay").isHidden());

  await page.selectOption("#language", "fr");
  await page.getByText(/Readings update/).waitFor();
  await draw(page, late());
  await readings.first().waitFor();
  const plain = await page.locator("#candidates li").allInnerTexts();

  await page.getByText("Debug mode", { exact: true }).click();
  assert.equal(await page.evaluate(() => localStorage.getItem("inkcommons-recognition-debug")), "on");
  await content.waitFor();
  // The debug run returns the same readings and scores.
  assert.deepEqual(await page.locator("#candidates li").allInnerTexts(), plain);
  const best = await readings.first().textContent();
  assert.equal(best, "été");

  // Letters, and the accent written last, read with the first é.
  assert.deepEqual(await page.locator(".debug-chip").allTextContents(), [...best]);
  assert.match(await page.locator("#debug-marks").textContent(), /Stroke 5 was written after its word and is read right after stroke 1\./);
  assert(await painted(page.locator("#debug-overlay")));
  assert(await painted(page.locator("#debug-normal")));
  assert(await painted(page.locator("#debug-strip")));
  assert.match(await page.locator("#debug-normal").getAttribute("aria-label"), /^Normalised ink: \d+ points, estimated slant -?[\d.]+°$/);
  assert.match(await page.locator(".debug-estimate").textContent(), /display estimates: the model does not use them/);

  // Highlight a letter from its button, by pointer or keyboard.
  const chip = page.locator(".debug-chip").nth(1);
  await chip.hover();
  assert.equal(await chip.getAttribute("aria-pressed"), "true");
  await page.mouse.move(0, 0);
  assert.equal(await chip.getAttribute("aria-pressed"), "false");
  await chip.focus();
  await page.keyboard.press("Enter");
  assert.equal(await chip.getAttribute("aria-pressed"), "true");
  await shot(page, "debug-letter");
  await page.keyboard.press("Enter");

  // Hovering the pad over a letter's ink highlights it too.
  await page.locator("#pad").scrollIntoViewIfNeeded();
  const pad = await page.locator("#pad").boundingBox();
  await page.mouse.move(pad.x + 110, pad.y + 100);
  assert.equal(await chip.getAttribute("aria-pressed"), "true");
  await page.mouse.move(0, 0);

  // Frames: pointer on the strip, then the keyboard slider.
  const strip = page.locator("#debug-strip");
  await strip.scrollIntoViewIfNeeded();
  const box = await strip.boundingBox();
  const info = page.locator("#debug-frame-info");
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height / 2);
  assert.match(await info.textContent(), /^Frame \d+ of \d+: blank [\d.]+ · best characters .+ · stroke \d+, samples [\d–]+\.$/);
  await shot(page, "debug-frame");
  await page.mouse.move(0, 0);
  await page.locator("#debug-frame").focus();
  await page.keyboard.press("End");
  const [, last, count] = (await info.textContent()).match(/^Frame (\d+) of (\d+)/);
  assert.equal(last, count);

  // Score terms: same candidates, same scores, totals that add up.
  const rows = await page.locator("#debug-candidates tbody tr").evaluateAll(trs => trs.map(tr =>
    [...tr.children].map(cell => cell.textContent)));
  const list = await page.locator("#candidates li").evaluateAll(lis => lis.map(li =>
    [li.querySelector("bdi").textContent, li.querySelector("span").textContent]));
  assert.deepEqual(rows.map(row => row.slice(0, 2)), list);
  for (const [, , total, ...terms] of rows) {
    const sum = terms.map(Number).reduce((a, b) => a + b, 0);
    assert(Math.abs(sum - Number(total)) < 0.03, `terms ${terms} do not add up to ${total}`);
  }
  const model = await page.locator("#debug-model").innerText();
  assert.match(model, /inkcommons\/m27b-numeric-special/);
  assert.match(model, /133 classes including blank, 133 allowed/);
  assert.match(model, /Beam of 4/);
  const timings = await page.locator("#debug-timings dd").allTextContents();
  assert.equal(timings.length, 8);
  assert(timings.every(text => /^\d+\.\d\d ms$/.test(text)), timings.join());
  await shot(page, "debug-light");

  // Number mode masks letters: 11 allowed columns with the blank.
  await page.selectOption("#output-type", "number");
  await content.waitFor();
  await page.waitForFunction(() => /allowed/.test(document.querySelector("#debug-model").textContent)
    && !/133 allowed/.test(document.querySelector("#debug-model").textContent));
  assert.match(await page.locator("#debug-model").innerText(), /Read as\s+number/);
  await page.selectOption("#output-type", "auto");
  await content.waitFor();

  // The choice survives a reload. Turning it off hides everything again.
  await page.reload();
  await page.getByText(/Readings update/).waitFor();
  assert(await toggle.isChecked());
  assert(await panel.isVisible());
  await page.locator("#sample").click();
  await content.waitFor();

  // Dark theme on a narrow screen: readable, no page overflow.
  await page.getByRole("radio", { name: "Dark" }).check();
  await page.setViewportSize({ width: 360, height: 800 });
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert(await painted(page.locator("#debug-overlay")));
  // The score table keeps its headers and scrolls sideways.
  assert(await page.locator("#debug-candidates thead th").last().isVisible());
  assert.equal(await page.locator("#debug-candidates tbody td").first().evaluate(td => getComputedStyle(td).display), "table-cell");
  await shot(page, "debug-dark-mobile");
  await page.setViewportSize({ width: 1280, height: 900 });
  await toggle.uncheck();
  assert(await panel.isHidden());
  assert(await page.locator("#debug-overlay").isHidden());
  assert.equal(await page.evaluate(() => localStorage.getItem("inkcommons-recognition-debug")), "off");
  await readings.first().waitFor();

  // French interface.
  const french = await (await browser.newContext({ locale: "fr-FR" })).newPage();
  french.on("pageerror", error => errors.push(error.message));
  await french.goto(page.url());
  await french.getByText(/La lecture se met à jour/).waitFor();
  await french.getByText("Mode debug", { exact: true }).click();
  await french.locator("#sample").click();
  await french.locator("#debug-content").waitFor();
  assert.match(await french.locator(".debug-estimate").textContent(), /estimations d’affichage : le modèle ne les utilise pas/);
  assert.match(await french.locator("#debug-timings").innerText(), /Réseau de neurones/);
  await shot(french, "debug-french");

  assert.deepEqual(errors, []);
  console.log("Debug mode: letter boxes, late accent, frames, scores, timings, storage, themes and French passed.");
}

(async () => {
  const browser = await chromium.launch();
  try { await check(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
