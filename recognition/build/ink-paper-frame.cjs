// Ink and paper share one coordinate frame (pad.js, paper.js): a stroke
// written along the first writing line and one along the Seyès margin stay
// on that line and that margin, within 1 px, when full screen is entered and
// left and when the window is resized, for Seyès, writing lines and grid, at
// a chosen lowercase height (the pad keeps its height, only more paper shows)
// and at the default one (the pad's height follows the window: ink and paper
// scale together). Evaluate, with a stand-in worker. Synthetic ink only.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");

const fakeWorker = `
self.onmessage = ({ data }) => {
  if ("local" in data) { self.postMessage({ ready: true }); return; }
  self.postMessage({ revision: data.revision, result: { candidates: [{ text: "ok", score: 1 }] },
    model: { id: "InkCommons/inkcommons-recognition-preview", revision: "local" }, decoding: {} });
};`;

// The paper's first baseline and writing start (the Seyès margin) in pad px,
// as paper.js draws them, and the ink: the mean row of the horizontal stroke
// (low on the pad) and the mean column of the vertical one (high on it).
function measure(page) {
  return page.evaluate(async () => {
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    const canvas = document.querySelector("#pad");
    const sheet = canvas.closest(".sheet");
    const { width, height } = canvas.getBoundingClientRect();
    const k = canvas.width / width;
    const lineX = sheet.querySelector(".ic-paper-baseline");
    const baseline = lineX ? Number(lineX.getAttribute("d").match(/^M0 ([\d.]+)/)[1]) : height * 0.7;
    const start = parseFloat(sheet.closest("section").style.getPropertyValue("--writing-start")) || 0;
    const { data } = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
    let row = 0, rows = 0, column = 0, columns = 0;
    for (let y = 0; y < canvas.height; y++) {
      for (let x = 0; x < canvas.width; x++) {
        if (data[(y * canvas.width + x) * 4 + 3] < 128) continue;
        if (y / k > height * 0.6) { row += y / k; rows++; } else if (y / k < height * 0.5) { column += x / k; columns++; }
      }
    }
    return { width, height, baseline, start, inkRow: row / rows, inkColumn: column / columns };
  });
}

async function write(page, { start, baseline }) {
  const box = await page.locator("#pad").boundingBox();
  const line = async (x0, y0, x1, y1) => {
    await page.mouse.move(box.x + x0, box.y + y0);
    await page.mouse.down();
    await page.mouse.move(box.x + x1, box.y + y1, { steps: 10 });
    await page.mouse.up();
  };
  // Along the first writing line, then down the margin (or the left of the pad).
  await line(box.width * 0.4, baseline, box.width * 0.7, baseline);
  const x = start || box.width * 0.2;
  await line(x, box.height * 0.1, x, box.height * 0.45);
}

async function check(browser, root, { paper, xheight, lang }) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: lang === "fr" ? "fr-FR" : "en-US" });
  await context.route(/\/recognition\/demo\/worker\.js/, route => route.fulfill({ contentType: "text/javascript", body: fakeWorker }));
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(new URL(`recognition/evaluate/?lang=${lang}&set=numbers&size=10&seed=3${xheight ? "&xheight=" + xheight : ""}`, root).href);
  await page.locator("#start:enabled").or(page.locator("#input-confirm")).first().waitFor();
  if (await page.locator("#input-confirm").count()) await page.check("#input-confirm");
  await page.click("#start");
  await page.selectOption("#guide-paper", paper);
  await page.locator("#pad").scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  const first = await measure(page);
  await write(page, first);
  const name = `${paper} ${xheight ? xheight + " px" : "default size"} ${lang}`;
  const onPaper = async step => {
    const m = await measure(page);
    assert(Math.abs(m.inkRow - m.baseline) <= 1, `${name}, ${step}: ink row ${m.inkRow} on the line at ${m.baseline}`);
    if (paper === "seyes") assert(Math.abs(m.inkColumn - m.start) <= 1, `${name}, ${step}: ink ${m.inkColumn} on the margin at ${m.start}`);
    else assert(Math.abs(m.inkColumn / m.height - first.width * 0.2 / first.height) <= 1 / m.height + 1e-3, `${name}, ${step}: the ink keeps its place from the left`);
    return m;
  };
  await onPaper("as written");
  await page.click("#fullscreen");
  await page.waitForFunction(() => document.querySelector("#session").classList.contains("is-fullscreen"));
  const inside = await onPaper("in full screen");
  await page.click("#fullscreen");
  await page.waitForFunction(() => !document.querySelector("#session").classList.contains("is-fullscreen"));
  await onPaper("after full screen");
  await page.setViewportSize({ width: 900, height: 900 });
  const narrow = await onPaper("in a narrower window");
  if (!xheight) assert(narrow.height < first.height - 20, `${name}: the default pad follows the window (${first.height} → ${narrow.height})`);
  else assert(Math.abs(inside.height - first.height) < 1, `${name}: a chosen size keeps the pad's height in full screen`);
  await page.setViewportSize({ width: 1280, height: 800 });
  await onPaper("back to the first window");
  assert.deepEqual(errors, []);
  await context.close();
}

(async () => {
  const root = process.argv[2] || "http://127.0.0.1:8000/";
  const browser = await chromium.launch();
  try {
    for (const paper of ["seyes", "lines", "grid"]) {
      for (const xheight of [80, null]) await check(browser, root, { paper, xheight, lang: paper === "seyes" ? "fr" : "en" });
    }
    console.log("Ink and paper: one frame through full screen and resizes, Seyès, writing lines and grid.");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
