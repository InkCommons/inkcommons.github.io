// Video for messages in the cursive player: a 40-character and a
// 300-character text as MP4 (WebCodecs) and animated GIF, each within the
// 300 KB budget and playable (in the browser, and with ffprobe when it is
// installed); a ruled sheet; share and download; the MediaRecorder and
// GIF-only fallbacks. Run with Playwright against the local server.
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const { mkdtempSync, writeFileSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { chromium } = require("playwright");

const sentence =
  "Je vous écris depuis la campagne, où il fait très beau et où les oiseaux chantent du matin au soir. ";
const texts = { short: sentence.slice(0, 40), long: sentence.repeat(3).slice(0, 300) };
const ffprobe = spawnSync("ffprobe", ["-version"]).status === 0;

(async () => {
  const browser = await chromium.launch();
  const root = new URL(process.argv[2] || "http://127.0.0.1:8000/cursive/");
  const work = mkdtempSync(join(tmpdir(), "cursive-video-"));
  const open = async (query, init) => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.setDefaultTimeout(120000);
    if (init) await page.addInitScript(init);
    await page.goto(new URL(query, root).href);
    await page.waitForFunction(() => typeof linkReady !== "undefined" && linkReady);
    return { page, errors };
  };
  // Make a file and read back what the page shows and whether it plays.
  const make = async (page, format, budget = "300000") => {
    await page.selectOption("#video-format", format);
    await page.selectOption("#video-budget", budget);
    await page.evaluate(() => (videoResult = null));
    await page.click("#video-make");
    await page.waitForFunction(() => videoResult && !videoBusy, null, { timeout: 120000 });
    return page.evaluate(async () => {
      const { blob, ...result } = videoResult;
      if (!blob) return result;
      const url = $("#video-download").href;
      // Decode the last frame and count its ink pixels.
      const canvas = document.createElement("canvas");
      let played;
      if (result.type === "gif") {
        const image = $("#video-preview img");
        await image.decode();
        played = { width: image.naturalWidth, height: image.naturalHeight };
        if (typeof ImageDecoder === "function") {
          const decoder = new ImageDecoder({ data: await blob.arrayBuffer(), type: "image/gif" });
          await decoder.tracks.ready;
          played.frames = decoder.tracks.selectedTrack.frameCount;
          const last = await decoder.decode({ frameIndex: played.frames - 1 });
          canvas.width = last.image.displayWidth;
          canvas.height = last.image.displayHeight;
          canvas.getContext("2d").drawImage(last.image, 0, 0);
        }
      } else {
        const video = $("#video-preview video");
        video.pause();
        if (video.readyState < 1) await new Promise((resolve, reject) => {
          video.onloadedmetadata = resolve;
          video.onerror = () => reject(new Error("the video does not load"));
        });
        video.currentTime = Math.max(0, video.duration - 0.2);
        await new Promise((resolve) => (video.onseeked = resolve));
        played = { width: video.videoWidth, height: video.videoHeight, duration: video.duration };
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        canvas.getContext("2d").drawImage(video, 0, 0);
      }
      let ink = 0,
        blue = 0;
      if (canvas.width) {
        const data = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
        for (let i = 0; i < data.length; i += 4) {
          if (data[i] < 90 && data[i + 1] < 90 && data[i + 2] < 90) ink++;
          else if (data[i + 2] > data[i] + 25 && data[i + 2] > 150) blue++;
        }
      }
      return {
        ...result, played, ink, blue, url: url.startsWith("blob:"),
        name: $("#video-download").download, status: $("#video-status").textContent,
        warning: $("#video-warning").textContent,
        bytes: Array.from(new Uint8Array(await blob.arrayBuffer())),
        shown: !$("#video-result").hidden, share: !$("#video-share").hidden,
      };
    });
  };
  const probe = (result, label) => {
    const file = join(work, label + "." + result.type);
    writeFileSync(file, Buffer.from(result.bytes));
    if (!ffprobe) return null;
    const out = spawnSync("ffprobe", ["-v", "error", "-count_frames", "-show_entries",
      "stream=codec_name,profile,width,height,nb_read_frames:format=duration", "-of", "json", file], { encoding: "utf8" });
    assert.equal(out.status, 0, out.stderr);
    const info = JSON.parse(out.stdout);
    return { ...info.streams[0], duration: Number(info.format.duration) };
  };

  try {
    const report = [];
    const { page, errors } = await open("?hand=ecole&school=free&speed=2&text=x", () => {
      navigator.canShare = (data) => !!data?.files?.length;
      navigator.share = async (data) => (window.sharedFiles = data.files.map((f) => [f.name, f.type, f.size]));
    });
    assert.equal(await page.inputValue("#video-budget"), "300000", "300 KB by default");
    assert.equal(await page.locator("#video-budget option").count(), 3);
    for (const [name, value] of Object.entries(texts)) {
      await page.fill("#text", value);
      await page.evaluate(() => finishTyping());
      for (const format of ["video", "gif"]) {
        const started = Date.now();
        const result = await make(page, format);
        const label = name + "-" + format;
        assert.ok(result.ok, label + ": " + JSON.stringify(result));
        assert.equal(result.type, format === "gif" ? "gif" : "mp4", label);
        assert.ok(result.size <= 300000, label + " is " + result.size + " bytes");
        assert.equal(result.bytes.length, result.size);
        assert.ok(result.shown && result.url, label + " offers a download");
        assert.equal(result.name, "inkcommons-cursive." + result.type);
        assert.ok(result.share, label + " offers sharing where files can be shared");
        assert.ok(result.played.width >= 320 && result.played.height >= 2, label + " " + JSON.stringify(result.played));
        assert.ok(result.ink > 200, label + ": the last frame shows the writing (" + result.ink + " ink pixels)");
        assert.ok(result.settings.total <= 15000, label + " lasts at most 15 s");
        if (result.played.duration) assert.ok(Math.abs(result.played.duration - result.settings.total / 1000) < 0.5, label);
        if (result.played.frames) assert.ok(result.played.frames > 5, label + " has " + result.played.frames + " frames");
        // The size, length and frame size are shown.
        assert.match(result.status, /\d+ KB · \d+\.\d s · \d+×\d+ px/, label);
        assert.equal(result.fast, result.settings.rate > 4);
        assert.equal(/shorter text/.test(result.warning), result.fast, label + " warns only when fast");
        const info = probe(result, label);
        if (info) {
          assert.equal(info.codec_name, format === "gif" ? "gif" : "h264", label);
          if (format !== "gif") assert.match(info.profile, /Baseline|Main/, label);
          assert.ok(Number(info.nb_read_frames) > 5, label + " frames: " + info.nb_read_frames);
          assert.ok(info.duration > 1 && info.duration <= 15.5, label + " duration: " + info.duration);
        }
        report.push(`${label} ${Math.round(result.size / 1000)} KB ${(result.settings.total / 1000).toFixed(1)} s ` +
          `${result.settings.width}×${result.settings.height} ${result.settings.fps} fps in ${((Date.now() - started) / 1000).toFixed(1)} s`);
      }
    }
    // The long text plays faster than the pen and says so.
    const long = await page.evaluate(() => videoResult.settings.rate);
    assert.ok(long > 2);

    // Share hands over the file.
    await page.click("#video-share");
    await page.waitForFunction(() => window.sharedFiles);
    const shared = await page.evaluate(() => window.sharedFiles);
    assert.deepEqual(shared.map(([name, type]) => [name, type]), [["inkcommons-cursive.gif", "image/gif"]]);

    // A ruled sheet keeps its ruling in the video.
    {
      const ruledPage = await open("?hand=ecole&speed=2&ruling=seyes&text=" + encodeURIComponent(texts.short));
      const ruled = await make(ruledPage.page, "gif");
      assert.ok(ruled.ok && ruled.blue > 500, "the ruling shows: " + ruled.blue);
      assert.deepEqual(ruledPage.errors, []);
      await ruledPage.page.close();
    }
    assert.deepEqual(errors, []);
    await page.close();

    // Without WebCodecs: a real-time recording, labelled as such.
    {
      const { page, errors } = await open("?hand=ecole&speed=2&text=" + encodeURIComponent("Bonjour"), () => {
        delete window.VideoEncoder;
      });
      await page.waitForFunction(() => !/^MP4 video$/.test($('#video-format [value="video"]').textContent));
      assert.match(await page.textContent('#video-format [value="video"]'), /(MP4|WebM) video \(recorded in real time\)/);
      const result = await make(page, "video");
      assert.ok(result.ok && result.size <= 300000, JSON.stringify({ ...result, bytes: undefined }));
      assert.ok(["mp4", "webm"].includes(result.type));
      assert.ok(result.played.width >= 320);
      report.push(`recording ${result.type} ${Math.round(result.size / 1000)} KB`);
      assert.deepEqual(errors, []);
      await page.close();
    }
    // Without WebCodecs or MediaRecorder: GIF only.
    {
      const { page, errors } = await open("?hand=ecole&speed=2&text=Bonjour", () => {
        delete window.VideoEncoder;
        delete window.MediaRecorder;
      });
      await page.waitForFunction(() => !$('#video-format [value="video"]'));
      assert.deepEqual(await page.$$eval("#video-format option", (o) => o.map((x) => x.value)), ["gif"]);
      const result = await make(page, "gif");
      assert.ok(result.ok && result.type === "gif");
      assert.deepEqual(errors, []);
      await page.close();
    }
    console.log("Video for messages: " + report.join("; ") + (ffprobe ? "; ffprobe checked" : "; no ffprobe") + ", passed.");
  } finally {
    rmSync(work, { recursive: true, force: true });
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
