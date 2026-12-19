// The pad toolbar shared by every pad page: Undo stroke, Clear, the guide
// size, then the page's own actions. Guide size: default, presets, − and +,
// slider, persistence in localStorage across pages, ?xheight= deep links,
// guides redrawn with fixed ratios, ink not rescaled. Clear while a reading
// is pending (Evaluate and Adapt, with stand-in workers). Synthetic ink only.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");

const KEY = "inkcommons-pad-x-height";
const pages = {
  demo: { path: "recognition/demo/", actions: ["save-ink", "recognise"] },
  capture: { path: "recognition/capture/", actions: ["skip", "confirm"] },
  evaluate: { path: "recognition/evaluate/", actions: ["skip", "read"] },
  adapt: { path: "recognition/adapt/", actions: ["skip"] },
};

// Evaluate's worker: ready at once, every reading held for two seconds.
const slowEvaluate = `
self.onmessage = ({ data }) => {
  if ("local" in data) { self.postMessage({ ready: true }); return; }
  const { revision, outputType } = data;
  setTimeout(() => self.postMessage({ revision, outputType, result: { candidates: [{ text: "late", score: 0.9 }] },
    model: { id: "InkCommons/inkcommons-recognition-preview", revision: "local" }, decoding: {} }), 2000);
};`;
// Adapt's worker: starts at once, every comparison held for two seconds.
const slowAdapt = `
self.onmessage = ({ data }) => {
  const { action, revision } = data;
  if (action === "compare") {
    const reading = { text: "late", score: -1 };
    setTimeout(() => self.postMessage({ action, revision, base: reading, adapted: reading }), 2000);
  } else self.postMessage({ action, revision });
};`;

async function settle(page) {
  for (let last = null; ;) {
    const { y } = await page.locator("#pad").boundingBox();
    if (y === last && y >= 0) return;
    if (y === last) await page.locator("#pad").scrollIntoViewIfNeeded();
    last = y;
    await page.waitForTimeout(150);
  }
}

async function stroke(page, { x = 60, y = 0.5, width = 120 } = {}) {
  await settle(page);
  const box = await page.locator("#pad").boundingBox();
  await page.mouse.move(box.x + x, box.y + box.height * y);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) {
    await page.mouse.move(box.x + x + i * width / 12, box.y + box.height * y + 15 * Math.sin(i / 2));
  }
  await page.mouse.up();
}

// Pad height, the guides drawn by .sheet::before and the control's state.
function geometry(page) {
  return page.evaluate(() => {
    const pad = document.querySelector("#pad");
    const sheet = pad.closest(".sheet");
    const rect = pad.getBoundingClientRect(), outer = sheet.getBoundingClientRect();
    const style = getComputedStyle(sheet, "::before");
    const midline = outer.top + parseFloat(style.top) - rect.top + 1;
    const baseline = outer.bottom - parseFloat(style.bottom) - rect.top - 1;
    return {
      height: rect.height, midline, baseline,
      value: document.querySelector("#guide-value").textContent,
      slider: document.querySelector("#guide-size").value,
      preset: document.querySelector("#guide-preset").value,
    };
  });
}

// Rows of the pad holding ink, in CSS px from the pad's top.
function inkRows(page) {
  return page.evaluate(() => {
    const canvas = document.querySelector("#pad");
    const { data, width, height } = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
    let top = Infinity, bottom = -Infinity;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (data[(y * width + x) * 4 + 3] > 128) {
          top = Math.min(top, y);
          bottom = Math.max(bottom, y);
          break;
        }
      }
    }
    return { top: top / devicePixelRatio, bottom: bottom / devicePixelRatio };
  });
}

async function toolbar(page) {
  return page.$eval("#clear", clear => [...clear.parentElement.children]
    .filter(e => !e.hidden).map(e => e.id || e.className));
}

async function check(browser) {
  const root = process.argv[2] || "http://127.0.0.1:8000/";
  const url = path => new URL(path, root).href;
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await context.route(/\/recognition\/demo\/worker\.js/, route =>
    route.fulfill({ contentType: "text/javascript", body: slowEvaluate }));
  await context.route(/\/recognition\/adapt\/worker\.js/, route =>
    route.fulfill({ contentType: "text/javascript", body: slowAdapt }));
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));

  // The same toolbar, in the same order, on every pad page, in English and French.
  for (const [name, { path, actions }] of Object.entries(pages)) {
    await page.goto(url(path));
    assert.deepEqual(await toolbar(page), ["undo", "clear", "guide-size", ...actions], name);
    assert.equal(await page.innerText("#undo"), "Undo stroke", name);
    assert.equal(await page.innerText("#clear"), "Clear", name);
    assert.equal(await page.innerText(".guide-label"), "Lowercase height", name);
    assert.equal(await page.getAttribute("#undo", "title"), "Remove the last stroke (Ctrl+Z)", name);
    // Default: the responsive pad, x-height 26 % of its height.
    const g = await geometry(page);
    assert.equal(g.preset, "default", name);
    // Capture, Evaluate and Adapt show the pad after their setup step.
    if (g.height) {
      assert.equal(g.value, `${Math.round(g.height * 0.26)} px`, name);
      assert(Math.abs(g.baseline - g.midline - g.height * 0.26) < 2, `${name}: guides at 44 % and 70 %`);
    }
  }
  await page.evaluate(() => localStorage.setItem("inkcommons-language", "fr"));
  for (const [name, { path }] of Object.entries(pages)) {
    await page.goto(url(path));
    assert.equal(await page.innerText("#undo"), "Annuler le trait", name);
    assert.equal(await page.innerText("#clear"), "Tout effacer", name);
    assert.equal(await page.innerText(".guide-label"), "Hauteur des minuscules", name);
    assert.equal(await page.getAttribute("#guide-larger", "aria-label"), "Guides plus grands", name);
  }
  await page.evaluate(() => localStorage.removeItem("inkcommons-language"));

  // Demo: presets, − and +, slider. Guides follow with fixed ratios.
  await page.goto(url("recognition/demo/"));
  await page.selectOption("#guide-preset", "small");
  let g = await geometry(page);
  assert.equal(g.value, "32 px");
  assert(Math.abs(g.height - 32 / 0.26) < 1, `pad height ${g.height}`);
  assert(Math.abs(g.baseline - g.midline - 32) < 2, `x-height ${g.baseline - g.midline}`);
  assert(Math.abs(g.baseline - g.height * 0.7) < 2);
  await page.click("#guide-larger");
  assert.equal((await geometry(page)).value, "34 px");
  assert.equal((await geometry(page)).preset, "custom");
  await page.click("#guide-smaller");
  await page.click("#guide-smaller");
  assert.equal((await geometry(page)).value, "30 px");
  await page.locator("#guide-size").fill("80");
  g = await geometry(page);
  assert.equal(g.value, "80 px");
  assert.equal(g.preset, "large");
  assert(Math.abs(g.baseline - g.midline - 80) < 2);
  assert.equal(await page.evaluate(key => localStorage.getItem(key), KEY), "80");
  // Range ends: − and + stop there.
  await page.locator("#guide-size").fill("16");
  assert(await page.isDisabled("#guide-smaller"));
  await page.locator("#guide-size").fill("96");
  assert(await page.isDisabled("#guide-larger"));
  assert.equal((await geometry(page)).value, "96 px");
  await page.selectOption("#guide-preset", "medium");
  assert.equal(await page.innerText("#guide-note"), "", "no note without ink");

  // Ink is not rescaled: only the guides move. The saved InkML is unchanged.
  await stroke(page, { y: 0.45 });
  const before = await inkRows(page);
  const baseBefore = (await geometry(page)).baseline;
  const save = async () => {
    const download = page.waitForEvent("download");
    await page.click("#save-ink");
    const stream = await (await download).createReadStream();
    let text = "";
    for await (const chunk of stream) text += chunk;
    return text;
  };
  const ink = await save();
  await page.selectOption("#guide-preset", "large");
  const after = await inkRows(page);
  const baseAfter = (await geometry(page)).baseline;
  assert(Math.abs((after.bottom - after.top) - (before.bottom - before.top)) <= 1, "same ink height");
  assert(Math.abs((baseAfter - after.bottom) - (baseBefore - before.bottom)) <= 1, "same place over the baseline");
  assert.equal(await save(), ink);
  assert.equal(await page.innerText("#guide-note"), "Your ink stays as written: only the guides moved.");
  // Clear removes the ink and the note; Ctrl+Z undoes a stroke.
  await page.click("#clear");
  assert(await page.isDisabled("#clear"));
  assert.equal(await page.innerText("#guide-note"), "");
  assert.equal((await inkRows(page)).top, Infinity);
  await stroke(page);
  await page.keyboard.press("Control+z");
  assert(await page.isDisabled("#undo"));

  // Persistence: the choice holds on every pad page and after a reload.
  for (const { path } of Object.values(pages)) {
    await page.goto(url(path));
    g = await geometry(page);
    assert.equal(g.value, "80 px", path);
    assert(!g.height || Math.abs(g.height - 80 / 0.26) < 1, path);
    assert.equal(await page.evaluate(() => document.documentElement.style.getPropertyValue("--pad-height")), "307.692px");
  }
  // Deep links on Demo, Capture and Evaluate: for this visit, not remembered.
  for (const name of ["demo", "capture", "evaluate"]) {
    await page.goto(url(pages[name].path + "?xheight=40"));
    assert.equal((await geometry(page)).value, "40 px", name);
    assert.equal(await page.evaluate(key => localStorage.getItem(key), KEY), "80", name);
    await page.goto(url(pages[name].path + "?xheight=400"));
    assert.equal((await geometry(page)).value, "80 px", `${name}: out of range is ignored`);
  }
  // A change on a linked page keeps the address current.
  await page.goto(url("recognition/demo/?xheight=40&lang=fr"));
  await page.click("#guide-larger");
  assert.equal(new URL(page.url()).searchParams.get("xheight"), "42");
  assert.equal(new URL(page.url()).searchParams.get("lang"), "fr");
  await page.selectOption("#guide-preset", "default");
  assert(!new URL(page.url()).searchParams.has("xheight"));
  assert.equal(await page.evaluate(key => localStorage.getItem(key), KEY), null);

  // Capture: Clear and Ctrl+Z in the words mode.
  await page.goto(url("recognition/capture/?list=en"));
  await page.check("#input-confirm");
  await page.click("#start");
  await stroke(page);
  await stroke(page, { x: 220 });
  await page.keyboard.press("Control+z");
  assert(await page.isEnabled("#undo"));
  await page.click("#clear");
  assert(await page.isDisabled("#clear"));
  assert(await page.isDisabled("#confirm"));
  // And in the maths mode.
  await page.goto(url("recognition/capture/?list=math"));
  await page.check("#input-confirm");
  await page.click("#start");
  await stroke(page);
  await page.check("#shown");
  assert(await page.isEnabled("#confirm"));
  await page.click("#clear");
  assert(await page.isDisabled("#clear"));
  assert(await page.isDisabled("#confirm"));

  // Evaluate: Clear while the reading is pending drops it; the prompt stays.
  await page.goto(url("recognition/evaluate/?seed=5"));
  await page.getByText("Model ready.").waitFor();
  await page.check("#input-confirm");
  await page.click("#start");
  const word = await page.innerText("#word");
  await stroke(page);
  await page.click("#read");
  assert.equal(await page.innerText("#status"), "Reading…");
  assert(await page.isEnabled("#clear"));
  assert(await page.isDisabled("#undo"));
  await page.click("#clear");
  assert.equal(await page.innerText("#status"), "");
  assert(await page.isDisabled("#read"));
  assert(!await page.$eval("#pad", pad => pad.inert));
  await page.waitForTimeout(2300);
  assert.equal(await page.innerText("#word"), word, "the late reading is ignored");
  assert.equal(await page.innerText("#last"), "");
  assert.match(await page.innerText("#counts"), /^0 read/);
  // Writing again reads normally.
  await stroke(page);
  await page.click("#read");
  await page.locator("#last", { hasText: "was read as “late”" }).waitFor();

  // Adapt: Clear while the comparison is pending drops it and resets the result.
  await page.goto(url("recognition/adapt/"));
  await page.check("#input-confirm");
  await page.click("#start");
  await page.locator("#session").waitFor();
  await stroke(page);
  await stroke(page, { x: 220 });
  assert(await page.isEnabled("#clear"));
  await page.keyboard.press("Control+z");
  assert(await page.isEnabled("#undo"), "Ctrl+Z removes one stroke");
  await page.locator("#result", { hasText: "Reading" }).waitFor();
  await page.click("#clear");
  assert(await page.isDisabled("#clear"));
  assert.equal(await page.innerText("#result"), "");
  await page.waitForTimeout(2300);
  assert.equal(await page.innerText("#result"), "", "the late reading is ignored");
  assert.equal(await page.innerText("#tried"), "0");
  // After a reading, Clear stays next to Undo, as before it.
  await stroke(page);
  await page.locator("#result", { hasText: "late" }).waitFor();
  assert.deepEqual(await toolbar(page), ["undo", "clear", "guide-size", "skip"]);
  await page.click("#clear");
  assert.equal(await page.innerText("#result"), "");
  assert(await page.locator("#actions").isHidden());

  await page.screenshot({ path: process.env.PAD_SCREENSHOT || "/dev/null" }).catch(() => {});
  assert.deepEqual(errors, []);
  await context.close();
}

(async () => {
  const browser = await chromium.launch();
  try {
    await check(browser);
    console.log("pad toolbar: ok");
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
