// Use only synthetic strokes. Set CAPTURE_ZIP to retain the download for reader tests.
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { chromium } = require("playwright");
const { checkMailto, checkPersonal, checkNoBanner } = require("./send.cjs");

async function check(browser) {
  const root = process.argv[2] || "http://127.0.0.1:8000/";
  const page = await browser.newPage({ viewport: { width: 360, height: 800 }, hasTouch: true });
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const context = page.context();
  await page.goto(new URL("recognition/capture/", root).href);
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

  // Deleting resets the prompt list to the interface language.
  assert.equal(await page.inputValue("#list"), "en");
  await page.selectOption("#list", "fr");
  await page.selectOption("#device", "phone");
  await page.click("#start");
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
  const box = await pad.boundingBox();
  await page.mouse.move(box.x + 82, box.y + 44);
  await page.mouse.down();
  await page.mouse.move(box.x + 84, box.y + 130, { steps: 4 });
  await page.mouse.up();
  const second = await recorded();
  await page.fill("#reference", " ");
  assert(await page.isDisabled("#confirm"));
  const correction = "cœur & <l'été> 🖋";
  await page.fill("#reference", correction);
  await page.click("#confirm");
  assert.equal(await page.innerText("#counts"), "2 confirmed · 1 skipped");

  // Input method: guessed from the strokes (mostly pen) on a touch screen,
  // preselected, and required to be confirmed before any export.
  const stylus = "Stylus on the screen (tablet, phone, pen display or 2-in-1 laptop)";
  assert.equal(await page.innerText("#input-method legend"), "How did you write?");
  assert(await page.isChecked("#input-method input[value=stylus-screen]"));
  assert.equal(await page.innerText("#input-guess"), `Our guess: ${stylus}.`);
  assert(!await page.isChecked("#input-confirm"));
  assert(await page.isDisabled("#export"));
  assert.equal(await page.innerText("#export-hint"), "Confirm how you wrote to export.");
  assert.equal(await page.innerText("#input-mismatch"), "");
  // No brand is named anywhere in the choice.
  assert.doesNotMatch(await page.innerText("#input-method"), /Wacom|Intuos|Cintiq|Apple|Pencil|S Pen|Samsung|Surface|iPad/);
  // Picking another method confirms it; a pen majority under "Mouse" shows a hint, not a block.
  await page.getByRole("radio", { name: "Mouse" }).check();
  assert(await page.isChecked("#input-confirm"));
  assert.equal(await page.innerText("#input-mismatch"),
    "Your strokes came from a pen or stylus. Check your choice. You can still export.");
  assert(await page.isEnabled("#export"));
  // "Other" needs a few words, without personal or brand information.
  assert(await page.isHidden("#input-detail"));
  await page.getByRole("radio", { name: "Other" }).check();
  assert(await page.isVisible("#input-detail"));
  assert.equal(await page.innerText("#input-detail-hint"), "No personal or brand information, for example “voice control”.");
  assert.equal(await page.innerText("#input-mismatch"), "");
  assert(await page.isDisabled("#export"));
  assert.equal(await page.innerText("#export-hint"), "Describe the other input method in a few words to export.");
  await page.fill("#input-detail", " Voice  control ");
  assert(await page.isEnabled("#export"));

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
    "licence", "publishable", "samples"]);
  assert.deepEqual(named.input, { method: "other", detail: "Voice control", guessed: "stylus-screen" });
  assert.deepEqual(named.licence, { id: "CC-BY-4.0", url: "https://creativecommons.org/licenses/by/4.0/legalcode.en",
    accepted: true });
  assert.equal(named.publishable, true);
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
  assert.equal(manifest.device, "phone");
  assert.deepEqual(manifest.input, { method: "stylus-screen", guessed: "stylus-screen" });
  assert.equal(manifest.language, "fr");
  assert.deepEqual(manifest.contributor, { version: 1, credit: "anonymous", uses: { evaluation: false, training: false } });
  // A personal export has no licence and is not publishable.
  assert.equal("licence" in manifest, false);
  assert.equal(manifest.publishable, false);
  assert(!files["manifest.json"].includes("Zo"));
  assert.deepEqual(manifest.samples, [
    { id: "word-0001", file: "word-0001.inkml", prompt: "été", corrected: false, pointerTypes: ["pen", "pen"] },
    { id: "word-0002", file: "word-0002.inkml", prompt: "très", corrected: true, pointerTypes: ["mouse"] },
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
  await page.click("#start");
  assert(await page.isDisabled("#export"));
  assert.equal(await page.innerText("#counts"), "0 confirmed · 0 skipped");
  await defaults();
  assert(!await page.isChecked("#licence"));
  assert.equal(await page.inputValue("#name"), "");
  assert(!await page.isChecked("#input-confirm"));
  assert.equal(await page.inputValue("#input-detail"), "");
  assert.deepEqual(requests, []);
  assert.deepEqual(errors, []);
  await checkGuesses(browser, root);
  console.log("Offline capture, input method, deletion and InkML ZIP passed.");
}

// Without a touch screen a pen is a graphics tablet; with no stroke yet, a
// fine pointer suggests a mouse and a coarse one a finger.
async function checkGuesses(browser, root) {
  const page = await browser.newPage({ viewport: { width: 1000, height: 900 } });
  page.setDefaultTimeout(15000);
  await page.goto(new URL("recognition/capture/?list=custom", root).href);
  const guesses = await page.evaluate(async () => {
    const { guessMethod } = await import(new URL("../input-method.js", location.href).href);
    return [
      guessMethod(["pen", "pen", "mouse"], { touchScreen: false }), guessMethod(["pen"], { touchScreen: true }),
      guessMethod(["touch", "pen", "touch"]), guessMethod(["mouse"]), guessMethod(["unknown"]),
      guessMethod([], { coarse: true }), guessMethod([], { coarse: false }),
    ];
  });
  assert.deepEqual(guesses, ["pen-tablet", "stylus-screen", "finger", "mouse", "other", "finger", "mouse"]);
  assert(await page.isChecked("#input-method input[value=mouse]"));
  await page.fill("#custom", "un");
  await page.click("#start");
  const { x, y } = await page.locator("#pad").boundingBox();
  const cdp = await page.context().newCDPSession(page);
  const pen = (type, dx, dy, force) => cdp.send("Input.dispatchMouseEvent", {
    pointerType: "pen", type, button: "left", buttons: force ? 1 : 0, x: x + dx, y: y + dy, force,
  });
  await pen("mousePressed", 40, 60, 0.5);
  await pen("mouseMoved", 70, 90, 0.5);
  await pen("mouseReleased", 90, 100, 0);
  await page.click("#confirm");
  assert(await page.isChecked("#input-method input[value=pen-tablet]"));
  assert.equal(await page.innerText("#input-guess"), "Our guess: Graphics tablet without a screen.");
  await page.close();
}

(async () => {
  const browser = await chromium.launch();
  try { await check(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
