// Serve the ignored model directory as described in README.md.
// The shipped recognizer.wasm is one module for lines, test-time
// augmentation and pages (ADR 0050 of InkCommons Recognition). Read two
// synthetic lines from the Cursive engine through analyzePage and openPage,
// read a line with TTA, and check the demo's TTA option: off by default,
// and a reading still arrives with it on.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");

async function check(browser) {
  const root = process.argv[2] || "http://127.0.0.1:8000/";
  const page = await browser.newPage({ locale: "en-US", viewport: { width: 1152, height: 840 } });
  page.setDefaultTimeout(30000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(new URL("recognition/demo/?local", root).href);
  await page.getByText(/Readings update/).waitFor();

  const report = await page.evaluate(async () => {
    const { createSchoolReplay } = await import("../school/school-replay.mjs");
    const { createRecognizer } = await import("./recognizer.mjs");
    const bytes = async url => new Uint8Array(await (await fetch(url)).arrayBuffer());
    // The engine's connected hand is held out from training. No personal ink.
    const engine = await createSchoolReplay(await bytes("../school/school-replay.wasm"));
    const strokes = [];
    for (const [row, text] of ["bonjour", "merci"].entries()) {
      const { inkml } = await engine.replay({ text, hand: "connected" });
      const doc = new DOMParser().parseFromString(inkml, "application/xml");
      for (const trace of doc.getElementsByTagName("trace")) {
        strokes.push(trace.textContent.trim().split(",").map(point => {
          const [x, y] = point.trim().split(/\s+/).map(Number);
          return { x, y: y + 6 * row };
        }));
      }
    }
    const reader = await createRecognizer(await WebAssembly.compile(await bytes("../demo/recognizer.wasm")), {
      weights: await bytes("model/model.safetensors"),
      alphabet: await bytes("model/model.alphabet.txt"),
    });
    const layout = await reader.analyzePage(strokes);
    const ids = strokes.map((_, i) => 100 + i);
    const editor = await reader.openPage({ languages: ["fr"] });
    const preview = await editor.preview(strokes, { revision: 1, ids });
    const final = await editor.update(strokes, { revision: 1, ids });
    const again = await editor.preview(strokes, { revision: 2, ids });
    let stale = "";
    try { await editor.update(strokes, { revision: 1, ids }); } catch (error) { stale = error.message; }
    const line = layout.lines[0].strokes.map(i => strokes[i]);
    const plain = await reader.recognize(line, { languages: ["fr"] });
    const tta = await reader.recognize(line, { languages: ["fr"], tta: { variants: 3 } });
    return {
      strokes: strokes.length,
      lines: layout.lines.map(l => l.strokes.length),
      preview: preview.results.map(r => r.partial),
      final: final.results.map(r => [r.partial, r.candidates[0]?.text ?? ""]),
      again: again.results.map(r => r.partial),
      sameFinal: JSON.stringify(again.results) === JSON.stringify(final.results.map(r => ({ ...r }))),
      stale,
      plain: plain.candidates[0]?.text ?? "",
      tta: tta.candidates.length,
    };
  });
  assert.equal(report.lines.length, 2, `two text lines, got ${JSON.stringify(report.lines)}`);
  assert.equal(report.lines.reduce((a, b) => a + b, 0), report.strokes);
  assert.deepEqual(report.preview, [true, true]);
  assert.deepEqual(report.final.map(([partial]) => partial), [false, false]);
  assert(report.final.every(([, text]) => text.length > 0));
  // Unchanged lines keep their final reading in the next preview.
  assert.deepEqual(report.again, [false, false]);
  assert(report.sameFinal);
  assert.match(report.stale, /stale page revision/);
  assert(report.plain.length > 0 && report.tta > 0);

  // The demo offers TTA, off by default, and still reads with it on.
  const tta = page.locator("#tta-mode");
  assert.equal(await tta.isChecked(), false);
  await tta.check();
  await page.click("#sample");
  await page.locator("#candidates bdi").first().waitFor();
  assert.deepEqual(errors, []);
  console.log(`Page API: ${report.strokes} strokes in lines of ${report.lines.join(" and ")}, finals « ${report.final.map(f => f[1]).join(" / ")} »; TTA option read the example.`);
}

(async () => {
  const browser = await chromium.launch();
  try { await check(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
