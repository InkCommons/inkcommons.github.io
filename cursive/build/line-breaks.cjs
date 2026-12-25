// Line breaks of the cursive player: layout() shapes a long row first from a
// short probe (player.js). The rows, ink, t-bars and timing must be exactly
// those of shaping whole rows, for every hand, on narrow and wide sheets,
// with each view and a few settings; and the probe must shape less text.
// Run with Playwright against the local server.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");

const paragraph = "Je vous écris depuis la campagne, où il fait très beau et où les oiseaux chantent du matin au soir. ";
const texts = [
  "Bonjour",
  "Émilie écrit vite, n’est-ce pas ? 12,5 € à Noël. Œuvre, çà et là.",
  "Chère amie,\n\n" + paragraph.repeat(4) + "\n\nAmitiés,\nMarie",
  "anticonstitutionnellement".repeat(4) + " fin",
  "LED TP1 5V °C. Paris et Lyon. ABC def ".repeat(3).trim(),
];

(async () => {
  const browser = await chromium.launch();
  const root = new URL(process.argv[2] || "http://127.0.0.1:8000/cursive/");
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.setDefaultTimeout(60000);
  try {
    await page.goto(new URL("?text=x", root).href);
    await page.waitForFunction(() => typeof linkReady !== "undefined" && linkReady);
    const result = await page.evaluate((texts) => {
      // Shape every layout afresh, so that each run shapes what it says.
      shapeReuse = false;
      const pick = (item) => item && JSON.stringify({ rows: item.rows.map((r) => [r.line, r.offset, r.start ?? null]),
        points: item.points, bars: item.bars, end: item.end, pixelsHigh: item.pixelsHigh, baselines: item.baselines });
      const sheets = { continuous: () => setFormat(""), a4: () => setFormat("a4"),
        narrow: () => { setFormat(""); useSheet(letterSheet(600, true)); },
        phone: () => { setFormat(""); useSheet(letterSheet(867, true)); },
        wide: () => { setFormat(""); useSheet(letterSheet(2160, true)); } };
      const settings = { default: () => {}, capitals: () => ($("#capitals").value = "1"), lift: () => ($("#lift").checked = true) };
      const views = (side) => $('#view [data-view="' + side + '"]').click();
      const configs = [];
      for (let hand = 0; hand < hands.length; hand++)
        for (let t = 0; t < texts.length; t++) for (const sheet of ["a4", "phone"]) configs.push([hand, t, sheet, "right", "default"]);
      for (let t = 0; t < texts.length; t++)
        for (const sheet of Object.keys(sheets))
          for (const [side, setting] of [["left", "default"], ["both", "default"], ["right", "capitals"], ["right", "lift"]])
            configs.push([t % hands.length, t, sheet, side, setting]);
      const different = [];
      for (const [hand, t, sheet, side, setting] of configs) {
        const prints = [];
        for (const probe of [false, true]) {
          $("#capitals").value = "0";
          $("#lift").checked = false;
          selectHand(hand);
          views(side);
          settings[setting]();
          sheets[sheet]();
          text.value = texts[t];
          shapeProbe = probe;
          update();
          prints.push(pick(scene) + pick(scene?.other));
        }
        if (prints[0] !== prints[1]) different.push([hand, t, sheet, side, setting].join(" "));
      }
      // The probe shapes less text on a phone-width letter sheet.
      const shaped = [];
      for (const probe of [false, true]) {
        selectHand(0);
        views("right");
        sheets.phone();
        text.value = texts[2];
        shapeProbe = probe;
        const real = engine, copy = { ...real };
        let bytes = 0;
        copy.layout = (n, ...rest) => { bytes += n; return real.layout(n, ...rest); };
        engine = copy;
        update();
        engine = real;
        shaped.push(bytes);
      }
      shapeProbe = true;
      return { configs: configs.length, different, shaped };
    }, texts);
    assert.deepEqual(result.different, [], "the probe changes no row, ink or timing");
    assert.ok(result.shaped[1] < result.shaped[0] * 0.6, JSON.stringify(result.shaped));
    assert.deepEqual(errors, []);
    console.log(`Line breaks: ${result.configs} configurations identical with and without the probe, ` +
      `${result.shaped[0]} → ${result.shaped[1]} bytes shaped on a phone-width letter, passed.`);
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
