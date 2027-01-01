# InkCommons website

Serve the directory over HTTP so that the cursive page can load WebAssembly. The tooling needs [just](https://just.systems/) and [Bun](https://bun.sh/), and Node for the checks.

```sh
just install   # once: TypeScript, Playwright and Chromium into node_modules
just serve     # http://127.0.0.1:8000/, or `just serve 8080`
```

| Recipe | Does |
| --- | --- |
| `just` | Lists the recipes. |
| `just serve [port]` | Serves the site on 127.0.0.1 (port 8000 by default, `0` for a free port). There is no build step. A port already in use is an error. |
| `just check` | Runs every check that CI runs, in the same order, against its own server on a free port (see [Checks in parallel](#checks-in-parallel)). |
| `just test [scripts…]` | Runs the Playwright suites that CI runs, or only the given `*/build/*.cjs` scripts. |
| `just typecheck` | Type-checks the site's JavaScript with `tsconfig.json`. It reports errors but does not fail CI yet. |
| `just install [--with-deps]` | Installs the locked tools and Chromium. |

### Checks in parallel

`just check`, `just check-model` and `just test` start their own server on a port the system picks, print it (`check server: http://127.0.0.1:PORT/`) and stop it at the end, so several worktrees or agents can run them at the same time. The server answers a random per-run token at `/__check-token`, and the recipe refuses to run the suites if the server on the port does not answer it: a suite never runs against another branch's server.

**Never pass a fixed port when running checks in parallel.** Leave `CHECK_PORT` unset. Set it only for a single run that needs a known port; if that port is already in use, the run fails at once instead of sharing it. The suites in `*/build/*.cjs` take the site URL as their first argument (`http://127.0.0.1:8000/` by default, for use against `just serve`).

Open [the homepage](http://127.0.0.1:8000/) or [the cursive player](http://127.0.0.1:8000/cursive/). Type up to 5,000 characters and select a hand. Long text wraps onto as many lines as it needs, at the same size. All ten French hands can write measurements and comparisons in running text, including `² ³ ± ÷ ≤ ≥ ⩽ ⩾ µ`. Choose a measurement from **Examples** to replay it. Under **Preview**, choose **Here**, **Separate window** or **Both**. Closing the second window returns the preview to the editor. If a browser blocks pop-ups, the inline preview stays available.

**Page size** offers a continuous view, [A4 portrait](http://127.0.0.1:8000/cursive/#a4) and a [17 × 22 cm notebook](http://127.0.0.1:8000/cursive/#notebook). The two links open a Seyès example. **Fit page** shows the sheet and its margins. **Fit width** enlarges the same writing without rewrapping it. Page sizes are proportional on screen. The fixed formats use an 8 mm Seyès grid with 2 mm subdivisions or 5 mm squares. Writing advances one major Seyès rule or two small squares per line. Keep the original page open to edit the text and control playback. **Animate typing** draws new letters as you type, even in the standard text field. **Animate paste** independently controls whether pasted text appears stroke by stroke or immediately. **Animate erasing (eraser)** rubs out deleted letters with an eraser before the text closes up. Switch on **Cursive input** to see the same animation in the field itself. System reduced motion turns off automatic animation.

**Video for messages** turns the writing animation into a small file to send in a message, made in the browser with no server. Choose **MP4 video** (H.264 through WebCodecs, written by the vendored mp4-muxer) or **Animated GIF** (the vendored gifenc), and a size limit of 300 KB (the default, a common limit for picture messages), 600 KB or 1 MB. The pen keeps its relative speed: the whole text plays at one rate, the reader's speed or faster so that the writing lasts at most 12 seconds, and the last frame stays for 1.5 seconds. If the file is too large, the export lowers the frame rate (15 to 10 per second), then the width (480 to 320 pixels), then the bitrate, and finally tries an 8-second clip. It shows the final size, length and frame size, and warns when a long text plays more than four times faster than the pen. The frame shows the paper and its ruling on white, with strokes at least 1.6 pixels wide, and follows the pen down a long text. **Download** saves the file; **Share** appears where the browser can share files and opens the system share sheet. Without WebCodecs the video is recorded in real time with MediaRecorder, as MP4 or WebM, and labelled so; without either, only the GIF is offered. `cursive/video-budget.js` holds the size search, `cursive/video.js` the frames and encoders, and `vendor/build/mp4-muxer.sh` and `vendor/build/gifenc.sh` fetch the two libraries at their pinned versions.

The header switch offers **System**, **Dark** and **Light**. System follows device appearance. The browser remembers the theme across pages when storage is available. Text and pen settings stay in memory.

### Inputs overview

`inputs/` presents the experimental handwriting input methods and links to the source repository. Its screenshots are synthetic illustrations, copied from InkCommons Inputs commit `cc9ae839d5bc6100701c7e3ec6f6b024021cefa4`. They do not contain contributor handwriting or live recognition results; the Cursive licence is included alongside them.

### English and French

A second switch offers **System**, **EN** and **FR**. System follows the browser languages and selects French for any `fr` locale, English otherwise. The browser remembers the choice across pages, and the page changes language without reloading. `lang.js` loads right after `theme.js` and sets `<html lang>` before the first paint.

The HTML stays in English. Elements carry `data-i18n` keys for their text, `data-i18n-html` for trusted markup and `data-i18n-title`, `-aria-label`, `-placeholder`, `-alt`, `-content` or `-label` for attributes. The French strings live in small files under `i18n/`, one per section, with `common.js` for the shared header and footer. Scripts call `t(key, vars)` for strings in both dictionaries and `set(element, key)` to keep a string current when the language changes. The cursive player keeps its English inline and asks for French with `text(key, english)`.

The interface language and the recognition **Language** are separate. The demo, Evaluate and capture lists follow the interface language until you choose a list yourself.

The Cursive studies, the atlas and the guides are only in English. They keep `lang="en"` and show a short note when French is selected. Write French with the vouvoiement, curly apostrophes and narrow no-break spaces (U+202F) before `; : ! ? %` and inside « ». Avoid long dashes. `cursive/build/i18n.cjs` checks every page in both languages, missing keys and these typography rules.

## Deep links

The cursive player and the recognition demo read their settings from the query string, for example [this École letter](http://127.0.0.1:8000/cursive/?text=Ch%C3%A8re%20amie%2C%0AJe%20vous%20%C3%A9cris.&hand=ecole&ruling=seyes&fullscreen=1&autoplay=1). The query overrides saved choices, hash presets and defaults. Unknown keys and invalid values are ignored. When you change a setting, the page updates the address with `history.replaceState`, without adding history entries. **Copy link** copies the current settings and text. The keys `text`, `hand`, `handedness`, `accents`, `dots`, `tbars`, `crossbar`, `position`, `paper` and `speed` mean the same as on [the model gesture](#model-gesture). The cursive player adds `both` to `handedness` and calls the paper kind `ruling`.

### Cursive player (`/cursive/`)

| Key | Values |
| --- | --- |
| `text` | URL-encoded text, with `%0A` for new lines. Up to 5,000 characters, also with `fullscreen=1`. `text=` opens a blank sheet. Without `text`, the page keeps its default text. |
| `hand` | `everyday`, `connected`, `anglaise`, `ronde`, `manuscript`, `ecole`, `anglaise-1900`, `traditionnelle`, `eduscol-2013-a`, `eduscol-2013-b` (`ecriture-a` and `ecriture-b` also work) |
| `handedness` | `right`, `left` or `both` for Compare. `view` is an alias. |
| `position` | `below`, `beside`, `above` |
| `crossbar` | `auto`, `ltr`, `rtl` |
| `paper`, `angle` | Paper rotation, clockwise from −90 to 90, and pen angle from −180 to 180, in whole degrees |
| `accents`, `dots`, `tbars` | When marks are added: `letter`, `lift` or `word` |
| `slant`, `width`, `variation`, `spacing`, `join` | Pen settings within their slider ranges. Each defaults to the hand's preset. |
| `pressure` | `min,max`, each from 0 to 1, with `min` ≤ `max`. Pressure sets the stroke width. |
| `capitals` | `sentence`, `word`, `always`, `never` for freehand writing |
| `school` | With `hand=ecole`, choose `free`, `lined`, `compact`, `block` or `block-compact`. Ruled presets select Seyès paper unless `ruling` overrides it. |
| `lift`, `nib`, `cursive`, `pencursor` | `1` or `0`: lift before round letters, show the pen during replay, Cursive input, pen cursor |
| `typing`, `paste`, `erase` | `1` or `0`: animate typing, paste and erasing |
| `ruling` | `plain`, `lines`, `seyes`, `squares` |
| `format`, `zoom` | `continuous`, `a4`, `notebook`. `zoom` is `page` or `width` for page formats. |
| `speed`, `autoplay` | Replay speed `0.25`, `0.5`, `1` or `2`. `autoplay=1` replays the text once it loads. |
| `fullscreen` | `1` opens the full-screen letter |
| `overflow` | Full-screen letters taller than the screen: `page` (default), `scroll` or `fit` |
| `loop` | `1` repeats the writing: write, hold, erase, pause on the blank sheet, then again. It replaces `autoplay`. |
| `hold`, `blank` | With `loop=1`: seconds the finished text stays, from 0.5 to 60 (default 3), and seconds on the blank sheet, from 0 to 10 (default 1) |

In Compare, the writer keys accept two comma-separated values for the right and left hands, such as `crossbar=ltr,rtl`. A single value applies to both. The address bar only shows the text if the page was opened with a `text` key. **Copy link** always includes it, in clear or encrypted.

**Full-screen letter.** `fullscreen=1` shows only the sheet, with the chosen paper and page size, and a small bar to pause, replay, go full screen or exit. Esc also exits. Browsers allow real full screen only after a tap, so the bar offers **Full screen** when needed. With `autoplay=1` the pen writes the letter line by line and the sheet scrolls or turns pages as it goes. Reduced motion shows the finished letter at once. With `text=` the blank sheet is ready for typing and the pen writes as you type. **Full-screen link** copies such a link for the current text and settings.

Lines always wrap at the sheet width, between words, and only break a long word without spaces as a last resort. The letter never scrolls sideways. `overflow=` chooses what happens when the letter is taller than the screen:

- `page`, the default: the letter is laid out on sheets shaped like the window, with margins and the chosen ruling. With `format=a4` or `notebook` it uses those pages instead. When the pen reaches the bottom of a sheet, the next one fades in and writing continues. A small indicator shows the sheet, such as « 1 / 3 ». Use ← and →, PageUp and PageDown, a swipe or the ‹ › buttons to move between sheets. Turning a sheet pauses the pen.
- `scroll`: one continuous roll. While the pen writes, its line stays in the upper third of the screen, like a teleprompter. When it stops, scroll freely.
- `fit`: the writing shrinks until the whole letter fits on one sheet, down to an x-height of 6 CSS pixels. If it still does not fit, the letter falls back to pages and says so in the bar.

Writing on window-shaped sheets keeps an x-height of 9 to 16 CSS pixels, depending on the window width. Resizing or rotating the screen lays the letter out again at the same letter, still playing or paused.

**Loop.** Tick **Loop: write, wait, erase** in the share block, with **Wait** and **Blank sheet** in seconds, then copy or share a link: it carries `loop=1&hold=3&blank=1`, in the query, encrypted or not. Only the text is encrypted. The pen writes the whole text at the chosen speed, the text stays for `hold` seconds, the eraser rubs it out row by row (about 1.5 s for one line, longer for more rows, at most 8 s), the sheet stays blank for `blank` seconds, and the pen starts again. It runs on the page and in the full-screen letter, with any paper and page size: the letter turns back to the first sheet for each new cycle. Play becomes **Pause** and **Resume**, **Stop the loop** ends it and leaves the finished text, and **Start the loop** starts it again. Space pauses and resumes, unless a field or a button has focus. Esc stops the loop; in a full-screen letter, a second Esc leaves the letter. In the browser’s real full screen, Esc leaves full screen and the letter first, and the loop goes on in the page. Turning a sheet pauses the loop. Typing in the text, dragging the pen position or watching a t-bar stops it. Other changes, such as the hand or the paper, start the cycle again, or keep a paused loop paused on the whole text. A hidden tab pauses the loop and it resumes when the tab is visible again. With reduced motion, the loop does not start by itself: the page shows the finished text and a note, and **Start the loop** runs it anyway. An encrypted link starts the loop once the text is decrypted.

**Encrypted text.** Tick **Encrypt the text** before copying a link or sharing one to move the text into the URL fragment, `#c=…`. Browsers never send the fragment to the server. Settings stay in the query.

- **Key in the link**, `#c=…&k=…`: `k` is a random 256-bit AES key, in base64url. Anyone holding the link can read the text. The server, referrers and analytics never see it.
- **Passphrase**, `#c=…` only: the page asks for the passphrase. A wrong passphrase shows an error and nothing is drawn. A weak passphrase can be guessed offline, so share it separately.

**Share link…** and **Share full-screen link…** open the browser’s share sheet with the link that **Copy link** or **Full-screen link** would copy, and a neutral title, never the text itself. With **Key in the link**, the key is in the shared fragment as when copying. A passphrase is never shared. The buttons appear only where the browser can share a URL (`navigator.share`, and `navigator.canShare` when it exists); elsewhere **Copy link** remains. Closing the share sheet is not an error. When encrypting took longer than the browser allows after a tap, the page keeps the link and the next tap shares it.

`c` is base64url without padding of one version byte (1), one flag byte (1: deflate-raw compressed, 2: passphrase), a 16-byte salt, a 12-byte IV and the AES-256-GCM ciphertext with its tag. The first 30 bytes are authenticated as additional data. The text is compressed with `CompressionStream("deflate-raw")` when that is available and shorter. Passphrase keys use PBKDF2-SHA-256 with 600 000 iterations and the salt. Payloads over 16 384 characters, or over 32 KB once decompressed, are rejected. Decrypted text never goes into the query or into storage. The address keeps the encrypted fragment until you edit the text, then drops it. `cursive/secret.js` implements the format, and `cursive/build/secret.cjs` tests it in Node.

### Recognition demo (`/recognition/demo/`)

| Key | Values |
| --- | --- |
| `lang` | `en` or `fr`, the recognition language. Without it, the language follows the interface. The address keeps `lang` only when the page was opened with it. A language chosen on the page lasts for the tab session. |
| `type` | `auto`, `text`, `number`, `alphanumeric`, `inline-math`, `formula` |
| `debug` | `1` or `0` shows or hides the debug panel for this visit, without changing the remembered choice |

**Copy link** always includes the language. Your ink is never part of a link.

**Replay in cursive** opens the leading formula in a new tab. The proposed
LaTeX travels in the URL fragment in both directions. The original strokes
stay in the demo tab. The fragment is visible in the address bar and to
anyone who receives the full link. Public examples still accept `?latex=`.
Run `node recognition/build/formula-handoff.test.cjs` to check both formats.

### Evaluate recognition (`/recognition/evaluate/`)

| Key | Values |
| --- | --- |
| `lang` | `en` or `fr`, the recognition language and the language of the drawn prompts. Without it, the language follows the interface until you choose one. |
| `set` | `mixed`, `letters`, `words`, `sentences`, `numbers` or `symbols`. `maths` is reserved for the formula reader and ignored for now. |
| `size` | `10`, `20` or `40` prompts. |
| `seed` | An integer from 0 to 2³²−1: draws the same prompts again. |
| `path` | `1` to `7`: a step of the [writing path](#writing-path-recognitionpath). It replaces `set`, `size` and `seed`. |
| `series` | With `path`, a number from 0 to 2³²−1 replays a varied selection. Without `series` or `length`, the original reference step opens. |
| `length` | `long` selects **Long and varied**. Omit `series` to draw a fresh long selection. An explicit `series=fixed` always selects the reference list. |

Changing a choice on the page writes `lang`, `set` and `size` to the address and drops the seed, so the next run draws new prompts. **Write the same prompts again**, under the results, links to the run's four keys. `?local` uses the local bundle, as on the demo.

The Capture page accepts the same `lang`, `size` and `seed` keys with `list=<category>` or `list=mixed`.

### Writing path (`/recognition/path/`)

Adult contributors can start at any of seven steps. The overview opens a
fresh **Short and varied** selection on each visit. Choose **Long and varied**
on the overview or before starting any step for 180 prompts across the
seven steps. For example, [step 6](/recognition/evaluate/?path=6&lang=fr&length=long)
draws 12 structured formulas. **New selection** rotates
the examples in every step. The cards preview the selected writing and
the text steps link to the same examples in school cursive. A link such
as `/recognition/evaluate/?path=3&lang=fr&series=0` reproduces the short
prompts. Add `&length=long` to replay the long version of that series.
The links between steps and **Write the same prompts again** keep the series
and prompt language. The interface language controls decimal separators.
**Keep and try new prompts for this step** saves the current run in My
session and advances the series without changing the step.

| Step | Short | Long | Source |
|---|---:|---:|---|
| 1 | 10 | 40 | Letters, accents and similar shapes from text-v2 |
| 2 | 10 | 30 | Integers, signs and expressions from text-v2 |
| 3 | 10 | 40 | Words and sentences from text-v2 |
| 4 | 10 | 28 | Units, prices, numbers, dates and times from text-v2 |
| 5 | 10 | 20 | Simple formulas from math-eval-v1 on even series and math-v5 on odd ones |
| 6 | 6 | 12 | Structured formulas from math-v5 on even series and math-eval-v1 on odd ones |
| 7 | 6 | 10 | Logic, vectors and sets from math-v5 |

[`path-series.js`](recognition/path-series.js) rotates through a seeded
shuffle of each family. Each text step retains one common prompt for
comparison. Its ZIP names the actual text pool, version, digest, series
number as the draw seed, all drawn IDs and the run set `path-<key>-varied`
(short) or `path-<key>-long` (long).
Each maths run uses only one original list. Evaluate formulas keep their
`eval-extra` destination. Diagnostic formulas retain their individual
development or test split. Test readings wait until the end of the step
and cannot be redone. Held-out lines and maths set 4 stay outside the path.

**Full reference list** (`/recognition/path/?series=fixed`) and older
`?path=N` links keep all 180 prompts in order. Steps 1–4 still use
`inkcommons-path-prompts` v1, seed 0 and `path-<key>`. Steps 5–7 use maths
set 5. The generated prompt lists are unchanged.

**Next step** saves the run in My session and opens the next step. Progress
is specific to the series and length, including the language for varied text steps.
Earlier sessions without a series belong to the reference path.
The overview links back to the last saved selection.
**Export my session** includes every kept run, even those outside the path.
Credit, uses, licence and sending follow the existing Evaluate flow.
Check the sampler with `node recognition/build/path-series.test.cjs` and
the bilingual browser flow with `just test recognition/build/path.cjs`.

### Initials (`/initials/` and `/initials/wall/`)

| Key | Values |
| --- | --- |
| `letter` | A capital from `A` to `Z` |
| `palette` | `azur`, `vermillon`, `vert-de-gris` or `or` |
| `seed` | An integer from 0 to 2³²−1. The same seed gives the same ornaments. |
| `families` | A comma list of `vines`, `filigree`, `poisson` and `braid`. Without it, all four. `families=` leaves out every ornament. |

The wall reads `x` and `y`, the column and row at the centre of the view, as integers from −1 000 000 to 1 000 000. It writes them back while you pan, and **Copy link** shares them.

### Guide size (`xheight`)

The demo, Capture and Evaluate also read `xheight=16` to `96`: the lowercase height of the pad's guides in CSS pixels, for this visit, without changing the remembered choice. See [Pad toolbar and guide size](#pad-toolbar-and-guide-size).

### Pad toolbar and guide size

**Gestures** opens an illustrated guide with up to seven timed [InkML examples](inputs/gestures/examples.mjs) and independent pen settings, saved on this browser. The [Inputs guide](https://inkcommons.github.io/inputs/#gestures) replays the same synthetic traces. Cross existing ink three times in a narrow zigzag without lifting, horizontally, vertically or diagonally. Wider scribbles need at least five passes. The pad removes whole strokes touched by the scratch. Undo restores them together. A scratch over empty space remains ink.

Draw a generous closed loop to select whole strokes. Double-tap inside the dashed frame for actions, tap the eraser to delete, or touch outside to release without adding ink. Undo immediately after circling recovers the loop as handwriting. In the demo you can also drag from inside the frame to move the selection. Capture, Evaluate and Adapt keep the original coordinates. These heuristics can mistake ordinary writing for commands. Disable either gesture if needed.

The demo has three independent spacing controls under **Gestures**, all off by default. **Make room** opens space with a caret (∧). **Close gap** brings strokes closer with a wide flat-topped bridge. **Add space** uses a downward stroke (↓). Leave it off to write absolute values and norms. The old **Spacing** preference carries over to the caret and bridge only. Playing an example leaves your settings unchanged.

Demo, Capture and Evaluate share **Undo stroke**, **Clear**, **Pen** and **Eraser**. Hold the eraser or use its arrow to choose **One gesture** or **Stay active**. The browser remembers that preference. Touching or sweeping over strokes removes them in full. One Undo (Ctrl+Z or Cmd+Z outside text fields) restores a complete erasure, including its original samples. The pad keeps up to 128 erasures in memory. Clear or a new sample resets that history. Clear also cancels a pending reading.

The demo provides a scrollable strip of up to 16 distinct suggestions, three display sizes and a formula rendering switch. Select a suggestion and use **Copy** to copy its text or LaTeX. The scored list and debug view remain separate. Auto can offer a stacked fraction with or without surrounding text in the strip. Its partition helper, `recognition/demo/mixed-reading.mjs`, matches [Inputs b154a4b](https://github.com/InkCommons/inputs/blob/b154a4b9ed03d87eadb82283c4818c92a2baccd7/prototype/mixed-reading.mjs). Evaluate keeps its original decoding budget and scoring. Capture records only the retained ink and provides no recognition hints.

Every pad (every **Read as** type of the demo, in normal and full screen, every Evaluate set, maths included, and the capture pages) adds one **Paper** control (« Papier ») between **Clear** and the size: **None**, **Baseline**, **Writing lines** (baseline and dashed x-height line), **Grid** and **Seyès**, with a **Margin** of 0 to 3 squares for Seyès (1 by default). `recognition/paper.js` draws every paper behind the pad with the InkCommons core paper renderer (`recognition/vendor/inkcommons-core-paper.js`, pinned to a core commit with its SHA-256) or its palette, in the light or dark theme. The size setting scales every paper: one lowercase height is one grid square and one main Seyès interline (8 mm on paper); it is hidden for **None**. A line of the paper runs along the baseline. How ink lines up with a paper is a property of the paper, as data (`ALIGNMENT` and `alignment()` in `recognition/paper.js`): its lowercase height and the lines a baseline sits on. On Seyès, the French convention, the baseline sits on a main (thick) line and lowercase letters fill one interline, a quarter of the main square; on writing lines and the baseline paper, on the line; on a grid, on a grid line, one square high; on no paper, nowhere in particular. A catalogue ruling brings its own convention in its data: its zones (baseline and lowercase height, repeating every period), else its cells or period. Generated ink follows it; the writer's own ink is never rescaled. The defaults are **Writing lines** for the text types and **Baseline** for **Formula**, and the paper and margin are remembered per **Read as** type in `localStorage` (`inkcommons-paper-<type>`), shared by the demo and Evaluate: Evaluate's sets use Formula (maths), Number (numbers), Alphanumeric (symbols), Text (letters, words, sentences) or Automatic (mixed). The capture pages (`?set=1/2/3` and the word lists) remember their own paper (`inkcommons-paper-capture`) and default to **Writing lines**, the same midline at 44 % and baseline at 70 % as the fixed guides of the earlier series, so a writer who changes nothing keeps the same conditions. The paper is never sent to the recogniser.

**Lowercase height** sets the x-height, the distance from the baseline to the dashed midline, from 16 to 96 CSS pixels in steps of 2, with − and +, a slider and the presets Small (32), Medium (56) and Large (80). **Default** keeps the responsive pad: x-height 26 % of `clamp(190px, 23vw, 350px)`, 49 to 91 px. The pad has one line, so there is no separate line height: the pad's height follows the x-height with fixed ratios (midline at 44 %, baseline at 70 %, so 1.69 x-heights of ascender room and 1.15 of descender room). The choice is kept in `localStorage` for every pad page. The guides redraw at once; ink already on the pad is never rescaled, only the guides move under it, and a short note says so.

Each exported sample records the guides it was written on, in the ink's coordinates: `"guides": { "xHeight", "lineHeight", "baselineY", "unit": "CSS px" }` in Capture (words and maths) and Evaluate ZIP manifests. Capture and Evaluate add the paper behind each sample's pad as optional keys, recorded per sample since the writer may change it mid-series: `paper` (`none`, `baseline`, `lines`, `grid` or `seyes`), `paperSize` (its spacing in the ink's CSS px, not for `none`) and `margin` (Seyès squares, 0 to 3), validated by `collection.mjs`, `recognition/capture/math-export.mjs` and the recognition intake (`inkinbox`, inkcorpus). The field is optional. Recognition normalises from the ink and does not use it.

The guides are in exactly the frame of the exported X and Y (`pad.js`, checked by `recognition/build/guides-frame.cjs`): `baselineY` is the first writing line's baseline, a line of the paper (main lines at `baselineY + k · paperSize`, a Seyès margin at `margin · paperSize` from the left), `lineHeight` one writing line of the pad, and `xHeight` the lowercase height the paper rules: `paperSize` for writing lines, grid and catalogue rulings, one interline (`paperSize / 4`) for Seyès. Exports made before this rule recorded `xHeight` as `lineHeight / 3.846` (the pad's height, wrong when the pad was taller than its writing line, as in full screen: up to 2.7 times the drawn ruling). For those, take the x-height from `paperSize` as above when it is present; `baselineY`, `paperSize`, `lineHeight` and the ink are right as recorded (the formula pad, whose baseline is at 62 %, recorded no guides before).

## Handwriting recognition demo

The [demo](http://127.0.0.1:8000/recognition/demo/) and [Evaluate recognition](http://127.0.0.1:8000/recognition/evaluate/), with its optional adaptation step, run recognition in browser workers. Both use the bundle directory in `recognition/demo/model.js`.

The demo uses the [M2.12 preview](https://huggingface.co/InkCommons/inkcommons-recognition-preview/tree/m2.12-preview) by default in Auto, Text and Number modes. It combines trajectory and image evidence locally in a worker. In Auto, two or more digits in the first pen proposal select the numeric reader for that line, allowing mixed content such as quantities with units. One ambiguous glyph keeps the prose model active. Explicit Text and Number selections take priority. It loads the image reader once on the first supported reading. Each line keeps the M2.11 pen reading if fusion is unavailable, requests review or has no candidate compatible with the selected character set. The demo indicates this fallback. The reported gains are from synthetic inputs. Isolated numbers still need checking.

Evaluate and its personal adapters keep the [M2.10 preview model with the M2.7g maths LM](https://huggingface.co/InkCommons/inkcommons-recognition-preview/tree/m2.10-preview) from the Hugging Face Hub, pinned to its commit in `recognition/demo/model.js`. For local development, download the same files into the ignored directory. Keep the weights and language models out of Git.

```sh
just fetch-model
```

`tools/fetch-model.sh` downloads the weights, alphabet and language models at the commit pinned in `recognition/demo/model.js` and checks the SHA-256 of each file. Files already present are only checked. Update its revision and hashes together with `model.js`.

For the **Formula (maths)** type, `just fetch-model` also downloads the M8.17b maths models into `recognition/demo/model/math/`: `pairs.safetensors`, `pairs.alphabet.txt`, `context.safetensors` and `context.alphabet.txt`, at the Hub commit and with the SHA-256 values pinned in `recognition/demo/model.js`.

Open [the local demo](http://127.0.0.1:8000/recognition/demo/?local) or [local Evaluate page](http://127.0.0.1:8000/recognition/evaluate/?local) with the server running. The `?local` flag uses the ignored directory. The demo starts in the interface language. Changing **Language** rereads the ink and remembers your choice for the tab session.

The demo loads each language model on first use. The adaptation step loads the run's language when you adapt. Each worker reuses the weights, alphabet and compiled WebAssembly across languages. Both workers explicitly set beam width 4, language model order 4, weight 0.35, word bonus 1.5 and character bonus 1.0. Scores are relative to the candidates returned by each reader. The demo's **Read as** menu sets the recogniser's `outputType`: Automatic (default), Text, Number, Alphanumeric or Inline maths. Number ignores the language model and uses the wrapper's defaults without it (beam 16). Alphanumeric and Inline maths use the maths language model `lm/math-5.lm` (2.8 MB) with the wrapper's defaults for it (beam 16, order 5, weight 0.35, character bonus 0.5). The demo downloads it the first time you pick one of them, and one reader serves both languages. If it cannot load, they read without a language model. Changing it rereads the ink.

### Formula (maths)

[Formula mode](https://inkcommons.github.io/recognition/demo/?type=formula) starts
with the classic reader, next to its 39-formula evaluation on real handwriting.
Use **Formula reader** to compare it with
[preview reader 279](https://inkcommons.github.io/recognition/demo/?type=formula&reader=279)
(**Preview (279)**, « Aperçu (279) ») without clearing the pad. Its notice says
it is experimental and not yet measured on real handwriting. The link keeps the
choice (`reader=279`), and a visit without it reads with the classic reader.
Each formula answer names the reader that produced it (**Read by the classic
reader.** or **Read by preview reader 279.**), and the demo's reading info
records it as `reader` in `decoding`.
Reader 279 handles more delayed strokes and can display two to six
well-spaced equations next to a left brace drawn in one stroke. Select a row on
the pad to work with it as a single formula. The rows remain separate.
This choice only affects the demo and its link. Evaluate, Auto and other
clients keep their usual settings.

The demo asks reader 279 for `recognize(strokes, { systems: true })`. Its
WebAssembly module groups the rows with the system reader of InkCommons
Recognition ([ADR 0052](https://github.com/InkCommons/inkcommons-recognition/blob/main/docs/adr/0052-math-systems.md),
[maths system result](https://github.com/InkCommons/inkcommons-recognition/blob/main/docs/spec/math-system.md)),
the one reference behaviour, which replaced `system-rows.mjs` (PR #168). A
system comes back as `kind: "math-system"`, with each row a maths result
whose stroke indices are local to the row, and the demo shows its rows.
Other ink comes back as an ordinary maths result. The brace can be drawn at
any point, first, between the rows or last: detection and grouping use its
shape and position only, and the rows may be written in any order, from the
bottom row up for example. A brace may have a sharp central cusp, with arms
that bow towards their stems, be slightly S-shaped, with one arm curling
past its shoulder, or be rounded with curled ends. Two rows use the page
reader. If the page splits a row,
at a wide operator for example, or puts the brace inside a row, and finds
no larger system, the rows are split at the empty band around the brace's
middle, which a lower descender can shift. For three to six rows the reader
looks for gaps between whole strokes and requires a complete equation on
each row. If neither path finds a system, it checks slopes from −0.16 to
+0.16 in steps of 0.04. Only when the viable projections agree on the
grouping does it read the most compact projection once, without changing
the pad. If that finds no system either, it looks for gaps between the
central halves of the strokes, so that a descender reaching into the next
row stays in its own row; a fraction's numerator and denominator join the
row of its bar, and a row with a fraction may be taller than the others
(InkCommons Recognition #424). Closely packed rows and strokes that cross
rows can still prevent detection. The classic reader does not read systems.

The preview reader's `math-279.wasm` reuses the same M8.17b assets and LaTeX prior.
The demo verifies its SHA-256 before use. See the [source and feature list](https://github.com/InkCommons/inkcommons-recognition/tree/d9357b079e7ddf50c7b50b389b3500acc9ce3275/crates/wasm)
and [licences](recognition/demo/notices.txt). The separate release build uses
Rust 1.98.1, LTO, stripped symbols, size optimization and remapped build paths:
the build command of the source's `crates/wasm/README.md` (Optional Formula
reader M8.279) in a `git archive` of that commit, with its crates vendored by
`cargo vendor --locked --versioned-dirs vendor` and
`--remap-path-prefix=<snapshot>=engine`, which reproduces the committed module
byte for byte. At 313,492 bytes compressed with gzip -9 (299,130 for the previous
snapshot) it exceeds the proposed 256 KiB budget.
The system checks use synthetic ink. Accuracy on other handwriting remains open.
The geometry and candidate checks are Rust tests in InkCommons Recognition
(`crates/recognizer/src/page/system`). Run `just fetch-model` and
`just test recognition/build/formula.cjs` for a browser test with the pinned
reader. After `just fetch-model`, `node recognition/build/system-braces.cjs`
reads two- and three-row systems written by the Cursive formula layout in
every hand, with an S-shaped and a plain brace drawn first, between the rows
and last, and checks that a parenthesis or an angle bracket gives no system;
it also reads three-row parametric systems stacked as a writer does, with a
descender reaching into the next row and a taller row with a fraction, rows
written top-down and bottom-up and an S-shaped, plain or curled brace drawn
first or last (360 systems). CI runs it in the model-checks job.

**Formula (maths)** (« Formule (maths) ») reads a two-dimensional formula, with exponents, indices, fractions and roots, using the separate [maths module](https://github.com/InkCommons/inkcommons-recognition/blob/main/crates/wasm/README.md#maths) of InkCommons Recognition (M8.10, [ADR 0033](https://github.com/InkCommons/inkcommons-recognition/blob/main/docs/adr/0033-wasm-math-module.md)) and the M8.17b stroke model. **Inline maths** stays for maths written on a text line, read by the line model. The demo shows the best reading as native MathML with its LaTeX, then up to sixteen candidates with their scores. When the reader detects a system, it shows each equation separately. There is no model gesture for formulas.

The Formula pad (`recognition/formula-pad.js`, shared with the Math formulas set of Evaluate recognition, styles in `recognition/pad.css`) is 1.5 times taller than the text pad, for fractions, with its baseline at 62 %. Its paper comes from the shared **Paper** control, **Baseline** by default (see [Pad toolbar and guide size](#pad-toolbar-and-guide-size)); the size setting scales it and sets the pad's height, times 1.5. The maths recogniser reads the strokes alone, translated and scaled by their median stroke size: the guides are never sent to it and only shape how the formula is written. The maths capture page keeps the text pad, with writing lines by default, so the dev and test sets keep their writing conditions. A formula handed over from the Formulas page (`?latex=`, with its `hand`, `seed`, `variants` and `paper`) or rewritten in place of the ink is generated ink, so it is ruled to the pad's paper (`alignment()` in `recognition/paper.js`): the paper's lowercase height, and the main row's baseline on the line nearest the pad's baseline that leaves room for scripts and fraction parts above and limits below (on Seyès, a main line). A formula too wide or too tall for the pad is written smaller, still on a line. With no paper it is fitted to the pad as before. Ink written by hand, and ink rewritten beside it, keep their size.

The demo downloads the selected reader (`math-279.wasm` or `math.wasm`), the two models (about 850 kB) and the M8.11c LaTeX prior `latex-prior.tsv` (88 kB) the first time a formula is read, and checks the SHA-256 of each model and of the prior against `recognition/demo/model.js` before use. The published page loads the models and prior from `math/` in the Hub repository at the commit of tag `m8.17b-math-preview`: fine-tuned on synthetic formulas of the current engine, including the open-hook z and the crossed x, with 5 % features from the real ink of one consenting writer ([model card](https://github.com/InkCommons/inkcommons-recognition/blob/main/docs/models/m8.17b-math-preview.md)), next to the unchanged M8.11c prior. The prior is a trigram over LaTeX tokens built from synthetic formulas only; it rescores the candidates at weight 0.25, the weight M8.11c chose on the real dev set ([report](https://github.com/InkCommons/inkcommons-recognition/blob/main/eval/reports/m8.11c-rescoring.md)). The debug view shows it as **LaTeX prior: on (weight 0.25)** (« A priori LaTeX : activé (poids 0,25) »). The Evaluate page's Math formulas set reads with the same worker, so with the prior too. The classic reader’s notice reports the M8.17b test on 40 handwritten formulas from the same writer who contributed the training handwriting. Both readers link to the [recognition methods](methods/#recognition) and [maths capture mode](recognition/capture/?list=math).

**Edit mode** (« Mode édition »), a toggle above the pad, next to **Try an example**, for the Formula type, turns strokes into editing gestures ([ADR 0036](https://github.com/InkCommons/inkcommons-recognition/blob/main/docs/adr/0036-formula-editing-gestures.md) of InkCommons Recognition). Outside it, strokes go to the pad as before. In it, a scratch-out deletes symbols of the best reading: a stroke that reverses at least 3 times along the longer side of its box, counting only runs longer than 0.15 h, with a path at least 2.5 times that side, where h is the median ink height of the reading's symbols (40 CSS px without a reading). It deletes every symbol whose ink box its own box covers by at least 50 %, or whose ink it crosses at least twice, and it is never ink. A scratch-out over no symbol, or written before the reading of the ink under it arrives, deletes nothing and is dropped. A caret or a vertical bar opens an insertion point. A caret has one sharp turn: its apex, above both ends, turns by more than 100°, and its two arms are longer than 0.25 h and straight (chord over path above 0.9). A bar is straight (chord over path above 0.9), within 20° of vertical and taller than 0.6 h. Either must fall in a gap: its x (the apex, or the middle of the bar) lies between the right edge of a symbol and the left edge of the next in reading order, or before or after every symbol. Otherwise it is ink, or replaces the symbol under it (below), and before the reading of the ink arrives it opens nothing and is dropped. A red marker shows where the next ink goes, across the band of the two symbols beside the gap (their height, plus 0.25 h above and below). The strokes written next go in: every symbol to the right whose box's middle lies in the band, with the scripts and limits that hang from it, moves right by the width of the new ink from the point to its right edge, so the new symbols never overlap it. A stroke shared with a symbol that stays is cut. A caret or a bar written over the two symbols beside the gap, or between them, is ink there (a 1, for instance). The insertion ends with the toggle, Esc, another gesture (which then does what it does) or after the pen stays up for 1.5 s; the status then says how many strokes went in. Writing over a symbol replaces it: any other stroke, or a caret or a bar in no gap, whose box overlaps a symbol's ink box by at least 60 % of the smaller box removes that symbol's ink and stays in its place. Of several such symbols, it replaces the one it overlaps most, then the one nearest its own size (the x under a radical, not the radical). The strokes that follow within 1.5 s with the pen up, over the box of the symbol and the strokes written over it so far, join it, a caret or a bar too (the | of a +). A scratch-out never joins it, and a pause of 1.5 s, the toggle, Esc or a stroke elsewhere ends it. A stroke begun less than 1.5 s after the ink of the symbol under it ended continues that symbol and is ink (the second stroke of an x just written). Before the reading of the ink arrives, a stroke over a symbol is ink. An open insertion takes every stroke that is not a gesture, also one over a symbol. Any other stroke is ink: while the mode is on, the pad's own gestures (scratch out, circle to select, spacing) are suspended, and they come back as set in **Gestures** when it is off. The gestures resolve against `symbols[].ink` of the reading on screen (maths result v1), without a new model call. Each deletion, each insertion with all its strokes and the ink it moved, and each replacement with all its strokes is one Undo step (Ctrl+Z or Cmd+Z, or Undo stroke), and Redo applies it again. An Undo during an insertion or a replacement ends it. The ink is read again, and from the first edit until the mode is turned off the MathField follows the best reading, without taking the focus. The thresholds are constants in `EDIT_GESTURES` in `recognition/demo/formula-gestures.mjs`.

In debug mode, a formula shows a box and its label for each symbol of the best reading, with arrows for superscript, subscript, above, below and inside, and a dotted line between symbols on the same baseline. Below the pad, the panel lists the relations, the score and alternatives of each symbol, unassigned strokes, the model and the reading time.

**Debug mode**, off by default and remembered on this device, asks the recogniser for its [debug output](https://github.com/InkCommons/inkcommons-recognition/blob/main/docs/adr/0029-recognition-debug-output.md) and shows how the best reading was built. Coloured boxes over the pad frame the ink of each letter. A dashed outline and an arrow show an accent, dot or bar written late and read with another letter. Below the pad, the normalised ink shows baseline, x-height and slant lines, labelled as display estimates the model does not use. A strip shows one column per network frame, with the probability of the most likely character and of blank; pointing at a frame or using its slider highlights its ink. A table breaks each candidate's score into optical and language terms, followed by the model, decoder settings and time per stage. Turning the mode on does not change readings or scores.

### Multi-line ink and Open InkML

The demo reads ink written on several lines. Its text types (every type but **Formula**) first split the ink into text lines with `recognizeMultiline` from InkCommons Recognition (M5.2b, `lines::segment_lines`: projection along the page slope, a baseline track per line, accents and dots written late joined to the line under them), then read each line with the same settings. With one line the reading is the same as before. With several, the results show the text with its line breaks, then the candidates of each line under **Line 1**, **Line 2** and so on (« Ligne 1 »). The model gesture is for one word, so it is off for several lines. In debug mode, the pad shows a numbered dashed box per line, with a line along its slope, and the panel lists each line's strokes, slope and best reading. The worker does this only when asked (`multiline: true`), so the Evaluate prompts read as before.

**Copy InkML** (« Copier l’InkML ») copies the entire demo pad as text, using the same export as **Save my ink**. Use **Paste InkML** to reopen the strokes. If clipboard access is blocked, copy the selected XML manually. Both export buttons require a time and pressure value for every point. Recognition can still be pending or unsuccessful.

**Open InkML** (« Ouvrir un InkML »), in the demo's pad toolbar and in the Evaluate page's **Read a saved InkML file** panel, opens an `.inkml` file from the device. `recognition/inkml-open.js` reads it in the browser with `File.text()` and `DOMParser`; nothing is uploaded. It reads the site's own exports (**Save my ink**, capture ZIP members) and generic InkML: X and Y, with optional T and F, in the order of the first `traceFormat` (X Y without one), traces in document order including those in trace groups. It refuses, with a message and without touching the pad, files over 5 MB, 2,000 strokes or 200,000 points, a DOCTYPE, invalid XML, no X or Y channel, no trace, and encodings other than plain values (no `'` or `"` differences). The ink is moved next to the origin and fitted to the pad. The ink's own `truth` annotation shows as **Expected text (annotated)** (« Texte attendu (annoté) »), and each reading is scored against it: character edit distance and CER, with line breaks and runs of spaces counted as one space. A file without times replays at a uniform speed, the ink's diagonal in 1.2 s. The demo's **Save my ink** needs T and F, so it is off for files without them.

**Browse multiple files in the demo.** Drop several files on the pad or select them together with **Open InkML**. The gallery shows every valid drawing immediately and flags unreadable files individually. The first valid drawing opens in full. Select a thumbnail or use Previous, Next or the left and right arrow keys on a thumbnail. Replay is available on demand. Only the active drawing goes to the local reader. A formula can switch readers temporarily. Selecting another thumbnail loads its original strokes and replaces pad edits. Closing the gallery leaves the displayed ink on the pad.

The gallery accepts InkML content, including files with an `.xml` or `.kml` suffix. Geographic KML is unsupported. In addition to the per-file limits, one batch can contain up to 100 files, 32 MiB and 400,000 points. An oversized batch leaves the previous selection in place. The gallery stays in memory for this page only.

A single file replays at once under the pad, with the same controls as the private inbox replay: **▶ Replay** or **⏸ Pause**, **⟲ Restart**, **Speed** 0.5×, 1×, 2× or 4×, and pauses between strokes in **real time** or **compressed** (at most 700 ms), remembered on this device. Space plays or pauses outside fields and buttons. With reduced motion (`prefers-reduced-motion: reduce`), the pad shows the final ink and Replay is off. Clear drops the file, its expected text and the replay bar.

`recognition/build/inkml-open.cjs` (a model check) opens `recognition/build/fixtures/multiline.inkml`, three lines of original French words written by the Cursive engine with late accents and dots at a slight slant (page 3000 of the multi-line generator in InkCommons Recognition, CC0 1.0), in English and French: replay, pause, Space, speed, three lines read with three debug boxes, the expected text and its score, malformed, oversized and encoded files refused, generic InkML without times, reduced motion, and the Evaluate panel.

### Adapt to my handwriting

Adapt is a step of [Evaluate recognition](#evaluate-recognition), described there. The former page `/recognition/adapt/` redirects to `/recognition/evaluate/?adapt=1`, keeping `?local` and `?lang`, so old links still work.

The following Playwright checks use synthetic ink and require the local bundle. `just check-model` fetches the model, with the maths models for `formula.cjs`, and runs all of them. CI runs the same recipe in its `model-checks` job, with the model cached per Hub revision and its hashes checked on every run. They exercise download failure and retry, offline recognition, digits in Number mode, the maths language model in Inline maths, formulas in the Formula type, the debug panel, multi-line ink and Open InkML, page analysis and editing with the shipped recogniser (`recognition/build/page-api.cjs`), and the adaptation step with the real model: rebuild with a held-out split, readings before and after, the contribution ZIP, the .icwa download, saving, loading and reset.

```sh
node recognition/build/check.cjs http://127.0.0.1:8000/
node recognition/build/digits.cjs http://127.0.0.1:8000/
node recognition/build/maths.cjs http://127.0.0.1:8000/
node recognition/build/formula.cjs http://127.0.0.1:8000/
node recognition/build/inkml-open.cjs http://127.0.0.1:8000/
DEBUG_SHOTS=/tmp/debug-shots node recognition/build/debug.cjs http://127.0.0.1:8000/
node recognition/build/adapt.cjs http://127.0.0.1:8000/
```

### Model gesture

[The model gesture](http://127.0.0.1:8000/recognition/school/) replays a word in a school hand with stroke numbers, start dots and direction arrows. The demo shows the same player for a confirmed reading. **Gesture settings** (« Réglages du geste »), closed by default, set the writing hand, when to add the i and j dots, t bars and accents (right after the letter, at the next pen lift or after the word), the t bar direction, the hand position and the paper rotation. Hand position and paper rotation only turn the schematic pen drawn at the tip.

Unset fields follow the selected hand's recommendations. École and Écriture A and B add every mark after the word, as Éduscol 2020 and 2025 recommend. The historical and other hands add them at the next pen lift. Both hands cross the t from left to right, because Éduscol 2025 describes the same gesture for right- and left-handers. Right to left stays an explicit choice. The comparison with your gesture accepts either direction unless you chose one. Changing the hand applies its recommendations and keeps the writing hand, hand position and paper. **Restore the recommendations** also keeps the writing hand. The sources are in `docs/research/gesture-settings-defaults.md` in [InkCommons Recognition](https://github.com/InkCommons/inkcommons-recognition). The browser remembers the hand, speed and settings.

The page also accepts a link with the word and settings, for example [`?text=petit&hand=ecole&handedness=left&crossbar=rtl`](http://127.0.0.1:8000/recognition/school/?text=petit&hand=ecole&handedness=left&crossbar=rtl). A link overrides the remembered settings and the hand's defaults. It is saved on the device only after you change something. Each change updates the address so you can copy it. Keys are lowercase and values follow the replay settings in `docs/spec/school-replay.md`. Unknown keys and invalid values are ignored.

| Key | Values |
| --- | --- |
| `text` | URL-encoded text, at most 128 characters |
| `hand` | `ecole`, `eduscol-2013-a`, `eduscol-2013-b`, `traditionnelle`, `anglaise-1900`, `connected`, `everyday`, `anglaise`, `ronde`, `manuscript` |
| `handedness` | `right`, `left` |
| `dots`, `tbars`, `accents` | `letter`, `lift`, `word` |
| `crossbar` | `auto`, `ltr`, `rtl` |
| `position` | `below`, `beside`, `above` |
| `paper` | Clockwise degrees from −90 to 90, positive to the right |
| `speed` | `0.25`, `0.5`, `1`, `2` |

`recognition/build/formula-ui.cjs` checks the Formula option, its deep link, notice, pad guides and capture link without a model, and runs in CI. `recognition/build/formula-edit-mode.cjs` checks Edit mode in English and French with a stand-in reader and synthetic ink: the toggle, scratch-out deletion as one Undo step, the new reading and the MathField, and the scratch-outs that are dropped or kept as ink. `recognition/build/formula-edit-insert.cjs` checks insertion the same way: carets and bars that open an insertion point with its marker, the ink that moves over, the bar that is ink inside an insertion, the ends of an insertion (pause, Esc, toggle, another gesture, Undo), one Undo step, the new reading and the MathField. `recognition/build/formula-edit-replace.cjs` checks writing over a symbol the same way: the replaced symbol, the strokes that join it, a bar among them, the ends of a replacement (pause, Esc, a scratch-out, Undo), one Undo step, a bar in no gap, an insertion that keeps the symbol, the second stroke of a new symbol that stays ink, the new reading and the MathField. `recognition/build/formula-gestures.test.cjs` checks the thresholds and the order of the gestures in Node. All four run in CI. `recognition/build/school.cjs` checks the replay module in Node. `recognition/build/gesture-settings.cjs` checks the panel, links and storage in a browser without a model. Both run in CI.

### Rebuild recognition

The recogniser `recognition/demo/recognizer.wasm` is one module for line reading, test-time augmentation (TTA) and page analysis and editing (ADR 0050 of InkCommons Recognition), 806,525 bytes (349,652 with gzip -9), with its wrapper `recognizer.mjs`. `recognition/build/rebuild-recognizer.sh` builds both from the commit it pins with the engine's own `scripts/build-wasm.sh`: Rust 1.98.1 (`RUSTUP_TOOLCHAIN`), the `wasm` Cargo profile and the pinned Binaryen 133 `wasm-opt`, whose archive the engine checks by SHA-256 and caches in `~/.cache/inkcommons`. Two runs give the same bytes. `recognition/demo/model.js` checks the module's SHA-256 before use and fetches it under a query made from that hash, so a cached older module is never checked against the new pin. The demo never turns TTA on by itself: **Augmented final reading (3 variants)** offers it on the demo page only, as ADR 0053 recommends; Evaluate never uses it.

`recognition/build/rebuild.sh` reproduces the other modules from an earlier commit with Rust 1.98.1: the school player `recognition/school/school-replay.wasm` and `school-replay.mjs`, the classic maths module `recognition/demo/math.wasm`, `persistence.mjs`, the engine's `LICENSE` and `recognition/text-prompts.js`. Review `recognition/demo/notices.txt` when dependencies or model licences change.

`recognition/build/ownership.txt` names the owner of every file the site serves from InkCommons Recognition code. A file is **built** by one of the two scripts from the revision it pins, and is never edited by hand. A file is copied **by hand** from a recorded revision: `math.mjs` (f95f00a, with the systems option of the Formula preview) and `math-279.wasm` (d9357b0). Or it is the **site's** own: `collection.mjs`, the shared capture ZIP reader and writer, which the site has extended past the engine's copy. Both scripts refuse, before building, to write a file the list does not give them, and `--dry-run` prints what they would write without an engine checkout. `recognition/build/ownership.cjs` runs in CI: it checks both dry runs against the list, that every listed file is in git, that `notices.txt` gives each hand revision, and that a script refuses a site-owned target. To hand a file over to a script, or back, change its line in the list first.

```sh
rustup target add --toolchain 1.98.1 wasm32-unknown-unknown
ENGINE_DIR=/absolute/path/to/inkcommons-recognition sh recognition/build/rebuild-recognizer.sh
ENGINE_DIR=/absolute/path/to/inkcommons-recognition sh recognition/build/rebuild.sh
sh recognition/build/rebuild.sh --dry-run   # list the files it writes
```

## Evaluate recognition

Open [Evaluate recognition](http://127.0.0.1:8000/recognition/evaluate/), choose a language, a category, **Mixed** or **Math formulas**, and a run size: 10 prompts by default, 20 or 40. Answer **How are you writing?** once, then start. The page draws the prompts at random, with no repeat, from the text prompt pools (see below). **Mixed** takes every category in turn. The page loads the demo's own worker (`recognition/demo/worker.js`), so it reads with the current demo model and decoding, and each prompt with its own reading type: **Text**, **Number**, **Alphanumeric** or **Inline maths**. **Read and continue** reads the ink and records the best candidate. **Skip** leaves a prompt out of the score and the export, and **Redo the previous prompt** writes the last one again. **Stop and see results** scores what is written so far.

Results show the number of prompts read exactly, after Unicode NFC normalisation and with case and accents, and the character error rate: total edit distance over total prompt length. A line below gives the score per category, for example “letters 3/3 · symbols 1/2”. The table lists each prompt with its category next to its reading and marks those that differ. The run's seed and a link to write the same prompts again follow. The score is called low below either bar in `recognition/evaluate/score.mjs`: fewer than 70% exact, that is 7 in 10, or a character error rate above 10%. Ten prompts is a small sample, so the page says the score is rough, depends on the device and the day, and does not grade the handwriting.

**Adapt to my handwriting** is an optional step after the score. It replaces the former Adapt page and opens with `?adapt=1`. It needs at least four written prompts. A quarter of them, rounded up, are held out by a seeded draw. The rest rebuild a private writer head (ADR 0018), the output layer of the model, with the worker `recognition/evaluate/adapt-worker.js`: `rebuildAdapter` with one epoch, seed 1729 and learning rate 0.003 (ADR 0019). The rebuild refuses two prompts with the same ink shape, whatever their position and size, and the page says so. Every prompt is then read again with that adapter, with the same reading type and decoding as the base reading. The page shows the split, the score before and after on the held-out prompts (the measure) and on the training prompts (for information only), a verdict, and a table of each prompt with both readings and its split.

**Personal adapter** is a collapsed section inside the step. **Download my personal adapter (.icwa)** saves the adapter file; the page says it is personal and not contribution data, since it holds no ink and no text. **Save in this browser** and **Load the saved adapter** use IndexedDB, with one previous copy and the same profile as the former page, so adapters saved there still load. **Import an .icwa file** loads a file. A loaded or imported adapter was not trained on this run, so every prompt is held out. Adapters made for another base model (for example an M2.9 adapter after the switch to M2.10), saved or imported, are refused with an explanation, and the writer can adapt again from scratch. **Reset to the base model** clears the adapter and the readings after adaptation. **Delete my saved adapters and kept examples** removes every saved adapter and the examples that the former page could keep (`inkcommons-examples`).

**Contribute these samples** opens when the score is low and stays folded otherwise. **Export InkML** writes a ZIP with `writeCaptureZip` from `recognition/demo/collection.mjs`, the Capture page's writer, with the same **Credit and uses** block from `recognition/consent.js` and the device category derived from the input method. The list is the run's language. Ticking **Use for evaluation** also requires the **CC BY 4.0** box, the licence that allows commercial use, and the manifest records it as on the Capture page. The page uploads nothing: with a use and the licence ticked, it offers to send the ZIP by e-mail, as on the Capture page. The input method is asked once, at setup; the block only repeats it, for example “Written with: graphics tablet without a screen · Change”. **Change** opens the same control there; there is no second question.

The ZIP keeps, for each written prompt, what the model read (`reading`: the text, its edit distance to the prompt as `errors`, `cer`, the model's Hub repository and commit, the output type and the decoding settings, sent by the demo worker), and a `run` summary in the manifest: ISO time, set, count, skipped prompts, exact count, character error rate, threshold, the low flag and `categories`, the count, exact count and character error rate per category. It also records the draw (see below). After the adapt step, each prompt also has `adaptedReading`: the same fields for the adapted reading, plus `adapter`, the SHA-256 of the .icwa, and `split`, `train` or `heldout`. The .icwa itself is never in the ZIP. These fields are optional in the format (InkCommons Recognition, M1.5 protocol).

Ink and readings stay in the tab and nothing is stored until a download.

**Full screen** (« Plein écran »), in the pad toolbar for every set, uses the demo's component (`recognition/demo/fullscreen.js`: the Fullscreen API, or a fixed layout where it is missing or refused; Esc or the button leaves). The rendered prompt sits on top with a compact “3 / 40”, the pad fills the space, the toolbar keeps Undo, Clear, the guide and paper controls, Skip and Read and continue, and **Your run** sits beside the pad in landscape and under it in portrait. **Hide your run** folds it away. Leaving keeps the run and the ink in progress; full screen can be entered again at any point, and Ctrl+Z still undoes. Finishing the run leaves full screen for the results.

On **Math formulas** and writing path steps 5–7, the prompt offers **Show LaTeX code** and, when supported, **Show handwritten version**. Both start folded for each formula. Capture and Evaluate use the same local formula engine. The export records whether the writer opened the handwritten example in `model_shown`, including for runs kept in My session. The example uses only the prompt. Test readings remain hidden until the step ends.

**Math formulas** (`set=maths`, or `set=math`) draws from its own pool, `recognition/evaluate/math-eval-prompts.js`: 40 short school and college formulas (equations and inequalities, fractions, powers and indices, roots, sums, integrals, limits, functions, Greek letters, physics). It is generated from `data/prompts/math-eval-v1.toml` in InkCommons/inkcommons-recognition (prompts CC0 1.0, generator MIT, as the file's header says), the list `inkcommons-math-eval-prompts` version 1, with ids `e01` to `e40`, and shares no formula with the maths capture lists `math-v1`, `math-v2` and `math-v3`. Regenerate it from a recognition checkout with `cargo run -p inkcommons-eval -- math-prompts data/prompts/math-eval-v1.toml <site>/recognition/evaluate/math-eval-prompts.js`. Each prompt shows as MathML, is written on the demo's formula pad (taller, with the shared **Paper** control; see the demo above) and is read with the demo's **Formula** type, that is the M8.11 maths preview model (`m8.11-math-preview`). The worker loads one model per session: the maths module for this set, the line model for the others (`reader` in its first message), so neither downloads for nothing. The table renders the best reading with the demo's MathML preview, its LaTeX, and the top five candidates in a fold. **Your run** shows the last prompt and its reading the same way, inline: “<prompt> was read as <reading>”, both rendered as MathML, with the LaTeX on hover. A reading that cannot be rendered, because its groups `{ }` are unbalanced or a parenthesis or bracket closes across a group (as in `\sqrt { x ) = 0 }`), or because it has no MathML, shows its tokens in monospace with an **unreadable** note (« illisible »), in Your run and in the table; it never throws. The rendered prompt has room above it for superscripts, fractions, roots and sums, so it never touches “Prompt 3 of 40 · Write”. Scoring compares canonical LaTeX tokens: a prompt counts as exact when its token sequence matches, and the **token error rate** (total token edit distance over total prompt tokens) plays the part of the character error rate. A note says the model is a preview that reads about one formula in ten exactly. The adapt step does not apply to formulas: with `?adapt=1` the page shows a short explanation instead. **Export InkML** writes a maths capture ZIP with `writeMathZip` from `recognition/capture/math-export.mjs` (`inkcommons-evaluate-maths.zip`, licence, uses and input method as for words). Each sample keeps what the model read as an optional `reading`, the maths analogue of the word `reading`: `latex` (canonical tokens), `errors` (token edit distance), `ter`, `exact`, `model` (Hub repository and commit, or `local`), `outputType: "formula"` and `decoding` (`maxCandidates`, `latexPrior`, whether the M8.11c LaTeX prior was on, and `priorWeight`, now `true` and 0.25 as the demo reads). `mathReadingFor` in `recognition/demo/collection.mjs` recomputes the counts from the tokens, as the recognition intake and loader do. Samples have no `guides`: the formula pad has no text guides to record. Older maths ZIPs without `reading` stay valid. Its list is `inkcommons-math-eval-prompts`, which the recognition intake files in its own split, `eval-extra`, never in test or valid.

**Several lines** (`set=multiline`, « Plusieurs lignes ») shows the 8 `dev` texts of the multi-line capture list (`recognition/capture/multiline-prompts.js`, multiline-v1) in the chosen language, in list order; its `test` texts are never shown on this page, as they are read once on the maintainer's signal. The size choice does not apply and is disabled, which the preview says. Each text shows with its line breaks (indented rows indented, the free text as one paragraph), and the pad grows to one writing line per text line plus a spare one, five for the free text, as on the capture page. Each sample is read with `multiline: true`: the worker finds the lines and reads each one, and **Your run** shows the reading line by line. The report gives the numbers of `inkrec score-lines` in InkCommons Recognition (`docs/data/multiline-capture.md`, "Scoring"), computed by `recognition/evaluate/lines-score.mjs`, a port of `inkcommons_eval::multiline_score`: lines found against lines expected, texts with the exact line count, the per-line CER (read lines aligned in order to expected lines), and the CER of the full text with and without line breaks; the free text counts only in the last two. A table gives each text with its lines expected, lines found, the reading with its breaks and its errors with breaks. There is no adapt step. **Export InkML** writes `inkcommons-multiline-capture.zip` with `writeMultilineZip`, each sample with an optional `reading`: `text` (the lines read, joined by `\n`), `model` and `decoding`, checked by `multilineReadingFor` in `recognition/demo/collection.mjs`. Intake recomputes the scores, so none is written.

**Chain another set**, on the results, keeps the finished run in **My session** (« Ma session ») and goes back to the setup to write another set, of any kind, size or language. At the end of a run the panel opens its **Current run** tab immediately. This temporary preview stays out of the stored totals, session export and path progress until the writer chooses to keep it. Switch between tabs by clicking or using Left, Right, Home and End. The panel, under the results and the setup, has one tab for each kept run (set, language, its score line as the results word it, samples, when it finished) and each sample (a small drawing of the ink, the prompt, the reading with its check or cross, and when it was written), and a session total. A sample or a whole run can be removed after a confirmation dialog (Cancel first, Escape cancels), and the last removal undone until the next change. The session lives in IndexedDB (`inkcommons-evaluate-session`, `recognition/evaluate/session.js`), so a reload brings it back; the database is only created when a first run is chained, and **Clear session** deletes it. A removed sample or run is dropped from the database at once and kept only in the tab's memory for Undo; the session keeps only how many runs and samples were removed, as ADR 0038 in InkCommons Recognition counts them: `removed: { runs, samples }`, where `samples` counts every deleted sample, those of a deleted run included, and `removed` per kept run, the samples deleted from it. A run whose last sample is removed is removed with it, as a deleted run, so a kept run always has a sample; Undo brings both back. Each run keeps what its own export needs: `kind`, `set`, `lang`, page language `page`, `size`, `seed`, `list`, `draw`, `finishedAt`, the number skipped, and each written sample with its strokes, guides, times, reading (candidates or lines), model, decoding and reading after adaptation. The session has a random 16-hex-digit `session` id. Nothing is sent, and the single-run export is unchanged.

**Export my session** (« Exporter ma session »), in the panel at setup, writes every kept run in one ZIP, `inkcommons-evaluate-session.zip`, in the session capture format of ADR 0038 in InkCommons Recognition (`docs/data/session-capture.md` there). The consent, licence and e-mail blocks of the results move into the panel at setup and back when a run starts, so the writer answers credit, uses and licence once for the whole session; the current answer to **How are you writing?** and the writer profile apply to every run (the profile, when present, is stated once in the session manifest as an optional shared key). `recognition/evaluate/session-export.mjs` has each run written by its own single-run export (`writeCaptureZip`, `writeMathZip` or `writeMultilineZip`, with the same checks), then moves its files to `run-01/`, `run-02/`, … and leaves the six shared keys (`device`, `input`, `units`, `contributor`, `licence`, `publishable`) out of each run manifest. The session manifest states them once, with `kind: "session"`, the `session` id, `removed: { runs, samples }` and `runs: [{ dir, kind, removed? }]` (kinds `words`, `math`, `multiline`). A words run's summary is recomputed on its kept samples. Removed samples and runs are not in the ZIP: no ink, prompt or reading, only the counts. The recognition intake (`inkinbox`) files each run as its own capture, linked by the session id.

The checks replace the demo and adaptation workers with stand-ins, so they run offline and in CI. `evaluate.cjs` covers seeded draws (the same seed gives the same prompts), a mixed good run with its per-category breakdown, a bad run with wrong ink, the threshold message in both languages, the input method summary and the pen-as-mouse hint, deep links, and ZIPs whose manifest has the same structure as a Capture export. `evaluate-adapt.cjs` covers the adapt step in English and French: the redirect from `/recognition/adapt/`, contributing without adapting and after adapting, the split, the readings before and after, the adapted readings in the ZIP and no adapter in it, and the personal adapter section. `evaluate-maths.cjs` covers the maths set in English and French: the option, the draw, MathML prompts, the formula pad and its kept guide choice, that only the maths model loads, formula readings and candidates, token scores, the adapt step left out, and the maths capture ZIP with each reading (and refused readings whose counts do not match). `evaluate-multiline.cjs` covers the Several lines set in English and French with a fixed stand-in reading: the dev texts only, the prompt with its breaks, the taller pad and its paper, multi-line requests, the reading line by line, the report numbers, no adapt step, and the multi-line capture ZIP with each reading (and refused readings). `lines-score.cjs` (node only) checks the scoring module against the cases of the Rust tests. `evaluate-session.cjs` covers My session in English and French: three chained runs (numbers, maths, several lines), the panel, removing a sample and a run with the keyboard-usable confirmation, Undo, the restore after a reload without the removed items, Export my session (the files of each run, the session manifest with its counts, the shared keys stated once and the removed ink absent; `SESSION_ZIP=<prefix>` keeps the ZIPs to check with the recognition intake), Clear session, and no horizontal scroll at 360 px. `evaluate-maths-view.cjs` covers, in English and French and in light and dark themes, the rendered feedback, the unreadable fallback, the gap between the header and tall prompts (bounding boxes, at least 6 px, the formula on one line) and full screen. `evaluate-maths-model.cjs` (a model check, after `just fetch-model`) writes the demo's formula example, reads it with the real maths model without loading the line model, and checks the reading in the ZIP.

```sh
node recognition/build/evaluate.cjs http://127.0.0.1:8000/
node recognition/build/evaluate-adapt.cjs http://127.0.0.1:8000/
node recognition/build/evaluate-maths.cjs http://127.0.0.1:8000/
```

## Offline handwriting capture

**About your handwriting (optional)** sits under **How are you writing?** on the Capture and Evaluate pages (`recognition/writer-profile.js`, ADR 0042 in InkCommons Recognition, `docs/data/writer-profile.md` there). It asks three independent questions with fixed choices, each starting at **I prefer not to say**: the language in which the writer learned to write (62 languages named by the browser, or **Another language**), the country where they learned to write, at primary school (the 249 ISO 3166-1 codes, names from `Intl.DisplayNames`, nothing downloaded), and the hand they write with (left, right, both). It never asks nationality, native language, origin or residence. The answers stay in this browser (`localStorage`) for the next visit, **Clear my answers** removes them, and they leave the device only in the downloaded ZIP: every export writes `"writer": { "version": 1, … }` with the answered members only (`{ "version": 1 }` when all are skipped). A summary line, **Your handwriting: … · Change**, sits before the exports. The answers serve only to check that tests cover varied handwriting and to report errors per group of at least 5 writers.

Open [Capture handwriting](http://127.0.0.1:8000/recognition/capture/), choose prompts drawn at random (a category or **Mixed**, a language and 10, 20 or 40 prompts), a fixed French or English list, a custom list or maths formulas, answer **How are you writing?** and agree to local recording. The page needs no model or network after loading. Edit **Reference** to match what you wrote before choosing **Confirm**. You can export partway through a list. Reloading or closing the tab clears the session. **Delete everything on this device** clears the current session, custom prompts and export choices. Downloads remain under your control.

Before export, **Credit and uses** asks how to credit you and which uses you allow. **Anonymous** is preselected and stores no name. **With a name or pseudonym** shows a field for a name of your choice, never checked as a real name. **Use for evaluation** and **Also allow training models** are optional and unticked, and export never requires either. The evaluation box carries the consent sentence of the participant notice 1.3 (“I have read this notice and freely consent to the evaluation described using my samples. Required to contribute.”), which a contribution needs. With neither ticked the ZIP is a personal export and the page says it is not a contribution. Training can only be ticked together with evaluation. An unticked **CC BY 4.0** box follows: the licence that allows any use, including commercial. Ticking a use requires it, so every contribution carries the licence. Only a ZIP with evaluation and the licence ticked counts as a contribution. The block explains that handwriting can identify you even without a name, and how to contribute. The choices follow the volunteer protocol (M1.5) and ADR 0025 in InkCommons Recognition.

Collection is open by e-mail: the site has no server and uploads nothing. After an export with a use and the licence ticked, **Send your contribution** offers **Send by e-mail**, a `mailto:` link to `s.celles+inkcommons@gmail.com`, the address the maintainer chose to publish. The address also appears as text. The subject is `[InkCommons] Contribution – <kind> – <date>` in every language, where the kind is `words`, `maths`, `evaluate words`, `evaluate numbers` or `evaluate maths` and the date is local, `YYYY-MM-DD`. The body, in the interface language, reminds the writer to attach the downloaded ZIP, because a mailto link can't attach files, and repeats the file name, sample count, licence, uses and credit, then the notice version (1.3) and the writer's declaration that they are at least 18 and send their own handwriting. The block says who receives the samples (the maintainer), how they are used (the ticked uses, under CC BY 4.0), that the ink is never published (only anonymous group statistics), how to withdraw or get a copy (reply to the same address: everything is erased except what models already learned and statistics already published), that e-mail passes through the writer's provider and Gmail, possibly outside the EEA, and is deleted once filed, and that sending confirms the declaration. The consent block names the participant notice, version 1.3, in the page language (`docs/data/consent-en.md` or `consent-fr.md`) and links the InkCommons Recognition repository: the site links no `.md` file or `blob` path. Before the first prompt, the privacy section of the Capture and Evaluate pages says the pages are for adults only: at least 18 and legally an adult where the writer lives, nothing sent by a minor even with a parent’s agreement. Without a use or the licence, the block only says the ZIP is a personal export. Any change of choice hides it until the next export. `createSend` in `recognition/consent.js` serves the Capture (words and maths) and Evaluate pages.

The uncompressed ZIP contains one [profile v1](https://github.com/InkCommons/inkcommons-recognition/blob/main/docs/spec/inkml-profile.md) InkML file per confirmed word, a headerless `refs.tsv` for `inkrec score` (sample ID, tab, confirmed text) and `manifest.json`. The version 2 manifest records the original prompt, correction flag, language (`und` for custom lists), device category derived from the input method, pointer type per stroke, pressure range, a `contributor` object with the credit, any name in NFC and the allowed uses, and `publishable`. When the CC BY 4.0 box is ticked it also has `licence: { id: "CC-BY-4.0", url, accepted: true }`, as in the maths capture. `publishable` is true only with the licence and evaluation. A ZIP without `licence` is not publishable: personal exports and version 2 ZIPs written before the field. The field is optional, so the version stays 2. See ADR 0025 in InkCommons Recognition. Coordinates use the original pad’s CSS pixels. Time starts at zero for each word in milliseconds and includes pen lifts. Each sample also records when it was written, in absolute UTC time: `startedAt` at the first pen-down and `endedAt` at the last pen-up, ISO 8601 with milliseconds and `Z` (`2026-12-19T17:03:23.758Z`), from the pointer events' times and the page's time origin (`recognition/writing-time.mjs`). The InkML records the start as a standard `<timestamp xml:id="start" timeString="…"/>` at the end of its `<context>`, the time the T channel counts from. Maths and multi-line captures and the Evaluate exports (words and maths) record the same. Files keep UTC; a page that shows a time shows it in local time. Both keys are optional, so older ZIPs stay valid. Force is the pressure reported by the browser, which can be a default on devices without pressure sensing.

**How are you writing?** is asked once, at setup, on the Capture (words and maths) and Evaluate pages, from `recognition/input-method.js`: finger on a touch screen, stylus on the screen (tablet, phone, pen display or 2-in-1 laptop), graphics tablet without a screen, mouse, trackpad or other. The page preselects a guess from the screen: before any stroke, `(pointer: coarse)` suggests a finger, otherwise a mouse, and the page says this guess is provisional. Strokes refine the guess shown, from the pointer type of the majority of the strokes: a pen on a touch screen (`navigator.maxTouchPoints` or `(any-pointer: coarse)`) is a stylus on the screen, a pen without one a graphics tablet without a screen, touch a finger and mouse events a mouse. Some tablet drivers send pen strokes as `mouse` events with real pressure: a `mouse` stroke with a pressure other than 0 and 0.5 (what a mouse reports, up and pressed) counts as a pen for the guess. The manifest keeps the browser's raw `pointerTypes`. **Start** stays disabled until the writer confirms the guess or picks another method. The answer serves every export of the session: the export block shows it on one line with **Change**, which opens the same control. A method that does not match the pointer types shows a hint but does not block export. **Other** asks for a few words, without personal or brand information. The manifest records `input: { method, detail (other only), guessed }`, and the device category (`phone`, `tablet`, `computer` or `unspecified`) is derived from it: a graphics tablet without a screen, mouse or trackpad is a computer, a finger or stylus on the screen a phone below 600 CSS pixels on the screen's short side and a tablet otherwise. The page names no brand and asks for no device model. ZIPs without `input` read as method `unknown`.

When the answer is a graphics tablet without a screen or a stylus on the screen but strokes reach the browser as mouse input without pen pressure, a hint appears under the pad from the first such stroke and, on Capture and Evaluate, next to the exports: “Your pen strokes are reaching the browser as mouse input, so pressure is lost. Check your tablet driver settings (pen mode, absolute mode), or reconnect the tablet, then reload.” It never blocks. Each sample of a word or maths ZIP also records `pressure: { min, max }` next to `pointerTypes`, taken from the force channel of its ink while writing, so a flat pressure is visible without opening the InkML. Lift points are left out: points with pressure 0, which the browser reports when no button is pressed (`buttons == 0`), as at the pen-up point ending each stroke. Ink with only such points gives 0 to 0. Readers recompute it from the ink with this rule, also for older ZIPs, and accept a stored range written with the earlier definition that kept lift points.

### Held-out lines

**Held-out lines** (« Lignes de contrôle », `?set=line-heldout` for the dev prompts, `?set=line-heldout&split=test` for the test prompts, or the list and its **Prompts** choice) shows the 40 prompts of one split of the held-out line list, one short French line each, in list order. The page is in English or French; the prompts are always French. `recognition/capture/line-heldout-prompts.js` is generated by `inkrec line-prompts data/prompts/line-heldout-v1.toml` in InkCommons Recognition (list `inkcommons-line-heldout`, version 1, CC0); do not edit it. These prompts are in no prompt pool, so the line model can be measured on texts it never trained on (docs/data/line-heldout-capture.md there). Each sample is confirmed with “I wrote this text as shown”, can be cleared or skipped, and records its paper (writing lines by default), times, pointer types and pressure. **Export** writes `inkcommons-line-heldout-capture.zip` (`recognition/capture/line-export.mjs`, kind `line`): the manifest with the split, `refs.tsv` (`line-0001<TAB>h01<TAB>text`) and one InkML file per confirmed sample, with no reading. Intake routes dev to dev and test to the test split read once, never to training. `recognition/build/line-heldout-capture.cjs` checks both splits in English and French; set `LINE_HELDOUT_ZIP=/tmp/lh` to keep the downloads.

### Text prompt pools

`recognition/text-prompts.js` is generated by `inkrec text-prompts` from `data/prompts/text-v2/` in InkCommons Recognition, the source of truth (CC0, written for the project), by `recognition/build/rebuild.sh`. Do not edit it by hand. It holds five categories, each with English and French prompts and a reading type: letters (lower case, capitals, accented letters and confusable pairs), words, short sentences with punctuation, digits and numbers (decimals, negatives, thousands, dates, times, percentages, money) and symbols and codes. Every character is in the alphabet of the pinned model; prompts outside it stay in a future pool the pages never offer. `recognition/draw.js` draws a run with a seeded generator (Mulberry32 and a Fisher–Yates shuffle) and no repeat. A drawn ZIP records `draw: { pool, version, sha256, category, seed, count, ids }` and, per sample, `promptId`, `category` and `outputType`. All are optional, so older ZIPs stay valid.

Run the check with Playwright and Python 3. Set `CAPTURE_ZIP=/tmp/capture.zip` to keep the synthetic download for reader tests.

```sh
node recognition/build/capture.cjs http://127.0.0.1:8000/
```

### Maths formulas

Choose **Maths formulas** in the list, then a **Formula set**: **Set 2 (dev)**, the default, **Set 1 (test)**, the M8.11 held-out list, **Set 3 (test)**, the M8.11b held-out list, **Set 4 (dev and test)**, the M8.11e held-out list, or **Set 5: maths diagnostic (dev and test)**, **Set 6 (test)**, the M8.17 test list, or **Set 7 (dev, six parts)**, the M8.18d dev list. `?set=1` to `?set=7` opens maths mode on that set; `?set=5&step=5`, `6` or `7` writes one step of set 5 only; `?set=7&part=1` to `6` opens one part of set 7 (part 1 by default). Sets 1 to 3 each have 40 different formulas over the same families: equations, fractions, powers, roots, sums, integrals, limits, functions, Greek letters and physics with units. Set 4 has 60, weighted towards integrals with bounds, named functions, Greek letters and capitals in fractions; each prompt carries its own split, `u01` to `u20` dev and `u21` to `u60` test, and InkCommons Recognition routes each sample to the split of its prompt. Set 5 is the maths diagnostic list, 59 formulas written in one session: digit and letter look-alikes, exponents, relations, functions, physics (step 5, simple formulas), fractions and roots, sums, integrals and limits, a few control-engineering formulas (step 6, structured formulas), quantified sentences and vectors and sets (step 7, mathematical sentences). Each prompt carries its split (`g01`…`g59`, 21 dev and 38 test), its category, its step and the maths vocabulary it needs (v1 or v2); inkinbox scores the dev samples per category. Set 6 has 40 general formulas in maths vocabulary v1, `h01` to `h40`, 7 of them with the letter z; every prompt is a test prompt, read once for the final report of M8.17, and its ZIP is named `inkcommons-math-capture-set6-test.zip`. Set 7 has 300 general formulas in maths vocabulary v1, `i001` to `i300`, every one a dev prompt, read once after training for the M8.18d selection; it is written in six parts of 50 (`i001`–`i050`, …, `i251`–`i300`), chosen under **Part of set 7** (« Partie de la série 7 »), each with the same mix of categories, and each part's ZIP is named `inkcommons-math-capture-set7-part1-dev.zip` to `…-part6-dev.zip`. Each prompt is shown in native MathML in display style. Two closed folds sit under it: **Show LaTeX code** (« Voir le code LaTeX »), the readable LaTeX (`y = -3x + 7`, not tokens), and **Show handwritten version** (« Voir l’écriture manuscrite »), the formula written by the cursive formula engine (`cursive/formulas/formula-ink.js`, school hand `ecole`, fixed seed). Both folds close again at every prompt and the choice is never remembered. The handwritten fold stays hidden when the engine cannot write the formula. There is no reference field: the truth is the prompt's canonical LaTeX. Tick **I wrote this formula as shown** to enable **Confirm**, or use **Clear** to rewrite it, or **Skip**. The check sits with **Skip** and **Confirm** at the bottom right under the pad, in that tab order; on a narrow screen it takes its own right-aligned line above the two buttons. Confirmation is per formula, not per symbol, for now.

Formulas are typeset by `recognition/math-display.mjs`, shared by the capture page, the demo and Evaluate: a true minus (U+2212), signs set as prefixes with no gap (`−3x`), ⩽ and ⩾, parentheses that stretch only around tall content, a thin space after function names, before `d` in integrals and before units, and an `alttext` with the readable LaTeX as the accessible name. The readable LaTeX (the **Show LaTeX code** fold and the `alttext`) writes the same forms: `\leqslant` and `\geqslant`, and a unit after a number as `0{,}25\,\mathrm{s}` or `25\,\mathrm{m}/\mathrm{s}`. The font is STIX Two Math (SIL OFL 1.1), vendored in `vendor/stix-two-math/` with its version, licence and SHA-256 (`vendor/build/stix-two-math.sh` fetches and checks it) and served from the site under its own family name, so no page loads a font from elsewhere. The capture page keeps `connect-src 'none'`: the cursive engine's WebAssembly is embedded as a module (`cursive/formulas/engine/formula-wasm.mjs`, checked against `formula.wasm`), which needs `'wasm-unsafe-eval'`, and the font and modules are preloaded so the page keeps working offline.

#### Decimal separator and page language

The prompts are stored once, in canonical form with a point. The page shows them in the language of the page, recorded at the start of the session: in French the decimal separator is a comma (LaTeX `0{,}001`, canonical tokens `0 , 0 0 1`, as InkCommons Recognition reads it) and in English a point. The truth in the InkML, `refs.tsv` and the manifest is exactly the displayed form, and each sample records `lang` (`fr` or `en`), next to the prompt `language`. Maths samples also record `model_shown`, true when the handwritten version was opened for that formula. The same rule applies to the numbers list (`?list=numbers`): language-neutral (`und`) decimals take the page's separator and grouped thousands use a narrow no-break space (U+202F) in French; items written for one language (such as English `1,000`) keep their own form and are offered only in that language. Prompt ids (`n015` to `n026` and the others) stay the same in both languages. Evaluate does the same, and its summary adds the score with the decimal separator set aside (`0,25` and `0.25` count as the same) when the two differ. The recognition intake accepts both forms and normalises neither.

`recognition/build/capture-display.cjs` checks all of this in English and French: folded LaTeX and handwritten version, U+2212 and no gap after a unary minus, the local font and no outside request, the accessible name, `0,001` or `0.001`, the action row and its tab order at 1100 and 360 px, and `lang`, `model_shown` and the truth in the ZIP.

The export block adds an unticked **CC BY 4.0** box, the licence that allows any use, including commercial. Only a ZIP with this licence and **Use for evaluation** both ticked is marked publishable. Otherwise the page says it is a personal export. Publishable formulas are still published only with the maintainer's explicit go. The ZIP, `inkcommons-math-capture-set2-dev.zip`, `inkcommons-math-capture-set1-test.zip`, `inkcommons-math-capture-set3-test.zip`, `inkcommons-math-capture-set4-dev-test.zip` or `inkcommons-math-capture-set5-dev-test.zip` (`…-set5-step6-dev-test.zip` for one step), `inkcommons-math-capture-set6-test.zip` or `inkcommons-math-capture-set7-part1-dev.zip` to `…-part6-dev.zip`, holds `formula-0001.inkml` and so on in the same capture profile with `truth` (canonical LaTeX) and `prompt` (prompt ID) annotations, a `refs.tsv` of ID, prompt ID and LaTeX, and a `manifest.json` with the prompt list name, version and hash (the loader splits by version: lists 1 and 3 are test, list 2 is dev, lists 4 to 7 by each prompt's split), the `contributor` object, the `licence` choice and the `publishable` flag. The format and the loader are described in [math-capture.md](https://github.com/InkCommons/inkcommons-recognition/blob/main/docs/data/math-capture.md).

`recognition/capture/math-prompts.js` (set 1), `math-prompts-v2.js` (set 2), `math-prompts-v3.js` (set 3), `math-prompts-v4.js` (set 4), `math-prompts-v5.js` (set 5), `math-prompts-v6.js` (set 6) and `math-prompts-v7.js` (set 7) are generated in InkCommons Recognition from `data/prompts/math-v1.toml` to `math-v7.toml`:

```sh
cargo run --locked -p inkcommons-eval -- math-prompts data/prompts/math-v1.toml \
  ../inkcommons.github.io/recognition/capture/math-prompts.js
cargo run --locked -p inkcommons-eval -- math-prompts data/prompts/math-v2.toml \
  ../inkcommons.github.io/recognition/capture/math-prompts-v2.js
cargo run --locked -p inkcommons-eval -- math-prompts data/prompts/math-v3.toml \
  ../inkcommons.github.io/recognition/capture/math-prompts-v3.js
cargo run --locked -p inkcommons-eval -- math-prompts data/prompts/math-v4.toml \
  ../inkcommons.github.io/recognition/capture/math-prompts-v4.js
cargo run --locked -p inkcommons-eval -- math-prompts data/prompts/math-v5.toml \
  ../inkcommons.github.io/recognition/capture/math-prompts-v5.js
cargo run --locked -p inkcommons-eval -- math-prompts data/prompts/math-v6.toml \
  ../inkcommons.github.io/recognition/capture/math-prompts-v6.js
cargo run --locked -p inkcommons-eval -- math-prompts data/prompts/math-v7.toml \
  ../inkcommons.github.io/recognition/capture/math-prompts-v7.js
```

Run the check with Playwright and Python 3. Set `MATH_CAPTURE_ZIP=/tmp/math.zip` to keep the publishable synthetic download.

```sh
node recognition/build/math-capture.cjs http://127.0.0.1:8000/
```

## Initials

[Initials](http://127.0.0.1:8000/initials/) presents decorated capitals that grow from a handwritten gesture, with a generator and an [endless wall](http://127.0.0.1:8000/initials/wall/). Both run [InkCommons Initials](https://github.com/InkCommons/inkcommons-initials) in a module worker (`initials/worker.js`), so the page stays responsive. The worker samples the 26 Lombardic capitals to InkML once, then renders each initial with a pointed pen. The generator draws the InkML trajectory over the letter and downloads the SVG with its exact InkML companion, under one base name such as `B-azur-42`.

Each wall cell takes its letter, palette and seed from a hash of its column and row (`cell` in `initials/lettrine.js`), with the four ornament families. The wall renders the visible cells plus one cell of margin, nearest first, and cancels queued renders for cells that leave. It keeps the SVGs in a least-recently-used cache of at least 160 initials, or 1.5 times the cells in view, and never drops a cell on screen. Drag, scroll, or use the arrow keys, Page Up, Page Down and Home. Enter or a click opens the selected cell in the generator. Reduced motion turns off the fades and the keyboard glide.

### Rebuild the Initials engine

`initials/engine/` holds the wasm-bindgen output, the Lombardic master `lombardes.json`, the reference `B-azur-42.svg` and the licences, built from the commit pinned in `initials/build/rebuild.sh`. The script needs Rustup, which installs the Rust version pinned in the engine's `rust-toolchain.toml`, and wasm-bindgen 0.2.130. It fetches the commit from GitHub, or archives it from `ENGINE_DIR`. Two runs give the same bytes. It writes `REVISION` and `SHA256SUMS`, which `initials/build/engine.cjs` checks in CI with a 1 MiB budget for `initials_bg.wasm` (768 KiB at 25e43d6, 280 KiB gzipped). `initials/build/initials.cjs` checks that the browser renders the B azure of seed 42 exactly like the engine's reference.

```sh
cargo install wasm-bindgen-cli --version 0.2.130 --locked
sh initials/build/rebuild.sh
```

## Rebuilding the cursive page

The École alphabet examples separate letters so that acronyms remain plain in normal writing. Select a ruled variant to set the capitals and loop proportions together. Full loops reach three interlines above and two below the baseline, compact loops two above and one below. The same geometry is available in the font lab as `ecole-lined`, `ecole-compact`, `ecole-block` and `ecole-block-compact`. Paper lines are a player background and are absent from the downloaded glyphs.

The checked-in WebAssembly module is built from [InkCommons Cursive](https://github.com/InkCommons/inkcommons-cursive) and a small Rust bridge. The build script pins the engine commit and includes its MIT license. Keep the engine checkout next to this repository or set `ENGINE_DIR` to an absolute path. Use Rust 1.98.1 to reproduce this build.

```sh
rustup target add wasm32-unknown-unknown
sh cursive/build/rebuild.sh
```

To regenerate the static preview, build the same engine revision locally. The Python preview requires NumPy and Pillow.

```sh
cargo build --release --manifest-path ../inkcommons-cursive/Cargo.toml
PYTHONPATH=../inkcommons-cursive/python python3 ../inkcommons-cursive/examples/preview.py InkCommons --hand anglaise --still --output cursive/anglaise
```

With Playwright and its Chromium browser installed, run the browser checks against the local server.

```sh
node cursive/build/check.cjs http://127.0.0.1:8000/
node cursive/build/paste.cjs http://127.0.0.1:8000/cursive/
node cursive/build/theme-typing.cjs http://127.0.0.1:8000/
node cursive/build/i18n.cjs http://127.0.0.1:8000/
node cursive/build/capitals.cjs http://127.0.0.1:8000/cursive/
node cursive/build/marks.cjs http://127.0.0.1:8000/cursive/
node cursive/build/size.cjs http://127.0.0.1:8000/cursive/
node cursive/build/stability.cjs http://127.0.0.1:8000/cursive/
node cursive/build/line-breaks.cjs http://127.0.0.1:8000/cursive/
node cursive/build/drawing.cjs http://127.0.0.1:8000/cursive/
```

The player breaks a long row where the pen first passes the right margin, at the last space before it. Shaping costs about as much as the text is long, so it first shapes a short probe, one word past where the previous row overflowed, instead of up to 120 characters. Up to the start of the probe's last word, its letters are placed as in the whole row, so the break is the same; otherwise the whole row is shaped as before. `line-breaks.cjs` checks, with the probe and without it (`shapeProbe`), that every hand, sheet width, view and a few settings give the same rows, ink and timing.

The canvas leaves out the ink and the sheets wholly outside the part it shows, since they would leave no pixel, and a fit letter's tries are laid out without drawing: only the chosen size is drawn. `drawing.cjs` checks that paged, scrolled, compared and half-written sheets hold the same pixels with and without leaving out unseen ink (`drawCull`), and that a fit relayout draws once.

## Comparing gestures

Open [the comparison](https://inkcommons.github.io/cursive/#compare) to see the first t in *petite*. Use **Watch a t-bar in slow motion** to step through the bars, or drag the time slider. Each writer has separate pen angle, paper rotation, position and t-bar controls. The five letter styles and the main pen settings are shared.

Under **Pen settings**, each writer independently schedules accents and cedillas, dots on i and j, and lowercase t bars. Choose **After the letter**, **At the next lift** or **At the end of the word**. A natural lift can occur inside a word. During live typing, a 620 ms pause also lets the writer finish pending marks. Try “Émilie écrit vite” with different settings, then replay it to follow the exact order of the strokes.

The leftward and rightward strokes are illustrative presets. Writers with the same mark settings share one timeline. Different settings preserve the individual stroke orders. Select an individual writer to use that writer's own timing.

## Notebook atlas world map

The **By country** section of the notebook atlas (`/papers/`) places each region on a hand-drawn world map. `papers/map.mjs` holds the one projection, Natural Earth, used both for the coasts and for the dots, and the point and label offset for each region. A region without a point there, such as International pedagogy or Calligraphy and historical copybooks, goes in the **Not tied to a country** strip under the map. `papers/world.svg` is generated by `just world-map` (`papers/build/world-map.mjs`) from Natural Earth's 1:110m land, which is public domain. The script pins the source file's commit and SHA-256, also listed in `papers/CREDITS.md`. It draws each coast as seeded pen strokes: filled outlines whose width follows a simulated pressure in the cursive font generator's "Light" range (0.43–0.70). The pressure builds at the start of a stroke, fades at the lift and is heavier in the bends. Long coasts are drawn as several strokes that overlap slightly, and islands are not closed exactly. The page shows the SVG as a CSS mask tinted with the ink colour, so it follows the light and dark themes, and hides it from assistive technology. The dots stay links with their region names. `papers/build/atlas.cjs` checks that each dot sits on its projected place, that the file stays under 64 KiB and that it names the pinned source.

## Cursive guides and handwriting atlas

The five reading guides are checked-in HTML pages. The [atlas](https://inkcommons.github.io/cursive/atlas/) includes its images and credits in the offline download. Its collection guide opens online.

Run the following commands with Python 3 and a local checkout of InkCommons Cursive containing commit `14a4aaf0716b868e8aee2d333d69dcf18f66dc66`. The generator reads that commit directly, converts the selected documents to HTML, maps links to the site, and runs the engine’s atlas packager. Review the links and image credits when changing the revision.

```sh
ENGINE_DIR=../inkcommons-cursive
python3 -m pip install markdown-it-py==4.0.0
python3 cursive/build/guides.py "$ENGINE_DIR"
node "$ENGINE_DIR/docs/references/verify-atlas.cjs" cursive/atlas/index.html
node cursive/build/navigation.cjs http://127.0.0.1:8000/
```

## Licence notices of shipped third-party code

Every WebAssembly module ships with a notices file naming each Rust crate compiled into it, with its licence text: `cursive/notices.txt` (player), `cursive/fonts/notices.txt`, `cursive/writing-systems/notices.txt`, `cursive/formulas/notices.txt`, `cursive/opentype/notices.txt`, `recognition/demo/notices.txt` (recognizer, maths module and school player, also the models) and `initials/notices.txt`. Vendored files carry their own licences: `vendor/mathlive/LICENSE.txt` (MathLive, MIT), `vendor/mathlive/fonts/OFL.txt` (its KaTeX fonts, SIL OFL 1.1, copied by `vendor/build/mathlive.sh` from `vendor/build/KaTeX-fonts-OFL.txt`), `vendor/stix-two-math/OFL.txt` and `recognition/vendor/LICENSE` (InkCommons Core). The models are loaded from the Hub at the revisions pinned in `recognition/demo/model.js` and are described, with their licence and training data credit, in `recognition/demo/notices.txt`.

`vendor/build/notices.json` lists each module's crates with its engine pin and SHA-256, each vendored group with the texts its notices must contain, and pins whose revision must appear in a notice. `node vendor/build/wasm-deps.mjs [module…]` regenerates the crate lists from the locked Cargo graph at the pinned revision (sibling engine checkouts, or `ENGINES_DIR`, else a fetch from GitHub): `wasm32-unknown-unknown`, the module's packages and features, normal dependencies plus dev dependencies for modules built from examples, and no proc-macros, which run only at build time. `vendor/build/notices.cjs` runs with the other checks and fails when a crate has no `name version` heading in its notices, when a module or pin changed without regenerating the list, when a notice misses a required text or pinned revision, or when a file under `vendor/`, `recognition/vendor/`, `initials/engine/` or `cursive/formulas/engine/`, or any module, font or model file in git, is not covered. After rebuilding a module, run the generator, then add any new crate's licence text.

## Writing systems

The [interactive study](https://inkcommons.github.io/cursive/writing-systems/) loads its own module. It runs locally in the browser. The French player keeps its existing engine. The study has 16 examples, including mixed-direction text and vertical columns. Script coverage is partial.

The study uses [InkCommons Cursive 4a22591](https://github.com/InkCommons/inkcommons-cursive/tree/4a2259126aa885604786e127d58437106a3b314b) and Rust 1.98.1. From a clean checkout of that revision, build the WebAssembly module with the following commands.

```sh
rustup target add wasm32-unknown-unknown
RUSTFLAGS="--remap-path-prefix=$PWD=engine --remap-path-prefix=$HOME/.cargo=registry -Cstrip=symbols" cargo build --locked --release --example writing_systems --target wasm32-unknown-unknown
cp target/wasm32-unknown-unknown/release/examples/writing_systems.wasm ../inkcommons.github.io/cursive/writing-systems/engine.wasm
```

Update `cursive/writing-systems/notices.txt` when dependencies change. Run the study checks from this repository with the local server running.

```sh
node cursive/build/writing-systems.cjs http://127.0.0.1:8000/
```

## OpenType and pen strokes

The [interactive comparison](https://inkcommons.github.io/cursive/opentype/) uses [InkCommons Cursive 417d86c](https://github.com/InkCommons/inkcommons-cursive/tree/417d86ccc56b7c5ff464e53dfc8ced6c597cfdd6). The study embeds its own font and WebAssembly module. The main French player is independent.

To reproduce this snapshot, start in the site checkout with the engine at the revision above. The example uses Rust 1.98.1 and Python 3. Playwright and Chromium are needed for the browser checks.

```sh
ENGINE_DIR=../inkcommons-cursive
(
  cd "$ENGINE_DIR" || exit 1
  rustup target add wasm32-unknown-unknown
  RUSTFLAGS="--remap-path-prefix=$PWD=engine --remap-path-prefix=$HOME/.cargo=registry -Cstrip=symbols" cargo build --locked --release --no-default-features --features opentype --example gesture_study --target wasm32-unknown-unknown
)
python3 cursive/build/opentype.py "$ENGINE_DIR"
node "$ENGINE_DIR/examples/opentype/check.cjs"
```

The packaging script embeds the site theme and navigation and assembles license notices from the locked dependency list. Rebuild the comparison after changing `theme.js`, `lang.js`, `styles.css`, or `cursive/build/opentype.css`. Review the notices when changing dependencies.

With the site running locally, check theme switching, playback, contrast, and the narrow layout.

```sh
node cursive/build/opentype-theme.cjs http://127.0.0.1:8000/
```

## Featured examples

The homepage links to `cursive/#seyes`, which loads the École preset and a short sample. Use **Paper** to choose plain paper, lines, Seyès or small squares. The player remembers the selection in this browser when storage is available. The example link temporarily overrides that preference. The same choice applies to the cursive input, preview and projection.

The [Formulas page](http://127.0.0.1:8000/cursive/formulas/) (`cursive/formulas/`) offers the player's pen settings that the formula engine can honour: **Hand**, **Seed** and stroke-order **Variants**, **Size**, **Stroke weight** (×0.5 to ×3, `weight=`), **Ornate capitals** (**Never** by default, plain capitals as the maths conventions want, or **Always**, `capitals=always`), **Animate the writing** (`animate=0` or `1`; off by default under reduced motion, where **Replay** still plays on request), **Show pen during replay** (`nib=0`) and **Playback speed** (`speed=0.25` to `2`), with the player's link keys and defaults. Its **Paper** is the pads' Paper control in its Formula mode: the same papers and catalogue rulings, `paper=`, and the choice remembered in `inkcommons-paper-formula`, shared with the demo's Formula type. The paper is ruled to the ink: the main row's baseline on a line of the paper and the paper's lowercase height the ink's. The player's other settings (slant, letter width, variation, word spacing, pressure, join height, lift before round letters, hand position, t bars, paper rotation, pen angle, mark timing, handedness, page size) are inputs of the text engine, not of the formula layout.

The Obsidian comparison uses captures of a synthetic note in Obsidian 1.15.1 on Linux. They show regular text, full cursive, headings and tables left in type, and that mixed setting with experimental Seyès ruling. Check the stable plugin version before changing the availability labels. The downloadable circuit is the unmodified editable SVG from the full example vault.

## Font generator

Open [Font generator](http://127.0.0.1:8000/cursive/fonts/) to edit a preset, preview the result on Seyès paper and download a static TrueType font. The URL fragment holds the preset and overrides, including the family and style names. Specimen text stays in the browser. The player and font generator use independent Wasm binaries.

**Author and metadata** sets the designer, manufacturer, their URLs, vendor ID, copyright notice, version, description, unique ID prefix and creation and modification dates of the downloaded font (OpenType name IDs 0, 3, 5 and 8–12, `head` and OS/2). Empty fields keep the default records, so existing links build the same bytes. By default a notice is added after the base copyright notice, which the SIL Open Font License requires in fonts derived from the engine's outlines. **Replace with mine** writes only the user's notice and shows the license text and URL fields; it is meant for the copyright holder of the base design or fonts drawn entirely by the user. The fields travel in the URL fragment under the engine's query keys (`designer`, `vendor_id`, `copyright`, `copyright_mode`, `version`, `created`…), or as one JSON object in `metadata=`, expanded on load. **Apply JSON** and **Show as JSON** exchange the same object, and `window.InkFontGenerator.setMetadata()`/`getMetadata()` do so from scripts. Changing or resetting the preset keeps these fields. The page stays in English like the other Cursive studies.

The Capitals menu changes both the preview and the downloaded font. The two block presets and Écriture A and B use plain capitals by default. Other presets use ornate capitals. A manual selection follows you across presets and shared links until you choose **Reset to preset**. In **Ornate at word starts** mode, enable contextual alternates (`calt`) in your application to get a decorated P followed by plain ARIS in PARIS.

The worker uses Rust 1.98.1 and InkCommons Cursive revision `8206b3138b76ae86733852279d5627c3372d7469`. The build reads the pinned commit directly from a local checkout, with a locked dependency graph and remapped paths. To update, pin a new revision in cursive/build/rebuild-fonts.sh, update it here and rebuild the committed module. Review `cursive/fonts/notices.txt` when dependencies change. The engine is MIT licensed and the generated fonts contain the SIL Open Font License 1.1.

```sh
rustup target add wasm32-unknown-unknown
ENGINE_DIR=/absolute/path/to/inkcommons-cursive-fonts sh cursive/build/rebuild-fonts.sh
node cursive/build/fonts.cjs http://127.0.0.1:8000/
```

Set `ALL_FONTS=1` to test every preset or `FONT_IMAGES=/tmp` to capture desktop light, desktop dark and mobile screenshots.

## How it works

[`/methods/`](http://127.0.0.1:8000/methods/) (« Nos méthodes ») presents the techniques in plain language: capture as gestures, recognition, evaluation discipline and generation, each with a small inline SVG diagram and links to the pages that go further. The home page, the recognition overview and the recognition tools link to it.

Its last section walks through the private intake inbox in seven steps (upload, checks, viewer with replay, analysis, routing, registry, erasure) with **demonstration data only**: the ink is written in the browser by the formula engine (`cursive/formulas/formula-ink.js`), and the sample IDs, readings and decisions are invented. Formulas use `recognition/math-display.mjs`. The page's Content-Security-Policy keeps every request on the site's origin. `methods/build/methods.cjs` checks both languages, every step, 360 px, that no request leaves the origin, and a denylist (internal names, local hostnames and addresses, private paths, e-mail addresses) over the rendered page and its sources. Keep the inbox generic on this page: no tool, host or machine names.

### Practice reference generator

The `/generators/` page is the static browser application from
[InkCommons Generators](https://github.com/InkCommons/generators), pinned to
commit `349ec8c027e53c09fcff6c49d3cbbb605c3ac3ee`. Its `THIRD_PARTY_NOTICES.txt` has SHA-256
`2bbcff2d09cca028358d93c17047bc3942f870f2535d336a6aa9a0790fe1201f`.
The checked-in distribution is copied unchanged, including the scoped offline
service worker, WebAssembly module, STIX Two Math font and its licence. To
update them, build and test a published generator revision, verify its distribution and notices,
replace the directory as a whole, and update the revision and hash here.
### Recognition progress

`recognition/progress/` presents two separate, aggregate-only synthetic validation
series. The first pools three seeds with the demo decoder across the M2.7b–M2.9
milestones; the second compares the M2.9 preview and M2.10 r30 seed 7 with
greedy decoding. Milestone spacing is categorical, and the published model
dates are not measurement dates. The page links to reports at the pinned
recognition commit and offers the aggregate values in `results.json`.
Run `node --test recognition/build/progress-data.test.cjs` to check the data,
tables and chart coordinates. These validation results are not human-ink accuracy.

### Optional formula review

After confirming a formula in Capture, expand **Review symbols**, choose
the formula, and assign the highlighted symbol's strokes by tapping the
drawing or using the numbered buttons. Numbers follow pen order, including
dots. Confirm each symbol. Use Previous to correct an assignment. A new
review replaces the old one only when complete. Cancel when any stroke
spans multiple symbols. The page never splits a stroke.

Export the usual ZIP, then save the separate private JSON file. It binds
whole-trace IDs to the original prompt's symbol numbers and to the digest
of the downloaded ZIP. Export the ZIP again after changing the session
or consent. No symbol review is attached to email, sent to a service or
required for the ordinary ZIP. Delete any downloads separately.

To work from existing ink, open **Review a saved maths capture** in
Capture's maths setup. Select the original ZIP from a single Capture or
Evaluate run and, optionally, the last saved review JSON for that exact
file. Open the review to resume at the first unreviewed formula. The
original ZIP stays unchanged. Save the new review JSON before closing.
A review records complete formulas only. Reopen the files on this device
to continue later. There is no automatic upload or browser storage of
these files.

For eligible development formulas, an optional suggestions JSON from
`inkcorpus suggest-math-review CAPTURE.zip MODEL_DIR` can preselect
strokes. Saved reviews take priority. Inspect the highlighted strokes,
tap to correct them, and confirm every symbol. Suggested assignments
alone never enter the saved review. Test formulas remain manual.

Run `just test recognition/build/symbol-review.cjs recognition/build/resume-review.cjs` with CHECK_PORT unset.
Use `node recognition/build/review-alignment.cjs INKCORPUS MODEL_DIR`
to compare five synthetic formulas against the generator's stroke
assignments with a local recognizer. The directory must contain the
pairs and context weights and alphabets. This check also verifies that
a suggestions file cannot pass as a completed review.

To exercise the local recognition verifier with synthetic data, set
SYMBOL_REVIEW_DIR to an empty private directory outside the site. The
test writes two pairs of files, one with evaluation and licence enabled
and one personal. Only the former passes the contribution verifier.
