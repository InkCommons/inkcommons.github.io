const assert = require('node:assert/strict');
const { chromium } = require("playwright");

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
      await page.locator('#scale').waitFor();
      assert(await page.locator('figure polyline').evaluateAll(lines => lines.every(line => getComputedStyle(line).fill === 'none')));
      const stamps = await page.locator('th time').evaluateAll(nodes => nodes.map(n => Date.parse(n.dateTime)));
      assert.equal(stamps.length, 5);
      const positions = () => page.locator('figure').first().locator('circle').evaluateAll(nodes => nodes.map(n => n.cx.baseVal.value));
      const [x0, x1, x2] = await positions();
      const ratio = (stamps[1] - stamps[0]) / (stamps[2] - stamps[1]);
      assert(Math.abs((x1 - x0) / (x2 - x1) - ratio) < 0.00001);
      assert.match(await page.locator('figure').first().innerText(), /00:00/);
      assert.match(await page.locator('th time').first().textContent(), lang === 'fr' ? /déc/ : /Dec/);
      await page.locator('[value="milestones"] + span').click();
      assert.deepEqual(await positions(), [120, 340, 560]);
      assert.equal(await page.locator('figure .ticks text').count(), 0);
      await page.keyboard.press('ArrowLeft');
      assert.deepEqual(await positions(), [x0, x1, x2]);
      assert.match(await page.locator('main').innerText(), /3\.68%/);
      assert.match(await page.locator('main').innerText(), /0\.56%/);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      assert.deepEqual(await page.evaluate(() => [...window.InkCommonsI18n.missing]), []);
    }
    await page.route("**/progress/results.json*", route => route.fulfill({ status: 404, body: "missing" }));
    await page.reload();
    assert.equal(await page.locator("#scale").isVisible(), false);
    assert.equal(await page.locator("figure circle").count(), 9);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
