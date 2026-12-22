// Exercise site navigation with a local server or the published Pages URL.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");

async function check(browser) {
  const root = new URL(process.argv[2] || "http://127.0.0.1:8000/");
  const page = await browser.newPage({ colorScheme: "dark", reducedMotion: "reduce" });
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("response", r => {
    if (r.status() >= 400) errors.push(r.status() + " " + r.url());
  });
  const targets = new Map();
  const links = new Set();
  for (const route of ["", "inputs/", "cursive/", "cursive/fonts/", "cursive/opentype/", "cursive/writing-systems/",
    "cursive/atlas/", "generators/", "cursive/formulas/", "cursive/formulas/planches/", "core/", "papers/", "recognition/", "recognition/bimodal/", "recognition/progress/", "recognition/demo/", "recognition/capture/", "recognition/evaluate/", "recognition/path/", "recognition/school/", "obsidian/", "initials/", "initials/wall/", "methods/", ...["hands", "local", "atlas", "opentype", "icgs"]
      .map(name => "cursive/guides/" + name + "/")]) {
    const url = new URL(route, root);
    await page.goto(url.href);
    if (route === "obsidian/") {
      const listing = "https://community.obsidian.md/plugins/inkcommons";
      for (const section of [".obsidian-hero", "#install", ".closing"]) {
        assert(await page.locator(section + ' a[href="' + listing + '"]').isVisible(), section);
      }
      assert.doesNotMatch(await page.innerText("main"), /\b\d+\.\d+\.\d+\b/,
        "Keep release numbers and requirements on Obsidian Community");
    }
    if (route.startsWith("cursive/guides/")) {
      assert(await page.locator("article").innerText().then(s => s.length > 1500));
      assert.equal(await page.locator("html").getAttribute("data-theme"), "dark");
    }
    for (const width of [1152, 360]) {
      await page.setViewportSize({ width, height: 840 });
      if (route === "cursive/") {
        for (const study of ["fonts/", "opentype/", "writing-systems/", "atlas/", "formulas/"]) {
          const box = await page.locator('.explore a[href="' + study + '"]').boundingBox();
          assert(box && box.y + box.height < 840, study + " hidden at " + width);
        }
      }
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        route + " overflows at " + width);
    }
    targets.set(url.pathname, await page.locator("[id]").evaluateAll(nodes => nodes.map(n => n.id)));
    for (const href of await page.locator("a[href]").evaluateAll(nodes => nodes.map(n => n.href))) {
      const link = new URL(href);
      assert(!/\.md$/i.test(link.pathname), href);
      if (link.hostname === "github.com") {
        assert(!link.hash && !/\/(blob|tree)\//.test(link.pathname), href);
      }
      if (link.origin === root.origin) links.add(href);
    }
  }
  for (const href of links) {
    const { pathname, hash } = new URL(href);
    if (targets.has(pathname)) {
      if (hash) assert(targets.get(pathname).includes(hash.slice(1)), href);
    } else {
      assert(!pathname.endsWith("/"), "Untested page " + href);
      assert((await page.request.head(href)).ok(), href);
    }
  }
  await page.goto(new URL("cursive/guides/atlas/", root).href);
  await page.getByText("Kanji practice", { exact: true }).click();
  assert.equal(await page.locator("article:target").getAttribute("id"), "kanji-practice");
  await page.getByText("Collection guide", { exact: true }).click();
  await page.waitForURL(new URL("cursive/guides/atlas/", root).href);
  assert.deepEqual(errors, []);
  console.log(targets.size, "pages and", links.size, "internal destinations checked.");
}

(async () => {
  const browser = await chromium.launch();
  try { await check(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error.message.slice(0, 900)); process.exitCode = 1; });
