// Use only synthetic strokes. Set CAPTURE_ZIP to retain the download for reader tests.
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { chromium } = require("playwright");
const { checkMailto, checkPersonal, checkNoBanner } = require("./send.cjs");
const { checkTimes } = require("./writing-times.cjs");

// The pad's guides under each sample, in ink coordinates (pad-toolbar.cjs
// checks the control): default pad, so x-height 26 % and baseline 70 % of it.
// The paper behind the ink (paper.js) is recorded too: by default the writing
// lines, the fixed guides of the earlier series, one lowercase height apart.
function checkGuides(guides, paper = "lines", margin) {
  assert.deepEqual(Object.keys(guides), ["xHeight", "lineHeight", "baselineY", "unit", "paper", "paperSize",
    ...(margin === undefined ? [] : ["margin"])]);
  assert.equal(guides.unit, "CSS px");
  assert(Math.abs(guides.xHeight - guides.lineHeight * 0.26) < 0.02, JSON.stringify(guides));
  assert(Math.abs(guides.baselineY - guides.lineHeight * 0.7) < 0.02, JSON.stringify(guides));
  assert.equal(guides.paper, paper);
  assert(Math.abs(guides.paperSize - guides.xHeight) < 0.05, JSON.stringify(guides));
  assert.equal(guides.margin, margin);
}

// Starting focuses the prompt with a smooth scroll: wait until the pad stops moving.
async function settle(page) {
  for (let last = null; ;) {
    const { y } = await page.locator("#pad").boundingBox();
    if (y === last && y >= 0) return;
    // A pad scrolled above the viewport is brought back.
    if (y === last) await page.locator("#pad").scrollIntoViewIfNeeded();
    last = y;
    await page.waitForTimeout(150);
  }
}

async function check(browser) {
  const since = new Date().toISOString();
  const root = process.argv[2] || "http://127.0.0.1:8000/";
  const page = await browser.newPage({ viewport: { width: 360, height: 800 }, hasTouch: true });
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const context = page.context();
  await page.goto(new URL("recognition/capture/", root).href);
  // Adults only, stated before the first prompt (participant notice 1.3).
  assert.match(await page.innerText("p.adults"), /^Adults only: to contribute, you must be at least 18/);
  const requests = [];
  context.on("request", request => requests.push(request.url()));
  await context.setOffline(true);

  const pad = page.locator("#pad");
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  const reset = async () => {
    page.once("dialog", dialog => dialog.accept());
    await page.click("#delete");
    assert(await pad.isHidden());
    assert.equal(await page.inputValue("#custom"), "");
    assert.equal(await page.inputValue("#reference"), "");
  };
  assert(await fits());
  assert(await pad.isHidden());
  await page.selectOption("#list", "en");
  assert.match(await page.innerText("#preview"), /hello/);
  // "How are you writing?" is asked once, at setup: Start waits for the answer.
  const stylus = "Stylus on the screen (tablet, phone, pen display or 2-in-1 laptop)";
  assert.equal(await page.innerText("#input-method legend"), "How are you writing?");
  assert(!await page.isChecked("#input-confirm"));
  assert(await page.isDisabled("#start"));
  assert.equal(await page.innerText("#start-hint"), "Confirm how you are writing.");
  // No brand is named anywhere in the choice.
  assert.doesNotMatch(await page.innerText("#input-method"), /Wacom|Intuos|Cintiq|Apple|Pencil|S Pen|Samsung|Surface|iPad/);
  // No second device question: the device category comes from the method.
  assert.equal(await page.locator("#device").count(), 0);
  await page.check("#input-confirm");
  assert.equal(await page.innerText("#start-hint"), "");
  await page.selectOption("#list", "custom");
  assert(await page.isDisabled("#start"));
  await page.fill("#custom", "un, deux\ntrois");
  await page.click("#start");
  for (const word of ["un", "deux", "trois"]) {
    assert.equal(await page.innerText("#word"), word);
    await page.click("#skip");
  }
  assert(await pad.isHidden());
  assert(await page.isDisabled("#export"));
  await reset();

  // Deleting resets the prompt list to the interface language, and the answer.
  assert.equal(await page.inputValue("#list"), "en");
  assert(!await page.isChecked("#input-confirm"));
  await page.selectOption("#list", "fr");
  assert(await page.isDisabled("#start"));
  // Picking a method confirms it.
  await page.getByRole("radio", { name: stylus }).check();
  assert(await page.isChecked("#input-confirm"));
  await page.click("#start");
  // Starting focuses the prompt with a smooth scroll: wait until it ends.
  await settle(page);
  assert(await fits());
  assert.equal(await page.inputValue("#reference"), "été");
  assert(await page.isDisabled("#confirm"));
  assert(await page.isDisabled("#export"));
  const cdp = await context.newCDPSession(page);
  const { x, y } = await pad.boundingBox();
  const tap = () => page.touchscreen.tap(x + 25, y + 40);
  await tap();
  await page.click("#clear");
  assert(await page.isDisabled("#confirm"));

  // Record exactly the delivered samples for comparison, before any resize.
  await pad.evaluate(canvas => {
    window.traces = [];
    for (const type of ["pointerdown", "pointermove", "pointerup"]) {
      canvas.addEventListener(type, event => {
        if (type === "pointermove" && !event.buttons) return;
        if (type === "pointerdown") window.traces.push([]);
        const rect = canvas.getBoundingClientRect();
        const points = event.getCoalescedEvents();
        for (const p of points.length ? points : [event]) {
          window.traces.at(-1).push([p.clientX - rect.x, p.clientY - rect.y, p.timeStamp, p.pressure]);
        }
      });
    }
  });
  const recorded = () => page.evaluate(() => {
    const start = window.traces[0][0][2];
    return window.traces.map(trace => trace.map(([x, y, t, f]) => [x, y, t - start, f]));
  });
  const pen = (type, dx, dy, force) => cdp.send("Input.dispatchMouseEvent", {
    pointerType: "pen", type, button: "left", buttons: force ? 1 : 0, x: x + dx, y: y + dy, force,
  });
  await pen("mousePressed", 40, 100, 0.25);
  assert(await page.isDisabled("#confirm"));
  await pen("mouseMoved", 60, 82, 0.75);
  await pen("mouseReleased", 92, 130, 0);
  await pen("mousePressed", 55, 55, 0.5);
  await pen("mouseReleased", 76, 35, 0);
  const first = await recorded();
  assert.equal(first.length, 2);
  assert.equal(first[0][1][3], 0.75);
  await tap();
  await page.click("#undo");
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: x + 24, y: y + 36 }] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchCancel", touchPoints: [] });
  await page.getByRole("radio", { name: "Dark" }).check();
  await page.setViewportSize({ width: 1152, height: 840 });
  await page.click("#confirm");
  assert.equal(await page.inputValue("#reference"), "élève");
  await pad.click();
  await page.click("#skip");
  assert.equal(await page.inputValue("#reference"), "très");
  assert(await page.isDisabled("#confirm"));
  await page.getByRole("radio", { name: "Light" }).check();
  await page.evaluate(() => { window.traces = []; });
  // The writer may change paper mid-series: each sample records its own.
  assert.equal(await page.inputValue("#guide-paper"), "lines", "the earlier series' guides by default");
  await page.selectOption("#guide-paper", "grid");
  const box = await pad.boundingBox();
  // A stylus whose strokes arrive as mouse input: a hint at the first such stroke, not a block.
  const penMouse = "Your pen strokes are reaching the browser as mouse input, so pressure is lost. " +
    "Check your tablet driver settings (pen mode, absolute mode), or reconnect the tablet, then reload.";
  assert.equal(await page.innerText("#pen-mouse"), "");
  await page.mouse.move(box.x + 82, box.y + 44);
  await page.mouse.down();
  await page.mouse.move(box.x + 84, box.y + 130, { steps: 4 });
  await page.mouse.up();
  const second = await recorded();
  assert.equal(await page.innerText("#pen-mouse"), penMouse);
  assert.doesNotMatch(await page.innerText("#pen-mouse"), /Wacom|Intuos|Cintiq|Apple|Pencil|S Pen|Samsung|Surface|iPad/);
  await page.fill("#reference", " ");
  assert(await page.isDisabled("#confirm"));
  const correction = "cœur & <l'été> 🖋";
  await page.fill("#reference", correction);
  await page.click("#confirm");
  assert.equal(await page.innerText("#counts"), "2 confirmed · 1 skipped");

  // The export shows the answer on one line; Change reopens the same control
  // there, not a second one. A pen majority under "Mouse" gives a hint only.
  assert.equal(await page.innerText("#input-written"), `Written with: s${stylus.slice(1)}`);
  assert.equal(await page.innerText("#input-summary-hint"), penMouse);
  assert.equal(await page.locator("#input-summary #input-method").count(), 0);
  assert.equal(await page.locator("input[name=input-method]").count(), 6);
  await page.click("#input-change");
  assert.equal(await page.getAttribute("#input-change", "aria-expanded"), "true");
  assert.equal(await page.locator("#input-summary #input-method").count(), 1);
  assert.equal(await page.locator("input[name=input-method]").count(), 6);
  await page.getByRole("radio", { name: "Mouse" }).check();
  assert.equal(await page.innerText("#input-written"), "Written with: mouse");
  assert.equal(await page.innerText("#input-summary-hint"),
    "Your strokes came from a pen or stylus. Check your choice. You can still export.");
  assert.equal(await page.innerText("#pen-mouse"), "");
  assert(await page.isEnabled("#export"));
  // "Other" needs a few words, without personal or brand information.
  assert(await page.isHidden("#input-detail"));
  await page.getByRole("radio", { name: "Other" }).check();
  assert(await page.isVisible("#input-detail"));
  assert.equal(await page.innerText("#input-detail-hint"), "No personal or brand information, for example “voice control”.");
  assert.equal(await page.innerText("#input-summary-hint"), "");
  assert(await page.isDisabled("#export"));
  assert.equal(await page.innerText("#export-hint"), "Describe the other input method in a few words.");
  await page.fill("#input-detail", " Voice  control ");
  assert(await page.isEnabled("#export"));
  assert.equal(await page.innerText("#input-written"), "Written with: other (Voice control)");
  await page.click("#input-change");
  assert.equal(await page.locator("#input-summary #input-method").count(), 0);

  // Consent at export: anonymous preselected, both uses optional and unticked.
  // With none ticked the export is personal. Training needs evaluation.
  const personal = "Personal export: these words are not a contribution.";
  const defaults = async () => {
    assert(await page.isChecked("#anonymous"));
    assert(await page.isHidden("#name"));
    assert(!await page.isChecked("#evaluation"));
    assert(!await page.isChecked("#training"));
    assert(await page.isDisabled("#training"));
  };
  await defaults();
  await checkNoBanner(page);
  assert.match(await page.innerText("#consent-note"), /^To contribute, tick at least one use and the CC BY 4\.0 licence/);
  assert.equal(await page.getAttribute("#consent a", "href"), "https://github.com/InkCommons/inkcommons-recognition");
  assert.match(await page.innerText("#consent"), /docs\/data\/consent-en\.md/);
  // The evaluation box carries the consent sentence of notice 1.3.
  assert.equal(await page.textContent("label:has(#evaluation) span"),
    "Use for evaluation: I have read this notice and freely consent to the evaluation described using my samples. Required to contribute.");
  assert.match(await page.innerText("#consent"), /information notice, version 1\.3/);
  assert(await page.isHidden("#send"));
  assert(await page.isEnabled("#export"));
  assert.equal(await page.innerText("#purpose"), personal);
  assert.equal(await page.innerText("#export-hint"), "");
  assert(await page.isVisible("#licence"));
  assert(!await page.isChecked("#licence"));
  assert.match(await page.innerText("#licence-field"), /I license my words under CC BY 4\.0/);
  await page.check("#evaluation");
  assert.equal(await page.innerText("#purpose"), "");
  // Any use needs the CC BY 4.0 licence, which the ZIP records.
  assert(await page.isDisabled("#export"));
  assert.equal(await page.innerText("#export-hint"),
    "To contribute, tick the CC BY 4.0 licence, or untick evaluation for a personal export.");
  await page.check("#licence");
  assert(await page.isEnabled("#export"));
  assert.equal(await page.innerText("#export-hint"), "");
  assert(await page.isEnabled("#training"));
  await page.check("#training");
  await page.uncheck("#evaluation");
  assert(!await page.isChecked("#training"));
  assert(await page.isDisabled("#training"));
  await page.check("#evaluation");
  await page.check("#named");
  assert(await page.isVisible("#name"));
  assert(await page.isDisabled("#export"));
  assert.equal(await page.innerText("#export-hint"), "Enter a name or pseudonym, or choose Anonymous.");
  await page.fill("#name", "Ink\u200bFox");
  await page.click("#export");
  assert.match(await page.innerText("#name-error"), /at most 64/);
  await page.fill("#name", "  Zoe\u0301   M. ");
  assert.equal(await page.innerText("#name-error"), "");
  await page.check("#training");
  await fits();
  const exportZip = async () => {
    const pending = page.waitForEvent("download");
    await page.click("#export");
    return pending;
  };
  const read = async download => JSON.parse(execFileSync("python3", ["-c", `
import json, sys, zipfile
with zipfile.ZipFile(sys.argv[1]) as archive:
    assert all(f.date_time == (1980, 1, 1, 0, 0, 0) for f in archive.infolist())
    print(json.dumps({f: archive.read(f).decode() for f in archive.namelist()}))
`, await download.path()], { encoding: "utf8" }));
  const named = JSON.parse((await read(await exportZip()))["manifest.json"]);
  assert.equal(named.version, 2);
  assert.deepEqual(named.contributor, { version: 1, credit: "named", name: "Zoé M.",
    uses: { evaluation: true, training: true } });
  assert.deepEqual(Object.keys(named), ["version", "list", "language", "device", "input", "units", "contributor",
    "licence", "publishable", "writer", "samples"]);
  assert.deepEqual(named.input, { method: "other", detail: "Voice control", guessed: "stylus-screen" });
  assert.deepEqual(named.licence, { id: "CC-BY-4.0", url: "https://creativecommons.org/licenses/by/4.0/legalcode.en",
    accepted: true });
  assert.equal(named.publishable, true);
  // The writer profile left at "prefer not to say": asked, skipped (writer-profile.cjs).
  assert.deepEqual(named.writer, { version: 1 });
  // Uses and licence ticked: the page offers to send the ZIP by e-mail.
  await checkMailto(page, { kind: "words", file: "inkcommons-capture.zip", count: 2,
    uses: "evaluation and training", credit: "Zoé M." });
  // Any change of choice hides it until the next export.
  await page.uncheck("#training");
  assert(await page.isHidden("#send"));
  await page.check("#training");
  // Choosing Anonymous again stores no name, even with text left in the field.
  // Unticking evaluation makes a personal export and clears training.
  await page.check("#anonymous");
  await page.uncheck("#evaluation");
  await page.uncheck("#licence");
  await page.click("#input-change");
  await page.getByRole("radio", { name: stylus }).check();
  assert(await page.isHidden("#input-detail"));
  assert(await page.isHidden("#name"));
  assert.equal(await page.innerText("#purpose"), personal);
  const download = await exportZip();
  assert.equal(download.suggestedFilename(), "inkcommons-capture.zip");
  await checkPersonal(page);
  if (process.env.CAPTURE_ZIP) await download.saveAs(process.env.CAPTURE_ZIP);

  // The standard library checks the central directory and CRCs independently.
  const files = await read(download);
  assert.deepEqual(Object.keys(files).sort(), ["manifest.json", "refs.tsv", "word-0001.inkml", "word-0002.inkml"]);
  assert.equal(files["refs.tsv"], `word-0001\tété\nword-0002\t${correction}\n`);
  const manifest = JSON.parse(files["manifest.json"]);
  // The device comes from the method and the screen: a stylus on a screen
  // whose short side is 840 px (the viewport was enlarged above) is a tablet.
  assert.equal(manifest.device, "tablet");
  assert.deepEqual(manifest.input, { method: "stylus-screen", guessed: "stylus-screen" });
  assert.equal(manifest.language, "fr");
  assert.deepEqual(manifest.contributor, { version: 1, credit: "anonymous", uses: { evaluation: false, training: false } });
  // A personal export has no licence and is not publishable.
  assert.equal("licence" in manifest, false);
  assert.equal(manifest.publishable, false);
  assert(!files["manifest.json"].includes("Zo"));
  checkGuides(manifest.samples[0].guides);
  checkGuides(manifest.samples[1].guides, "grid");
  // The site's own reader accepts the ZIP, with each sample's paper.
  const bytes = [...require("node:fs").readFileSync(await download.path())];
  const reread = await page.evaluate(async bytes => {
    const { readCaptureZip } = await import(new URL("../demo/collection.mjs?v=5", location.href).href);
    return (await readCaptureZip(new Uint8Array(bytes))).samples.map(({ guides, startedAt, endedAt }) => [guides?.paper, startedAt, endedAt]);
  }, bytes);
  assert.deepEqual(reread, manifest.samples.map(({ guides, startedAt, endedAt }) => [guides.paper, startedAt, endedAt]));
  assert.deepEqual(reread.map(([paper]) => paper), ["lines", "grid"]);
  // When each word was written, UTC, in the manifest and the InkML.
  assert.deepEqual(manifest.samples.map(({ guides, ...sample }) => checkTimes(sample, files[sample.file], since)), [
    { id: "word-0001", file: "word-0001.inkml", prompt: "été", corrected: false, pointerTypes: ["pen", "pen"],
      pressure: { min: 0.25, max: 0.75 }, lang: "en" },
    { id: "word-0002", file: "word-0002.inkml", prompt: "très", corrected: true, pointerTypes: ["mouse"],
      pressure: { min: 0.5, max: 0.5 }, lang: "en" },
  ]);
  for (const [i, sample] of manifest.samples.entries()) {
    const doc = await page.evaluate(xml => {
      const root = new DOMParser().parseFromString(xml, "application/xml").documentElement;
      const annotation = type => root.querySelector(`annotation[type="${type}"]`);
      const profile = annotation("inkcommons-profile");
      const traces = [...root.querySelectorAll("trace")];
      return {
        namespace: root.namespaceURI, language: annotation("language").textContent,
        truth: annotation("truth").textContent, encoding: profile.getAttribute("encoding"),
        profile: JSON.parse(profile.textContent), ids: traces.map(t => t.getAttribute("xml:id")),
        channels: [...root.querySelectorAll("channel")].map(c => c.getAttribute("name")),
        points: traces.map(t => t.textContent.split(",").map(p => p.trim().split(/\s+/).map(Number))),
      };
    }, files[sample.file]);
    assert.equal(doc.namespace, "http://www.w3.org/2003/InkML");
    assert.equal(doc.language, "fr");
    assert.equal(doc.truth, i ? correction : "été");
    assert.equal(doc.encoding, "application/json");
    assert.deepEqual(doc.profile, { version: 1, traceIds: doc.ids, truthSpans: [], recognition: null });
    assert.deepEqual(doc.channels, ["X", "Y", "T", "F"]);
    assert.deepEqual(doc.points, i ? second : first);
  }

  await reset();
  await page.selectOption("#list", "fr");
  assert(await page.isDisabled("#start"));
  await page.check("#input-confirm");
  await page.click("#start");
  assert(await page.isDisabled("#export"));
  assert.equal(await page.innerText("#counts"), "0 confirmed · 0 skipped");
  await defaults();
  assert(!await page.isChecked("#licence"));
  assert.equal(await page.inputValue("#name"), "");
  assert(await page.isChecked("#input-confirm"));
  assert.equal(await page.inputValue("#input-detail"), "");
  assert.deepEqual(requests, []);
  assert.deepEqual(errors, []);
  await checkGuesses(browser, root);
  await checkDraws(browser, root);
  await checkFrench(browser, root);
  console.log("Offline capture, input method, pen-as-mouse hint, seeded draws, deletion and InkML ZIP passed.");
}

// Without a touch screen a pen is a graphics tablet; with no stroke yet, a
// fine pointer suggests a mouse and a coarse one a finger. Strokes refine the
// guess shown, but never change a confirmed answer.
async function checkGuesses(browser, root) {
  const page = await browser.newPage({ viewport: { width: 1000, height: 900 } });
  page.setDefaultTimeout(15000);
  await page.goto(new URL("recognition/capture/?list=custom", root).href);
  const guesses = await page.evaluate(async () => {
    const { guessMethod, deviceFor, penAsMouse, strokeType } = await import(new URL("../input-method.js", location.href).href);
    // Synthetic strokes: a tablet driver sending "mouse" with real pressure, a
    // real mouse (0.5 pressed, 0 at lift) and a pen.
    const stroke = (pointerType, ...pressures) => ({ pointerType, points: pressures.map(pressure => ({ pressure })) });
    const tabletAsMouse = stroke("mouse", 0.0001, 0.31, 0.67, 0);
    const mouse = stroke("mouse", 0.5, 0.5, 0);
    const pen = stroke("pen", 0.2, 0.4);
    return [
      strokeType(tabletAsMouse), strokeType(mouse), strokeType(stroke("mouse", 0.42)), strokeType(stroke("touch", 0.3)),
      guessMethod([tabletAsMouse, tabletAsMouse, pen], { touchScreen: false }),
      guessMethod([tabletAsMouse, mouse, tabletAsMouse], { touchScreen: false }),
      guessMethod([mouse, mouse, tabletAsMouse]), guessMethod([tabletAsMouse], { touchScreen: true }),
      penAsMouse("pen-tablet", [tabletAsMouse, pen]), penAsMouse("pen-tablet", [pen, mouse]),
      guessMethod(["pen", "pen", "mouse"], { touchScreen: false }), guessMethod(["pen"], { touchScreen: true }),
      guessMethod(["touch", "pen", "touch"]), guessMethod(["mouse"]), guessMethod(["unknown"]),
      guessMethod([], { coarse: true }), guessMethod([], { coarse: false }),
      ...["pen-tablet", "mouse", "trackpad", "other"].map(m => deviceFor(m, 400)),
      deviceFor("finger", 400), deviceFor("stylus-screen", 800),
      penAsMouse("pen-tablet", ["pen", "mouse"]), penAsMouse("stylus-screen", ["mouse"]),
      penAsMouse("pen-tablet", ["pen"]), penAsMouse("mouse", ["mouse"]),
    ];
  });
  assert.deepEqual(guesses, ["pen", "mouse", "pen", "touch", "pen-tablet", "pen-tablet", "mouse", "stylus-screen", false, true,
    "pen-tablet", "stylus-screen", "finger", "mouse", "other", "finger", "mouse",
    "computer", "computer", "computer", "unspecified", "phone", "tablet", true, true, false, false]);
  assert(await page.isChecked("#input-method input[value=mouse]"));
  // Before any stroke the guess is only the screen's: it says so.
  assert.equal(await page.innerText("#input-guess"),
    "Provisional guess, before any stroke: Mouse. Your first strokes will refine it.");
  await page.check("#input-confirm");
  await page.fill("#custom", "un");
  await page.click("#start");
  await settle(page);
  const { x, y } = await page.locator("#pad").boundingBox();
  const cdp = await page.context().newCDPSession(page);
  const pen = (type, dx, dy, force) => cdp.send("Input.dispatchMouseEvent", {
    pointerType: "pen", type, button: "left", buttons: force ? 1 : 0, x: x + dx, y: y + dy, force,
  });
  await pen("mousePressed", 40, 60, 0.5);
  await pen("mouseMoved", 70, 90, 0.5);
  await pen("mouseReleased", 90, 100, 0);
  await page.click("#confirm");
  assert(await page.isChecked("#input-method input[value=mouse]"));
  assert.equal(await page.innerText("#input-guess"), "Our guess: Graphics tablet without a screen.");
  assert.equal(await page.innerText("#input-summary-hint"),
    "Your strokes came from a pen or stylus. Check your choice. You can still export.");
  await page.close();
}

// A drawn run: the same seed gives the same prompts, and the ZIP records the
// draw and, per sample, the prompt id, category and reading type.
async function checkDraws(browser, root) {
  const page = await browser.newPage({ viewport: { width: 1000, height: 900 } });
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const url = new URL("recognition/capture/?list=letters&size=10&seed=4242", root).href;
  await page.goto(url);
  assert.equal(await page.inputValue("#list"), "letters");
  assert(await page.isVisible("#draw-options"));
  assert.match(await page.innerText("#preview"), /^10 /);
  const expected = await page.evaluate(async () => {
    const { draw } = await import(new URL("../draw.js", location.href).href);
    return {
      letters: draw({ category: "letters", language: "en", count: 10, seed: 4242 }),
      mixed: draw({ category: "mixed", language: "fr", count: 20, seed: 7 }),
      other: draw({ category: "letters", language: "en", count: 10, seed: 4243 }).map(p => p.text),
    };
  });
  assert.equal(new Set(expected.letters.map(p => p.id)).size, 10);
  assert.notDeepEqual(expected.letters.map(p => p.text), expected.other);
  // Mixed takes every category in turn, with no repeat.
  assert.equal(new Set(expected.mixed.map(p => p.id)).size, 20);
  assert.equal(new Set(expected.mixed.slice(0, 5).map(p => p.category)).size, 5);
  const words = async () => {
    const seen = [];
    for (let i = 0; i < 10; i++) {
      seen.push(await page.innerText("#word"));
      await page.click("#skip");
    }
    return seen;
  };
  await page.check("#input-confirm");
  await page.click("#start");
  await settle(page);
  // The first prompt is written, then the rest is skipped.
  const box = await page.locator("#pad").boundingBox();
  assert.equal(await page.innerText("#word"), expected.letters[0].text);
  await page.mouse.move(box.x + 60, box.y + 60);
  await page.mouse.down();
  await page.mouse.move(box.x + 90, box.y + 120, { steps: 3 });
  await page.mouse.up();
  await page.click("#confirm");
  const pending = page.waitForEvent("download");
  await page.click("#export");
  const download = await pending;
  const manifest = JSON.parse(execFileSync("unzip", ["-p", await download.path(), "manifest.json"], { encoding: "utf8" }));
  assert.equal(manifest.list, "en");
  assert.equal(manifest.device, "computer");
  assert.deepEqual(Object.keys(manifest).slice(0, 6), ["version", "list", "language", "device", "input", "draw"]);
  const pool = await page.evaluate(async () => (await import(new URL("../draw.js", location.href).href)).pool);
  assert.deepEqual(manifest.draw, { pool: pool.pool, version: pool.version, sha256: pool.sha256,
    category: "letters", seed: 4242, count: 10, ids: expected.letters.map(p => p.id) });
  assert.equal(pool.pool, "inkcommons-text-prompts");
  assert.equal(pool.version, 2);
  assert.match(pool.sha256, /^[0-9a-f]{64}$/);
  const [sample] = manifest.samples;
  assert.deepEqual(Object.keys(sample), ["id", "file", "prompt", "corrected", "pointerTypes", "pressure",
    "guides", "lang", "startedAt", "endedAt", "promptId", "category", "outputType"]);
  checkGuides(sample.guides);
  assert.equal(sample.promptId, expected.letters[0].id);
  assert.equal(sample.category, "letters");
  assert.equal(sample.outputType, expected.letters[0].outputType);
  assert.deepEqual(sample.pointerTypes, ["mouse"]);

  // The same link draws the same prompts again.
  for (const attempt of [0, 1]) {
    await page.goto(url);
    await page.check("#input-confirm");
    await page.click("#start");
    assert.deepEqual(await words(), expected.letters.map(p => p.text), `attempt ${attempt}`);
  }
  // A mixed run in French, 20 prompts.
  await page.goto(new URL("recognition/capture/?list=mixed&lang=fr&size=20&seed=7", root).href);
  assert.equal(await page.inputValue("#draw-language"), "fr");
  await page.check("#input-confirm");
  await page.click("#start");
  const mixed = [];
  for (let i = 0; i < 20; i++) {
    mixed.push(await page.innerText("#word"));
    await page.click("#skip");
  }
  assert.deepEqual(mixed, expected.mixed.map(p => p.text));
  assert.deepEqual(errors, []);
  await page.close();
}

// The pen-as-mouse hint in French, at the first stroke of a graphics tablet
// whose pen reaches the browser as a mouse.
async function checkFrench(browser, root) {
  const context = await browser.newContext({ locale: "fr-FR", viewport: { width: 1000, height: 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  await page.goto(new URL("recognition/capture/?list=custom", root).href);
  assert.equal(await page.innerText("#input-method legend"), "Comment écrivez-vous ?");
  assert.equal(await page.innerText("#start-hint"), "Confirmez comment vous écrivez.");
  assert.equal(await page.getAttribute("#consent a", "href"), "https://github.com/InkCommons/inkcommons-recognition");
  assert.match(await page.textContent("#consent"), /docs\/data\/consent-fr\.md/);
  assert.equal(await page.textContent("label:has(#evaluation) span"),
    "Utiliser pour l’évaluation : j’ai lu cette notice et je consens librement à l’évaluation décrite avec mes tracés. Nécessaire pour contribuer.");
  assert.match(await page.textContent("p.adults"), /^Réservé aux personnes majeures\u202F: pour contribuer, vous devez avoir au moins 18 ans/);
  await page.getByRole("radio", { name: "Tablette graphique sans écran" }).check();
  await page.fill("#custom", "un");
  await page.click("#start");
  await settle(page);
  assert.equal(await page.innerText("#pen-mouse"), "");
  const box = await page.locator("#pad").boundingBox();
  await page.mouse.move(box.x + 60, box.y + 60);
  await page.mouse.down();
  await page.mouse.move(box.x + 70, box.y + 80);
  await page.mouse.up();
  assert.equal(await page.innerText("#pen-mouse"), "Vos traits de stylet arrivent au navigateur comme une souris : " +
    "la pression est perdue. Vérifiez les réglages du pilote de la tablette (mode stylet, mode absolu) " +
    "ou rebranchez la tablette, puis rechargez la page.");
  await page.click("#confirm");
  assert.equal(await page.innerText("#input-written"), "Écrit avec : tablette graphique sans écran");
  assert.equal(await page.innerText("#input-change"), "Modifier");
  await context.close();
}
(async () => {
  const browser = await chromium.launch();
  try { await check(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
