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
    console.log("Ornate capitals, word context, quotes and soft wraps passed.");
  } finally {
    await browser.close();
  }
})();
