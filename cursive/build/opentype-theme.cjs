// Test the published study against a local server or GitHub Pages.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const path = require("node:path");

async function check(browser) {
  const root = process.argv[2] || "http://127.0.0.1:8000/";
  const url = new URL("cursive/opentype/", root).href;
  const page = await browser.newPage({
    colorScheme: "dark",
    viewport: { width: 1120, height: 980 },
  });
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  const radio = mode => page.getByRole("radio", { name: mode, exact: true });
  const capture = async name => {
    if (process.env.SCREENSHOTS) await page.screenshot({
      path: path.join(process.env.SCREENSHOTS, name + ".png"), fullPage: true,
    });
  };
  async function palette(theme) {
    await page.waitForFunction(t => document.documentElement.dataset.theme === t, theme);
    await page.waitForSelector("#play:enabled");
    const result = await page.evaluate(() => {
      const css = selector => getComputedStyle(document.querySelector(selector));
      const rgb = color => color.match(/\d+/g).slice(0, 3).map(Number);
      function luminance(color) {
        const [r, g, b] = rgb(color).map(x => x / 255)
          .map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      }
      function contrast(a, b) {
        const x = luminance(a), y = luminance(b);
        return (Math.max(x,y) + 0.05) / (Math.min(x,y) + 0.05);
      }
      const ratios = {};
      for (const selector of ["body", "p", "#sample", "#seed", "#examples",
        ".theme-switch input:checked + span", ".theme-switch input:not(:checked) + span",
        ".styles input:checked + span", ".styles input:not(:checked) + span",
        "#count", "#steps span", "#play", "#next", "footer a"]) {
        let node = document.querySelector(selector);
        const color = getComputedStyle(node).color;
        while (getComputedStyle(node).backgroundColor === "rgba(0, 0, 0, 0)") node = node.parentElement;
        ratios[selector] = contrast(color, getComputedStyle(node).backgroundColor);
      }
      // Thin strokes are antialiased. Allow rounding when reading partially covered pixels.
      const color = css("body").color;
      ratios.canvas = contrast(color, css("#sheet").backgroundColor);
      const [r,g,b] = rgb(color);
      const painted = ["#type", "#ink"].map(selector => {
        const c = document.querySelector(selector);
        const pixels = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
        let count = 0;
        for (let i=0; i<pixels.length; i+=4) {
          if (pixels[i+3] >= 180 && Math.abs(pixels[i]-r) <= 2 &&
              Math.abs(pixels[i+1]-g) <= 2 && Math.abs(pixels[i+2]-b) <= 2) count++;
        }
        return count;
      });
      return { ratios, painted, scheme: css("html").colorScheme };
    });
    assert.equal(result.scheme, theme);
    for (const [label,ratio] of Object.entries(result.ratios)) {
      assert(ratio >= 4.5, theme + " " + label + " contrast " + ratio);
    }
    assert(result.painted.every(n => n > 100), JSON.stringify(result.painted));
    return Math.min(...Object.values(result.ratios));
  }

  await page.goto(url);
  assert(await radio("System").isChecked());
  const dark = await palette("dark");
  await capture("opentype-dark");
  await page.emulateMedia({ colorScheme: "light" });
  const light = await palette("light");
  await capture("opentype-light");
  await page.locator("#seek").evaluate(s => {
    s.value = s.max * 0.65;
    s.dispatchEvent(new Event("input"));
  });
  const time = await page.inputValue("#seek");
  await radio("Dark").check();
  await palette("dark");
  assert.equal(await page.inputValue("#seek"), time);
  await page.click("#play");
  await radio("Light").check();
  await palette("light");
  assert.equal(await page.textContent("#play"), "Pause");
  assert(Number(await page.inputValue("#seek")) >= Number(time));
  await page.emulateMedia({ colorScheme: "dark" });
  await page.reload();
  await palette("light");
  assert(await radio("Light").isChecked());

  await page.goto(new URL("cursive/", root).href);
  assert(await radio("Light").isChecked());
  await radio("Dark").check();
  await page.locator('a[href="opentype/"]').click();
  await palette("dark");
  assert(await radio("Dark").isChecked());
  await page.setViewportSize({width: 360, height: 900});
  for (const name of ["System", "Dark", "Light"]) {
    const label = radio(name).locator("..").locator(":scope > span");
    assert(await label.evaluate(e => parseFloat(getComputedStyle(e).fontSize) >= 12));
  }
  assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
  await radio("System").check();
  await capture("opentype-mobile");
  await page.emulateMedia({ colorScheme: "light" });
  await palette("light");
  assert.deepEqual(errors, []);
  console.log("Theme checks passed. Minimum contrast across sampled elements", {dark, light});
}

(async () => {
  const browser = await chromium.launch();
  try { await check(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error.message.slice(0, 600)); process.exitCode = 1; });
