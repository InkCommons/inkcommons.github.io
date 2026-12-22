const assert = require("node:assert/strict");
const { chromium } = require("playwright");

async function check(browser) {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(7500);
  await page.goto(process.argv[2] || "http://127.0.0.1:8000/cursive/");
  const text = page.locator("#text");
  await text.fill("éit");
  await page.click('[data-view="both"]');
  await page.click("summary");
  const hands = page.locator("#writers fieldset");
  const choice = (side, index) =>
    hands.nth(side).locator(".mark-timing select").nth(index);
  await choice(0, 0).selectOption("3");
  await choice(0, 1).selectOption("2");
  await choice(0, 2).selectOption("1");
  await choice(1, 0).selectOption("1");
  await choice(1, 1).selectOption("3");
  await choice(1, 2).selectOption("3");
  const order = () =>
    page.evaluate(() =>
      [scene, scene.other].map((item) =>
        item.points.filter((p) => !p[4] && p[6]).map((p) => [p[5], p[6]]),
      ),
    );
  assert.deepEqual(await order(), [
    [
      [2, 1],
      [1, 2],
      [0, 3],
    ],
    [
      [0, 1],
      [1, 3],
      [2, 3],
    ],
  ]);
  await page.locator("#hands button").first().click();
  assert.deepEqual(await order(), [
    [
      [2, 1],
      [1, 2],
      [0, 3],
    ],
    [
      [0, 1],
      [1, 3],
      [2, 3],
    ],
  ]);
  await text.fill("Àit");
  assert.deepEqual((await order())[0], [
    [2, 1],
    [0, 2],
    [1, 2],
    [0, 3],
  ]);
  assert.deepEqual(
    await page.evaluate(() => {
      const plan = planTyping(scene, null, 0, 3, "Àit");
      return plan.queue.map((key) => key < 0 ? [~key >> 2, ~key & 3] : [key, 0]);
    }),
    [[0, 0], [1, 0], [2, 0], [2, 1], [0, 2], [1, 2], [0, 3]],
  );
  await text.fill("ita");
  await page.check("#lift");
  assert.deepEqual(await order(), [
    [
      [1, 1],
      [0, 2],
    ],
    [
      [0, 3],
      [1, 3],
    ],
  ]);
  assert.ok(
    await page.evaluate(
      () =>
        scene.points.length !== scene.other.points.length ||
        scene.points.some((p, i) => p[5] !== scene.other.points[i][5]),
    ),
  );
  await page.setViewportSize({ width: 375, height: 844 });
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await page.setViewportSize({ width: 1240, height: 940 });
  await page.click("summary");
  await page.check("#cursive-input");
  await page.check("#pen-input");
  await text.fill("");
  await page.selectOption("#speed", ".25");
  await text.press("t");
  await text.press("e");
  const queues = () =>
    page.evaluate(() => Array.from(typing.plans.values(), (p) => p.queue));
  assert.deepEqual(await queues(), [
    [0, -2, 1],
    [0, 1, -4],
  ]);
  await text.press("Space");
  assert.ok(
    await page.evaluate(() =>
      [...typing.plans.values()].every((p) => !p.waiting.size),
    ),
  );
  await page.waitForFunction(() => !typing);
  await page.selectOption("#speed", "2");
  await text.fill("");
  await text.press("t");
  await page.waitForFunction(() => typing?.plans.get(1)?.queue[0] === strokeKey(0, 3));
  assert.ok(await page.evaluate(() => typing.plans.get(1).waiting.has(strokeKey(0, 3))));
  await page.waitForFunction(() => !typing);
  await text.fill("Émilie écrit vite");
  await page.click("summary");
  await page.click("#reset");
  assert.deepEqual(await choice(1, 1).inputValue(), "2");
  assert.equal(await text.inputValue(), "Émilie écrit vite");
  await page.locator("#hands button").nth(5).click();
  await text.fill("m n p v w z");
  const entries = await page.evaluate(() => scene.rows[0].ink.filter(p => !p[4]).map(p => p[1]));
  assert.equal(entries.length, 6);
  for (const y of entries) assert.ok(Math.abs(y + 0.21) < 0.02, "École half-height entry");
  // A return after an immediate mark starts the next joined letter.
  for (let i = 0; i < 3; i++) await choice(0, i).selectOption("1");
  for (const word of ["il", "tl", "él"]) {
    await text.fill(word);
    const starts = await page.evaluate(() =>
      scene.points.filter(p => !p[4]).map(p => [p[5], p[6]]),
    );
    assert.deepEqual(starts, [[0, 0], [0, 1], [1, 0]], word);
  }
  assert.deepEqual(errors, []);
}
(async () => {
  const browser = await chromium.launch();
  try {
    await check(browser);
    console.log(
      "Independent stroke schedules, live typing, boundaries and reset passed",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
