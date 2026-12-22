// Exercise the Inputs overview and its entry point without loading a model.
const assert = require('node:assert/strict');
const { chromium } = require("playwright");

(async () => {
  const root = new URL(process.argv[2] || 'http://127.0.0.1:8000/');
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ locale: 'en-US', reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(new URL('/', root).href);
    const link = page.locator('#formats a[href="inputs/"]');
    assert.equal(await link.count(), 1);
    await link.click();
    await page.waitForURL(new URL('/inputs/', root).href);
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 900 });
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `overflow at ${width}`);
      for (const image of await page.locator('main img').all()) {
        await image.scrollIntoViewIfNeeded();
        await image.evaluate(el => el.decode());
        assert(await image.evaluate(el => el.naturalWidth > 0));
      }
    }
    assert.equal(await page.locator('a[href="https://github.com/InkCommons/inputs"]').count(), 4);
    await page.getByRole('radio', { name: 'Français' }).check();
    await page.waitForFunction(() => document.documentElement.lang === 'fr');
    assert.match(await page.locator('h1').innerText(), /Écrivez/);
    assert.match(await page.locator('#platforms').innerText(), /plateformes/i);
    const player = page.locator("#gesture-examples");
    assert.equal(await page.innerText("#gestures"), "Gestes d’édition");
    const shifts = { space: 24, insert: 40, bridge: -39 };
    for (const key of ["short", "slanted", "vertical", "loop", ...Object.keys(shifts)]) {
      await player.locator("select").selectOption(key);
      await page.waitForFunction(() => !document.querySelector("#gesture-examples button").disabled);
      const link = player.locator("a");
      assert.equal(await link.getAttribute("download"), key + ".inkml");
      assert.match(decodeURIComponent(await link.getAttribute("href")), /<trace xml:id="gesture">/);
      const play = player.locator(":scope > div > button");
      await play.click();
      await page.waitForTimeout(200);
      await play.click();
      const path = player.locator(".gesture-path");
      const partial = await path.getAttribute("d");
      await page.waitForTimeout(100);
      assert.equal(await path.getAttribute("d"), partial);
      await play.click();
      await player.getByText("Rejouer", {exact: true}).waitFor();
      assert.equal(await player.locator("path").evaluateAll(nodes => nodes.filter(p => getComputedStyle(p).display !== "none").length), key === "loop" || shifts[key] ? 5 : 3);
      assert.equal(await player.locator("rect").isVisible(), key === "loop");
      assert.ok(await path.getAttribute("d") !== partial);
      if (shifts[key]) {
        const offset = await player.locator("path").nth(2).evaluate(path => path.transform.baseVal.getItem(0).matrix.e);
        assert.ok(Math.abs(offset - shifts[key]) < 0.001);
        assert.equal(await player.locator("path").first().getAttribute("transform"), null);
      }
    }
    await page.goto(new URL('/inputs/?gesture=insert#gestures', root).href);
    assert.equal(await player.locator("select").inputValue(), "insert");
    assert.equal(await player.locator(":scope > div > button").innerText(), "Lire");
    const shortcut = player.locator("[data-gesture=bridge]");
    await shortcut.hover();
    assert.equal(await player.locator("select").inputValue(), "bridge");
    assert.equal(await player.locator(":scope > div > button").innerText(), "Lire", "Reduce Motion prevents autoplay");
    await shortcut.click();
    assert.equal(await player.locator(":scope > div > button").innerText(), "Pause");
    assert.deepEqual(errors, []);
    console.log('Inputs overview: entry, images, responsive layout and French verified');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
