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
  assert.equal(options.length, 21);
  const samples = process.env.ALL_FONTS ? options.slice(1).concat("connected") :
    ["anglaise", "ecole", "ecole-lined", "ecole-compact", "ecole-block", "ecole-block-compact", "eduscol-2013-a", "eduscol-2013-b", "bold", "connected"];
  for (const preset of samples) {
    await page.selectOption("#preset", preset);
    await ready();
    assert.equal(new URLSearchParams(new URL(page.url()).hash.slice(1)).get("preset"), preset);
    if (preset === "ecole") assert.equal(await page.inputValue("#lead_in"), "ecole");
    const plain = preset.startsWith("ecole-block") || /^(eduscol-2013|ecriture)-[ab]$/.test(preset);
    assert.equal(await page.inputValue("#capitals"), plain ? "plain" : "ornate");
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
  // Load each downloaded file as a fresh font without preview CSS. Compare
  // actual ink for a word start and a capital inside a word.
  async function capitalInk(bytes) {
    return page.evaluate(async encoded => {
      const data = Uint8Array.from(atob(encoded), c => c.charCodeAt(0));
      const face = await new FontFace("Downloaded", data).load();
      document.fonts.add(face);
      const canvas = document.createElement("canvas");
      canvas.width = 640;
      canvas.height = 160;
      const ctx = canvas.getContext("2d");
      const render = (family, text) => {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.font = "64px " + family;
        ctx.fillText(text, 24, 100);
        return canvas.toDataURL();
      };
      const preview = getComputedStyle(document.getElementById("specimen")).fontFamily;
      const samples = ["É", "aÉ", "PARIS"];
      const ink = samples.map(s => render(face.family, s));
      const matches = samples.every((s, i) => render(preview, s) === ink[i]);
      document.fonts.delete(face);
      return { ink, matches };
    }, bytes.toString("base64"));
  }
  await page.selectOption("#preset", "ecole-lined");
  await ready();
  const modes = {};
  for (const mode of ["ornate", "plain", "word"]) {
    if (mode !== "ornate") {
      await page.selectOption("#capitals", mode);
      await ready();
    }
    assert.equal(await page.inputValue("#capitals"), mode);
    const result = await capitalInk(await download());
    assert.ok(result.matches, mode + " preview differs from download");
    modes[mode] = result.ink;
  }
  assert.ok(modes.ornate[0] !== modes.plain[0]);
  assert.ok(modes.word[0] === modes.ornate[0]);
  assert.ok(modes.word[1] === modes.plain[1]);
  assert.ok(modes.word[2] !== modes.ornate[2] && modes.word[2] !== modes.plain[2]);
  assert.match(page.url(), /capitals=word/);
  await page.reload();
  await ready();
  assert.equal(await page.inputValue("#capitals"), "word");
  await page.selectOption("#preset", "eduscol-2013-a");
  await ready();
  assert.equal(await page.inputValue("#capitals"), "word");
  await page.click("#reset");
  await ready();
  assert.equal(await page.inputValue("#capitals"), "plain");
  // Author metadata: form fields, link, JSON and the downloaded name table.
  function names(bytes) {
    const count = bytes.readUInt16BE(4);
    let name;
    for (let i = 0; i < count; i++) {
      if (bytes.toString("latin1", 12 + 16 * i, 16 + 16 * i) === "name") name = bytes.readUInt32BE(20 + 16 * i);
    }
    const records = bytes.readUInt16BE(name + 2), strings = name + bytes.readUInt16BE(name + 4);
    const out = {};
    for (let i = 0; i < records; i++) {
      const r = name + 6 + 12 * i;
      const length = bytes.readUInt16BE(r + 8), offset = strings + bytes.readUInt16BE(r + 10);
      out[bytes.readUInt16BE(r + 6)] = bytes.subarray(offset, offset + length).swap16().toString("utf16le");
    }
    return out;
  }
  const base = names(original);
  assert.equal(base[0], "Copyright (c) 2026 Sébastien Celles");
  assert.equal(base[9], undefined);
  assert.ok(!page.url().includes("copyright_mode"));
  await page.click("#metadata summary");
  await page.fill("#designer", "Ada Example");
  await page.fill("#vendor_id", "EXa");
  await page.fill("#copyright", "© 2027 Ada & co");
  await page.fill("#version", "1.002");
  await page.fill("#created", "2027-01-02");
  await ready();
  assert.ok(await page.isHidden("#license"));
  let meta = names(await download());
  assert.equal(meta[0], base[0] + "; © 2027 Ada & co");
  assert.equal(meta[9], "Ada Example");
  assert.equal(meta[5], "Version 1.002");
  assert.match(meta[3], /^1\.002;EXa;/);
  assert.match(page.url(), /designer=Ada\+Example/);
  // Changing the preset keeps the author; the link restores it.
  await page.selectOption("#preset", "anglaise");
  await ready();
  assert.equal(await page.inputValue("#designer"), "Ada Example");
  await page.reload();
  await ready();
  assert.equal(await page.inputValue("#vendor_id"), "EXa");
  assert.ok(await page.locator("#metadata").evaluate(d => d.open));
  // Invalid values report the engine's message.
  await page.fill("#vendor_id", "EX!");
  await page.waitForSelector("#status.error");
  assert.match(await page.locator("#status").textContent(), /Vendor ID/);
  // JSON in, JSON out, and replace mode unlocks the license fields.
  await page.click("#metadata-show");
  assert.equal(JSON.parse(await page.inputValue("#metadata-json")).vendor_id, "EX!");
  await page.fill("#metadata-json", JSON.stringify({designer: "Bea", copyright: "© 2027 Bea", copyright_mode: "replace",
    license: "All rights reserved.", license_url: "https://example.org/license"}));
  await page.click("#metadata-apply");
  await ready();
  assert.ok(await page.isVisible("#license"));
  meta = names(await download());
  assert.equal(meta[0], "© 2027 Bea");
  assert.equal(meta[13], "All rights reserved.");
  assert.equal(meta[14], "https://example.org/license");
  assert.equal(meta[8], undefined);
  assert.deepEqual(await page.evaluate(() => InkFontGenerator.getMetadata().designer), "Bea");
  // A JSON parameter in the link expands to fields.
  await page.goto(new URL("cursive/fonts/#v=1&preset=ecole&metadata=" +
    encodeURIComponent(JSON.stringify({designer: "Cy", version: "3.1"})), root).href);
  await ready();
  assert.equal(await page.inputValue("#designer"), "Cy");
  meta = names(await download());
  assert.equal(meta[5], "Version 3.1");
  assert.match(page.url(), /designer=Cy&version=3.1|version=3.1/);
  assert.ok(!page.url().includes("metadata="));
  await page.setViewportSize({width: 360, height: 800});
  await page.evaluate(() => document.querySelectorAll("details").forEach(d => d.open = true));
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.deepEqual(errors, []);
}

(async () => {
  const browser = await chromium.launch();
  try { await check(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
