"use strict";

// Video for messages: the writing animation as a small MP4 or animated GIF
// that fits in a message (300 KB by default). Everything runs in this
// browser. MP4 uses WebCodecs (H.264) and the vendored mp4-muxer; without
// WebCodecs, MediaRecorder records the canvas in real time (MP4, or WebM
// when the browser cannot record MP4). The GIF uses the vendored gifenc.
// video-budget.js chooses the speed, frame rate, width and bitrate.
// Loaded after player.js, whose scene, traceInk, drawRuling and palette
// it reads.

// A light sheet whatever the page theme: a message shows ink on paper.
// The colours are those of the light theme in cursive.css.
const videoPalette = {
  sheet: "#ffffff", desk: "#ffffff", stroke: "#172831", guide: "#c2cde3",
  paper: "#c9d3ea", paperStrong: "#8c9bd0", margin: "#e08a8a", rule: "#d8d0c3",
  selection: "#dce8f6", grips: ["#255d64", "#a53927"],
};
// H.264 profiles, from baseline to main, at level 3.1.
const videoCodecs = ["avc1.42001f", "avc1.4d001f"];
const videoMime = { mp4: "video/mp4", webm: "video/webm", gif: "image/gif" };
// The last file made, for the download and share buttons (and the checks).
let videoResult = null;
let videoBusy = false;

// Draws the writing at a scene time onto a frame canvas. The camera keeps
// the ink's width and follows the pen's row downwards.
function videoCamera(item, width, aspect) {
  let left = Infinity,
    right = -Infinity;
  for (const p of item.points) {
    left = Math.min(left, p[0]);
    right = Math.max(right, p[0]);
  }
  const pad = Math.max(60, 0.04 * (right - left));
  left = Math.max(0, left - pad);
  right = Math.min(paper.width, right + pad);
  const viewWidth = right - left;
  const fullAspect = item.pixelsHigh / viewWidth;
  // A short text shows the whole sheet; a taller one, a 4:3 window.
  const shownAspect = Math.min(0.75, Math.max(0.5, fullAspect));
  return { left, viewWidth, viewHeight: viewWidth * shownAspect, aspect: shownAspect, scrolls: fullAspect > 0.75 };
}

// The camera moves only when the pen's row would leave the frame, then by
// several rows, so most frames are still and cost almost nothing. A video
// glides there in a fraction of a second; a GIF, which stores the pixels
// that change, jumps.
function videoRenderer(item, camera, canvas, jumps = false) {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const k = canvas.width / camera.viewWidth;
  const viewHeight = canvas.height / k;
  const rows = item.rows.filter((row) => row.start !== undefined);
  const baselineAt = (time) => {
    let index = 0;
    for (let i = 0; i < rows.length; i++) if (rows[i].start <= time) index = i;
    return item.baselines[item.rows.indexOf(rows[index])] ?? sheet.originY;
  };
  const maxTop = Math.max(0, item.pixelsHigh - viewHeight);
  // Room for descenders below the pen's baseline.
  const below = 0.45 * (item.pitch || sheet.lineBox);
  let goal = camera.scrolls ? 0 : (item.pixelsHigh - viewHeight) / 2,
    top = goal;
  // Strokes at least this many frame pixels wide stay legible at 320 px.
  const stroke = Math.max(1.6, canvas.width / 200);
  return function draw(time, step) {
    // Keep the rows just written above the pen's row in sight.
    const baseline = baselineAt(time);
    if (camera.scrolls && baseline + below > goal + viewHeight)
      goal = Math.min(maxTop, Math.max(0, baseline + below - viewHeight * 0.55));
    top = jumps ? goal : top + (goal - top) * (1 - Math.exp(-step / 0.12));
    if (Math.abs(goal - top) < 0.5) top = goal;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = videoPalette.sheet;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(k, 0, 0, k, -camera.left * k, -top * k);
    const saved = palette,
      view = drawView;
    palette = videoPalette;
    drawView = { top, bottom: top + viewHeight };
    try {
      drawRuling(ctx, item.baselines, item.pixelsHigh, 1 / k);
      traceInk(ctx, item.points, stroke / k, time, 0, item.side);
    } finally {
      palette = saved;
      drawView = view;
    }
  };
}

// The frames of one encoding: scene time and video time step, in seconds.
function* videoFrames(item, settings) {
  const writingFrames = Math.ceil((settings.writing / 1000) * settings.fps);
  const holdFrames = Math.round((InkVideoBudget.hold / 1000) * settings.fps);
  for (let i = 0; i <= writingFrames + holdFrames; i++) {
    const time = Math.min(item.end, (i / settings.fps) * 1000 * settings.rate);
    yield { index: i, time, step: i ? 1 / settings.fps : 0, count: writingFrames + holdFrames + 1 };
  }
}

const videoPause = () => new Promise((resolve) => setTimeout(resolve, 0));

async function videoCodec(settings) {
  if (typeof VideoEncoder !== "function") return null;
  for (const codec of videoCodecs) {
    const config = { codec, width: settings.width, height: settings.height, bitrate: settings.bitrate || 200000, framerate: settings.fps, avc: { format: "avc" } };
    try {
      if ((await VideoEncoder.isConfigSupported(config)).supported) return codec;
    } catch {}
  }
  return null;
}

async function encodeMp4(item, camera, settings, codec, progress) {
  const { Muxer, ArrayBufferTarget } = await import("../vendor/mp4-muxer/mp4-muxer.mjs");
  const canvas = new OffscreenCanvas(settings.width, settings.height);
  const draw = videoRenderer(item, camera, canvas);
  const muxer = new Muxer({
    target: new ArrayBufferTarget(),
    video: { codec: "avc", width: settings.width, height: settings.height, frameRate: settings.fps },
    fastStart: "in-memory",
  });
  let failure = null;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (error) => (failure = error),
  });
  encoder.configure({
    codec, width: settings.width, height: settings.height, bitrate: settings.bitrate,
    framerate: settings.fps, avc: { format: "avc" }, latencyMode: "quality", bitrateMode: "constant",
  });
  const micro = 1e6 / settings.fps;
  for (const frame of videoFrames(item, settings)) {
    if (failure) throw failure;
    draw(frame.time, frame.step);
    const image = new VideoFrame(canvas, { timestamp: Math.round(frame.index * micro), duration: Math.round(micro) });
    encoder.encode(image, { keyFrame: frame.index % (settings.fps * 5) === 0 });
    image.close();
    if (encoder.encodeQueueSize > 6) await new Promise((resolve) => encoder.addEventListener("dequeue", resolve, { once: true }));
    if (frame.index % 20 === 0) progress(frame.index / frame.count);
  }
  await encoder.flush();
  encoder.close();
  if (failure) throw failure;
  muxer.finalize();
  const blob = new Blob([muxer.target.buffer], { type: videoMime.mp4 });
  return { blob, size: blob.size, type: "mp4" };
}

function recorderType() {
  if (typeof MediaRecorder !== "function" || !HTMLCanvasElement.prototype.captureStream) return null;
  for (const [type, mime] of [["mp4", "video/mp4;codecs=avc1"], ["mp4", "video/mp4"], ["webm", "video/webm;codecs=vp9"], ["webm", "video/webm"]])
    if (MediaRecorder.isTypeSupported(mime)) return { type, mime };
  return null;
}

// Real time: the recording lasts as long as the clip.
async function encodeRecorder(item, camera, settings, recorder, progress) {
  const canvas = document.createElement("canvas");
  canvas.width = settings.width;
  canvas.height = settings.height;
  const draw = videoRenderer(item, camera, canvas);
  const stream = canvas.captureStream(settings.fps);
  const media = new MediaRecorder(stream, { mimeType: recorder.mime, videoBitsPerSecond: settings.bitrate });
  const chunks = [];
  media.ondataavailable = (event) => event.data.size && chunks.push(event.data);
  const done = new Promise((resolve) => (media.onstop = resolve));
  draw(0, 0);
  media.start();
  const started = performance.now();
  for (const frame of videoFrames(item, settings)) {
    const due = started + (frame.index * 1000) / settings.fps;
    await new Promise((resolve) => setTimeout(resolve, Math.max(0, due - performance.now())));
    draw(frame.time, frame.step);
    progress(frame.index / frame.count);
  }
  await new Promise((resolve) => setTimeout(resolve, 1000 / settings.fps));
  media.stop();
  await done;
  stream.getTracks().forEach((track) => track.stop());
  const blob = new Blob(chunks, { type: videoMime[recorder.type] });
  return { blob, size: blob.size, type: recorder.type };
}

// Ink on paper has few colours: one palette for every frame, and each frame
// stores only the pixels that changed (the others are transparent).
async function encodeGif(item, camera, settings, progress) {
  const { GIFEncoder, quantize, applyPalette } = await import("../vendor/gifenc/gifenc.esm.js");
  const { width, height } = settings;
  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  // The palette of the finished writing, plus one transparent entry.
  videoRenderer(item, camera, canvas, true)(item.end, 0);
  const colours = quantize(ctx.getImageData(0, 0, width, height).data, 15);
  const clear = colours.length;
  colours.push([255, 0, 255]);
  const gif = GIFEncoder();
  const draw = videoRenderer(item, camera, canvas, true);
  const frameTime = 1000 / settings.fps;
  let previous = null,
    pending = null;
  const flush = () => {
    if (!pending) return;
    const { indices, delay, first } = pending;
    gif.writeFrame(indices, width, height, first
      ? { palette: colours, delay, repeat: 0 }
      : { delay, transparent: true, transparentIndex: clear, dispose: 1 });
    pending = null;
  };
  for (const frame of videoFrames(item, settings)) {
    draw(frame.time, frame.step);
    const indices = applyPalette(ctx.getImageData(0, 0, width, height).data, colours);
    const delta = new Uint8Array(indices.length);
    let changed = !previous;
    if (previous) {
      for (let i = 0; i < indices.length; i++) {
        if (indices[i] === previous[i]) delta[i] = clear;
        else {
          delta[i] = indices[i];
          changed = true;
        }
      }
    }
    // Unchanged frames lengthen the previous one instead.
    if (!changed && pending) pending.delay += frameTime;
    else {
      flush();
      pending = { indices: previous ? delta : indices, delay: frameTime, first: !previous };
    }
    previous = indices;
    if (frame.index % 10 === 0) {
      progress(frame.index / frame.count);
      await videoPause();
    }
  }
  if (pending) pending.delay += InkVideoBudget.hold - frameTime * Math.round((InkVideoBudget.hold / 1000) * settings.fps);
  flush();
  gif.finish();
  const blob = new Blob([gif.bytes()], { type: videoMime.gif });
  return { blob, size: blob.size, type: "gif" };
}

function videoSize(bytes) {
  return bytes >= 1e6
    ? (bytes / 1e6).toLocaleString(document.documentElement.lang || "en", { maximumFractionDigits: 2 }) + tr("video.mb", " MB")
    : Math.round(bytes / 1000) + tr("video.kb", " KB");
}

function setupVideo() {
  const button = $("#video-make"),
    format = $("#video-format"),
    limit = $("#video-budget"),
    status = $("#video-status"),
    warning = $("#video-warning"),
    result = $("#video-result"),
    download = $("#video-download"),
    share = $("#video-share"),
    preview = $("#video-preview");
  const recorder = recorderType();
  let encoders = null;
  // Which video the browser can make: WebCodecs MP4, a recording, or none.
  const ready = (async () => {
    const codec = await videoCodec({ width: 480, height: 360, fps: 15, bitrate: 200000 });
    const option = format.querySelector('[value="video"]');
    if (codec) encoders = { video: "mp4", codec };
    else if (recorder) {
      encoders = { video: "recorder" };
      option.textContent = recorder.type === "mp4"
        ? tr("video.recorded.mp4", "MP4 video (recorded in real time)")
        : tr("video.recorded.webm", "WebM video (recorded in real time)");
      option.removeAttribute("data-i18n");
    } else {
      encoders = { video: null };
      option.remove();
    }
  })();
  let url = null;
  const show = (out) => {
    if (url) URL.revokeObjectURL(url);
    url = URL.createObjectURL(out.blob);
    const name = "inkcommons-cursive." + out.type;
    download.href = url;
    download.download = name;
    const file = new File([out.blob], name, { type: out.blob.type });
    share.hidden = !(navigator.canShare && navigator.share && navigator.canShare({ files: [file] }));
    share.onclick = () => navigator.share({ files: [file] }).catch(() => {});
    preview.replaceChildren();
    const media = document.createElement(out.type === "gif" ? "img" : "video");
    if (out.type === "gif") media.alt = tr("video.preview", "Preview of the video");
    else Object.assign(media, { muted: true, loop: true, autoplay: true, playsInline: true, controls: true });
    media.src = url;
    preview.append(media);
    result.hidden = false;
  };
  button.onclick = async () => {
    if (videoBusy || !scene) return;
    videoBusy = true;
    button.disabled = true;
    result.hidden = true;
    warning.textContent = "";
    const started = performance.now();
    try {
      await ready;
      if (typing) finishTyping();
      const item = scene;
      const kind = format.value === "gif" || !encoders.video ? "gif" : encoders.video;
      const budget = Number(limit.value);
      const camera = videoCamera(item, 480, 0.75);
      const progress = (share) => (status.textContent = tr("video.making", "Making the video…") + " " + Math.round(share * 100) + " %");
      progress(0);
      const encode = (settings) =>
        kind === "mp4" ? encodeMp4(item, camera, settings, encoders.codec, progress)
          : kind === "recorder" ? encodeRecorder(item, camera, settings, recorder, progress)
            : encodeGif(item, camera, settings, progress);
      const out = await InkVideoBudget.fit({
        duration: item.end, speed: Number($("#speed").value), budget,
        kind, aspect: camera.aspect, encode, maxAttempts: kind === "recorder" ? 2 : 12,
      });
      const seconds = (performance.now() - started) / 1000;
      if (!out.result) {
        videoResult = { ok: false, attempts: out.attempts, seconds };
        status.textContent = tr("video.toolarge", "This text does not fit in ") + videoSize(budget) +
          tr("video.toolarge.end", ". Choose a larger size or a shorter text.");
        return;
      }
      const { settings } = out;
      videoResult = { ok: true, ...out.result, settings, attempts: out.attempts, fast: out.fast, seconds };
      show(out.result);
      const parts = [
        videoSize(out.result.size),
        (settings.total / 1000).toLocaleString(document.documentElement.lang || "en", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + " s",
        settings.width + "×" + settings.height + " px",
        settings.fps + tr("video.fps", " frames/s"),
      ];
      status.textContent = parts.join(" · ");
      warning.textContent = out.fast
        ? tr("video.fast", "The text is long, so it plays ") + Math.round(settings.rate) +
          tr("video.fast.end", "× faster than the pen to fit. A shorter text plays more naturally.")
        : "";
    } catch (error) {
      console.error(error);
      videoResult = { ok: false, error: String(error) };
      status.textContent = tr("video.failed", "This browser could not make the video. Try the animated GIF.");
    } finally {
      videoBusy = false;
      button.disabled = !scene;
    }
  };
}

if ($("#video-make")) setupVideo();
