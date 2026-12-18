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
  async function open(url) {
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(url);
    await page.locator("#play").waitFor();
    // startLink runs after the engine loads.
    await page.waitForFunction(() => linkDefaults !== null);
    return page;
  }
  const state = (page) => page.evaluate(() => ({ text: text.value, ...linkValues() }));
  const search = async (page) => new URLSearchParams(await page.evaluate(() => location.search));
  const clipboard = (page) => page.evaluate(() => navigator.clipboard.readText());
  try {
    // Every setting comes from the query, with invalid values ignored.
    let page = await open(at(
      "?text=Bonjour%0Ala%20plume&hand=eduscol-2013-a&handedness=both&crossbar=ltr,rtl" +
      "&position=above&rotation=20,-30&angle=999&accents=letter&dots=word&tbars=lift" +
      "&slant=0.2&width=abc&pressure=0.1,0.9&join=0.5&capitals=never&lift=1&nib=0" +
      "&paper=seyes&format=a4&zoom=width&speed=2&typing=0&paste=0&erase=0&cursive=1" +
      "&unknown=1&format2=x",
    ));
    let values = await state(page);
    assert.deepEqual(
      [values.text, values.hand, values.handedness, values.crossbar, values.position, values.rotation,
        values.angle, values.accents, values.dots, values.tbars, values.slant, values.width,
        values.pressure, values.join, values.capitals, values.lift, values.nib, values.paper,
        values.format, values.zoom, values.speed, values.typing, values.paste, values.erase, values.cursive],
      ["Bonjour\nla plume", "eduscol-2013-a", "both", "ltr,rtl", "above", "20,-30", "0", "letter", "word",
        "lift", "0.2", undefined, "0.1,0.9", "0.5", "never", "1", "0", "seyes", "a4", "width", "2", "0", "0", "0", "1"],
    );
    // Changing a setting rewrites the address with replaceState.
    const length = await page.evaluate(() => history.length);
    await page.selectOption("#speed", ".5");
    await page.locator("#view [data-view=right]").click();
    await page.waitForFunction(() => new URLSearchParams(location.search).get("speed") === "0.5");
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

    page = await open(at("?hand=nope&paper=zzz&rotation=999&slant=9&speed=3&lift=maybe"));
    values = await state(page);
    assert.equal(values.text, "InkCommons");
    assert.equal(values.hand, "anglaise");
    assert.equal(values.speed, "1");
    assert.equal(values.slant, undefined);
    assert.equal(values.rotation, "0");
    await page.locator("#count").waitFor();
    await page.click("#copy-link");
    await page.waitForFunction(() => $("#link-status").textContent);
    const copied = new URL(await clipboard(page));
    assert.equal(copied.searchParams.get("text"), "InkCommons");
    assert.equal(copied.hash, "");
    await page.close();

    // The player keeps its 128-character limit. An empty text is a blank sheet.
    page = await open(at("?text=" + "a".repeat(300)));
    assert.equal((await state(page)).text.length, 128);
    await page.close();
    page = await open(at("?text=&paper=lines&hand=ecole"));
    assert.equal((await state(page)).text, "");
    assert.equal(await page.evaluate(() => scene), null);
    assert.equal(await page.getAttribute("#preview", "aria-label"), "Blank sheet");
    await page.close();

    // A full-screen letter: several lines, written line by line, then Esc.
    page = await open(at("?text=" + encodeURIComponent(letter) + "&hand=ecole&paper=seyes&fullscreen=1&autoplay=1"));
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
    await reduced.waitForFunction(() => typeof linkDefaults !== "undefined" && linkDefaults && scene);
    assert.ok(await reduced.evaluate(() => elapsed === scene.end && frame === null));
    await reduced.close();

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
