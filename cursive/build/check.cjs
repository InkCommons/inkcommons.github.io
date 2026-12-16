// Run against a local static server or a deployed copy of the site.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");

async function check(browser) {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.setDefaultTimeout(15000);
  await page.goto(process.argv[2] || "http://127.0.0.1:8000/");
  const links = page.locator('a[href="cursive/"]');
  assert.equal(await links.count(), 2);
  await links.first().click();
  await page.locator("#play").waitFor();
  const requests = [];
  page.on("request", (req) => requests.push(req.url()));
  async function launch() {
    const popup = page.waitForEvent("popup");
    await page.click("#project");
    const display = await popup;
    display.on("pageerror", (error) => errors.push(error.message));
    await display.locator("canvas").waitFor();
    assert.equal(await display.locator("body").innerText(), "");
    return display;
  }
  const display = await launch();
  const ink = (target) =>
    target.locator("canvas").evaluate((canvas) => {
      const { data } = canvas
        .getContext("2d")
        .getImageData(0, 0, canvas.width, canvas.height);
      let alpha = 0;
      for (let i = 3; i < data.length; i += 4) alpha += data[i];
      return alpha;
    });
  const input = page.locator("#text");
  await input.fill("");
  assert.equal(await ink(display), 0);
  assert.ok(await page.isDisabled("#play"));
  for (const phrase of [
    "« L’Œuvre d’Éloïse »\nÀ Noël, ça coûte 12,50 € !",
    "Æsir, ex æquo à L’Haÿ-les-Roses.",
    "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
    "ÉÈÊËÀÂÄÔÖÎÏÙÛÜÇŸ œ æ",
    "é".repeat(128),
  ]) {
    await input.fill(phrase);
    for (let i = 0; i < 5; i++) {
      await page.locator("#hands button").nth(i).click();
      assert.equal(await page.innerText("#message"), "");
      assert.ok((await ink(display)) > 0);
      assert.ok((await ink(page)) > 0);
    }
  }
  await input.fill("e\u0301cole");
  const school = await ink(display);
  await input.fill("école");
  assert.equal(await ink(display), school);
  await page.click("summary");
  await page.getByLabel("Maximum pressure").fill("0.12");
  assert.ok((await ink(display)) < school);
  await page.click("#reset");
  assert.equal(await ink(display), school);
  await page.check("#guide");
  assert.ok((await ink(display)) > school);
  await page.uncheck("#guide");
  await page.locator("#time").fill("0");
  assert.equal(await ink(display), 0);
  await page.click("#play");
  await page.waitForTimeout(300);
  await page.click("#play");
  const partial = await ink(display);
  assert.ok(partial > 0 && partial < school);
  await page.locator("#time").fill("1000");
  assert.equal(await ink(display), school);
  await input.fill("☃");
  assert.ok(await page.innerText("#message"));
  assert.equal(await ink(display), 0);
  await display.close();
  await page.waitForFunction(() =>
    document.querySelector("#project").textContent.startsWith("Open"),
  );
  await input.fill("école");
  const next = await launch();
  assert.equal(await ink(next), school);
  await next.close();
  await page.evaluate(() => (window.open = () => null));
  await page.click("#project");
  assert.ok(await page.innerText("#popup-error"));
  await input.fill("L’Haÿ");
  assert.ok((await ink(page)) > 0);
  assert.deepEqual(errors, []);
  assert.deepEqual(requests, []);
}

(async () => {
  const browser = await chromium.launch();
  try {
    await check(browser);
    console.log("Cursive player and second window passed");
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
