// Full screen on the demo's Formula type, without any model (runs in CI):
// the toggle (Formula only), the Fullscreen API and its CSS fallback, Esc
// and the button to leave, the pad and readings filling the screen side by
// side in landscape and stacked in portrait, Undo, Clear, Recognise and the
// guide choice reachable while full screen, and a tap on a touch tablet, in
// English and French.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");

const box = (page, selector) => page.locator(selector).evaluate(element => {
  const { x, y, width, height } = element.getBoundingClientRect();
  return { x, y, width, height };
});
const active = page => page.locator(".demo").evaluate(demo => demo.classList.contains("is-fullscreen"));
const apiElement = page => page.evaluate(() => document.fullscreenElement?.className ?? null);

// A few strokes, so the pad's Undo and Clear are enabled.
async function write(page) {
  await page.locator("#pad").scrollIntoViewIfNeeded();
  const pad = await box(page, "#pad");
  await page.mouse.move(pad.x + pad.width * 0.3, pad.y + pad.height * 0.5);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) await page.mouse.move(pad.x + pad.width * (0.3 + i * 0.02), pad.y + pad.height * (0.5 - (i % 2) * 0.05));
  await page.mouse.up();
}

async function reachable(page, viewport) {
  for (const selector of ["#undo", "#clear", "#recognise", "#formula-guides", "#fullscreen"]) {
    const { x, y, width, height } = await box(page, selector);
    assert(width > 0 && height > 0, `${selector} is shown`);
    assert(x >= 0 && y >= 0 && x + width <= viewport.width + 1 && y + height <= viewport.height + 1, `${selector} is on screen: ${JSON.stringify({ x, y, width, height })}`);
  }
}

async function landscapeAndPortrait(page, lang, labels, portrait = true) {
  const viewport = page.viewportSize();
  const button = page.locator("#fullscreen");
  assert.equal(await button.innerText(), labels.enter);
  assert.equal(await button.getAttribute("aria-pressed"), "false");
  const before = await box(page, "#pad");
  await write(page);
  await button.click();
  await page.waitForFunction(() => document.querySelector(".demo").classList.contains("is-fullscreen"));
  assert.equal(await button.innerText(), labels.exit);
  assert.equal(await button.getAttribute("aria-pressed"), "true");
  // The guide choice joins the pad's toolbar and still works.
  assert(await page.locator("#input .controls #formula-guides").isVisible());
  await page.selectOption("#formula-guides", "grid");
  assert.equal(await page.locator("#input .sheet").getAttribute("data-formula"), "grid");
  await page.selectOption("#formula-guides", "baseline");
  assert(await page.isEnabled("#undo"));
  assert(await page.isEnabled("#clear"));

  // Landscape: the pad fills most of the screen, the readings beside it.
  const pad = await box(page, "#pad");
  const results = await box(page, "#results");
  assert(pad.height > before.height, `${lang}: the pad grows (${before.height} → ${pad.height} px)`);
  assert(pad.height > viewport.height * 0.6, `${lang}: the pad fills the height (${pad.height} of ${viewport.height} px)`);
  assert(results.x > pad.x + pad.width - 1, `${lang}: readings beside the pad in landscape`);
  await reachable(page, viewport);

  if (!portrait) return;
  // Portrait: the readings below the pad, the pad as wide as the screen.
  await page.setViewportSize({ width: 820, height: 1180 });
  await page.waitForFunction(() => {
    const pad = document.querySelector("#pad").getBoundingClientRect();
    return document.querySelector("#results").getBoundingClientRect().y >= pad.bottom - 1;
  });
  const tall = await box(page, "#pad");
  assert(tall.width > 820 * 0.85, `${lang}: the pad spans the width in portrait (${tall.width} px)`);
  assert(tall.height > 1180 * 0.35, `${lang}: the pad keeps most of the height in portrait (${tall.height} px)`);
  await reachable(page, { width: 820, height: 1180 });
  // The ink is still drawn, and Clear empties the pad.
  assert.equal(await page.evaluate(() => document.querySelector("#pad").width > 0), true);
  await page.click("#clear");
  assert(await page.isDisabled("#undo"));
  await page.setViewportSize(viewport);
}

async function check(browser, root, lang, labels) {
  // 1. The Fullscreen API.
  const page = await browser.newPage({ locale: lang === "fr" ? "fr-FR" : "en-US", viewport: { width: 1280, height: 800 } });
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(new URL(`recognition/demo/?local&lang=${lang}`, root).href);
  assert(await page.isHidden("#fullscreen"), "no full screen outside the Formula type");
  await page.selectOption("#output-type", "formula");
  assert(await page.isVisible("#fullscreen"));
  // A full-screen window cannot be resized: portrait is checked below, with
  // the fallback and on the tablet.
  await landscapeAndPortrait(page, lang, labels, false);
  assert.equal(await apiElement(page), "demo is-fullscreen", `${lang}: the Fullscreen API holds the pad and readings`);
  // The button leaves.
  await page.click("#fullscreen");
  await page.waitForFunction(() => !document.fullscreenElement);
  assert.equal(await active(page), false);
  assert.equal(await page.locator("#formula-guides-field").evaluate(f => f.closest(".demo")), null, "the guide choice goes back");
  // Esc is the browser's own key for the API: it exits full screen, which
  // the page follows (a synthetic key press cannot exit it in a test).
  await page.click("#fullscreen");
  await page.waitForFunction(() => !!document.fullscreenElement);
  await page.evaluate(() => document.exitFullscreen());
  await page.waitForFunction(() => !document.querySelector(".demo").classList.contains("is-fullscreen"));
  assert.equal(await page.locator("#fullscreen").innerText(), labels.enter);
  assert.deepEqual(errors, []);
  await page.close();

  // 2. No Fullscreen API (iPhone Safari): the CSS fallback, left with Esc.
  const bare = await browser.newPage({ locale: lang === "fr" ? "fr-FR" : "en-US", viewport: { width: 1280, height: 800 } });
  bare.setDefaultTimeout(15000);
  bare.on("pageerror", error => errors.push(error.message));
  await bare.addInitScript(() => {
    delete Element.prototype.requestFullscreen;
    delete Element.prototype.webkitRequestFullscreen;
  });
  await bare.goto(new URL(`recognition/demo/?local&lang=${lang}&type=formula`, root).href);
  await landscapeAndPortrait(bare, lang, labels);
  assert.equal(await apiElement(bare), null);
  assert.equal(await bare.locator(".demo").evaluate(demo => getComputedStyle(demo).position), "fixed");
  assert.equal(await bare.evaluate(() => getComputedStyle(document.body).overflow), "hidden", "the page behind does not scroll");
  await bare.keyboard.press("Escape");
  assert.equal(await active(bare), false);
  assert.equal(await bare.evaluate(() => getComputedStyle(document.body).overflow), "visible");
  // Another type while full screen: it ends, and the toggle hides.
  await bare.click("#fullscreen");
  assert.equal(await active(bare), true);
  await bare.evaluate(() => {
    const type = document.querySelector("#output-type");
    type.value = "auto";
    type.dispatchEvent(new Event("change"));
  });
  assert.equal(await active(bare), false);
  assert(await bare.isHidden("#fullscreen"));
  assert.deepEqual(errors, []);
  await bare.close();

  // 3. A touch tablet in portrait: a tap enters and a tap leaves.
  const tablet = await browser.newContext({
    locale: lang === "fr" ? "fr-FR" : "en-US", viewport: { width: 820, height: 1180 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2,
  });
  const touch = await tablet.newPage();
  touch.setDefaultTimeout(15000);
  touch.on("pageerror", error => errors.push(error.message));
  await touch.goto(new URL(`recognition/demo/?local&lang=${lang}&type=formula`, root).href);
  await touch.tap("#fullscreen");
  await touch.waitForFunction(() => document.querySelector(".demo").classList.contains("is-fullscreen"));
  const pad = await box(touch, "#pad");
  const results = await box(touch, "#results");
  assert(results.y >= pad.y + pad.height - 1, `${lang}: readings below the pad on a portrait tablet`);
  await reachable(touch, { width: 820, height: 1180 });
  await touch.tap("#fullscreen");
  await touch.waitForFunction(() => !document.querySelector(".demo").classList.contains("is-fullscreen"));
  assert.deepEqual(errors, []);
  await tablet.close();
}

(async () => {
  const root = process.argv[2] || "http://127.0.0.1:8000/";
  const browser = await chromium.launch();
  try {
    await check(browser, root, "en", { enter: "Full screen", exit: "Exit full screen" });
    await check(browser, root, "fr", { enter: "Plein écran", exit: "Quitter le plein écran" });
    console.log("Formula full screen: API and fallback, Esc and button, landscape and portrait, touch tablet, in English and French.");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
