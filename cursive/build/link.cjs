// Deep links, encrypted text and the full-screen letter on the cursive page.
// Run with Playwright against the local server or the published site.
// Set LINK_SHOTS to a directory to save screenshots.
const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium } = require("playwright");

const letter =
  "Chère amie,\n\nJe vous écris depuis la campagne, où il fait très beau et où les oiseaux " +
  "chantent du matin au soir sans jamais se lasser de leurs mélodies.\n\nAmitiés,\nMarie";

(async () => {
  const browser = await chromium.launch();
  const root = new URL(process.argv[2] || "http://127.0.0.1:8000/cursive/");
  const at = (query) => new URL(query, root).href;
  const shots = process.env.LINK_SHOTS;
  const errors = [];
  const context = await browser.newContext({
    permissions: ["clipboard-read", "clipboard-write"],
    reducedMotion: "no-preference",
    viewport: { width: 1200, height: 800 },
  });
  async function open(url, denyFullscreen = false) {
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    // Without a gesture, browsers refuse real full screen: use the window.
    if (denyFullscreen)
      await page.addInitScript(() => {
        Element.prototype.requestFullscreen = () => Promise.reject(new TypeError("No gesture"));
      });
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(url);
    await ready(page);
    return page;
  }
  // Loading compiles the engine, and laying out a long letter runs the engine
  // over the whole text (several times for fit): CPU work that a busy machine
  // slows far more than a single action. Waits for either get this budget.
  const layout = { timeout: 60000 };
  // Ready: the engine loaded and startLink applied the whole link.
  const ready = (page) => page.waitForFunction(() => typeof linkReady !== "undefined" && linkReady, null, layout);
  const state = (page) => page.evaluate(() => ({ text: text.value, ...linkValues() }));
  const search = async (page) => new URLSearchParams(await page.evaluate(() => location.search));
  const clipboard = (page) => page.evaluate(() => navigator.clipboard.readText());
  try {
    // Every setting comes from the query, with invalid values ignored.
    let page = await open(at(
      "?text=Bonjour%0Ala%20plume&hand=eduscol-2013-a&handedness=both&crossbar=ltr,rtl" +
      "&position=above&paper=20,-30&angle=999&accents=letter&dots=word&tbars=lift" +
      "&slant=0.2&width=abc&pressure=0.1,0.9&join=0.5&capitals=never&lift=1&nib=0" +
      "&ruling=seyes&format=a4&zoom=width&speed=2&typing=0&paste=0&erase=0&cursive=1" +
      "&unknown=1&format2=x",
    ));
    let values = await state(page);
    assert.deepEqual(
      [values.text, values.hand, values.handedness, values.crossbar, values.position, values.paper,
        values.angle, values.accents, values.dots, values.tbars, values.slant, values.width,
        values.pressure, values.join, values.capitals, values.lift, values.nib, values.ruling,
        values.format, values.zoom, values.speed, values.typing, values.paste, values.erase, values.cursive],
      ["Bonjour\nla plume", "eduscol-2013-a", "both", "ltr,rtl", "above", "20,-30", "0", "letter", "word",
        "lift", "0.2", undefined, "0.1,0.9", "0.5", "never", "1", "0", "seyes", "a4", "width", "2", "0", "0", "0", "1"],
    );
    // Changing a setting rewrites the address with replaceState.
    const length = await page.evaluate(() => history.length);
    await page.selectOption("#speed", ".5");
    await page.locator("#view [data-view=right]").click();
    // The address is written 120 ms after a change, so under load once per
    // change: wait for the one after both.
    await page.waitForFunction(() => {
      const query = new URLSearchParams(location.search);
      return query.get("speed") === "0.5" && !query.has("handedness");
    });
    const query = await search(page);
    assert.equal(query.get("handedness"), null);
    assert.equal(query.get("text"), "Bonjour\nla plume");
    assert.equal(await page.evaluate(() => history.length), length);
    // Loading the rewritten address restores the same settings.
    const before = await state(page);
    const copy = await page.evaluate(() => location.href);
    page = await open(copy);
    assert.deepEqual(await state(page), before);
    // Copy link carries the text even when the address does not.
    await page.close();

    page = await open(at("?hand=nope&ruling=zzz&paper=999&slant=9&speed=3&lift=maybe"));
    values = await state(page);
    assert.equal(values.text, "InkCommons");
    assert.equal(values.hand, "anglaise");
    assert.equal(values.speed, "1");
    assert.equal(values.slant, undefined);
    assert.equal(values.paper, "0");
    assert.equal(values.ruling, "plain");
    await page.locator("#count").waitFor();
    await page.click("#copy-link");
    await page.waitForFunction(() => $("#link-status").textContent);
    const copied = new URL(await clipboard(page));
    assert.equal(copied.searchParams.get("text"), "InkCommons");
    assert.equal(copied.hash, "");
    await page.close();

    // A link's text keeps the field's 5000-character limit. An empty text is a blank sheet.
    page = await open(at("?text=" + "a".repeat(5100)));
    assert.equal((await state(page)).text.length, 5000);
    assert.ok(await page.evaluate(() => scene.rows.length > 1));
    await page.close();
    page = await open(at("?text=&ruling=lines&hand=ecole"));
    assert.equal((await state(page)).text, "");
    assert.equal(await page.evaluate(() => scene), null);
    assert.equal(await page.getAttribute("#preview", "aria-label"), "Blank sheet");
    await page.close();

    // A full-screen letter: several lines, written line by line, then Esc.
    page = await open(at("?text=" + encodeURIComponent(letter) + "&hand=ecole&ruling=seyes&fullscreen=1&autoplay=1"));
    assert.equal(await page.evaluate(() => text.value), letter.normalize("NFC"));
    assert.ok(await page.evaluate(() => document.documentElement.classList.contains("letter")));
    assert.ok((await page.evaluate(() => scene.rows.length)) >= 5);
    const box = await page.locator("#preview-window").boundingBox();
    assert.deepEqual([box.x, box.y, box.width, box.height], [0, 0, 1200, 800]);
    assert.ok(await page.locator("#letter-bar").isVisible());
    await page.waitForFunction(() => elapsed > 1500 && frame !== null);
    if (shots) await page.screenshot({ path: path.join(shots, "letter-fullscreen.png") });
    await page.click("#letter-play");
    assert.equal(await page.evaluate(() => frame), null);
    await page.keyboard.press("Escape");
    assert.ok(!(await page.evaluate(() => document.documentElement.classList.contains("letter"))));
    assert.ok(await page.locator("#letter-bar").isHidden());
    assert.equal((await search(page)).get("fullscreen"), null);
    await page.close();

    // A blank full-screen letter is ready for typing, and the pen writes live.
    page = await open(at("?text=&fullscreen=1&hand=ecole"));
    assert.equal(await page.evaluate(() => document.activeElement.id), "text");
    await page.keyboard.type("Bonjour");
    await page.waitForFunction(() => text.value === "Bonjour" && typing !== null);
    await page.close();

    // Reduced motion shows the finished letter at once.
    const reduced = await context.newPage();
    await reduced.emulateMedia({ reducedMotion: "reduce" });
    await reduced.goto(at("?text=" + encodeURIComponent(letter) + "&fullscreen=1&autoplay=1"));
    await ready(reduced);
    assert.ok(await reduced.evaluate(() => elapsed === scene.end && frame === null));
    await reduced.close();

    // Overflow: a long letter on window-sized sheets, as a roll, or fitted.
    const paragraph =
      "Je vous écris depuis la campagne, où il fait très beau et où les oiseaux chantent du matin au soir. ";
    const long = "Chère amie,\n\n" + paragraph.repeat(6) + "\n\n" + paragraph.repeat(5) + "\n\nAmitiés,\nMarie";
    const letterURL = (extra) => at("?text=" + encodeURIComponent(long) + "&hand=ecole&ruling=seyes&fullscreen=1&autoplay=1" + extra);
    // The progress letter at the current time.
    const progress = (page) =>
      page.evaluate(() => scene.points.filter((p) => p[3] <= elapsed).at(-1)?.[5] ?? 0);
    page = await open(letterURL(""), true);
    assert.ok(await page.evaluate(() => $("#letter-full").classList.contains("prompt") && !document.fullscreenElement));
    const pages = await page.evaluate(() => ({
      total: Math.round((scene.pixelsHigh + pageGap) / (sheet.height + pageGap)),
      width: sheet.width, height: sheet.height, rows: scene.rows.length,
      overflow: letterOverflow,
    }));
    assert.equal(pages.overflow, "page");
    assert.ok(pages.total >= 2, JSON.stringify(pages));
    // Window-sized sheets with the window's aspect ratio.
    assert.ok(Math.abs(pages.height / pages.width - 800 / 1200) < 0.01);
    assert.equal(await page.textContent("#letter-page"), "1 / " + pages.total);
    // Never scroll sideways.
    assert.ok(await page.evaluate(() => $("#preview-window").scrollWidth <= $("#preview-window").clientWidth));
    // Jump the running replay to the second sheet: the page turns.
    await page.waitForFunction(() => frame !== null);
    await page.evaluate(() => {
      const step = sheet.height + pageGap;
      const row = scene.rows.findIndex((r, i) => scene.baselines[i] >= step);
      elapsed = scene.rows[row].start - 30;
    });
    await page.waitForFunction((n) => $("#letter-page").textContent === "2 / " + n, pages.total);
    assert.ok(await page.evaluate(() => frame !== null));
    const top = () => page.evaluate(() => $("#preview-window").scrollTop);
    assert.ok((await top()) > 100);
    if (shots) await page.screenshot({ path: path.join(shots, "letter-page-2.png") });
    // Arrows turn pages and pause the pen.
    await page.keyboard.press("ArrowLeft");
    assert.equal(await page.textContent("#letter-page"), "1 / " + pages.total);
    assert.equal(await page.evaluate(() => frame), null);
    assert.equal(await top(), 0);
    await page.keyboard.press("PageDown");
    assert.equal(await page.textContent("#letter-page"), "2 / " + pages.total);
    await page.click("#letter-prev");
    assert.equal(await page.textContent("#letter-page"), "1 / " + pages.total);
    // A resize or rotation lays the letter out again at the same letter.
    await page.click("#letter-play");
    await page.waitForFunction(() => frame !== null);
    const reached = await progress(page);
    await page.setViewportSize({ width: 800, height: 1100 });
    await page.waitForFunction(() => sheet.height > sheet.width, null, layout);
    assert.ok(await page.evaluate(() => frame !== null));
    assert.ok(Math.abs((await progress(page)) - reached) <= 3);
    await page.setViewportSize({ width: 1200, height: 800 });
    await page.close();

    // Scroll keeps the pen's line in the upper third while it writes.
    page = await open(letterURL("&overflow=scroll"));
    assert.equal(await page.evaluate(() => [letterOverflow, sheet.height]).then(JSON.stringify), JSON.stringify(["scroll", null]));
    assert.ok(await page.locator("#letter-page").isHidden());
    await page.waitForFunction(() => frame !== null);
    const target = await page.evaluate(() => {
      const row = scene.rows.findLastIndex((r, i) => r.start !== undefined && i < scene.rows.length - 3);
      elapsed = scene.rows[row].start;
      return row;
    });
    await page.waitForFunction((row) => activeLine >= row, target);
    const pen = await page.evaluate(() => {
      const view = $("#preview-window");
      const ratio = paper.clientWidth / paper.width;
      return [scene.baselines[activeLine] * ratio - view.scrollTop, view.clientHeight];
    });
    assert.ok(pen[0] > 0 && pen[0] < pen[1] / 2, JSON.stringify(pen));
    if (shots) await page.screenshot({ path: path.join(shots, "letter-scroll.png") });
    await page.close();

    // Fit shrinks the writing onto one sheet, or falls back to pages.
    const pageWidth = pages.width;
    page = await open(at("?text=" + encodeURIComponent(paragraph.repeat(5)) + "&hand=ecole&fullscreen=1&overflow=fit"));
    const fitted = await page.evaluate(() => [letterOverflow, sheet.width, scene.pixelsHigh <= sheet.height]);
    assert.equal(fitted[0], "fit");
    assert.ok(fitted[1] > pageWidth && fitted[2], JSON.stringify(fitted));
    assert.ok(await page.locator("#letter-page").isHidden());
    if (shots) await page.screenshot({ path: path.join(shots, "letter-fit.png") });
    await page.close();
    page = await open(at("?text=" + encodeURIComponent(paragraph.repeat(19)) + "&fullscreen=1&overflow=fit"), true);
    // On a phone, the same letter would need writing below the minimum size.
    await page.setViewportSize({ width: 390, height: 700 });
    await page.waitForFunction(() => letterOverflow === "page", null, layout);
    assert.ok(await page.locator("#letter-note").isVisible());
    assert.equal((await search(page)).get("overflow"), "fit");
    if (shots) await page.screenshot({ path: path.join(shots, "letter-fit-fallback.png") });
    await page.close();

    // (a) Encrypted text with the key in the link.
    page = await open(at("?text=" + encodeURIComponent("Secret à garder") + "&hand=ronde"));
    await page.check("#link-encrypt");
    assert.ok(await page.locator('[data-link-note="key"]').isVisible());
    await page.click("#copy-link");
    await page.waitForFunction(() => $("#link-status").textContent);
    const keyed = new URL(await clipboard(page));
    assert.equal(keyed.searchParams.get("text"), null);
    assert.equal(keyed.searchParams.get("hand"), "ronde");
    assert.ok(!decodeURIComponent(keyed.href).includes("Secret"));
    const fragment = new URLSearchParams(keyed.hash.slice(1));
    assert.ok(fragment.get("c") && fragment.get("k"));
    await page.close();
    page = await open(keyed.href);
    await page.waitForFunction(() => text.value === "Secret à garder");
    await page.selectOption("#speed", "2");
    await page.waitForFunction(() => new URLSearchParams(location.search).get("speed") === "2");
    // The address keeps the encrypted form and never the clear text.
    assert.equal(await page.evaluate(() => location.hash), keyed.hash);
    assert.equal((await search(page)).get("text"), null);
    // Editing the text makes it the visitor's own and drops the stale payload.
    await page.locator("#text").press("End");
    await page.locator("#text").press("!");
    await page.waitForFunction(() => location.hash === "");
    assert.equal((await search(page)).get("text"), null);
    await page.close();

    // A tampered ciphertext fails authentication and shows nothing.
    const bytes = Buffer.from(fragment.get("c"), "base64url");
    bytes[bytes.length - 3] ^= 1;
    page = await open(at("?hand=ronde#c=" + bytes.toString("base64url") + "&k=" + fragment.get("k")));
    await page.waitForFunction(() => $("#message").textContent);
    assert.equal(await page.evaluate(() => [text.value, scene]).then(JSON.stringify), JSON.stringify(["", null]));
    await page.close();

    // (b) A passphrase, and the full-screen link built from encrypted text.
    page = await open(at("?text=" + encodeURIComponent(letter)));
    await page.check("#link-encrypt");
    await page.check('input[name="link-mode"][value="passphrase"]');
    assert.ok(await page.locator('[data-link-note="passphrase"]').isVisible());
    await page.click("#copy-link");
    await page.waitForFunction(() => $("#link-status").textContent);
    assert.match(await page.textContent("#link-status"), /passphrase/);
    await page.fill("#link-passphrase", "plume et encre");
    await page.click("#letter-link");
    await page.locator("#link-status a").waitFor();
    const locked = new URL(await clipboard(page));
    assert.equal(locked.searchParams.get("fullscreen"), "1");
    assert.equal(locked.searchParams.get("autoplay"), "1");
    assert.equal(locked.searchParams.get("text"), null);
    assert.equal(new URLSearchParams(locked.hash.slice(1)).get("k"), null);
    await page.close();
    page = await context.newPage();
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(locked.href);
    await page.locator("#unlock").waitFor();
    assert.equal(await page.evaluate(() => [text.value, scene]).then(JSON.stringify), JSON.stringify(["", null]));
    await page.fill("#unlock-passphrase", "wrong");
    await page.click('#unlock [type="submit"]');
    await page.waitForFunction(() => $("#unlock-error").textContent);
    assert.match(await page.textContent("#unlock-error"), /Wrong passphrase/);
    assert.equal(await page.evaluate(() => text.value), "");
    if (shots) await page.screenshot({ path: path.join(shots, "letter-passphrase.png") });
    await page.fill("#unlock-passphrase", "plume et encre");
    await page.click('#unlock [type="submit"]');
    await page.waitForFunction(() => text.value.startsWith("Chère amie") && frame !== null);
    assert.ok(await page.evaluate(() => document.documentElement.classList.contains("letter")));
    assert.ok((await page.evaluate(() => scene.rows.length)) >= 5);
    assert.equal(await page.evaluate(() => location.hash), locked.hash);
    await page.close();

    assert.deepEqual(errors, []);
    console.log("Query round trip, invalid values, empty text, full-screen letter and encrypted links passed.");
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
