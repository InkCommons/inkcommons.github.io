// Aggregate-only handwriting study, served by just test at its own origin.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");

(async () => {
  const root = new URL(process.argv[2]);
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({locale:"en", colorScheme:"light"});
    const errors = [];
    page.setDefaultTimeout(15000);
    page.on("pageerror", e => errors.push(e.message));
    page.on("request", r => { if (new URL(r.url()).origin !== root.origin) errors.push(r.url()); });
    await page.goto(new URL("/recognition/", root).href);
    await page.locator('a[href="bimodal/"]').click();
    await page.locator("#study").waitFor();
    assert.match(await page.locator("#stats").innerText(), /2\.51%/);
    const data = await page.evaluate(async () => (await fetch("./results.json")).json());
    for (const d of [...data.batches,...data.stress]) {
      for (const m of Object.values(d.methods)) {
        assert(Math.abs(m.edits.reduce((a,b) => a+b,0)/3/d.characters-m.cer)<1e-6);
        for (const f of [m.auc,m.ap,m.prevalence]) assert(f>=0 && f<=1);
        if (!m.points) continue;
        assert.equal(m.points.length,101);
        assert.equal(m.points[100][3],null);
        for (let i=1;i<=100;i++) for (const j of [0,1]) assert(m.points[i][j]>=m.points[i-1][j]);
      }
    }
    for (const [width,scheme,lang] of [[1200,"light","en"],[375,"dark","fr"]]) {
      await page.setViewportSize({width,height:900});
      await page.emulateMedia({colorScheme:scheme});
      await page.locator('.lang-switch label:has(input[value="'+lang+'"])').click();
      await page.waitForFunction(l => document.documentElement.lang === l,lang);
      for (const i of [0,1,2]) {
        await page.selectOption("#batch",String(i));
        for (const key of Object.keys(data.batches[i].methods).slice(1)) {
          await page.selectOption("#method",key);
          for (const value of ["1","20","99"]) {
            await page.fill("#share",value);
            assert.equal(await page.locator("#study svg circle").count(),4);
            assert.match(await page.locator("#percent").innerText(),new RegExp("^"+value));
            assert(!/undefined|NaN|null/.test(await page.locator("#study").innerText()));
          }
        }
      }
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth>innerWidth),false);
      assert.deepEqual(await page.evaluate(() => [...window.InkCommonsI18n.missing]),[]);
    }
    assert.deepEqual(errors,[]);
    console.log("Bimodal study: all batches, controls, aggregates and locales passed");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
