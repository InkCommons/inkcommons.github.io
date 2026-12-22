// Exercise all live pads without a model or contributor data.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const root = process.argv[2];
const worker = `
onmessage = ({ data }) => {
  if ("local" in data) return postMessage({ready: true});
  const candidates = Array.from({length: 12}, (_, i) => ({
    latex: "x + " + i, mathml: '<math xmlns="http://www.w3.org/1998/Math/MathML"><mi>x</mi></math>', score: 1 / (i + 1)
  }));
  postMessage({revision: data.revision, result: {kind: "math", candidates}});
};`;

// Take the actual downloads from the help dialog. Replay the final trace as
// pen input and check the edit independently of the animation's classifier.
async function exerciseDemos(page) {
  const cases = await page.evaluate(async () => {
    const { parseInkml } = await import("/recognition/inkml-open.js?v=edits1");
    const { createPad } = await import("/recognition/pad.js?v=gestures4");
    const select = document.querySelector("#gesture-help select");
    const canvas = document.createElement("canvas");
    canvas.style.width = "300px";
    canvas.style.height = "150px";
    document.body.append(canvas);
    const pad = createPad(canvas, () => {}, { movable: true });
    const { classify } = await import("/recognition/ink-gestures.js?v=spacing3");
    const spacing = { insert: true, bridge: true, space: true };
    const results = [];
    for (const option of select.options) {
      select.value = option.value;
      select.dispatchEvent(new Event("change"));
      const link = document.querySelector("#gesture-help .gesture-player a");
      const { strokes, timed } = parseInkml(decodeURIComponent(link.href.split(",")[1]));
      const key = option.value;
      const switches = { scratch: true, lasso: true, ...spacing };
      if (key in spacing && classify(strokes, 1, { ...switches, [key]: false })) {
        throw Error(key + " should stay ink when disabled");
      }
      Object.assign(pad.gestures, switches, { insert: key === "insert", bridge: key === "bridge", space: key === "space" });
      const command = strokes.pop().points;
      for (const withPressure of [false, true]) {
        const original = structuredClone(strokes);
        if (withPressure) {
          for (const s of original) s.points.forEach((p, i) => { p.pressure = (i + 1) / s.points.length; });
        }
        const rect = canvas.getBoundingClientRect();
        pad.reset(structuredClone(original), rect);
        for (const [i, p] of command.entries()) {
          const up = i === command.length - 1;
          const type = up ? "pointerup" : i ? "pointermove" : "pointerdown";
          canvas.dispatchEvent(new PointerEvent(type, { pointerType: "pen", pointerId: 5,
            clientX: rect.left + p.x, clientY: rect.top + p.y, button: 0, buttons: up ? 0 : 1 }));
        }
        const selected = pad.selection ? Array.from(pad.selection.items, s => pad.strokes.indexOf(s)) : [];
        const preview = structuredClone(pad.strokes);
        if (pad.selection) pad.deleteSelection();
        const edited = structuredClone(pad.strokes);
        pad.undo();
        const undone = structuredClone(pad.strokes);
        pad.redo();
        results.push({ name: option.value, timed, original, selected, preview, edited, undone, redone: structuredClone(pad.strokes) });
      }
    }
    canvas.remove();
    return results;
  });
  const shifts = { insert: 40, space: 24, bridge: -39 };
  const names = ["short", "slanted", "vertical", "loop", ...Object.keys(shifts)];
  assert.deepEqual(cases.map(c => c.name).sort(), [...names, ...names].sort());
  for (const { name, timed, original, selected, preview, edited, undone, redone } of cases) {
    assert.ok(timed && original.length === 5, name);
    assert.deepEqual(selected.sort(), name === "loop" ? [0, 1] : [], name);
    if (name === "loop") assert.deepEqual(preview, original, "select without changing ink");
    assert.deepEqual(redone, edited, name + " redo");
    const expected = shifts[name] ? original : original.slice(2);
    if (shifts[name]) {
      // The importer adds a fractional margin. Compare the shift with
      // subpixel tolerance, then compare every other field exactly.
      for (const [i, stroke] of edited.entries()) {
        if (i < 2) continue;
        for (const [j, p] of stroke.points.entries()) {
          const start = original[i].points[j].x;
          assert.ok(Math.abs(p.x - start - shifts[name]) < 1e-8, name + " shift");
          p.x = start;
        }
      }
    }
    assert.deepEqual(edited, expected, name + " edits only the intended strokes");
    assert.deepEqual(undone, original, name + " undo");
  }
}

// Feed the same coordinates to all pad pages without using real handwriting.
async function gestures(page, demo) {
  const pad = page.locator("#pad");
  const pixels = () => pad.evaluate(c => c.toDataURL());
  const write = (points, cancel = false) => pad.evaluate((canvas, { points, cancel }) => {
    const { left, top } = canvas.getBoundingClientRect();
    for (const [i, [x, y]] of [...points, points.at(-1)].entries()) {
      const type = !i ? "pointerdown" : i < points.length ? "pointermove" : cancel ? "pointercancel" : "pointerup";
      canvas.dispatchEvent(new PointerEvent(type, { pointerType: "pen", pointerId: 99,
        clientX: left + x, clientY: top + y, button: 0, buttons: i < points.length ? 1 : 0 }));
    }
  }, { points, cancel });
  const loop = Array.from({length: 33}, (_, i) =>
    [80 + 45 * Math.cos(i * Math.PI / 16), 80 + 50 * Math.sin(i * Math.PI / 16)]);
  const scratch = Array.from({length: 8}, (_, i) => [i % 2 ? 120 : 40, 60 + i * 6]);
  const undo = () => page.keyboard.press("Control+z");
  const selected = () => page.isVisible("#selection-actions");
  const empty = await pixels();
  await page.click("#gestures");
  assert.match(await page.innerText("#gesture-help"), /Raturer/);
  // Capture and Evaluate forbid fetch, even from this site.
  await page.selectOption("#gesture-help select", "vertical");
  assert.ok(await page.isVisible("#gesture-help .gesture-path"));
  assert.ok(await page.isEnabled("#gesture-help .gesture-player button"));
  assert.equal(await page.isVisible("#gesture-move"), demo);
  const previews = page.locator("#gesture-help [data-gesture]");
  assert.equal(await previews.count(), demo ? 3 : 0);
  if (demo) {
    await exerciseDemos(page);
    const play = page.locator("#gesture-help .gesture-player > div > button");
    const select = page.locator("#gesture-help select");
    await previews.nth(0).hover();
    assert.equal(await select.inputValue(), "insert");
    assert.equal(await play.innerText(), "Pause");
    await previews.nth(0).focus();
    await page.keyboard.press("Tab");
    assert.equal(await select.inputValue(), "bridge");
    assert.equal(await play.innerText(), "Pause");
    await previews.nth(2).tap();
    assert.equal(await select.inputValue(), "space");
    assert.equal(await play.innerText(), "Pause");
    assert.equal(await previews.nth(2).getAttribute("aria-pressed"), "true");
    for (const key of ["insert", "bridge", "space"]) assert.ok(!await page.isChecked("#gesture-" + key));
  }
  await page.keyboard.press("Escape");
  await write(scratch);
  assert.ok(await pixels() !== empty, "scratch in empty space is ink");
  await undo();
  await write([[200, 50], [200, 110]]);
  const right = await pixels();
  await write([[80, 50], [80, 110]]);
  const both = await pixels();
  await write(scratch);
  assert.ok(await pixels() === right, "erase only touched strokes");
  await undo();
  assert.ok(await pixels() === both);
  await page.keyboard.press("Control+Shift+z");
  assert.ok(await pixels() === right, "redo entire scratch");
  await undo();
  await page.click("#redo-ink");
  assert.ok(await pixels() === right);
  await undo();
  await write(loop);
  assert.ok(await selected());
  await undo();
  assert.ok(!await selected() && await pixels() !== both, "recover a misread loop as ink");
  await undo();
  assert.ok(await pixels() === both);
  assert.ok(await page.isEnabled("#redo-ink"));
  await write([[260, 100]]);
  assert.ok(await page.isDisabled("#redo-ink"), "new ink branches history");
  await undo();
  await write(loop);
  await write([[180, 90], [240, 110]]);
  assert.ok(!await selected() && await pixels() === both, "outside contact only deselects");
  await write(loop);
  const marked = await pixels();
  await write([[80, 80], [125, 80]], true);
  assert.ok(await pixels() === marked, "cancel rolls back");
  await write([[80, 80], [125, 80]]);
  await write([[255, 80]]);
  assert.ok((await pixels() !== both) === demo, "only the demo can translate recorded points");
  if (demo) await undo();
  assert.ok(await pixels() === both);
  await write(loop);
  await pad.scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  const box = await pad.boundingBox();
  for (let i = 0; i < 2; i++) await page.touchscreen.tap(box.x + 80, box.y + 80);
  assert.ok(await page.isVisible("#selection-menu"));
  await page.locator("#selection-delete").tap();
  assert.ok(!await page.isVisible("#selection-menu"));
  assert.ok(await pixels() === right);
  await undo();
  assert.ok(await pixels() === both, "undo after menu deletion " + page.url());
  await write(loop);
  assert.ok(await selected(), "lasso before eraser " + page.url());
  await page.locator("#eraser").tap();
  assert.ok(!await selected(), "eraser did not dismiss selection " + page.url());
  assert.ok(await pixels() === right, "remaining ink after erase " + page.url());
  await undo();
  await page.click("#gestures");
  for (const key of ["insert", "bridge", "space"]) assert.equal(await page.isVisible("#gesture-" + key), demo);
  if (demo) {
    await page.evaluate(async () => {
      const {classify} = await import("/recognition/ink-gestures.js?v=spacing3");
      const stroke = (...points) => ({points: points.map(([x, y]) => ({x, y}))});
      const ink = [stroke([80, 50], [80, 110]), stroke([200, 50])];
      const down = stroke([140, 45], [140, 110]);
      const enabled = { insert: true, bridge: true, space: true };
      const run = (path, width = 300, extra = []) => classify([...ink, ...extra, path], 1, enabled, width);
      for (const path of [
        stroke([149, 80], [139, 66], [130, 75]),
        stroke([131, 80], [140, 70], [149, 80]),
        stroke([73, 92], [135, 32], [143, 34], [207, 87]),
      ]) {
        if (run(path, 400)?.shift.kind !== "insert") throw Error("Small, uneven and reversed carets");
      }
      if (run(stroke([131, 66], [140, 80], [149, 66])) ||
          run(stroke([122, 80], [155, 60], [158, 80]))) throw Error("Not a caret");
      const shift = run(down)?.shift;
      if (shift?.dx !== 24 || !shift.items.has(ink[1]) || shift.items.has(ink[0])) throw Error("Spacing target");
      if (run(down, 210) || run(stroke([140, 110], [140, 45])) ||
          run(down, 300, [stroke([130, 50], [150, 50])]) || run(down, 300, [stroke([200, 260])])) throw Error("Unsafe cut");
    });
    await page.check("#gesture-insert");
    await page.check("#gesture-bridge");
    assert.ok(!await page.isChecked("#gesture-space"));
    await page.click("#gestures-done");
    // Write |x| and ‖x‖ in the gap between the two strokes. The existing
    // marks and the x must not shift, even when both other commands are on.
    const exported = () => page.evaluate(() => new Promise(resolve => {
      const original = URL.createObjectURL;
      URL.createObjectURL = blob => {
        URL.createObjectURL = original;
        resolve(blob.text());
        return original.call(URL, blob);
      };
      document.querySelector("#save-ink").click();
    }));
    const traces = async () => (await exported()).match(/<trace [^>]+>[^<]+<\/trace>/g);
    for (const bars of [[110, 170], [100, 110, 170, 180]]) {
      await write([[130, 65], [150, 95]]);
      await write([[130, 95], [150, 65]]);
      for (const x of bars) {
        const before = await traces();
        await write([[x, 45], [x, 110]]);
        const after = await traces();
        assert.equal(after.length, before.length + 1);
        assert.deepEqual(after.slice(0, -1), before);
      }
      for (let i = 0; i < bars.length + 2; i++) await undo();
      assert.ok(await pixels() === both);
    }
    await page.click("#gestures");
    await page.check("#gesture-space");
    await page.click("#gestures-done");
    for (const gesture of [[[140, 45], [140, 110]], [[125, 92], [140, 65], [155, 92]],
        [[96, 89], [105, 66], [170, 66], [187, 89]]]) {
      await write(gesture);
      const spaced = await pixels();
      assert.ok(spaced !== both);
      await undo();
      assert.ok(await pixels() === both);
      await page.click("#redo-ink");
      assert.ok(await pixels() === spaced);
      await undo();
    }
    const firstTrace = xml => xml.match(/<trace xml:id="t0">[^<]+<\/trace>/)[0];
    const initial = await exported();
    await write(loop);
    await page.waitForSelector("#suggestions button");
    await page.click("#selection-open");
    await page.click("#selection-edit");
    await page.waitForSelector("#formula-edit[data-ready=true]");
    await page.click("#wrap-root");
    await page.click("#rewrite");
    await page.waitForFunction(() => document.querySelector("#formula-edit").dataset.rewritten?.includes("sqrt"));
    assert.ok(!await selected());
    const corrected = await pixels();
    assert.ok(corrected !== both && corrected !== right);
    const edited = await exported();
    assert.equal(firstTrace(edited), firstTrace(initial), "neighbouring stroke retains all channels");
    assert.ok(edited.includes("inkcommons-formula-edit"));
    assert.ok(edited.includes('type="synthetic-traces">t1 '));
    const flags = await page.evaluate(async xml => {
      const { parseInkml } = await import("/recognition/inkml-open.js?v=edits1");
      return parseInkml(xml).strokes.map(s => !!s.synthetic);
    }, edited);
    assert.ok(!flags[0] && flags.slice(1).every(Boolean));
    await undo();
    assert.ok(await pixels() === both, "formula correction is atomic");
    assert.equal(await exported(), initial);
    await page.click("#redo-ink");
    assert.ok(await pixels() === corrected);
    await undo();
    await page.click("#gestures");
  }
  await page.uncheck("#gesture-scratch");
  await page.uncheck("#gesture-lasso");
  await page.click("#gestures-done");
  await write(loop);
  assert.ok(!await selected());
  await undo();
  await write(scratch);
  assert.ok(await pixels() !== right);
  await page.click("#gestures");
  await page.check("#gesture-scratch");
  await page.check("#gesture-lasso");
  await page.click("#gestures-done");
  await page.click("#clear");
  assert.ok(await pixels() === empty && await page.isDisabled("#undo"));
  assert.ok(await page.isDisabled("#redo-ink"));
}

async function check(browser) {
  const page = await browser.newPage({ viewport: {width: 390, height: 844}, hasTouch: true, locale: "fr-FR" });
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.route(/\/recognition\/demo\/worker\.js/, route => route.fulfill({ contentType: "text/javascript", body: worker }));
  for (const path of ["demo/?type=formula", "capture/", "evaluate/?set=numbers&size=10&seed=3"]) {
    await page.goto(new URL("recognition/" + path, root).href);
    if (path.startsWith("capture")) await page.locator("#input-method input[type=radio]").first().check();
    if (!path.startsWith("demo")) {
      await page.locator("#start:enabled").or(page.locator("#input-confirm")).first().waitFor();
      if (await page.locator("#input-confirm").count()) await page.check("#input-confirm");
      await page.click("#start");
    }
    const pad = page.locator("#pad");
    await pad.scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    const pixels = () => pad.evaluate(c => c.toDataURL());
    const empty = await pixels();
    const box = await pad.boundingBox();
    const y = box.y + box.height / 2;
    await page.touchscreen.tap(box.x + 55, y);
    await page.touchscreen.tap(box.x + 130, y);
    const ink = await pixels();
    assert.ok(ink !== empty);
    await page.locator("#eraser").tap();
    assert.equal(await page.getAttribute("#eraser", "aria-pressed"), "true");
    const now = await pad.boundingBox();
    await page.mouse.move(now.x + 25, now.y + now.height / 2);
    await page.mouse.down();
    await page.mouse.move(now.x + 150, now.y + now.height / 2);
    await page.mouse.up();
    assert.ok(await pixels() === empty, path + " swept erasure");
    assert.ok(await page.isEnabled("#undo"));
    await page.keyboard.press("Control+z");
    assert.ok(await pixels() === ink, path + " atomic undo");
    await page.locator("#eraser-options").tap();
    await page.locator("#erase-once").tap();
    const next = await pad.boundingBox();
    await page.touchscreen.tap(next.x + 55, next.y + next.height / 2);
    assert.equal(await page.getAttribute("#pen", "aria-pressed"), "true");
    const part = await pixels();
    assert.ok(part !== ink && part !== empty);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    if (path.startsWith("demo")) {
      const strip = page.locator("#suggestions");
      await strip.locator("math").first().waitFor();
      assert.equal(await strip.locator("button").count(), 12);
      const aboveSettings = () => page.evaluate(() => document.querySelector("#suggestions").getBoundingClientRect().bottom
        <= document.querySelector("#pad-settings").getBoundingClientRect().top);
      assert.ok(await aboveSettings(), "choices must precede paper settings on a phone");
      await strip.locator("button").nth(1).tap();
      assert.equal(await page.inputValue("#selected-reading"), "x + 1");
      const size = () => strip.locator("math").first().evaluate(m => parseFloat(getComputedStyle(m).fontSize));
      const normal = await size();
      await page.selectOption("#suggestion-size", "large");
      const large = await size();
      await page.selectOption("#suggestion-size", "extra-large");
      assert.ok(normal < large && large < await size());
      await page.uncheck("#render-formulas");
      assert.equal(await strip.locator("math").count(), 0);
      assert.equal(await strip.locator("button").first().innerText(), "x + 0");
      await page.check("#render-formulas");
      await page.setViewportSize({width: 1024, height: 768});
      await page.waitForSelector("#results #suggestions");
      assert.equal(await page.inputValue("#selected-reading"), "x + 1");
      await page.setViewportSize({width: 390, height: 844});
      await page.waitForSelector("#input #suggestions");
      assert.ok(await aboveSettings());
    }
    await page.click("#clear");
    assert.ok(await page.isDisabled("#undo"));
    assert.ok(await pixels() === empty);
    await gestures(page, path.startsWith("demo"));
  }
  await page.evaluate(() => {
    localStorage.setItem("inkcommons-gesture-spacing", "true");
    for (const key of ["insert", "bridge", "space"]) localStorage.removeItem("inkcommons-gesture-" + key);
  });
  await page.goto(new URL("recognition/demo/?type=formula", root).href);
  await page.click("#gestures");
  assert.ok(await page.isChecked("#gesture-insert"));
  assert.ok(await page.isChecked("#gesture-bridge"));
  assert.ok(!await page.isChecked("#gesture-space"), "legacy opt-in must not enable a downward stroke");
  await page.uncheck("#gesture-insert");
  await page.check("#gesture-space");
  await page.click("#gestures-done");
  await page.reload();
  await page.click("#gestures");
  assert.ok(!await page.isChecked("#gesture-insert"));
  assert.ok(await page.isChecked("#gesture-bridge"));
  assert.ok(await page.isChecked("#gesture-space"));
  assert.deepEqual(errors, []);
  console.log("Gestures, pen, eraser, atomic undo, reset and reading controls passed");
}
(async () => {
  const browser = await chromium.launch();
  try { await check(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
