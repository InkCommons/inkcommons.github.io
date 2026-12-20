// Drawing of the cursive player: render() leaves out the ink and sheets
// wholly outside the view (drawCull), and a fit letter's tries are laid out
// without drawing. The canvas must hold exactly the same pixels as when
// everything is drawn, for paged, scrolled, compared and half-written
// sheets; and a fit relayout must draw once.
// Run with Playwright against the local server.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");

const paragraph = "Je vous écris depuis la campagne, où il fait très beau et où les oiseaux chantent du matin au soir. ";
const q = (text, extra = "") => "?text=" + encodeURIComponent(text) + extra;
const scenarios = [
  ["paged letter", q(paragraph.repeat(12), "&fullscreen=1&ruling=seyes")],
  ["scrolled letter", q(paragraph.repeat(8), "&fullscreen=1&overflow=scroll")],
  ["compare", "#compare"],
  ["A4", q(paragraph.trim(), "&format=a4&ruling=seyes&handedness=both")],
];

(async () => {
  const browser = await chromium.launch();
  const root = new URL(process.argv[2] || "http://127.0.0.1:8000/cursive/");
  const errors = [];
  let checked = 0;
  try {
    for (const [name, query] of scenarios) {
      const context = await browser.newContext({ viewport: { width: 390, height: 760 }, reducedMotion: "reduce" });
      const page = await context.newPage();
      page.setDefaultTimeout(60000);
      page.on("pageerror", (error) => errors.push(error.message));
      await page.addInitScript(() => {
        Element.prototype.requestFullscreen = () => Promise.reject(new TypeError("No gesture"));
      });
      await page.goto(new URL(query, root).href);
      await page.waitForFunction(() => typeof linkReady !== "undefined" && linkReady);
      const result = await page.evaluate(async () => {
        const hash = async () => {
          const data = paper.getContext("2d").getImageData(0, 0, paper.width, paper.height).data;
          return [...new Uint8Array(await crypto.subtle.digest("SHA-256", data))].join(",");
        };
        const states = {
          end: () => { stop(); elapsed = scene.end; },
          half: () => { stop(); elapsed = scene.end / 2; },
          scrolled: () => { stop(); elapsed = scene.end; const v = $("#preview-window"); v.scrollTop = v.scrollHeight / 2; },
          next: () => { stop(); elapsed = scene.end; if (document.documentElement.classList.contains("letter")) turnPage(1); },
        };
        const different = [];
        let strokes = [0, 0];
        for (const [state, set] of Object.entries(states)) {
          const prints = [];
          for (const cull of [false, true]) {
            set();
            drawCull = cull;
            const proto = CanvasRenderingContext2D.prototype, real = proto.stroke;
            let count = 0;
            proto.stroke = function () { count++; return real.call(this); };
            redraw();
            proto.stroke = real;
            strokes[Number(cull)] += count;
            prints.push(await hash());
          }
          if (prints[0] !== prints[1]) different.push(state);
        }
        drawCull = true;
        return { different, strokes };
      });
      assert.deepEqual(result.different, [], `${name}: the same pixels with and without leaving out unseen ink`);
      if (name === "paged letter") assert.ok(result.strokes[1] < result.strokes[0] / 2, JSON.stringify(result.strokes));
      checked++;
      await context.close();
    }

    // A fit letter tries several sheet sizes but draws once.
    const context = await browser.newContext({ viewport: { width: 1200, height: 800 } });
    const page = await context.newPage();
    page.setDefaultTimeout(60000);
    page.on("pageerror", (error) => errors.push(error.message));
    await page.addInitScript(() => {
      Element.prototype.requestFullscreen = () => Promise.reject(new TypeError("No gesture"));
    });
    await page.goto(new URL(q(paragraph.repeat(12), "&fullscreen=1&overflow=fit"), root).href);
    await page.waitForFunction(() => typeof linkReady !== "undefined" && linkReady);
    const fit = await page.evaluate(() => {
      let updates = 0, renders = 0;
      const realUpdate = update, realRender = render;
      update = (...a) => { updates++; return realUpdate(...a); };
      render = (canvas, ...a) => { if (canvas === paper) renders++; return realRender(canvas, ...a); };
      stop();
      relayoutLetter();
      update = realUpdate;
      render = realRender;
      return { updates, renders, overflow: letterOverflow };
    });
    assert.equal(fit.overflow, "fit");
    assert.ok(fit.updates > 1, JSON.stringify(fit));
    assert.equal(fit.renders, 1, JSON.stringify(fit));
    await context.close();
    assert.deepEqual(errors, []);
    console.log(`Drawing: ${checked} sheets with the same pixels with and without leaving out unseen ink (end, half-written, scrolled, next page); ` +
      `a fit letter laid out ${fit.updates} times and drawn once, passed.`);
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
