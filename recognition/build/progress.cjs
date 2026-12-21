const assert = require('node:assert/strict');
const { chromium } = require('playwright');

(async () => {
  const root = new URL(process.argv[2]);
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ locale: 'en' });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('request', r => { if (new URL(r.url()).origin !== root.origin) errors.push(r.url()); });
    await page.goto(new URL('/recognition/', root).href);
    await page.locator('a[href="progress/"]').click();
    for (const [width, scheme, lang] of [[1200, 'light', 'en'], [375, 'dark', 'fr']]) {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme: scheme });
      await page.locator('.lang-switch label:has(input[value="' + lang + '"])').click();
      await page.waitForFunction(l => document.documentElement.lang === l, lang);
      assert.equal(await page.locator('svg[role="img"]').count(), 2);
      assert.equal(await page.locator('table').count(), 2);
      assert.match(await page.locator('main').innerText(), /3\.68%/);
      assert.match(await page.locator('main').innerText(), /0\.56%/);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      assert.deepEqual(await page.evaluate(() => [...window.InkCommonsI18n.missing]), []);
    }
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
