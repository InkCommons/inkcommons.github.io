// Long text in the cursive player: the field takes up to 5000 characters,
// which the engine shapes row by row (at most 128 per call). A long paragraph
// wraps onto several rows at the size of a short text, the rows never overlap,
// playback runs through the rows in writing order, and reusing the shapings
// of the last layout gives exactly the layout of shaping everything again.
// Run with Playwright against the local server.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");

const sentence =
  "Je vous écris depuis la campagne, où il fait très beau et où les oiseaux chantent du matin au soir. ";
const paragraph = sentence.repeat(5).slice(0, 400);

(async () => {
  const browser = await chromium.launch();
  const root = new URL(process.argv[2] || "http://127.0.0.1:8000/cursive/");
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.setDefaultTimeout(60000);
  try {
    await page.goto(new URL("?hand=ecole&school=free&speed=2&text=Bonjour", root).href);
    await page.waitForFunction(() => typeof linkReady !== "undefined" && linkReady);
    assert.equal(await page.getAttribute("#text", "maxlength"), "5000");
    const short = await page.evaluate(() => ({ scale: scene.scale, rows: scene.rows.length }));
    assert.equal(short.rows, 1);

    await page.fill("#text", paragraph);
    assert.equal(await page.innerText("#count"), "400 / 5000");
    const long = await page.evaluate(() => {
      const rows = scene.rows.filter((row) => row.line.trim());
      // The vertical ink extent of each row, in sheet units.
      const extents = rows.map((row) => {
        const end = scene.rows[scene.rows.indexOf(row) + 1]?.firstPoint ?? scene.points.length;
        let top = Infinity, bottom = -Infinity;
        for (let j = row.firstPoint; j < end; j++) {
          top = Math.min(top, scene.points[j][1]);
          bottom = Math.max(bottom, scene.points[j][1]);
        }
        return [top, bottom];
      });
      let ordered = true;
      for (let j = 1; j < scene.points.length; j++)
        if (scene.points[j][3] < scene.points[j - 1][3]) ordered = false;
      return {
        scale: scene.scale,
        rows: rows.length,
        text: rows.map((row) => row.line).join(" "),
        letters: new Set(scene.points.map((p) => p[5])).size,
        pitches: [...new Set(scene.baselines.slice(1).map((b, i) => Math.round(b - scene.baselines[i])))],
        extents,
        ordered,
        starts: rows.map((row) => row.start),
        height: scene.pixelsHigh,
        last: scene.baselines.at(-1),
      };
    });
    // Same size as a short text: the sheet grows downwards instead.
    assert.equal(long.scale, short.scale);
    assert.ok(long.rows >= 4, "a 400-character paragraph wraps: " + long.rows);
    assert.equal(long.text.trim(), paragraph.trim(), "the rows hold the whole text, in order");
    assert.equal(long.pitches.length, 1, "a fixed line pitch: " + long.pitches);
    for (let i = 1; i < long.extents.length; i++)
      assert.ok(long.extents[i - 1][1] < long.extents[i][0], "rows " + (i - 1) + " and " + i + " overlap");
    assert.ok(long.height > long.last, "the sheet holds the last row");
    assert.ok(long.ordered, "playback time never goes back");
    assert.ok(long.starts.every((start, i) => !i || start > long.starts[i - 1]), "rows play in order");

    // The slider's end shows every row; half way, the later rows are still blank.
    const shown = await page.evaluate(() => {
      finishTyping();
      stop();
      const at = (time) =>
        scene.rows.filter((row) => row.line.trim() && row.start <= time).length;
      return { half: at(scene.end / 2), end: at(scene.end) };
    });
    assert.ok(shown.half > 0 && shown.half < long.rows);
    assert.equal(shown.end, long.rows);

    // Reuse gives the same layout as shaping everything, after edits in the
    // middle and at the end, a new line, in Compare and after a setting change.
    const same = await page.evaluate((paragraph) => {
      const print = (item) => item && JSON.stringify({
        rows: item.rows.map((r) => [r.line, r.offset, r.start ?? null]),
        ink: item.rows.map((r) => r.ink), points: item.points, bars: item.bars,
        end: item.end, baselines: item.baselines,
      });
      const both = () => print(scene) + print(scene?.other);
      const edits = [
        () => (text.value = paragraph),
        () => (text.value = paragraph.slice(0, 200) + "très " + paragraph.slice(200)),
        () => (text.value += " Fin."),
        () => (text.value = paragraph.slice(0, 150) + "\n\n" + paragraph.slice(150)),
        () => $('#view [data-view="both"]').click(),
        () => (ranges[0].value = String(ranges[0].valueAsNumber + 0.05)),
        () => ($("#lift").checked = !$("#lift").checked),
        () => $('#view [data-view="right"]').click(),
      ];
      const different = [];
      for (const [i, edit] of edits.entries()) {
        edit();
        shapeReuse = true;
        update();
        const reused = both();
        shapeReuse = false;
        update();
        if (both() !== reused) different.push(i);
        shapeReuse = true;
      }
      return different;
    }, paragraph);
    assert.deepEqual(same, [], "reused shapings change no row, ink or timing");

    // The full 5000 characters: typing one more letter reshapes about one row.
    const timing = await page.evaluate((sentence) => {
      text.value = sentence.repeat(60).slice(0, 4999);
      let start = performance.now();
      update();
      const first = performance.now() - start;
      const real = engine, copy = { ...real };
      let calls = 0;
      copy.layout = (...args) => (calls++, real.layout(...args));
      engine = copy;
      text.value += "a";
      start = performance.now();
      update();
      const next = performance.now() - start;
      engine = real;
      return { first, next, calls, rows: scene.rows.length, length: text.value.length };
    }, sentence);
    assert.equal(timing.length, 5000);
    assert.ok(timing.calls <= 3, "one new letter shapes " + timing.calls + " times");
    assert.deepEqual(errors, []);
    console.log(
      `Long text: 400 characters on ${long.rows} rows at a fixed scale, no overlap; ` +
        `5000 characters on ${timing.rows} rows in ${Math.round(timing.first)} ms, ` +
        `then ${Math.round(timing.next)} ms per letter (${timing.calls} shapings), passed.`,
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
