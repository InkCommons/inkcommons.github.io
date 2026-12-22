const assert = require("node:assert/strict");
const { chromium } = require("playwright");

(async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ reducedMotion: "reduce" });
    await page.goto(process.argv[2] || "http://127.0.0.1:8000/cursive/");
    await page.locator("#play").waitFor();
    await page.click("summary");
    assert.equal(await page.inputValue("#capitals"), "0");
    await page.fill("#text", "ChatGPT répond à Alice. « André écrit. »");
    async function strokes(mode) {
      await page.selectOption("#capitals", mode);
      return page.evaluate(() => {
        const input = document.querySelector("#text").value;
        const rows = layout(input, 0).rows;
        return Array.from(input, (_, i) => {
          const row = rows.findLast((r) => r.offset <= i);
          return row.ink.filter((p) => p[5] === i - row.offset).length;
        });
      });
    }
    const sentence = await strokes("0");
    const word = await strokes("1");
    const always = await strokes("2");
    const never = await strokes("3");
    const source = await page.inputValue("#text");
    for (const [letter, ornate] of [["Chat", true], ["GPT", false], ["Alice", false], ["André", true]]) {
      const i = source.indexOf(letter);
      assert.notEqual(always[i], never[i]);
      assert.equal(sentence[i], (ornate ? always : never)[i]);
      assert.equal(word[i], (letter === "GPT" ? never : always)[i]);
    }
    await page.fill("#text", "LED TP1 5 V ± 2 µA");
    assert.deepEqual(await strokes("2"), await strokes("3"));
    await page.fill("#text", "Alice ".repeat(18).trim());
    const a = await strokes("0");
    const plain = await strokes("3");
    const offsets = await page.evaluate(() =>
      layout(document.querySelector("#text").value, 0).rows.map((r) => r.offset),
    );
    assert.ok(offsets.length > 1);
    for (const i of offsets.slice(1)) assert.equal(a[i], plain[i]);
    await page.click("#reset");
    assert.equal(await page.inputValue("#capitals"), "0");
    const alphabet = Array.from("ABCDEFGHIJKLMNOPQRSTUVWXYZ").join(" ");
    await page.selectOption("#sample", alphabet);
    assert.equal(await page.inputValue("#text"), alphabet);
    assert.equal(await page.inputValue("#capitals"), "2");
    assert.ok(await page.isVisible("#school"));
    const ornament = await strokes("2");
    const block = await strokes("3");
    for (let i = 0; i < alphabet.length; i += 2) {
      assert.ok(ornament[i] && block[i], alphabet[i]);
      assert.notEqual(ornament[i], block[i], alphabet[i]);
    }
    await page.fill("#text", "Lu l p");
    const profiles = {};
    for (const value of ["lined", "compact", "block", "block-compact"]) {
      await page.selectOption("#school", value);
      assert.ok(await page.isChecked("#seyes"));
      assert.ok(await page.isDisabled("#capitals"));
      profiles[value] = await page.evaluate(() => {
        const points = scene.rows[0].ink;
        return {
          joined: points.find(p => p[5] === 1)[4],
          height: -Math.min(...points.filter(p => p[5] === 3).map(p => p[1])),
          depth: Math.max(...points.filter(p => p[5] === 5).map(p => p[1])),
        };
      });
      const { joined, height, depth } = profiles[value];
      const compact = value.endsWith("compact");
      assert.equal(joined, value.startsWith("block") ? 0 : 1);
      assert.ok(Math.abs(height / 0.42 - (compact ? 2 : 3)) < 0.2, value);
      assert.ok(Math.abs(depth / 0.42 - (compact ? 1 : 2)) < 0.2, value);
    }
    await page.fill("#text", "Pierre");
    for (const profile of ["lined", "compact"]) {
      await page.selectOption("#school", profile);
      const initial = await page.evaluate(() => {
        const points = scene.rows[0].ink;
        const p = points.filter(point => point[5] === 0);
        const starts = p.flatMap((point, i) => point[4] ? [] : [i]);
        return {
          strokes: starts.length,
          leftFoot: p[starts[1] - 1]?.[0] < p[0][0],
          raisedBowl: p.slice(starts[1]).every(point => point[1] < -0.25),
          lift: points.find(point => point[5] === 1)[4] === 0,
        };
      });
      assert.deepEqual(initial, { strokes: 2, leftFoot: true, raisedBowl: true, lift: true }, profile);
    }
    await page.selectOption("#school", "block-compact");
    await page.waitForFunction(() => new URL(location.href).searchParams.get("school") === "block-compact");
    await page.reload();
    await page.waitForFunction(() => document.getElementById("school").value === "block-compact");
    assert.ok(await page.isChecked("#seyes"));
    await page.locator("#hands button").first().click();
    assert.ok(await page.isHidden("#school"));
    assert.ok(await page.isEnabled("#capitals"));
    console.log("Ornate capitals, word context, quotes and soft wraps passed.");
  } finally {
    await browser.close();
  }
})();
