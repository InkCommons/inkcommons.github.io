// The loop (write, hold, erase, blank, again) and Web Share on the cursive
// page, in English and French. Run with Playwright against the local server
// or the published site. Set LOOP_SHOTS to a directory to save screenshots.
const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium } = require("playwright");

const words = {
  en: { pause: "Pause", resume: "Resume", start: "Start the loop", stop: "Stop the loop",
    loop: "Loop: write, wait, erase", reduced: /Reduced motion is on/, share: "Share link…",
    title: "Handwriting", shared: "Link shared.", failed: /could not be shared/, again: /Press the button again/ },
  fr: { pause: "Pause", resume: "Reprendre", start: "Lancer la boucle", stop: "Arrêter la boucle",
    loop: "Boucle\u202f: écrire, attendre, effacer", reduced: /mouvement réduit est activé/,
    share: "Partager le lien…", title: "Écriture manuscrite", shared: "Lien partagé.",
    failed: /n’a pas pu être partagé/, again: /Appuyez de nouveau/ },
};

// A stub for the Web Share API: it records each call and answers with the
// next scripted outcome (ok, AbortError, NotAllowedError or a TypeError).
function stubShare(mode) {
  if (mode === "none") {
    Object.defineProperty(Navigator.prototype, "share", { value: undefined, configurable: true });
    return;
  }
  window.shared = [];
  window.shareAnswers = [];
  Object.defineProperty(Navigator.prototype, "canShare", {
    value: (data) => mode !== "refuse" && typeof data?.url === "string", configurable: true,
  });
  Object.defineProperty(Navigator.prototype, "share", {
    configurable: true,
    value: async (data) => {
      window.shared.push(JSON.parse(JSON.stringify(data)));
      const answer = window.shareAnswers.shift() ?? "ok";
      if (answer === "ok") return;
      if (answer === "TypeError") throw new TypeError("Cannot share");
      throw new DOMException("Share " + answer, answer);
    },
  });
}

(async () => {
  const browser = await chromium.launch();
  const root = new URL(process.argv[2] || "http://127.0.0.1:8000/cursive/");
  const at = (query) => new URL(query, root).href;
  const shots = process.env.LOOP_SHOTS;
  const errors = [];
  const layout = { timeout: 60000 };
  const ready = (page) => page.waitForFunction(() => typeof linkReady !== "undefined" && linkReady, null, layout);
  try {
    for (const [lang, locale] of [["en", "en-US"], ["fr", "fr-FR"]]) {
      const w = words[lang];
      const context = await browser.newContext({
        locale,
        permissions: ["clipboard-read", "clipboard-write"],
        reducedMotion: "no-preference",
        viewport: { width: 1200, height: 800 },
      });
      async function open(url, share = "ok") {
        const page = await context.newPage();
        page.setDefaultTimeout(15000);
        page.on("pageerror", (error) => errors.push(lang + ": " + error.message));
        await page.addInitScript(stubShare, share);
        await page.goto(url);
        await ready(page);
        // Record each phase and the eraser's drawing calls.
        await page.evaluate(() => {
          window.phases = [];
          const phase = loopPhase;
          loopPhase = (name) => {
            window.phases.push([name, performance.now()]);
            return phase(name);
          };
          window.eraserCalls = 0;
          const draw = drawEraser;
          drawEraser = (...args) => {
            if (args[4] > 0) window.eraserCalls++;
            return draw(...args);
          };
          // Pixels with ink or ruling on the sheet (plain paper draws none).
          window.inked = () => {
            const { data } = paper.getContext("2d").getImageData(0, 0, paper.width, paper.height);
            let count = 0;
            for (let i = 3; i < data.length; i += 4) if (data[i]) count++;
            return count;
          };
        });
        return page;
      }
      const phaseIs = (page, name) =>
        page.waitForFunction((n) => looping?.phase === n && !looping.paused, name, layout);
      const clipboard = (page) => page.evaluate(() => navigator.clipboard.readText());
      const copied = async (page, button) => {
        await page.evaluate(() => ($("#link-status").textContent = ""));
        await page.click(button);
        await page.waitForFunction(() => $("#link-status").textContent);
        return new URL(await clipboard(page));
      };

      // Round trip: the loop keys come from the query and go into copied links.
      let page = await open(at("?text=Bonjour&loop=1&hold=0.5&blank=0&speed=2"));
      let values = await page.evaluate(() => linkValues());
      assert.deepEqual([values.loop, values.hold, values.blank], ["1", "0.5", "0"]);
      assert.ok(await page.isChecked("#loop"));
      assert.ok(await page.locator("#loop-hold").isVisible());
      assert.equal((await page.textContent('label:has(#loop) span')).trim(), w.loop);
      let link = await copied(page, "#copy-link");
      assert.deepEqual(["text", "loop", "hold", "blank", "speed"].map((k) => link.searchParams.get(k)),
        ["Bonjour", "1", "0.5", "0", "2"]);

      // write → hold → erase → blank → write, with the eraser on the sheet.
      await phaseIs(page, "write");
      assert.equal(await page.textContent("#play"), w.pause);
      assert.ok(await page.locator("#loop-stop").isVisible());
      assert.equal(await page.textContent("#loop-stop"), w.stop);
      await phaseIs(page, "hold");
      assert.ok(await page.evaluate(() => elapsed === scene.end && frame === null && inked() > 0));
      await phaseIs(page, "erase");
      await page.waitForFunction(() => eraserCalls > 2 && erasing?.loop);
      if (shots) await page.locator("#preview-window").screenshot({ path: path.join(shots, "loop-erase-" + lang + ".png") });
      await page.waitForFunction(() => phases.some((p) => p[0] === "write"), null, layout);
      const sequence = await page.evaluate(() => phases.map((p) => p[0]));
      // The first writing started before the recorder.
      assert.deepEqual(sequence.slice(0, 4), ["hold", "erase", "blank", "write"]);
      const times = await page.evaluate(() => phases.map((p) => p[1]));
      assert.ok(times[1] - times[0] >= 480, "The hold lasts 0.5 s");
      // Right after the eraser, the new cycle starts from a blank sheet.
      assert.ok(await page.evaluate(() => elapsed < scene.end));

      // Pause and resume with Space, then with the button during the erasure.
      await page.locator("#preview-window").focus();
      await page.keyboard.press("Space");
      assert.equal(await page.evaluate(() => looping.paused), "reader");
      assert.equal(await page.textContent("#play"), w.resume);
      const held = await page.evaluate(() => [elapsed, frame]);
      await page.waitForTimeout(300);
      assert.deepEqual(await page.evaluate(() => [elapsed, frame]), [held[0], null]);
      await page.keyboard.press("Space");
      assert.equal(await page.evaluate(() => looping.paused), null);
      await phaseIs(page, "erase");
      await page.waitForFunction(() => [...erasing.sides.values()].some((p) => p.front > 0));
      await page.click("#play");
      const front = await page.evaluate(() => [...erasing.sides.values()][0].front);
      await page.waitForTimeout(300);
      assert.deepEqual(await page.evaluate(() => [looping.phase, looping.paused, frame, [...erasing.sides.values()][0].front]),
        ["erase", "reader", null, front]);
      await page.click("#play");
      await page.waitForFunction(() => looping.phase === "blank" || looping.phase === "write");

      // A hidden tab pauses the loop, and it resumes once visible.
      const visibility = (hidden) => page.evaluate((h) => {
        Object.defineProperty(document, "hidden", { get: () => h, configurable: true });
        document.dispatchEvent(new Event("visibilitychange"));
      }, hidden);
      await visibility(true);
      assert.deepEqual(await page.evaluate(() => [looping.paused, frame]), ["hidden", null]);
      await page.waitForTimeout(700);
      assert.equal(await page.evaluate(() => looping.paused), "hidden");
      await visibility(false);
      assert.equal(await page.evaluate(() => looping.paused), null);

      // Escape stops the loop and leaves the finished text.
      await page.keyboard.press("Escape");
      assert.ok(await page.evaluate(() => looping === null && frame === null && erasing === null && elapsed === scene.end));
      assert.equal(await page.textContent("#play"), w.start);
      assert.ok(await page.locator("#loop-stop").isHidden());
      // Play starts it again. Typing in the field stops it for the writer's edit.
      await page.click("#play");
      await phaseIs(page, "write");
      await page.locator("#text").press("End");
      await page.locator("#text").press("!");
      assert.equal(await page.evaluate(() => looping), null);
      await page.waitForFunction(() => !typing && !erasing);
      // Unticking the option gives the usual replay button back.
      await page.uncheck("#loop");
      await page.waitForFunction(() => !new URLSearchParams(location.search).has("loop"));
      assert.ok(await page.locator("#loop-hold").isHidden());
      assert.notEqual(await page.textContent("#play"), w.start);
      await page.close();

      // The blank sheet has no ink at all. Compare erases both hands (its
      // headings stay).
      for (const extra of ["", "&handedness=both"]) {
        page = await open(at("?text=Bonjour&loop=1&hold=0.5&blank=1&speed=2" + extra));
        await phaseIs(page, "erase");
        assert.equal(await page.evaluate(() => erasing.sides.size), extra ? 2 : 1);
        await phaseIs(page, "blank");
        assert.deepEqual(await page.evaluate(() => [elapsed, erasing]), [0, null]);
        if (!extra) assert.equal(await page.evaluate(() => inked()), 0);
        await phaseIs(page, "write");
        await page.close();
      }

      // Invalid values are ignored.
      page = await open(at("?loop=maybe&hold=99&blank=-1"));
      values = await page.evaluate(() => [$("#loop").checked, loopSeconds("hold"), loopSeconds("blank"), looping]);
      assert.deepEqual(values, [false, 3, 1, null]);
      await page.close();
      page = await open(at("?loop=1&hold=abc&blank=2.5"));
      assert.deepEqual(await page.evaluate(() => [loopSeconds("hold"), loopSeconds("blank")]), [3, 2.5]);
      // Values typed out of range snap back.
      await page.fill("#loop-hold", "0.1");
      await page.locator("#loop-hold").dispatchEvent("change");
      assert.equal(await page.inputValue("#loop-hold"), "0.5");
      await page.close();

      // An encrypted full-screen link, key mode, with the loop: on a
      // notebook page, several rows and the eraser across all of them.
      const letter = "Chère amie,\nJe vous écris depuis la campagne.\nIl fait beau.\nAmitiés,\nMarie";
      page = await open(at("?text=" + encodeURIComponent(letter) + "&hand=ecole&ruling=seyes&format=notebook"));
      await page.check("#loop");
      await page.fill("#loop-hold", "0.5");
      await page.fill("#loop-blank", "0");
      await page.locator("#loop-blank").dispatchEvent("change");
      await page.check("#link-encrypt");
      link = await copied(page, "#letter-link");
      assert.equal(link.searchParams.get("text"), null);
      assert.deepEqual(["loop", "hold", "blank", "fullscreen", "format"].map((k) => link.searchParams.get(k)),
        ["1", "0.5", "0", "1", "notebook"]);
      assert.ok(!decodeURIComponent(link.href).includes("campagne"));
      const fragment = new URLSearchParams(link.hash.slice(1));
      assert.ok(fragment.get("c") && fragment.get("k"));

      // Web Share: the same kind of link, key in the fragment, no text field.
      assert.ok(await page.locator("#share-link").isVisible());
      assert.equal(await page.textContent("#share-link"), w.share);
      await page.click("#share-letter");
      await page.waitForFunction(() => shared.length === 1);
      let data = await page.evaluate(() => shared[0]);
      assert.deepEqual(Object.keys(data).sort(), ["title", "url"]);
      assert.equal(data.title, w.title);
      let url = new URL(data.url);
      assert.deepEqual(["loop", "hold", "fullscreen", "autoplay", "text"].map((k) => url.searchParams.get(k)),
        ["1", "0.5", "1", "1", null]);
      assert.ok(new URLSearchParams(url.hash.slice(1)).get("k"));
      assert.equal(await page.textContent("#link-status"), w.shared);
      await page.close();

      page = await open(link.href);
      assert.equal(await page.evaluate(() => text.value), letter.normalize("NFC"));
      assert.ok(await page.evaluate(() => document.documentElement.classList.contains("letter")));
      await phaseIs(page, "write");
      assert.ok(await page.locator("#letter-loop-stop").isVisible());
      assert.equal(await page.textContent("#letter-play"), w.pause);
      // Skip most of the writing.
      await page.evaluate(() => (elapsed = scene.end - 50));
      await phaseIs(page, "erase");
      assert.ok(await page.evaluate(() => [...erasing.sides.values()][0].rows.length >= 4));
      await page.waitForFunction(() => erasing && activeLine >= 3, null, layout);
      if (shots) await page.screenshot({ path: path.join(shots, "loop-letter-" + lang + ".png") });
      await page.waitForFunction(() => looping.phase === "write" && elapsed < 1000, null, layout);
      // Space pauses in the letter; the first Escape stops the loop, the next leaves the letter.
      await page.keyboard.press("Space");
      assert.equal(await page.textContent("#letter-play"), w.resume);
      await page.keyboard.press("Escape");
      assert.ok(await page.evaluate(() => looping === null && document.documentElement.classList.contains("letter")));
      assert.ok(await page.locator("#letter-loop-stop").isHidden());
      await page.keyboard.press("Escape");
      assert.ok(!(await page.evaluate(() => document.documentElement.classList.contains("letter"))));
      await page.close();

      // Passphrase mode never shares the passphrase. A closed share sheet is
      // silent, other errors are reported, and a refused tap keeps the link.
      page = await open(at("?text=Bonjour&loop=1"));
      await page.check("#link-encrypt");
      await page.check('input[name="link-mode"][value="passphrase"]');
      await page.fill("#link-passphrase", "plume et encre");
      await page.click("#share-link");
      await page.waitForFunction(() => shared.length === 1);
      url = new URL(await page.evaluate(() => shared[0].url));
      assert.equal(new URLSearchParams(url.hash.slice(1)).get("k"), null);
      assert.ok(!decodeURIComponent(url.href).includes("plume") && !url.href.includes("Bonjour"));
      assert.equal(url.searchParams.get("loop"), "1");
      await page.uncheck("#link-encrypt");
      await page.evaluate(() => shareAnswers.push("AbortError"));
      await page.click("#share-link");
      await page.waitForFunction(() => shared.length === 2);
      await page.waitForTimeout(100);
      assert.equal(await page.textContent("#link-status"), "");
      url = new URL(await page.evaluate(() => shared[1].url));
      assert.deepEqual([url.searchParams.get("text"), url.searchParams.get("loop"), url.hash], ["Bonjour", "1", ""]);
      await page.evaluate(() => shareAnswers.push("TypeError"));
      await page.click("#share-link");
      await page.waitForFunction(() => $("#link-status").textContent);
      assert.match(await page.textContent("#link-status"), w.failed);
      await page.check("#link-encrypt");
      await page.check('input[name="link-mode"][value="key"]');
      await page.evaluate(() => shareAnswers.push("NotAllowedError"));
      await page.click("#share-link");
      await page.waitForFunction(() => $("#link-status").textContent && shared.length === 4);
      assert.match(await page.textContent("#link-status"), w.again);
      await page.click("#share-link");
      await page.waitForFunction(() => shared.length === 5);
      assert.equal(await page.evaluate(() => shared[4].url), await page.evaluate(() => shared[3].url));
      await page.close();

      // Without Web Share, or when it cannot share a URL, only Copy link shows.
      for (const mode of ["none", "refuse"]) {
        page = await open(at("?text=Bonjour"), mode);
        assert.ok(await page.locator("#share-link").isHidden());
        assert.ok(await page.locator("#share-letter").isHidden());
        assert.ok(await page.locator("#copy-link").isVisible());
        await page.close();
      }
      await context.close();

      // Reduced motion: the finished text, a note and a control to start anyway.
      const reduced = await browser.newContext({ locale, reducedMotion: "reduce", viewport: { width: 1200, height: 800 } });
      page = await reduced.newPage();
      page.on("pageerror", (error) => errors.push(lang + ": " + error.message));
      await page.goto(at("?text=Bonjour&loop=1&hold=0.5&blank=0&fullscreen=1&autoplay=1"));
      await ready(page);
      assert.ok(await page.evaluate(() => looping === null && frame === null && elapsed === scene.end));
      assert.ok(await page.locator("#letter-loop-note").isVisible());
      assert.match(await page.textContent("#letter-loop-note"), w.reduced);
      assert.equal(await page.textContent("#letter-play"), w.start);
      await page.waitForTimeout(400);
      assert.ok(await page.evaluate(() => looping === null && elapsed === scene.end));
      await page.click("#letter-play");
      assert.ok(await page.evaluate(() => looping?.forced && looping.phase === "write"));
      assert.ok(await page.locator("#letter-loop-note").isHidden());
      await page.click("#letter-loop-stop");
      assert.ok(await page.evaluate(() => looping === null && elapsed === scene.end));
      await reduced.close();
    }
    assert.deepEqual(errors, []);
    console.log("Loop links, write-hold-erase cycles, pause, hidden tab, reduced motion, encrypted letters and Web Share passed in English and French.");
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
