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
    assert.deepEqual(errors, []);
    console.log('Inputs overview: entry, images, responsive layout and French verified');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
