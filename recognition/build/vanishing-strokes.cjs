// Strokes must not vanish from the shared pad (recognition/pad.js).
// Reported on Brave (Chromium) for macOS with a Wacom pen: "(", ")", "-"
// and the first arc of a round x disappeared. Pen input is emulated through
// CDP Input.dispatchMouseEvent with pointerType "pen", pressure and tilt;
// touch through Input.dispatchTouchEvent. Each case failed before the fix.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");

const root = process.argv[2] || "http://127.0.0.1:8000/";
const pages = [
  { name: "capture (text)", path: "recognition/capture/?lang=en", start: "en" },
  { name: "capture (maths)", path: "recognition/capture/?lang=en", start: "math" },
  { name: "demo", path: "recognition/demo/?lang=en" },
];

async function open(browser, target, options = {}) {
  const context = await browser.newContext({ locale: "en-US", viewport: { width: 1152, height: 900 }, ...options });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  // The demo fetches its model from the Hub: the pad must work without it.
  await page.route(/huggingface\.co/, route => route.abort());
  await page.goto(new URL(target.path, root).href);
  if (target.start) {
    await page.selectOption("#list", target.start);
    // "How are you writing?" is answered before starting.
    await page.check("#input-confirm");
    await page.click("#start");
  }
  const cdp = await context.newCDPSession(page);
  await page.locator("#pad").scrollIntoViewIfNeeded();
  // Starting focuses the prompt with a smooth scroll: wait until the pad stops moving.
  let box;
  for (let last = null; ; last = box.y) {
    box = await page.locator("#pad").boundingBox();
    if (box.y === last) break;
    await page.waitForTimeout(150);
  }
  const session = { page, cdp, box, errors, context };
  // Clicking Undo can scroll the page: find the pad again before a gesture.
  session.refresh = async () => {
    await page.locator("#pad").scrollIntoViewIfNeeded();
    session.box = await page.locator("#pad").boundingBox();
  };
  return session;
}

// Opaque pixels on the pad: ink that the writer can see.
function ink(page) {
  return page.evaluate(() => {
    const pad = document.getElementById("pad");
    const data = pad.getContext("2d").getImageData(0, 0, pad.width, pad.height).data;
    let n = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i]) n++;
    return n;
  });
}

// Strokes kept in the data: undo them one by one. This empties the pad.
async function strokes(page) {
  let n = 0;
  while (await page.isEnabled("#undo")) {
    await page.click("#undo");
    n++;
  }
  return n;
}

function pen(session) {
  const send = (type, [x, y], o = {}) => session.cdp.send("Input.dispatchMouseEvent", {
    type, x: session.box.x + x, y: session.box.y + y, pointerType: o.pointerType ?? "pen",
    button: o.button ?? "none", buttons: o.buttons ?? 0, force: o.force ?? 0,
    tiltX: 25, tiltY: -15, clickCount: o.clickCount ?? 0,
  });
  return {
    hover: point => send("mouseMoved", point),
    // A Wacom stroke: hover in, pressure 0 at both ends, hover out.
    async stroke(points, { up = "pen" } = {}) {
      await session.refresh();
      await send("mouseMoved", [points[0][0] - 4, points[0][1] - 6]);
      await send("mousePressed", points[0], { button: "left", buttons: 1, force: 0, clickCount: 1 });
      for (const [i, point] of points.slice(1).entries()) {
        await send("mouseMoved", point, { button: "left", buttons: 1, force: i === points.length - 2 ? 0 : 0.45 });
      }
      await send("mouseReleased", points.at(-1), { button: "left", force: 0, clickCount: 1, pointerType: up });
      await send("mouseMoved", [points.at(-1)[0] + 5, points.at(-1)[1] + 8], { pointerType: up });
    },
  };
}

// "(" or ")": a narrow, mostly vertical arc. "-": a nearly flat dash.
const arc = (cx, dir) => Array.from({ length: 16 }, (_, i) => {
  const a = -1 + (2 * i) / 15;
  return [cx + dir * 22 * Math.cos(a), 95 + 55 * Math.sin(a)];
});
const dash = x => Array.from({ length: 8 }, (_, i) => [x + 5 * i, 100]);

async function penCases(browser, target) {
  const session = await open(browser, target);
  const { page, errors } = session;
  const p = pen(session);

  // Parentheses, a dash and the first arc of a round x, with hover between.
  await p.hover([30, 30]);
  await p.stroke(arc(60, -1));
  await p.stroke(dash(110));
  await p.stroke(arc(200, 1));
  await p.stroke(arc(260, 1)); // x, first arc
  await p.stroke(arc(280, -1)); // x, second arc
  await p.hover([400, 40]);
  assert(await ink(page) > 1000, `${target.name}: pen strokes are visible`);
  assert.equal(await strokes(page), 5, `${target.name}: hover adds no stroke and drops none`);

  // A text selection that covers the pad: Chromium starts a drag of the
  // selection, takes the pointer away and the stroke was deleted.
  await page.evaluate(() => getSelection().selectAllChildren(document.body));
  await p.stroke(arc(60, -1));
  await p.stroke(dash(110));
  assert.equal(await strokes(page), 2, `${target.name}: strokes over a selection are kept`);
  await page.evaluate(() => getSelection().removeAllRanges());

  // The browser takes the pointer away mid-stroke: keep what was written.
  await page.evaluate(() => {
    const pad = document.getElementById("pad");
    pad.addEventListener("pointermove", function release(event) {
      if (!event.buttons || !pad.hasPointerCapture(event.pointerId)) return;
      pad.removeEventListener("pointermove", release);
      pad.releasePointerCapture(event.pointerId);
    });
  });
  await p.stroke(arc(60, -1));
  assert.equal(await strokes(page), 1, `${target.name}: lost pointer capture keeps the stroke`);

  // Pen down, but the lift arrives as a mouse event with another pointer id.
  // The pad stayed busy, merged the next stroke and then lost both.
  await p.stroke(arc(60, -1), { up: "mouse" });
  await p.stroke(arc(160, 1));
  assert(await page.isEnabled("#undo"), `${target.name}: the pad is not left drawing`);
  assert.equal(await strokes(page), 2, `${target.name}: a mouse-type lift ends the pen stroke`);

  // Taps with no movement (i dot, decimal point) are drawn as dots.
  for (const pointerType of ["pen", "mouse"]) {
    await session.refresh();
    await session.cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: session.box.x + 90, y: session.box.y + 90, button: "left", buttons: 1, clickCount: 1, pointerType, force: 0.3 });
    await session.cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: session.box.x + 90, y: session.box.y + 90, button: "left", clickCount: 1, pointerType });
    assert(await ink(page) > 10, `${target.name}: a ${pointerType} tap is visible`);
    assert.equal(await strokes(page), 1, `${target.name}: a ${pointerType} tap is kept`);
  }

  // Mouse strokes through Playwright, ending outside the pad.
  await session.refresh();
  await page.mouse.move(session.box.x + 60, session.box.y + 60);
  await page.mouse.down();
  await page.mouse.move(session.box.x + 70, session.box.y - 40, { steps: 5 });
  await page.mouse.up();
  assert.equal(await strokes(page), 1, `${target.name}: a mouse stroke that leaves the pad is kept`);

  // Moving the window to a screen with another pixel ratio (MacBook screen
  // and external monitor) fires no resize. The bitmap kept the old size
  // while ink was scaled by the new ratio, so ink on the right was clipped.
  // Headless Chromium does not fire the matchMedia change here either, so
  // the next stroke must refit the bitmap and redraw every stroke.
  await p.stroke(arc(60, -1));
  await session.cdp.send("Emulation.setDeviceMetricsOverride", { width: 1152, height: 900, deviceScaleFactor: 2, mobile: false });
  await page.waitForFunction(() => devicePixelRatio === 2);
  const right = Math.round(session.box.width * 0.8);
  await p.stroke(arc(right, 1));
  const state = await page.evaluate(right => {
    const pad = document.getElementById("pad");
    const ctx = pad.getContext("2d");
    const column = x => {
      const data = ctx.getImageData(Math.round((x - 40) * 2), 0, 160, pad.height).data;
      return data.some((v, i) => i % 4 === 3 && v);
    };
    return { width: pad.width, expected: Math.round(pad.getBoundingClientRect().width * 2), left: column(60), right: column(right) };
  }, right);
  assert.equal(state.width, state.expected, `${target.name}: the bitmap follows devicePixelRatio`);
  assert(state.left && state.right, `${target.name}: ink on both sides is visible at the new ratio`);
  assert.equal(await strokes(page), 2);
  await session.cdp.send("Emulation.clearDeviceMetricsOverride");

  assert.deepEqual(errors, []);
  await session.context.close();
}

async function touchCases(browser, target) {
  const session = await open(browser, target, {
    viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 3,
  });
  const { page, cdp, errors } = session;
  let box;
  const refresh = async () => {
    await session.refresh();
    box = session.box;
  };
  const touch = async (type, points) => {
    if (type === "touchStart") await refresh();
    return cdp.send("Input.dispatchTouchEvent", {
    type, touchPoints: points.map(([x, y], id) => ({ x: box.x + x, y: box.y + y, id })),
    });
  };
  const swipe = async (end = "touchEnd") => {
    await touch("touchStart", [[60, 60]]);
    for (let i = 1; i <= 6; i++) await touch("touchMove", [[60 + 3 * i, 60 + 12 * i]]);
    // Let Chromium deliver its frame-aligned moves before the lift.
    await page.evaluate(() => new Promise(requestAnimationFrame));
    await touch(end, []);
  };

  assert.equal(await page.evaluate(() => getComputedStyle(document.getElementById("pad")).touchAction), "none");
  await swipe();
  assert.equal(await strokes(page), 1, `${target.name}: a touch stroke is kept`);

  // The browser cancels a stroke that has already inked: keep it.
  await swipe("touchCancel");
  assert.equal(await strokes(page), 1, `${target.name}: a cancelled touch stroke is kept`);

  // A cancelled touch that never moved is a gesture, not ink.
  await touch("touchStart", [[60, 60]]);
  await touch("touchCancel", []);
  assert.equal(await strokes(page), 0, `${target.name}: a cancelled touch with no movement is dropped`);

  // A finger tap is a dot.
  await refresh();
  await page.touchscreen.tap(box.x + 80, box.y + 80);
  assert(await ink(page) > 10, `${target.name}: a tap is visible`);
  assert.equal(await strokes(page), 1, `${target.name}: a tap is kept`);

  // A second finger must not replace or clear the stroke being written.
  await touch("touchStart", [[60, 60]]);
  await touch("touchMove", [[70, 90]]);
  await touch("touchMove", [[80, 120], [200, 60]]);
  await touch("touchMove", [[90, 150], [210, 80]]);
  await touch("touchEnd", []);
  assert.equal(await strokes(page), 1, `${target.name}: a second finger adds no stroke`);

  assert.deepEqual(errors, []);
  await session.context.close();
}

(async () => {
  const browser = await chromium.launch();
  try {
    for (const target of pages) {
      await penCases(browser, target);
      await touchCases(browser, target);
    }
    console.log("Pen, mouse and touch strokes stay on the pad.");
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
