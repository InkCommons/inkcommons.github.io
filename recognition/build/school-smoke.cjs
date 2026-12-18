// Local only. The demo part needs the ignored preview bundle (see README).
const assert = require("node:assert/strict");
const { mkdirSync, readFileSync } = require("node:fs");
const { join } = require("node:path");
const { chromium } = require("playwright");
const { drawEte } = require("./ink.cjs");

async function check(browser) {
  const root = process.argv[2] || "http://127.0.0.1:8000/";
  const page = await browser.newPage({ locale: "fr-FR", viewport: { width: 1200, height: 900 } });
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const shot = async name => {
    const dir = process.env.SCHOOL_SHOTS;
    if (!dir) return;
    mkdirSync(dir, { recursive: true });
    await page.screenshot({ path: join(dir, name + ".png"), fullPage: true });
  };
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  await page.goto(new URL("recognition/school/", root).href);
  await page.waitForSelector(".play");
  await page.context().setOffline(true);
  await page.selectOption(".speed select", "0.25");
  await page.click(".play");
  await page.getByRole("button", { name: "Pause" }).click();
  assert.equal(await page.innerText(".play"), "Reprendre");
  await page.selectOption("#hand", "eduscol-2013-b");
  for (const [index, stroke] of [[0, 1], [1, 1], [2, 1], [0, 2], [1, 2], [2, 2]]) {
    await page.click(".step");
    assert.equal(await page.locator(".letters span").nth(index).getAttribute("aria-current"), "true");
    assert.equal(await page.innerText(".position"), `${"été"[index]} · trait ${stroke} sur 2`);
    if (index === 0 && stroke === 2) await shot("ecole-b");
  }
  assert(await page.isDisabled(".step"));
  assert.equal(await page.innerText(".play"), "Rejouer");
  const pending = page.waitForEvent("download");
  await page.click(".download");
  const download = await pending;
  const xml = readFileSync(await download.path(), "utf8");
  assert(xml.includes("été") && xml.includes("eduscol-2013-b"));
  await page.selectOption("#prompt", "élève");
  assert.equal(await page.inputValue("#reference"), "élève");
  await page.fill("#reference", "🐝");
  await page.click("#choose-word button");
  await page.waitForSelector(".error");
  assert(await page.isHidden(".download"));
  await page.fill("#reference", "école");
  await page.press("#reference", "Enter");
  await page.waitForSelector(".play");
  for (const hand of await page.locator("#hand option").evaluateAll(options => options.map(o => o.value))) {
    await page.selectOption("#hand", hand);
    await page.waitForSelector(".play");
    assert.equal(await page.innerText(".letters"), "école");
  }
  await page.selectOption("#hand", "ecole");
  await page.getByRole("radio", { name: "Sombre" }).check();
  await page.setViewportSize({ width: 360, height: 800 });
  await page.click(".step");
  assert(await fits());
  await shot("mobile");
  await page.getByRole("radio", { name: "Clair" }).check();
  await page.setViewportSize({ width: 1200, height: 900 });
  await page.context().setOffline(false);

  await page.goto(new URL("recognition/demo/?local", root).href);
  await page.getByText(/La lecture se met à jour/).waitFor();
  await drawEte(page);
  await page.waitForSelector("#confirm");
  assert.equal(await page.inputValue("#reference"), "été");
  await shot("confirmation");
  await page.click("#confirm button");
  await page.waitForSelector("#alignment");
  await page.click(".step");
  assert.equal(await page.innerText("#pad-title"), "Votre geste");
  await shot("paired");
  await page.click("#back");
  await page.fill("#reference", "bonjour");
  await page.click("#confirm button");
  await page.waitForSelector(".play");
  assert.equal(await page.innerText(".letters"), "bonjour");
  assert(await page.isHidden("#input"));
  await page.click("#back");
  await page.click("#clear");
  assert(await page.isHidden("#confirm"));
  await page.click("#sample");
  await page.click("#confirm button");
  await page.waitForSelector(".play");
  assert(await page.isHidden("#input"));
  assert.deepEqual(errors, []);
  console.log("Offline school controls, download, mobile layout and demo replay passed.");
}

(async () => {
  const browser = await chromium.launch();
  try { await check(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
