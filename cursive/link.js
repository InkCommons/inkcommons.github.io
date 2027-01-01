"use strict";

// Deep links for the cursive player, documented in the README under
// "Deep links". The query overrides saved choices and the hash presets.
// Unknown keys and invalid values are ignored. Keys shared with the school
// replay keep its names: text, hand, handedness, accents, dots, tbars,
// crossbar, position, paper and speed. Encrypted text travels in the fragment (secret.js).
const linkHands = ["everyday", "connected", "anglaise", "ronde", "manuscript",
  "ecole", "anglaise-1900", "traditionnelle", "eduscol-2013-a", "eduscol-2013-b"];
const linkHandAliases = { "ecriture-a": 8, "ecriture-b": 9 };
// Pen settings ranges, in the order of `settings`. Pressure is one pair.
const linkRanges = ["slant", "width", "variation", "spacing", null, null, "join"];
const linkSelects = {
  position: [".position", ["below", "beside", "above"]],
  crossbar: [".bar", ["auto", "ltr", "rtl"]],
};
// `paper` is the paper rotation, as on the school page. `ruling` is the paper kind.
const linkAngles = { paper: ".paper-angle", angle: ".pen-angle" };
// Mark selects hold 1, 2 or 3: after the letter, at the next lift, at the end of the word.
const linkMarks = ["accents", "dots", "tbars"],
  linkTimes = ["letter", "lift", "word"];
const linkCapitals = ["sentence", "word", "always", "never"];
const linkPapers = { plain: "", lines: "lines", seyes: "seyes", squares: "squares" };
const linkFormats = { continuous: "", a4: "a4", notebook: "notebook" };
const linkViews = { right: "right", left: "left", both: "both", compare: "both" };
const linkSpeeds = { "0.25": ".25", "0.5": ".5", "1": "1", "2": "2" };
const linkToggles = {
  lift: "#lift", nib: "#nib", cursive: "#cursive-input", pencursor: "#pen-input",
  typing: "#animate-input", paste: "#animate-paste", erase: "#animate-erase",
};
// The editor and a full-screen letter take the same number of characters.
// layout() wraps long text onto as many rows as it needs, at a fixed scale.
const letterLimit = textLimit;
const overflows = ["page", "scroll", "fit"];
// The overflow the link asked for, and whether a blank letter takes typing.
let letterRequested = "page",
  letterTyping = false,
  shownPage = -1,
  letterTimer = 0;

let linkDefaults = null,
  // True once startLink has applied the whole link (settings, text, unlocked
  // fragment, letter, autoplay): the page is then as the link asks. The
  // checks wait for it.
  linkReady = false,
  linkText = false,
  linkTimer = 0,
  // Text decrypted from the fragment. It never goes into the query.
  sealedText = null;

const linkRoot = document.documentElement;
const inLetter = () => linkRoot.classList.contains("letter");
const linkFlag = (value) =>
  value === "1" || value === "true" ? true : value === "0" || value === "false" ? false : null;
const keyOf = (map, value) => Object.keys(map).find((key) => map[key] === value);
const shownSides = () => (view === "both" ? [0, 1] : [Number(view === "left")]);

function capText(value, limit) {
  const clean = value.replace(/\r\n?/g, "\n").normalize("NFC");
  return clean.length > limit ? clean.slice(0, limit).replace(/[\uD800-\uDBFF]$/, "") : clean;
}

// Every setting as a string. Ranges appear only when they leave the preset.
function linkValues() {
  const values = {
    hand: linkHands[hand],
    school: handKeys[hand] === "ecole" ? $("#school").value : undefined,
    handedness: view,
    capitals: linkCapitals[+$("#capitals").value],
    ruling: keyOf(linkPapers, paperKind()),
    format: keyOf(linkFormats, $("#format").value),
    zoom: $("#format").value && $("#zoom").value === "width" ? "width" : undefined,
    speed: keyOf(linkSpeeds, $("#speed").value),
  };
  const preset = [...new Float64Array(engine.memory.buffer, engine.preset(hand), 6), 0.84];
  const moved = (i) => Math.abs(ranges[i].valueAsNumber - preset[i]) > 1e-6;
  const value = (i) => String(+ranges[i].valueAsNumber.toFixed(3));
  linkRanges.forEach((key, i) => key && moved(i) && (values[key] = value(i)));
  if (moved(4) || moved(5)) values.pressure = value(4) + "," + value(5);
  // One value for the visible hand, or right,left in Compare when they differ.
  const each = (read) => {
    const list = shownSides().map((side) => read(writers[side]));
    return list.every((v) => v === list[0]) ? list[0] : list.join(",");
  };
  for (const [key, [selector, names]] of Object.entries(linkSelects))
    values[key] = each((w) => names[+w.panel.querySelector(selector).value]);
  for (const [key, selector] of Object.entries(linkAngles))
    values[key] = each((w) => w.panel.querySelector(selector).value);
  linkMarks.forEach((key, i) => (values[key] = each((w) => linkTimes[+w.marks[i].value - 1])));
  for (const [key, selector] of Object.entries(linkToggles))
    values[key] = $(selector).checked ? "1" : "0";
  // The loop and its times, only when it is on. The loop starts after the text (startLink).
  if (loopOn()) {
    values.loop = "1";
    for (const name of Object.keys(loopLimits)) values[name] = String(loopSeconds(name));
  }
  return values;
}

function linkParams(withText) {
  const params = new URLSearchParams();
  if (withText) params.set("text", text.value.normalize("NFC"));
  for (const [key, value] of Object.entries(linkValues()))
    if (value !== undefined && value !== linkDefaults[key]) params.set(key, value);
  return params;
}

const linkAddress = (params, hash) =>
  location.pathname + (params.toString() ? "?" + params : "") + hash;

function writeLink() {
  clearTimeout(linkTimer);
  linkTimer = setTimeout(() => {
    if (!linkDefaults) return;
    const params = linkParams(linkText);
    if (inLetter()) {
      params.set("fullscreen", "1");
      if (letterRequested !== "page") params.set("overflow", letterRequested);
    }
    let hash = location.hash;
    // Once edited, the text is the visitor's own: drop the stale payload.
    if (sealedText !== null && text.value.normalize("NFC") !== sealedText) {
      sealedText = null;
      hash = "";
    }
    history.replaceState(history.state, "", linkAddress(params, hash));
  }, 120);
}

// A link to share, with the text in the query or encrypted in the fragment.
async function shareURL(extra = {}) {
  const encrypt = $("#link-encrypt").checked;
  const params = linkParams(!encrypt);
  for (const [key, value] of Object.entries(extra)) params.set(key, value);
  let hash = /^#[ck]=/.test(location.hash) ? "" : location.hash;
  if (encrypt) {
    const passphrase =
      $('input[name="link-mode"]:checked').value === "passphrase" ? $("#link-passphrase").value : "";
    if ($("#link-passphrase").required && !passphrase) throw new InkSecret.SecretError("empty");
    hash = "#" + new URLSearchParams(await InkSecret.seal(text.value.normalize("NFC"), { passphrase }));
  }
  return new URL(linkAddress(params, hash), location.href).href;
}

function applySettings(params) {
  const name = params.get("hand");
  const index = linkHands.includes(name) ? linkHands.indexOf(name) : linkHandAliases[name];
  if (index !== undefined) selectHand(index);
  const school = params.get("school");
  if (handKeys[hand] === "ecole" && Array.from($("#school").options).some(o => o.value === school)) {
    $("#school").value = school;
    applySchoolPreset();
  }
  const side = linkViews[params.get("handedness") ?? params.get("view")];
  if (side) $('#view [data-view="' + side + '"]').click();
  // A pair of values applies to the right and left hands in that order.
  const each = (key, apply) => {
    if (!params.has(key)) return;
    const values = params.get(key).split(",");
    shownSides().forEach((s, i) => apply(writers[s], values[Math.min(i, values.length - 1)]));
  };
  for (const [key, [selector, names]] of Object.entries(linkSelects))
    each(key, (w, v) => names.includes(v) && (w.panel.querySelector(selector).value = names.indexOf(v)));
  for (const [key, selector] of Object.entries(linkAngles))
    each(key, (w, v) => {
      const input = w.panel.querySelector(selector);
      if (/^-?\d+$/.test(v) && +v >= +input.min && +v <= +input.max) input.value = v;
    });
  linkMarks.forEach((key, i) =>
    each(key, (w, v) => linkTimes.includes(v) && (w.marks[i].value = String(linkTimes.indexOf(v) + 1))));
  const setRange = (i, v) => {
    const [, min, max] = settings[i];
    if (/^-?\d*\.?\d+$/.test(v) && +v >= min && +v <= max) ranges[i].value = v;
  };
  linkRanges.forEach((key, i) => key && params.has(key) && setRange(i, params.get(key)));
  const pressure = params.get("pressure")?.split(",");
  if (pressure?.length === 2 && +pressure[0] <= +pressure[1]) pressure.forEach((v, i) => setRange(4 + i, v));
  const capitals = linkCapitals.indexOf(params.get("capitals"));
  if (capitals >= 0) $("#capitals").value = capitals;
  for (const [key, selector] of Object.entries(linkToggles)) {
    const on = linkFlag(params.get(key));
    if (on === null || $(selector).checked === on) continue;
    $(selector).checked = on;
    $(selector).dispatchEvent(new Event("change"));
  }
  // Apply the ruling without saving it: a shared link must not change preferences.
  const paperValue = linkPapers[params.get("ruling")];
  if (paperValue !== undefined) $('#guide input[value="' + paperValue + '"]').checked = true;
  const format = linkFormats[params.get("format")];
  if (format !== undefined) {
    $("#format").value = format;
    setFormat(format);
  }
  if (["page", "width"].includes(params.get("zoom"))) $("#zoom").value = params.get("zoom");
  const speed = linkSpeeds[params.get("speed")];
  if (speed) $("#speed").value = speed;
  const loop = linkFlag(params.get("loop"));
  if (loop !== null) $("#loop").checked = loop;
  for (const [name, [min, max]] of Object.entries(loopLimits)) {
    const v = params.get(name);
    if (/^\d*\.?\d+$/.test(v ?? "") && +v >= min && +v <= max) $("#loop-" + name).value = String(+v);
  }
}

const linkErrors = {
  wrong: ["link.wrong", "Wrong passphrase, or the link is damaged. Nothing was decrypted."],
  invalid: ["link.invalid", "The encrypted text in this link is damaged or too long. Nothing was decrypted."],
  key: ["link.badkey", "The key in this link is missing or damaged. Nothing was decrypted."],
  unsupported: ["link.unsupported", "This browser cannot decrypt the text in this link."],
  empty: ["link.empty", "Enter a passphrase first."],
};
const linkError = (error) => tr(...(linkErrors[error?.code] ?? linkErrors.invalid));

// Resolve with the decrypted text, or null when it cannot or should not be shown.
async function unlockText(c, k) {
  try {
    if (!InkSecret.needsPassphrase(c)) return await InkSecret.open(c, { k });
  } catch (error) {
    $("#message").textContent = linkError(error);
    return null;
  }
  const dialog = $("#unlock"),
    form = dialog.querySelector("form"),
    input = $("#unlock-passphrase"),
    problem = $("#unlock-error"),
    submit = form.querySelector('[type="submit"]');
  return new Promise((resolve) => {
    const finish = (value) => {
      if (dialog.open) dialog.close();
      resolve(value);
    };
    form.onsubmit = async (event) => {
      event.preventDefault();
      submit.disabled = true;
      problem.textContent = "";
      try {
        finish(await InkSecret.open(c, { passphrase: input.value }));
      } catch (error) {
        problem.textContent = linkError(error);
        input.select();
      } finally {
        submit.disabled = false;
        input.value = dialog.open ? input.value : "";
      }
    };
    $("#unlock-cancel").onclick = () => finish(null);
    dialog.oncancel = () => finish(null);
    dialog.showModal();
    input.focus();
  });
}

function enterLetter() {
  setPlacement("here");
  linkRoot.classList.add("letter");
  linkRoot.dataset.overflow = letterRequested;
  $("#letter-bar").hidden = false;
  text.maxLength = letterLimit;
  letterTyping = !text.value;
  requestLetterScreen();
  letterLayout();
  // A blank letter is ready for typing. The engine writes as you type.
  if (letterTyping) focusLetter();
}

function focusLetter() {
  text.focus({ preventScroll: true });
  text.setSelectionRange(text.value.length, text.value.length);
}

// Letter sheets match the window. Their writing keeps an x-height of 9 to
// 16 CSS pixels, from the size of the window.
function letterSheet(width, paged) {
  const margin = Math.round(width * 0.12);
  return {
    width: Math.round(width), margin, originX: margin + 30, right: 80,
    interline: 20, scale: 20 / 0.42, lineBox: 160,
    ...(paged
      ? { height: Math.round((width * innerHeight) / innerWidth), originY: 200 }
      : { roll: true, originY: 110 }),
  };
}

function useSheet(next) {
  sheet = next;
  paper.width = next.width;
}

// Lay out the letter for its overflow mode: whole sheets for page, one roll
// for scroll, and for fit the largest writing that holds the letter on one
// sheet. Below 6 CSS pixels of x-height, fit falls back to pages.
// `draw`: draw a fitted letter at once; relayoutLetter draws it itself.
function letterLayout(draw = true) {
  letterOverflow = letterRequested;
  letterPage = null;
  $("#letter-note").hidden = true;
  const format = $("#format").value;
  if (format) {
    setFormat(format);
    if (letterOverflow === "fit") letterOverflow = "page";
    update();
    return;
  }
  const xHeight = Math.min(16, Math.max(9, innerWidth / 75));
  const base = (20 * innerWidth) / xHeight;
  if (letterOverflow !== "fit") {
    useSheet(letterSheet(base, letterOverflow === "page"));
    update();
    return;
  }
  const widest = (20 * innerWidth) / 6;
  // Each try lays out without drawing; the chosen one is drawn once.
  let fitted = false;
  drawPaused = true;
  try {
    for (let width = base; ; width = Math.min(widest, width * 1.2)) {
      useSheet(letterSheet(width, true));
      update();
      if (!scene || scene.pixelsHigh <= sheet.height) {
        fitted = true;
        break;
      }
      if (width >= widest) break;
    }
  } finally {
    drawPaused = false;
  }
  if (fitted) {
    if (draw) redraw();
    return;
  }
  letterOverflow = "page";
  useSheet(letterSheet(base, true));
  update();
  $("#letter-note").hidden = false;
}

// Re-layout after a resize or rotation, at the same letter and play state.
function relayoutLetter() {
  if (!inLetter()) return;
  const playing = frame !== null,
    ended = !scene || elapsed >= scene.end;
  let letter = 0;
  for (const p of scene?.points ?? []) if (p[3] <= elapsed) letter = p[5];
  letterLayout(false);
  // The loop lays itself out again (loopUpdated).
  if (looping) return;
  // A blank letter: draw its empty sheet.
  if (!scene) return redraw();
  if (!ended) elapsed = scene.points.find((p) => p[5] >= letter)?.[3] ?? scene.end;
  stop();
  if (playing) toggle();
  else redraw();
}

function letterPages() {
  if (!inLetter() || letterOverflow === "scroll" || !sheet.height || !scene) return null;
  const step = sheet.height + pageGap;
  const total = Math.round((scene.pixelsHigh + pageGap) / step);
  const line = (erasing?.old ?? scene).baselines[activeLine] ?? 0;
  return { total, page: Math.min(total - 1, letterPage ?? Math.floor(line / step)) };
}

// Called after each redraw: the page indicator and a short page turn.
function letterFrame() {
  if (!inLetter()) return;
  const pages = letterPages();
  const many = !!pages && pages.total > 1;
  for (const id of ["#letter-prev", "#letter-page", "#letter-next"]) $(id).hidden = !many;
  if (!pages) return;
  $("#letter-page").textContent = pages.page + 1 + " / " + pages.total;
  $("#letter-prev").disabled = pages.page === 0;
  $("#letter-next").disabled = pages.page >= pages.total - 1;
  if (pages.page !== shownPage) {
    if (shownPage >= 0) {
      paper.classList.remove("turn");
      void paper.offsetWidth;
      paper.classList.add("turn");
    }
    shownPage = pages.page;
  }
}

// Move between sheets. A running replay pauses first.
function turnPage(delta) {
  const pages = letterPages();
  if (!pages) return;
  // A running loop pauses where it is, the eraser included.
  if (looping) loopPause("reader");
  else {
    finishTyping();
    if (frame !== null) stop();
  }
  letterPage = Math.max(0, Math.min(pages.total - 1, pages.page + delta));
  redraw();
}

// Browsers allow real full screen only after a gesture. The sheet already
// fills the window and the bar offers a one-tap Full screen button.
function requestLetterScreen() {
  const button = $("#letter-full");
  button.hidden = !document.fullscreenEnabled || !!document.fullscreenElement;
  if (button.hidden) return;
  linkRoot.requestFullscreen().then(
    () => (button.hidden = true),
    () => button.classList.add("prompt"),
  );
}

function exitLetter() {
  if (!inLetter()) return;
  linkRoot.classList.remove("letter");
  delete linkRoot.dataset.overflow;
  letterOverflow = letterPage = null;
  shownPage = -1;
  $("#letter-note").hidden = true;
  setFormat($("#format").value);
  update();
  $("#letter-bar").hidden = true;
  text.maxLength = textLimit;
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  const params = new URLSearchParams(location.search);
  params.delete("fullscreen");
  params.delete("autoplay");
  params.delete("overflow");
  history.replaceState(history.state, "", linkAddress(params, location.hash));
  redraw();
  $("#preview-window").focus({ preventScroll: true });
}

function setupLink() {
  const status = $("#link-status");
  const share = async (extra, done) => {
    status.textContent = "";
    let url;
    try {
      url = await shareURL(extra);
    } catch (error) {
      status.textContent = linkError(error);
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      status.textContent = done;
    } catch {
      status.textContent = tr("link.manual", "Copy this link: ") + url;
    }
    return url;
  };
  $("#copy-link").onclick = () => share({}, tr("link.copied", "Link copied."));
  $("#letter-link").onclick = async () => {
    const url = await share(letterExtra(), tr("link.letter.copied", "Full-screen link copied. "));
    if (!url) return;
    const open = document.createElement("a");
    open.href = url;
    open.target = "_blank";
    open.rel = "noopener";
    open.textContent = tr("link.open", "Open it ↗");
    status.append(open);
  };
  // Web Share: the link Copy link or Full-screen link would copy, with only
  // a neutral title, never the text itself (it would defeat encryption).
  // Where the browser cannot share a URL, the buttons stay hidden.
  const shareable =
    typeof navigator.share === "function" &&
    (typeof navigator.canShare !== "function" || navigator.canShare({ url: location.href }));
  $("#share-link").hidden = $("#share-letter").hidden = !shareable;
  // Encrypting can outlast the tap that allows a share sheet. The link is
  // then kept, for these settings only, and the next tap shares it at once.
  let ready = null;
  $("#player").addEventListener("input", () => (ready = null));
  const shareLink = async (extra) => {
    status.textContent = "";
    const key = JSON.stringify([
      extra, linkParams(true).toString(), $("#link-encrypt").checked,
      $('input[name="link-mode"]:checked').value,
    ]);
    let url = ready?.key === key ? ready.url : null;
    ready = null;
    if (!url) {
      try {
        url = await shareURL(extra);
      } catch (error) {
        status.textContent = linkError(error);
        return;
      }
    }
    try {
      await navigator.share({ url, title: tr("link.share.title", "Handwriting") });
      status.textContent = tr("link.shared", "Link shared.");
    } catch (error) {
      // The reader closed the share sheet.
      if (error?.name === "AbortError") return;
      if (error?.name === "NotAllowedError") {
        ready = { key, url };
        status.textContent = tr("link.share.again", "The link is ready. Press the button again to share it.");
      } else status.textContent = tr("link.share.failed", "The link could not be shared. Use Copy link instead.");
    }
  };
  const letterExtra = () => {
    const extra = { fullscreen: "1", autoplay: "1" };
    if (letterRequested !== "page") extra.overflow = letterRequested;
    return extra;
  };
  $("#share-link").onclick = () => shareLink({});
  $("#share-letter").onclick = () => shareLink(letterExtra());
  // Encryption options and the one-line note for the chosen mode.
  const modes = () => {
    const encrypt = $("#link-encrypt").checked,
      passphrase = $('input[name="link-mode"]:checked').value === "passphrase";
    $("#link-secret").hidden = !encrypt;
    $("#link-passphrase").hidden = !passphrase;
    $("#link-passphrase").required = encrypt && passphrase;
    for (const note of document.querySelectorAll("[data-link-note]"))
      note.hidden = note.dataset.linkNote !== (passphrase ? "passphrase" : "key");
  };
  $("#link-encrypt").onchange = modes;
  for (const radio of document.querySelectorAll('input[name="link-mode"]')) radio.onchange = modes;
  modes();

  $("#letter-play").onclick = () => {
    letterPage = null;
    toggle();
  };
  $("#letter-replay").onclick = () => {
    finishTyping();
    stop();
    letterPage = null;
    elapsed = 0;
    toggle();
  };
  $("#letter-prev").onclick = () => turnPage(-1);
  $("#letter-next").onclick = () => turnPage(1);
  text.addEventListener("input", () => (letterPage = null));
  // Swipe between sheets on touch screens.
  let swipe = null;
  $("#preview-window").addEventListener("pointerdown", (event) => (swipe = [event.clientX, event.clientY]));
  $("#preview-window").addEventListener("pointerup", (event) => {
    if (!swipe || !inLetter()) return;
    const dx = event.clientX - swipe[0],
      dy = event.clientY - swipe[1];
    swipe = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) turnPage(dx < 0 ? 1 : -1);
  });
  window.addEventListener("resize", () => {
    clearTimeout(letterTimer);
    if (inLetter()) letterTimer = setTimeout(relayoutLetter, 150);
  });
  $("#letter-full").onclick = requestLetterScreen;
  $("#letter-exit").onclick = exitLetter;
  $("#preview-window").addEventListener("click", () => inLetter() && letterTyping && focusLetter());
  // Mirror the main play button's label: Play, Pause or Replay.
  const mirror = () => ($("#letter-play").textContent = play.textContent);
  new MutationObserver(mirror).observe(play, { childList: true, characterData: true, subtree: true });
  mirror();
  const turns = { ArrowRight: 1, PageDown: 1, ArrowLeft: -1, PageUp: -1 };
  document.addEventListener("keydown", (event) => {
    if (!inLetter() || $("#unlock").open) return;
    if (event.key === "Escape") exitLetter();
    // Arrows move the caret while typing a blank letter.
    else if (turns[event.key] && !(letterTyping && document.activeElement === text) && letterPages()) {
      event.preventDefault();
      turnPage(turns[event.key]);
    }
  });
  document.addEventListener("fullscreenchange", () => {
    // Leaving real full screen with Esc also leaves the letter view.
    if (!document.fullscreenElement && inLetter() && $("#letter-full").hidden) exitLetter();
    else if (inLetter()) $("#letter-full").hidden = !!document.fullscreenElement;
    redraw();
  });
  // Any change to a control or the text updates the address bar.
  for (const type of ["change", "input", "click"]) $("#player").addEventListener(type, writeLink);
}

async function startLink() {
  setupLink();
  setupLoop();
  const params = new URLSearchParams(location.search);
  const fragment = new URLSearchParams(location.hash.slice(1));
  const sealed = fragment.get("c");
  // Defaults are the page's own starting state, including hash presets.
  linkDefaults = linkValues();
  applySettings(params);
  // Encrypted text wins over clear text and never goes into the query.
  linkText = sealed === null && params.has("text");
  let value = linkText ? params.get("text") : null;
  const fullscreen = linkFlag(params.get("fullscreen")) === true;
  if (overflows.includes(params.get("overflow"))) letterRequested = params.get("overflow");
  const limit = fullscreen ? letterLimit : textLimit;
  if (sealed !== null) {
    // Show nothing of the default text while the link is locked.
    text.value = "";
    update();
    $("#link-encrypt").checked = true;
    $("#link-encrypt").onchange();
    value = await unlockText(sealed, fragment.get("k"));
    if (value !== null) sealedText = value = capText(value, limit);
  }
  if (value !== null) text.value = capText(value, limit);
  const problem = $("#message").textContent;
  update();
  editor.sync();
  if (!$("#message").textContent) $("#message").textContent = problem;
  if (fullscreen) enterLetter();
  // The loop replaces autoplay. Under reduced motion it shows the finished text.
  if (loopOn()) loopBegin();
  else if (linkFlag(params.get("autoplay")) && scene) {
    finishTyping();
    stop();
    // Reduced motion shows the finished writing at once.
    elapsed = reducedMotion.matches ? scene.end : 0;
    if (elapsed < scene.end) toggle();
    else redraw();
  }
  linkReady = true;
}
