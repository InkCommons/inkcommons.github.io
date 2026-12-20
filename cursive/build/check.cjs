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
  assert.equal(await links.count(), 1, "the Gesture pillar links to the cursive player");
  await links.first().click();
  await page.locator("#play").waitFor();
  const requests = [];
  page.on("request", (req) => requests.push(req.url()));
  async function launch() {
    const popup = page.waitForEvent("popup");
    await page.click("#project");
    const display = await popup;
    display.on("pageerror", (error) => errors.push(error.message));
    await display.locator("canvas:not(#writing)").waitFor();
    assert.equal(await display.locator("body").innerText(), "");
    return display;
  }
  const display = await launch();
  const ink = (target) =>
    target.locator("canvas:not(#writing)").evaluate((canvas) => {
      const { data } = canvas
        .getContext("2d")
        .getImageData(0, 0, canvas.width, canvas.height);
      let alpha = 0;
      for (let i = 3; i < data.length; i += 4) alpha += data[i];
      return alpha;
    });
  const input = page.locator("#text");
  assert.ok(!(await page.isChecked("#cursive-input")));
  await page.check("#cursive-input");
  await page.check("#pen-input");
  await page.selectOption("#speed", ".25");
  await input.fill("La plume");
  await input.press("End");
  await input.press("Z");
  const pen = page.locator(".inkcommons-pen");
  assert.ok(await pen.isVisible());
  const penX = async () => pen.evaluate((el) => el.style.left);
  const x = await penX();
  await page.waitForFunction(
    start => document.querySelector(".inkcommons-pen").style.left !== start,
    x, { timeout: 2000 },
  );
  assert.equal(await input.inputValue(), "La plumeZ");
  await input.press("Control+z");
  assert.equal(await input.inputValue(), "La plume");
  await page.click('[data-view="left"]');
  await input.focus();
  assert.ok(await pen.evaluate((el) => el.classList.contains("is-left")));
  await page.uncheck("#animate-input");
  // Clearing the text below expects a blank sheet at once.
  await page.uncheck("#animate-erase");
  await input.fill("L’été\nParis");
  await input.press("Control+Home");
  await input.press("ArrowDown");
  await input.press("A");
  assert.equal(await input.inputValue(), "L’été\nAParis");
  const fixed = await penX();
  await page.waitForTimeout(130);
  assert.equal(await penX(), fixed);
  await input.fill("École");
  await input.click({ position: { x: 10, y: 55 } });
  assert.equal(await input.evaluate((el) => el.selectionStart), 0);
  await input.press("Shift+ArrowRight");
  assert.ok(await pen.isHidden());
  await input.fill("🖋");
  assert.ok(await page.locator("#writing").isHidden());
  await input.fill("plume");
  assert.ok(await page.locator("#writing").isVisible());
  await page.uncheck("#cursive-input");
  assert.equal(await input.inputValue(), "plume");
  await page.click('[data-view="right"]');
  await page.selectOption("#speed", "1");
  await input.fill("");
  assert.equal(await ink(display), 0);
  assert.ok(await page.isDisabled("#play"));
  await page.selectOption("#sample", { label: "10 µA ± 2 µA" });
  assert.equal(await input.inputValue(), "10 µA ± 2 µA");
  assert.equal(await page.innerText("#message"), "");
  for (const phrase of [
    "« L’Œuvre d’Éloïse »\nÀ Noël, ça coûte 12,50 € !",
    "Æsir, ex æquo à L’Haÿ-les-Roses.",
    "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
    "ÉÈÊËÀÂÄÔÖÎÏÙÛÜÇŸ œ æ",
    "12 m² ± 2 µA, 24 cm³ ÷ 3, ≤ ≥ ⩽ ⩾",
    "é".repeat(128),
  ]) {
    await input.fill(phrase);
    assert.equal(await page.locator("#hands button").count(), 10);
    for (let i = 0; i < 10; i++) {
      await page.locator("#hands button").nth(i).click();
      assert.equal(await page.innerText("#message"), "");
      assert.ok((await ink(display)) > 0);
      assert.ok((await ink(page)) > 0);
    }
  }
  // Return to the hand the rest of the check was written for.
  await page.locator("#hands button").nth(4).click();
  await input.fill("e\u0301cole");
  const school = await ink(display);
  await input.fill("école");
  assert.equal(await ink(display), school);
  await page.click("summary");
  await page.getByLabel("Maximum pressure").fill("0.12");
  assert.ok((await ink(display)) < school);
  await page.click("#reset");
  assert.equal(await ink(display), school);
  for (const paper of ["lines", "seyes", "squares"]) {
    await page.check('#guide input[value="' + paper + '"]');
    assert.ok((await ink(display)) > school, paper);
  }
  await page.check('#guide input[value=""]');
  await page.locator("#time").fill("0");
  assert.equal(await ink(display), 0);
  await page.click("#play");
  await page.waitForTimeout(300);
  await page.click("#play");
  const partial = await ink(display);
  assert.ok(partial > 0 && partial < school);
  await page.locator("#time").fill("1000");
  assert.equal(await ink(display), school);
  // Verify that the two pen tips travel in opposite directions at the
  // same instant, in both the editor and the independent writing window.
  await page.click("summary");
  await input.fill("petite");
  await page.click('[data-view="both"]');
  const comparePaths = () =>
    page.evaluate(() => {
      const right = scene,
        left = scene.other;
      return [
        right.bars.map((b) => b.reverse),
        left.bars.map((b) => b.reverse),
        right.points.every((p, i) => p[3] === left.points[i][3]),
        right.grip,
        left.grip,
      ];
    });
  for (let i = 0; i < 5; i++) {
    await page.locator("#hands button").nth(i).click();
    assert.deepEqual(await comparePaths(), [
      [false, false],
      [true, true],
      true,
      45,
      135,
    ]);
  }
  await page.click("summary");
  const left = page.locator("#writers fieldset").nth(1);
  for (const field of await page.locator(".mark-timing select").all())
    await field.selectOption("1");
  assert.deepEqual(await comparePaths(), [
    [false, false],
    [true, true],
    true,
    45,
    135,
  ]);
  await left.locator(".position").selectOption("2");
  await left.locator(".bar").selectOption("1");
  await left.locator(".paper-angle").fill("10");
  await left.locator(".pen-angle").fill("5");
  assert.deepEqual(await comparePaths(), [
    [false, false],
    [false, false],
    true,
    45,
    220,
  ]);
  await page.click("#reset");
  await page.click("summary");
  await page.click("#watch");
  await page.waitForFunction(() => focusBar && elapsed > focusBar.start);
  await page.waitForFunction(() => frame === null);
  assert.ok(await page.evaluate(() => elapsed === scene.bars[0].end));
  // Sample the colored grip pixels on both canvases at fixed timestamps.
  const grips = (target) =>
    target.locator("canvas:not(#writing)").evaluate((canvas) => {
      const { width: w, height: h } = canvas;
      const data = canvas.getContext("2d").getImageData(0, 0, w, h).data;
      const sum = [0, 0],
        count = [0, 0];
      for (let y = Math.ceil(h * 0.19); y < h; y++)
        for (let x = 0; x < w; x++) {
          const i = 4 * (y * w + x);
          if (data[i + 3] < 180 || Math.abs(data[i] - data[i + 2]) < 50)
            continue;
          const side = Number(x >= w / 2);
          sum[side] += x;
          count[side]++;
        }
      return sum.map((s, i) => s / count[i]);
    });
  const locate = async (fraction) => {
    await page.evaluate((f) => {
      const { start, end } = scene.bars[0];
      elapsed = start + (end - start) * f;
      redraw();
    }, fraction);
    return Promise.all([grips(page), grips(display)]);
  };
  const early = await locate(0.15),
    late = await locate(0.85);
  for (let i = 0; i < 2; i++) {
    assert.ok(early[i][0] < late[i][0] && early[i][1] > late[i][1]);
  }
  await page.click('[data-view="left"]');
  assert.match(
    await page.getAttribute("canvas:not(#writing)", "aria-label"),
    /right to left/,
  );
  await page.click('[data-view="right"]');
  assert.match(
    await page.getAttribute("canvas:not(#writing)", "aria-label"),
    /left to right/,
  );
  await input.fill("☃");
  assert.ok(await page.innerText("#message"));
  assert.equal(await ink(display), 0);
  await display.close();
  await page.waitForFunction(() =>
    document.querySelector("#here").getAttribute("aria-pressed") === "true",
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
  await page.click('[data-view="both"]');
  await page.click("#watch");
  assert.equal(await input.inputValue(), "petite");
  for (const width of [320, 390, 768, 1024]) {
    await page.setViewportSize({ width, height: 840 });
    await page.waitForFunction(
      () => document.querySelector("canvas:not(#writing)").clientWidth > 0,
    );
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  }
  assert.deepEqual(errors, []);
  assert.deepEqual(requests, []);

  // Load the shared example in a fresh document and check each school label.
  await page.goto("about:blank");
  await page.goto(new URL("cursive/#ecriture-a", process.argv[2] || "http://127.0.0.1:8000/").href);
  await page.locator("#hands button[aria-pressed=true]").waitFor();
  assert.equal(await input.inputValue(), "InkCommons");
  assert.match(await page.innerText("#hands button[aria-pressed=true]"), /Écriture A/);
  for (const [i, source] of [[5, "Éduscol 2020"], [8, "DGESCO 2013"], [9, "DGESCO 2013"]]) {
    const button = page.locator("#hands button").nth(i);
    assert.ok((await button.textContent()).includes(source + " · approximation"));
    await button.click();
    assert.match(await page.innerText("#description"), /InkCommons approximation/);
  }
  assert.deepEqual(errors, []);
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
