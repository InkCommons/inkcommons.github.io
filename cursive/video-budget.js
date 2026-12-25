"use strict";

// The size budget of the video export (video.js): which playback speed,
// frame rate, resolution and bitrate make a writing animation fit in a
// message. Pure functions, so that cursive/build/video-budget.test.cjs can
// run them without a browser.
(function (root) {
  // Message size limits in bytes, with 300 KB, the common limit, first.
  const budgets = [300000, 600000, 1000000];
  // The last frame stays this long, in milliseconds, so the text can be read.
  const hold = 1500;
  // The longest writing time tried first, then a shorter one, in milliseconds.
  const clips = [12000, 8000];
  // Frame rate first, then width, from the best to the smallest.
  const ladder = [
    { fps: 15, width: 480 },
    { fps: 12, width: 480 },
    { fps: 10, width: 480 },
    { fps: 10, width: 400 },
    { fps: 10, width: 320 },
  ];
  // Below this many bits per pixel and frame, H.264 smears thin ink: try a
  // lower frame rate or width instead of a lower bitrate.
  const minBits = 0.04;
  // The muxer's boxes and the encoder's overshoot.
  const headroom = 0.9;
  // Faster than this many times the pen's own speed reads as a scribble.
  const fastRate = 4;

  // Even dimensions for H.264, with the frame's height to width ratio.
  function frameSize(width, aspect) {
    const even = (n) => Math.max(2, 2 * Math.round(n / 2));
    return { width: even(width), height: even(width * aspect) };
  }

  // One playback rate for the whole text, so every stroke keeps its speed
  // relative to the others: the reader's speed, or faster to fit the clip.
  function playback(duration, speed, clip) {
    const rate = Math.max(speed, duration / clip);
    const writing = duration / rate;
    return { rate, writing, total: writing + hold };
  }

  // The bitrate that fills the budget over the clip.
  function bitrateFor(budget, total) {
    return Math.floor((budget * 8 * headroom) / (total / 1000));
  }

  // Encode with smaller settings until the file fits in the budget.
  //   duration  the writing's own length, in milliseconds at 1×
  //   speed     the reader's playback speed
  //   kind      "mp4" or "recorder" (a bitrate to aim at) or "gif"
  //   encode    async (settings) => ({ size, ... }), settings holding rate,
  //             writing, total, fps, width, height and bitrate
  // Returns { result, settings, attempts, fast }: result is null when
  // nothing fits within maxAttempts encodings.
  async function fit({ duration, speed, budget, kind, aspect, encode, maxAttempts = 12 }) {
    const attempts = [];
    let last = null;
    for (const clip of clips) {
      const timing = playback(duration, speed, clip);
      // A short text already plays at the reader's speed: no faster clip.
      if (last && timing.rate === last.rate) continue;
      last = timing;
      for (const [index, step] of ladder.entries()) {
        const size = frameSize(step.width, aspect);
        const pixels = step.fps * size.width * size.height;
        let bitrate = kind === "gif" ? 0 : bitrateFor(budget, timing.total);
        const final = index === ladder.length - 1;
        if (kind !== "gif" && !final && bitrate / pixels < minBits) continue;
        for (let retry = 0; retry < (kind === "gif" ? 1 : 3); retry++) {
          if (attempts.length >= maxAttempts) return { result: null, settings: null, attempts, fast: false };
          const settings = { ...timing, clip, fps: step.fps, ...size, bitrate };
          const result = await encode(settings);
          attempts.push({ settings, size: result.size });
          if (result.size <= budget)
            return { result, settings, attempts, fast: timing.rate > fastRate };
          if (kind === "gif") break;
          // An encoder at its quality floor ignores a lower bitrate.
          const before = attempts.at(-2);
          if (retry && before && result.size > before.size * 0.95) break;
          // Aim lower by the overshoot, unless the frames would smear.
          bitrate = Math.floor((bitrate * budget * headroom) / result.size);
          if (!final && bitrate / pixels < minBits) break;
        }
      }
    }
    return { result: null, settings: null, attempts, fast: false };
  }

  const api = { budgets, hold, clips, ladder, minBits, fastRate, frameSize, playback, bitrateFor, fit };
  root.InkVideoBudget = api;
  if (typeof module === "object" && module.exports) module.exports = api;
})(typeof window === "object" ? window : globalThis);
