// Prompt, pad, actions, settings in the order the hand moves, on every pad
// page: the pad keeps its own height in full screen (it follows its content,
// not the screen) and the block is centred; the prompt sits right above the
// pad, the primary action right under its right edge, the settings in a
// secondary row after them (also in keyboard order). A faint marker shows
// where to start, and the prompt lines up with the writing start after a
// Seyès margin. No horizontal scroll at 360 px. English and French, with a
// stand-in worker. Synthetic ink only.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");

// Prompt bottom to pad top, and pad bottom to the primary button's top.
const GAP = 48;

const fakeWorker = `
const model = { id: "InkCommons/inkcommons-recognition-preview", revision: "local" };
self.onmessage = ({ data }) => {
  if ("local" in data) { self.postMessage({ ready: true }); return; }
  self.postMessage({ revision: data.revision, result: { candidates: [{ text: "ok", score: 1 }] }, model, decoding: {} });
};`;

// Vertical gaps around the pad, and the order of prompt, pad, primary and settings.
function layout(page, { prompt, primary }) {
  return page.evaluate(({ prompt, primary }) => {
    const box = s => document.querySelector(s).getBoundingClientRect();
    const p = box(prompt), pad = box("#pad"), button = box(primary), settings = box("#pad-settings");
    const order = [prompt, "#pad", primary, "#pad-settings"].map(s => document.querySelector(s));
    const follows = order.every((el, i) => i === 0 || order[i - 1].compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING);
    return {
      above: pad.top - p.bottom, below: button.top - pad.bottom,
      // The primary action ends at the pad's right edge.
      right: Math.abs(button.right - pad.right),
      settingsBelow: settings.top >= button.bottom - 1, follows,
      padHeight: pad.height, viewport: innerHeight,
      top: p.top, bottom: Math.max(settings.bottom, button.bottom),
    };
  }, { prompt, primary });
}

async function evaluate(browser, root, lang) {
  const fr = lang === "fr";
  for (const viewport of [{ width: 1280, height: 800 }, { width: 2000, height: 1250 }]) {
    const context = await browser.newContext({ viewport, locale: fr ? "fr-FR" : "en-US" });
    await context.route(/\/recognition\/demo\/worker\.js/, route => route.fulfill({ contentType: "text/javascript", body: fakeWorker }));
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(new URL(`recognition/evaluate/?lang=${lang}&set=numbers&size=10&seed=3`, root).href);
    await page.locator("#start:enabled").or(page.locator("#input-confirm")).first().waitFor();
    if (await page.locator("#input-confirm").count()) await page.check("#input-confirm");
    await page.click("#start");
    // Seyès at 80 px, as in the maintainer's report.
    await page.selectOption("#guide-paper", "seyes");
    await page.click("#fullscreen");
    await page.waitForFunction(() => document.querySelector("#session").classList.contains("is-fullscreen"));
    await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    const name = `evaluate ${lang} ${viewport.width}×${viewport.height}`;
    const l = await layout(page, { prompt: "#task", primary: "#read" });
    assert(l.above >= 0 && l.above < GAP, `${name}: prompt to pad ${l.above}`);
    assert(l.below >= 0 && l.below < GAP, `${name}: pad to button ${l.below}`);
    assert(l.right < 2, `${name}: the primary action ends at the pad's right edge (${l.right})`);
    assert(l.settingsBelow && l.follows, `${name}: prompt, pad, actions, settings`);
    // The pad follows its content, not the screen: well under its height,
    // and the block is centred (the space stays around it).
    assert(l.padHeight < 0.6 * l.viewport, `${name}: pad ${l.padHeight} of ${l.viewport}`);
    const space = { top: l.top, bottom: l.viewport - l.bottom };
    assert(Math.abs(space.top - space.bottom) < 0.25 * l.viewport, `${name}: centred ${JSON.stringify(space)}`);
    // The Settings row is labelled in the page language.
    assert.equal(await page.getAttribute("#pad-settings", "aria-label"), fr ? "Réglages" : "Settings");
    // A faint marker on the first writing line, after the Seyès margin;
    // the prompt starts there too.
    const hint = await page.$eval(".pad-paper .ic-start-hint", path => path.getBoundingClientRect().left);
    const { start, promptLeft, padLeft } = await page.evaluate(() => ({
      start: parseFloat(getComputedStyle(document.querySelector("#task")).paddingInlineStart),
      promptLeft: document.querySelector("#task").getBoundingClientRect().left,
      padLeft: document.querySelector("#pad").getBoundingClientRect().left,
    }));
    assert(start > 0, `${name}: the prompt starts after the margin`);
    assert(hint >= padLeft + start - 1 && hint < padLeft + start + 20, `${name}: start marker ${hint} after ${padLeft + start}`);
    // Keyboard order: the pad's actions come before the settings.
    const tabOrder = await page.evaluate(() => [...document.querySelectorAll("#session section:first-child button, #session section:first-child select")]
      .filter(el => el.offsetParent).map(el => el.id).filter(Boolean));
    assert(tabOrder.indexOf("read") < tabOrder.indexOf("guide-paper"), `${name}: ${tabOrder}`);
    assert(tabOrder.indexOf("read") < tabOrder.indexOf("fullscreen"), `${name}: ${tabOrder}`);
    assert.deepEqual(errors, []);
    await context.close();
  }
}

async function demo(browser, root, lang) {
  for (const viewport of [{ width: 1280, height: 800 }, { width: 2000, height: 1250 }]) {
    const context = await browser.newContext({ viewport, locale: lang === "fr" ? "fr-FR" : "en-US" });
    const page = await context.newPage();
    await page.goto(new URL(`recognition/demo/?local&lang=${lang}&type=formula`, root).href);
    await page.click("#fullscreen");
    await page.waitForFunction(() => document.querySelector(".demo").classList.contains("is-fullscreen"));
    await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    const name = `demo ${lang} ${viewport.width}×${viewport.height}`;
    const l = await layout(page, { prompt: "#pad-title", primary: "#recognise" });
    assert(l.above >= 0 && l.above < GAP + 20, `${name}: heading to pad ${l.above}`);
    assert(l.below >= 0 && l.below < GAP, `${name}: pad to button ${l.below}`);
    assert(l.right < 2, `${name}: Recognise ends at the pad's right edge (${l.right})`);
    assert(l.settingsBelow && l.follows, `${name}: heading, pad, actions, settings`);
    assert(l.padHeight < 0.7 * l.viewport, `${name}: pad ${l.padHeight} of ${l.viewport}`);
    await context.close();
  }
}

// Capture, every mode: the primary action under the pad's right edge, the
// settings after it. No horizontal scroll on a narrow phone.
async function capture(browser, root, lang) {
  for (const [query, primary] of [["", "#confirm"], ["?set=2", "#confirm"], ["?set=multiline", "#confirm"]]) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: lang === "fr" ? "fr-FR" : "en-US" });
    const page = await context.newPage();
    await page.goto(new URL(`recognition/capture/${query}`, root).href);
    await page.locator(".lang-switch input[value=" + lang + "]").check();
    await page.locator("#input-method input[type=radio]").first().check();
    await page.click("#start");
    const name = `capture ${lang} ${query || "words"}`;
    const l = await layout(page, { prompt: "#task", primary });
    assert(l.right < 2, `${name}: Confirm ends at the pad's right edge (${l.right})`);
    assert(l.settingsBelow && l.follows, `${name}: prompt, pad, actions, settings`);
    await context.close();
  }
}

async function narrow(browser, root) {
  const context = await browser.newContext({ viewport: { width: 360, height: 740 }, locale: "fr-FR" });
  await context.route(/\/recognition\/demo\/worker\.js/, route => route.fulfill({ contentType: "text/javascript", body: fakeWorker }));
  const page = await context.newPage();
  const wide = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  await page.goto(new URL("recognition/evaluate/?lang=fr&set=numbers&size=10&seed=3", root).href);
  await page.locator("#start:enabled").or(page.locator("#input-confirm")).first().waitFor();
  if (await page.locator("#input-confirm").count()) await page.check("#input-confirm");
  await page.click("#start");
  assert(await wide() <= 0, `evaluate at 360 px: ${await wide()} px of horizontal scroll`);
  await page.click("#fullscreen");
  await page.waitForFunction(() => document.querySelector("#session").classList.contains("is-fullscreen"));
  assert(await page.$eval("#session", s => s.scrollWidth - s.clientWidth) <= 0, "evaluate full screen at 360 px");
  for (const query of ["", "?set=2", "?set=multiline"]) {
    await page.goto(new URL(`recognition/capture/${query}`, root).href);
    await page.locator("#input-method input[type=radio]").first().check();
    await page.click("#start");
    assert(await wide() <= 0, `capture ${query || "words"} at 360 px: ${await wide()} px of horizontal scroll`);
  }
  await page.goto(new URL("recognition/demo/?local&lang=fr", root).href);
  assert(await wide() <= 0, `demo at 360 px: ${await wide()} px of horizontal scroll`);
  await context.close();
}

(async () => {
  const root = process.argv[2] || "http://127.0.0.1:8000/";
  const browser = await chromium.launch();
  try {
    for (const lang of ["en", "fr"]) {
      await evaluate(browser, root, lang);
      await demo(browser, root, lang);
      await capture(browser, root, lang);
    }
    await narrow(browser, root);
    console.log("Pad layout: prompt, pad, actions and settings close together, in order, EN and FR, no scroll at 360 px.");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
