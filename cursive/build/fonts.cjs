const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const { chromium } = require("playwright");

async function check(browser) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, colorScheme: "light" });
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const root = process.argv[2] || "http://127.0.0.1:8000/";
  await page.goto(new URL("cursive/fonts/", root).href);

  async function ready() {
    await page.waitForSelector("#download:enabled, #status.error");
    const status = await page.locator("#status").textContent();
    assert.ok(await page.isEnabled("#download"), status);
    const proof = await page.locator("#specimen").evaluate(async node => {
      const style = getComputedStyle(node);
      const font = "54px " + style.fontFamily;
      const faces = await document.fonts.load(font, node.textContent);
      const canvas = document.createElement("canvas");
      canvas.width = 1200;
      canvas.height = 160;
      const ctx = canvas.getContext("2d");
      ctx.font = font;
      ctx.fillText(node.innerText.split("\n")[0], 24, 100);
      const ink = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      return {
        family: style.fontFamily,
        loaded: document.fonts.check(font) && faces.some(face => face.status === "loaded"),
        pixels: ink.filter((x, i) => i % 4 === 3 && x > 64).length,
      };
    });
    assert.match(proof.family, /^InkPreview/);
    assert.ok(proof.loaded && proof.pixels > 200, JSON.stringify(proof));
    console.log(await page.inputValue("#preset"), status);
  }

  async function download() {
    const event = page.waitForEvent("download");
    await page.click("#download");
    const file = await event;
    const bytes = await fs.readFile(await file.path());
    assert.match(file.suggestedFilename(), /\.ttf$/);
    assert.equal(bytes.readUInt32BE(), 0x00010000);
    assert.ok(bytes.length > 10000);
    return bytes;
  }

  await ready();
  if (process.env.FONT_IMAGES) {
    for (const [name, scheme, width, height] of [
      ["light", "light", 1440, 1000], ["dark", "dark", 1440, 1000], ["mobile", "light", 390, 844],
    ]) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.setViewportSize({ width, height });
      if (width < 600) {
        await page.reload();
        await ready();
      }
      await page.waitForSelector('html[data-theme="' + scheme + '"]');
      await page.screenshot({path: process.env.FONT_IMAGES + "/fonts-page-" + name + ".png"});
    }
  }

  const options = await page.locator("#preset option").evaluateAll(nodes => nodes.map(n => n.value));
  assert.equal(options.length, 18);
  const samples = process.env.ALL_FONTS ? options.slice(1).concat("connected") :
    ["anglaise", "eduscol-2013-a", "eduscol-2013-b", "bold", "connected"];
  for (const preset of samples) {
    await page.selectOption("#preset", preset);
    await ready();
    assert.equal(new URLSearchParams(new URL(page.url()).hash.slice(1)).get("preset"), preset);
  }
  const original = await download();
  await page.fill("#specimen", "Écrire à Noël");
  await page.locator("#slant").fill("0.12");
  await ready();
  const changed = await download();
  assert.ok(!changed.equals(original), "Slant had no effect on the font");
  assert.match(page.url(), /slant=0.12/);
  assert.ok(!page.url().includes("No%C3%ABl"));
  await page.reload();
  await ready();
  assert.equal(await page.inputValue("#slant"), "0.12");
  assert.ok(changed.equals(await download()), "Shared settings changed the output");
  await page.click("#reset");
  await ready();
  assert.ok(original.equals(await download()), "Reset did not reproduce the preset");
  await page.setViewportSize({width: 360, height: 800});
  await page.evaluate(() => document.querySelectorAll("details").forEach(d => d.open = true));
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.deepEqual(errors, []);
}

(async () => {
  const browser = await chromium.launch();
  try { await check(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
