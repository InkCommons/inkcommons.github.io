// The video export's size budget search (cursive/video-budget.js), with
// model encoders instead of a browser. Runs with node; the server URL
// argument of the other checks is ignored.
const assert = require("node:assert/strict");
const budget = require("../video-budget.js");

// An encoder whose output grows with frames, pixels and bitrate.
function model({ perPixel = 0, overshoot = 1, floor = 0 } = {}) {
  const calls = [];
  const encode = async (s) => {
    calls.push(s);
    const frames = (s.total / 1000) * s.fps;
    const size = s.bitrate
      ? Math.round(((s.bitrate * s.total) / 8000) * overshoot) + floor
      : Math.round(frames * s.width * s.height * perPixel) + floor;
    return { size };
  };
  return { calls, encode };
}

(async () => {
  // Playback keeps one rate for the whole text and caps the writing time.
  assert.deepEqual(budget.playback(6000, 2, 12000), { rate: 2, writing: 3000, total: 4500 });
  const long = budget.playback(120000, 1, 12000);
  assert.equal(long.rate, 10);
  assert.equal(long.writing, 12000);
  assert.equal(long.total, 12000 + budget.hold);
  assert.ok(budget.clips[0] + budget.hold <= 15000, "a clip lasts at most 15 s");

  // Even dimensions, from the ratio of the frame.
  assert.deepEqual(budget.frameSize(480, 0.75), { width: 480, height: 360 });
  assert.deepEqual(budget.frameSize(321, 0.283), { width: 322, height: 90 });
  assert.equal(budget.budgets[0], 300000, "300 KB first");

  // The ladder lowers the frame rate before the width.
  const steps = budget.ladder.map((s) => [s.fps, s.width]);
  assert.deepEqual(steps, [[15, 480], [12, 480], [10, 480], [10, 400], [10, 320]]);

  // MP4: the first attempt aims the bitrate at the budget, and fits.
  {
    const { calls, encode } = model({ overshoot: 1 });
    const out = await budget.fit({ duration: 20000, speed: 1, budget: 300000, kind: "mp4", aspect: 0.75, encode });
    assert.ok(out.result && out.result.size <= 300000);
    assert.equal(calls.length, 1);
    assert.equal(out.settings.fps, 15);
    assert.equal(out.settings.width, 480);
    assert.equal(out.settings.bitrate, budget.bitrateFor(300000, out.settings.total));
    assert.equal(out.fast, false);
  }

  // MP4: an encoder that overshoots by 40% gets a lower bitrate, then fits.
  {
    const { calls, encode } = model({ overshoot: 1.4 });
    const out = await budget.fit({ duration: 20000, speed: 1, budget: 300000, kind: "mp4", aspect: 0.75, encode });
    assert.ok(out.result.size <= 300000);
    assert.equal(calls.length, 2);
    assert.ok(calls[1].bitrate < calls[0].bitrate);
    assert.equal(calls[1].width, calls[0].width, "the bitrate goes down before the width");
  }

  // MP4: an encoder that ignores the bitrate costs one retry per step.
  {
    const calls = [];
    const encode = async (s) => (calls.push(s), { size: Math.round(400000 * (s.width / 480) ** 2 * (s.fps / 15)) });
    const out = await budget.fit({ duration: 20000, speed: 1, budget: 300000, kind: "mp4", aspect: 0.75, encode });
    assert.ok(out.result.size <= 300000);
    assert.deepEqual(calls.map((s) => [s.fps, s.width]), [[15, 480], [15, 480], [12, 480], [12, 480], [10, 480]]);
  }

  // MP4: a small budget skips frame rates and widths that would smear.
  {
    const { calls, encode } = model();
    const out = await budget.fit({ duration: 20000, speed: 1, budget: 60000, kind: "mp4", aspect: 0.75, encode });
    assert.ok(out.result);
    const first = calls[0];
    assert.ok(first.fps < 15 || first.width < 480, JSON.stringify(first));
    assert.ok(first.bitrate / (first.fps * first.width * first.height) >= budget.minBits || first.width === 320);
  }

  // A long text plays faster, at one rate, and warns when it is very fast.
  {
    const { encode } = model();
    const out = await budget.fit({ duration: 200000, speed: 1, budget: 300000, kind: "mp4", aspect: 0.75, encode });
    assert.ok(out.settings.rate > budget.fastRate);
    assert.equal(out.fast, true);
    assert.ok(out.settings.total <= 15000);
  }
  {
    const { encode } = model();
    const out = await budget.fit({ duration: 8000, speed: 2, budget: 300000, kind: "mp4", aspect: 0.75, encode });
    assert.equal(out.settings.rate, 2, "a short text keeps the reader's speed");
  }

  // GIF: no bitrate; the frame rate, then the width go down until it fits.
  {
    const { calls, encode } = model({ perPixel: 0.02 });
    const out = await budget.fit({ duration: 20000, speed: 1, budget: 300000, kind: "gif", aspect: 0.75, encode });
    assert.ok(out.result.size <= 300000);
    assert.deepEqual(calls.map((s) => [s.fps, s.width]).slice(0, 3), [[15, 480], [12, 480], [10, 480]]);
    for (let i = 1; i < calls.length; i++)
      assert.ok(calls[i].fps * calls[i].width ** 2 <= calls[i - 1].fps * calls[i - 1].width ** 2 || calls[i].rate > calls[i - 1].rate);
    assert.ok(calls.every((s) => s.bitrate === 0));
  }

  // GIF: when 12 s does not fit even at 320 px, a shorter clip is tried.
  {
    const { calls, encode } = model({ perPixel: 0.035 });
    const out = await budget.fit({ duration: 60000, speed: 1, budget: 300000, kind: "gif", aspect: 0.75, encode });
    assert.ok(out.result, JSON.stringify(calls.map((s) => [s.clip, s.fps, s.width])));
    assert.equal(out.settings.clip, budget.clips[1]);
    assert.equal(out.settings.width, 320);
  }

  // Nothing fits: no result, and the number of encodings stays bounded.
  {
    const { calls, encode } = model({ floor: 2000000 });
    const out = await budget.fit({ duration: 60000, speed: 1, budget: 300000, kind: "mp4", aspect: 0.75, encode, maxAttempts: 6 });
    assert.equal(out.result, null);
    assert.equal(calls.length, 6);
  }
  {
    const { calls, encode } = model({ floor: 2000000 });
    const out = await budget.fit({ duration: 60000, speed: 1, budget: 300000, kind: "gif", aspect: 0.75, encode });
    assert.equal(out.result, null);
    assert.equal(calls.length, 2 * budget.ladder.length);
  }

  console.log("Video budget: playback rate, frame sizes, ladder order, bitrate retries, GIF steps and limits passed.");
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
