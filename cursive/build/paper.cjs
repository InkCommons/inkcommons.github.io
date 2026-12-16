const assert = require("node:assert/strict");
const { chromium } = require("playwright");

async function check(browser) {
  const url = new URL(process.argv[2] || "http://127.0.0.1:8000/cursive/");
  const page = await browser.newPage({ viewport: { width: 360, height: 800 }, colorScheme: "dark" });
  page.setDefaultTimeout(7500);
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(new URL("#seyes", url).href);
  await page.locator("#guide").waitFor();
  assert(await page.isChecked("#seyes"));
  assert.equal(await page.inputValue("#text"), "Émilie écrit vite");
  assert.match(await page.locator('#hands [aria-pressed="true"]').innerText(), /École/);
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));

  // Looking at the transparent pixels on a blank sheet isolates the ruling.
  await page.check("#cursive-input");
  await page.fill("#text", "");
  const popup = page.waitForEvent("popup");
  await page.click("#project");
  const display = await popup;
  async function coverage(target, selector) {
    return target.locator(selector).evaluate(canvas => {
      const { width, height } = canvas;
      const data = canvas.getContext("2d").getImageData(0, 0, width, height).data;
      let count = 0;
      for (let i = 3; i < data.length; i += 4) if (data[i]) count++;
      return count;
    });
  }
  for (const paper of ["", "lines", "seyes", "squares"]) {
    await page.check('#guide input[value="' + paper + '"]');
    for (const [view, selector] of [[page, "#preview"], [page, "#writing"], [display, "canvas"]]) {
      assert.equal((await coverage(view, selector)) > 0, Boolean(paper), paper + " " + selector);
    }
  }
  await display.close();
  await page.goto(url.href);
  await page.reload();
  await page.locator("#guide").waitFor();
  assert(await page.isChecked('#guide input[value="squares"]'));
  await page.goto(new URL("../obsidian/#live-preview", url).href);
  for (const id of ["regular", "cursive", "mixed", "seyes"]) {
    await page.click('label[for="display-' + id + '"]');
    const shot = page.locator(".note-views figure:visible img");
    assert.equal(await shot.count(), 1);
    await shot.evaluate(img => img.decode());
    assert.equal(await shot.getAttribute("src"), "../assets/obsidian/" + id + ".png");
  }
  await page.locator("#examples img").evaluate(img => img.decode());
  assert.deepEqual(errors, []);
  console.log("Paper, projection, saved choices and Live Preview comparison passed.");
}

(async () => {
  const browser = await chromium.launch();
  try { await check(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
