# InkCommons website

Serve the directory over HTTP so that the cursive page can load WebAssembly. The tooling needs [just](https://just.systems/) and [Bun](https://bun.sh/), and Node for the checks.

```sh
just install   # once: TypeScript, Playwright and Chromium into node_modules
just serve     # http://127.0.0.1:8000/, or `just serve 8080`
```

| Recipe | Does |
| --- | --- |
| `just` | Lists the recipes. |
| `just serve [port]` | Serves the site on 127.0.0.1 (port 8000 by default). There is no build step. |
| `just check` | Runs every check that CI runs, in the same order, against its own server on port 8765 (`CHECK_PORT` changes it). |
| `just test [scripts…]` | Runs the Playwright suites that CI runs, or only the given `*/build/*.cjs` scripts. |
| `just typecheck` | Type-checks the site's JavaScript with `tsconfig.json`. It reports errors but does not fail CI yet. |
| `just install [--with-deps]` | Installs the locked tools and Chromium. |

Open [the homepage](http://127.0.0.1:8000/) or [the cursive player](http://127.0.0.1:8000/cursive/). Type up to 128 characters and select a hand. Under **Preview**, choose **Here**, **Separate window** or **Both**. Closing the second window returns the preview to the editor. If a browser blocks pop-ups, the inline preview stays available.

**Page size** offers a continuous view, [A4 portrait](http://127.0.0.1:8000/cursive/#a4) and a [17 × 22 cm notebook](http://127.0.0.1:8000/cursive/#notebook). The two links open a Seyès example. **Fit page** shows the sheet and its margins. **Fit width** enlarges the same writing without rewrapping it. Page sizes are proportional on screen. The fixed formats use an 8 mm Seyès grid with 2 mm subdivisions or 5 mm squares. Writing advances one major Seyès rule or two small squares per line. Keep the original page open to edit the text and control playback. **Animate typing** draws new letters as you type, even in the standard text field. **Animate paste** independently controls whether pasted text appears stroke by stroke or immediately. **Animate erasing (eraser)** rubs out deleted letters with an eraser before the text closes up. Switch on **Cursive input** to see the same animation in the field itself. System reduced motion turns off automatic animation.

The header switch offers **System**, **Dark** and **Light**. System follows device appearance. The browser remembers the theme across pages when storage is available. Text and pen settings stay in memory.

### English and French

A second switch offers **System**, **EN** and **FR**. System follows the browser languages and selects French for any `fr` locale, English otherwise. The browser remembers the choice across pages, and the page changes language without reloading. `lang.js` loads right after `theme.js` and sets `<html lang>` before the first paint.

The HTML stays in English. Elements carry `data-i18n` keys for their text, `data-i18n-html` for trusted markup and `data-i18n-title`, `-aria-label`, `-placeholder`, `-alt`, `-content` or `-label` for attributes. The French strings live in small files under `i18n/`, one per section, with `common.js` for the shared header and footer. Scripts call `t(key, vars)` for strings in both dictionaries and `set(element, key)` to keep a string current when the language changes. The cursive player keeps its English inline and asks for French with `text(key, english)`.

The interface language and the recognition **Language** are separate. The demo, adaptation and capture lists follow the interface language until you choose a list yourself.

The Cursive studies, the atlas and the guides are only in English. They keep `lang="en"` and show a short note when French is selected. Write French with the vouvoiement, curly apostrophes and narrow no-break spaces (U+202F) before `; : ! ? %` and inside « ». Avoid long dashes. `cursive/build/i18n.cjs` checks every page in both languages, missing keys and these typography rules.

## Deep links

The cursive player and the recognition demo read their settings from the query string, for example [this École letter](http://127.0.0.1:8000/cursive/?text=Ch%C3%A8re%20amie%2C%0AJe%20vous%20%C3%A9cris.&hand=ecole&ruling=seyes&fullscreen=1&autoplay=1). The query overrides saved choices, hash presets and defaults. Unknown keys and invalid values are ignored. When you change a setting, the page updates the address with `history.replaceState`, without adding history entries. **Copy link** copies the current settings and text. The keys `text`, `hand`, `handedness`, `accents`, `dots`, `tbars`, `crossbar`, `position`, `paper` and `speed` mean the same as on [the model gesture](#model-gesture). The cursive player adds `both` to `handedness` and calls the paper kind `ruling`.

### Cursive player (`/cursive/`)

| Key | Values |
| --- | --- |
| `text` | URL-encoded text, with `%0A` for new lines. Up to 128 characters, or 2000 with `fullscreen=1`. `text=` opens a blank sheet. Without `text`, the page keeps its default text. |
| `hand` | `everyday`, `connected`, `anglaise`, `ronde`, `manuscript`, `ecole`, `anglaise-1900`, `traditionnelle`, `eduscol-2013-a`, `eduscol-2013-b` (`ecriture-a` and `ecriture-b` also work) |
| `handedness` | `right`, `left` or `both` for Compare. `view` is an alias. |
| `position` | `below`, `beside`, `above` |
| `crossbar` | `auto`, `ltr`, `rtl` |
| `paper`, `angle` | Paper rotation, clockwise from −90 to 90, and pen angle from −180 to 180, in whole degrees |
| `accents`, `dots`, `tbars` | When marks are added: `letter`, `lift` or `word` |
| `slant`, `width`, `variation`, `spacing`, `join` | Pen settings within their slider ranges. Each defaults to the hand's preset. |
| `pressure` | `min,max`, each from 0 to 1, with `min` ≤ `max`. Pressure sets the stroke width. |
| `capitals` | `sentence`, `word`, `always`, `never` |
| `lift`, `nib`, `cursive`, `pencursor` | `1` or `0`: lift before round letters, show the pen during replay, Cursive input, pen cursor |
| `typing`, `paste`, `erase` | `1` or `0`: animate typing, paste and erasing |
| `ruling` | `plain`, `lines`, `seyes`, `squares` |
| `format`, `zoom` | `continuous`, `a4`, `notebook`. `zoom` is `page` or `width` for page formats. |
| `speed`, `autoplay` | Replay speed `0.25`, `0.5`, `1` or `2`. `autoplay=1` replays the text once it loads. |
| `fullscreen` | `1` opens the full-screen letter |
| `overflow` | Full-screen letters taller than the screen: `page` (default), `scroll` or `fit` |

In Compare, the writer keys accept two comma-separated values for the right and left hands, such as `crossbar=ltr,rtl`. A single value applies to both. The address bar only shows the text if the page was opened with a `text` key. **Copy link** always includes it, in clear or encrypted.

**Full-screen letter.** `fullscreen=1` shows only the sheet, with the chosen paper and page size, and a small bar to pause, replay, go full screen or exit. Esc also exits. Browsers allow real full screen only after a tap, so the bar offers **Full screen** when needed. With `autoplay=1` the pen writes the letter line by line and the sheet scrolls or turns pages as it goes. Reduced motion shows the finished letter at once. With `text=` the blank sheet is ready for typing and the pen writes as you type. **Full-screen link** copies such a link for the current text and settings.

Lines always wrap at the sheet width, between words, and only break a long word without spaces as a last resort. The letter never scrolls sideways. `overflow=` chooses what happens when the letter is taller than the screen:

- `page`, the default: the letter is laid out on sheets shaped like the window, with margins and the chosen ruling. With `format=a4` or `notebook` it uses those pages instead. When the pen reaches the bottom of a sheet, the next one fades in and writing continues. A small indicator shows the sheet, such as « 1 / 3 ». Use ← and →, PageUp and PageDown, a swipe or the ‹ › buttons to move between sheets. Turning a sheet pauses the pen.
- `scroll`: one continuous roll. While the pen writes, its line stays in the upper third of the screen, like a teleprompter. When it stops, scroll freely.
- `fit`: the writing shrinks until the whole letter fits on one sheet, down to an x-height of 6 CSS pixels. If it still does not fit, the letter falls back to pages and says so in the bar.

Writing on window-shaped sheets keeps an x-height of 9 to 16 CSS pixels, depending on the window width. Resizing or rotating the screen lays the letter out again at the same letter, still playing or paused.

**Encrypted text.** Tick **Encrypt the text** before copying a link to move the text into the URL fragment, `#c=…`. Browsers never send the fragment to the server. Settings stay in the query.

- **Key in the link**, `#c=…&k=…`: `k` is a random 256-bit AES key, in base64url. Anyone holding the link can read the text. The server, referrers and analytics never see it.
- **Passphrase**, `#c=…` only: the page asks for the passphrase. A wrong passphrase shows an error and nothing is drawn. A weak passphrase can be guessed offline, so share it separately.

`c` is base64url without padding of one version byte (1), one flag byte (1: deflate-raw compressed, 2: passphrase), a 16-byte salt, a 12-byte IV and the AES-256-GCM ciphertext with its tag. The first 30 bytes are authenticated as additional data. The text is compressed with `CompressionStream("deflate-raw")` when that is available and shorter. Passphrase keys use PBKDF2-SHA-256 with 600 000 iterations and the salt. Payloads over 16 384 characters, or over 32 KB once decompressed, are rejected. Decrypted text never goes into the query or into storage. The address keeps the encrypted fragment until you edit the text, then drops it. `cursive/secret.js` implements the format, and `cursive/build/secret.cjs` tests it in Node.

### Recognition demo (`/recognition/demo/`)

| Key | Values |
| --- | --- |
| `lang` | `en` or `fr`, the recognition language. Without it, the language follows the interface. The address keeps `lang` only when the page was opened with it. A language chosen on the page lasts for the tab session. |
| `type` | `auto`, `text`, `number`, `alphanumeric`, `inline-math`, `formula` |
| `debug` | `1` or `0` shows or hides the debug panel for this visit, without changing the remembered choice |

**Copy link** always includes the language. Your ink is never part of a link.

### Evaluate recognition (`/recognition/evaluate/`)

| Key | Values |
| --- | --- |
| `lang` | `en` or `fr`, the recognition language and the language of the drawn prompts. Without it, the language follows the interface until you choose one. |
| `set` | `mixed`, `letters`, `words`, `sentences`, `numbers` or `symbols`. `maths` is reserved for the formula reader and ignored for now. |
| `size` | `10`, `20` or `40` prompts. |
| `seed` | An integer from 0 to 2³²−1: draws the same prompts again. |

Changing a choice on the page writes `lang`, `set` and `size` to the address and drops the seed, so the next run draws new prompts. **Write the same prompts again**, under the results, links to the run's four keys. `?local` uses the local bundle, as on the demo.

The Capture page accepts the same `lang`, `size` and `seed` keys with `list=<category>` or `list=mixed`.

### Guide size (`xheight`)

The demo, Capture and Evaluate also read `xheight=16` to `96`: the lowercase height of the pad's guides in CSS pixels, for this visit, without changing the remembered choice. See [Pad toolbar and guide size](#pad-toolbar-and-guide-size).

### Pad toolbar and guide size

Every pad page (Demo, Capture words and maths, Evaluate, Adapt) has the same toolbar under the pad: **Undo stroke** (Ctrl+Z or Cmd+Z outside text fields), **Clear**, the guide size, then the page's own actions. **Clear** removes the current sample's ink, drops a reading still pending for it and resets its result.

**Lowercase height** sets the x-height, the distance from the baseline to the dashed midline, from 16 to 96 CSS pixels in steps of 2, with − and +, a slider and the presets Small (32), Medium (56) and Large (80). **Default** keeps the responsive pad: x-height 26 % of `clamp(190px, 23vw, 350px)`, 49 to 91 px. The pad has one line, so there is no separate line height: the pad's height follows the x-height with fixed ratios (midline at 44 %, baseline at 70 %, so 1.69 x-heights of ascender room and 1.15 of descender room). The choice is kept in `localStorage` for every pad page. The guides redraw at once; ink already on the pad is never rescaled, only the guides move under it, and a short note says so.

Each exported sample records the guides it was written on, in the ink's coordinates: `"guides": { "xHeight", "lineHeight", "baselineY", "unit": "CSS px" }` in Capture (words and maths), Evaluate and Adapt ZIP manifests. The field is optional. Recognition normalises from the ink and does not use it.

## Handwriting recognition demo

The [demo](http://127.0.0.1:8000/recognition/demo/) and [writer adaptation pilot](http://127.0.0.1:8000/recognition/adapt/) run recognition in browser workers. Both use the bundle directory in `recognition/demo/model.js`.

The published pages load the [M2.8 preview model with the M2.7g maths LM](https://huggingface.co/InkCommons/inkcommons-recognition-preview/tree/m2.8-preview) from the Hugging Face Hub, pinned to its commit in `recognition/demo/model.js`. For local development, download the same files into the ignored directory. Keep the weights and language models out of Git.

```sh
just fetch-model
```

`tools/fetch-model.sh` downloads the weights, alphabet and language models at the commit pinned in `recognition/demo/model.js` and checks the SHA-256 of each file. Files already present are only checked. Update its revision and hashes together with `model.js`.

For the **Formula (maths)** type, `just fetch-model` also downloads the M8.11 maths models into `recognition/demo/model/math/`: `pairs.safetensors`, `pairs.alphabet.txt`, `context.safetensors` and `context.alphabet.txt`, at the Hub commit and with the SHA-256 values pinned in `recognition/demo/model.js`.

Open [the local demo](http://127.0.0.1:8000/recognition/demo/?local) or [local adaptation pilot](http://127.0.0.1:8000/recognition/adapt/?local) with the server running. The `?local` flag uses the ignored directory. The demo starts in the interface language. Changing **Language** rereads the ink and remembers your choice for the tab session.

The demo loads each language model on first use. The adaptation pilot loads both when you start so you can switch lists offline. Each worker reuses the weights, alphabet and compiled WebAssembly across languages. Both workers explicitly set beam width 4, language model order 4, weight 0.35, word bonus 1.5 and character bonus 1.0. Scores are relative to the candidates returned by each reader. The demo's **Read as** menu sets the recogniser's `outputType`: Automatic (default), Text, Number, Alphanumeric or Inline maths. Number ignores the language model and uses the wrapper's defaults without it (beam 16). Alphanumeric and Inline maths use the maths language model `lm/math-5.lm` (2.8 MB) with the wrapper's defaults for it (beam 16, order 5, weight 0.35, character bonus 0.5). The demo downloads it the first time you pick one of them, and one reader serves both languages. If it cannot load, they read without a language model. Changing it rereads the ink.

### Formula (maths)

**Formula (maths)** (« Formule (maths) ») reads a two-dimensional formula, with exponents, indices, fractions and roots, using the separate [maths module](https://github.com/InkCommons/inkcommons-recognition/blob/main/crates/wasm/README.md#maths) of InkCommons Recognition (M8.10, [ADR 0033](https://github.com/InkCommons/inkcommons-recognition/blob/main/docs/adr/0033-wasm-math-module.md)) and the M8.11 stroke model. **Inline maths** stays for maths written on a text line, read by the line model. The demo shows the best reading as native MathML with its LaTeX, then up to five candidates with their scores. All the strokes on the pad form one formula. There is no model gesture for formulas.

The demo downloads `math.wasm` (about 740 kB) and the two models (about 850 kB) the first time a formula is read, and checks the SHA-256 of each model against `recognition/demo/model.js` before use. The published page loads them from `math/` in the Hub repository at the commit of tag `m8.11-math-preview`. The models were trained on synthetic engine ink only. A preview notice says so next to the type, with the [M8.11 results on 40 real formulas](https://github.com/InkCommons/inkcommons-recognition/blob/main/eval/reports/m8.11-real-gap.md) (4 read exactly, 9 with at most two errors) (the model card is `math/README.md` at that tag) and to the [maths capture mode](http://127.0.0.1:8000/recognition/capture/?list=math), which collects real formulas for evaluation.

In debug mode, a formula shows a box and its label for each symbol of the best reading, with arrows for superscript, subscript, above, below and inside, and a dotted line between symbols on the same baseline. Below the pad, the panel lists the relations, the score and alternatives of each symbol, unassigned strokes, the model and the reading time.

**Debug mode**, off by default and remembered on this device, asks the recogniser for its [debug output](https://github.com/InkCommons/inkcommons-recognition/blob/main/docs/adr/0029-recognition-debug-output.md) and shows how the best reading was built. Coloured boxes over the pad frame the ink of each letter. A dashed outline and an arrow show an accent, dot or bar written late and read with another letter. Below the pad, the normalised ink shows baseline, x-height and slant lines, labelled as display estimates the model does not use. A strip shows one column per network frame, with the probability of the most likely character and of blank; pointing at a frame or using its slider highlights its ink. A table breaks each candidate's score into optical and language terms, followed by the model, decoder settings and time per stage. Turning the mode on does not change readings or scores.

### Adapt to my handwriting

Choose English or French and agree to start. Switching **Prompt list** changes the language model and clears the pad for the first word of the new list. Your adapter, progress and undo history stay in the same run.

Write the word and pause. The adapted reader checks the prompt exactly after Unicode NFC normalisation, including case and accents. If it reads correctly, choose **Next word**. Otherwise choose **Learn this word**, **Rewrite** or **Skip**. If your ink differs from the prompt, choose **I wrote something else** and correct the text before teaching.

Learning updates only the private adapter’s output layer and immediately reads the same ink again. You can teach up to 28 words per run. **Undo last learning** reverses the most recent lesson once. Progress counts the first reading of each prompt once, even if you rewrite it. The recent rate uses up to 10 tried words. Open **Details** for both readings and scores. Under **Your adapter**, **Reset to base** clears the adapter in memory and progress, then shows the original reading of the same ink.

Your ink, text and adapter stay on this device and are never uploaded. **Save on this device** stores an adapter derived from your handwriting in IndexedDB, with one previous copy. Anyone using the same browser profile and scripts on this origin can access saved adapters. **Load saved adapter** and **Import .icwa** restore the output layer for a matching model and start a fresh run. Adapters made for an earlier preview model are refused with an explanation; teach again or rebuild from kept examples. The file contains no strokes, transcripts or undo history. Keep downloads private and import only trusted files. **Delete adapters** ends active sessions and removes both snapshots for every model saved by the pilot. Delete downloads separately.

### Review examples and rebuild

**Keep my learned examples on this device so I can review them** is off by default. Turning it on stores that choice and your examples in IndexedDB across sessions. Each successful lesson keeps the original strokes, timing, pressure, pointer types, prompt, confirmed reference, language, session-relative time and base reading with its model and decoder settings. Undo reverses the lesson in the reader. Remove the example separately if needed.

**Import ZIPs** accepts one or more capture or collection exports from the same writer. Imports stay in memory while retention is off. Imported readings and creation times are unknown. Matching ink and text keep the existing selection and add an excluded copy for review. Different active labels for identical normalised ink block rebuilding until you correct the references or exclude a copy. Language, word and misread filters affect only the view. **Export ZIP** writes included examples for one list and device at a time. ZIPs contain identifying handwriting and references. Local readings, times of creation, hashes and flags stay out of the archive.

After **Agree and start**, **Rebuild adapter** compares the base with a fresh adapter using 2–256 included examples. One fifth, rounded up, is held out for testing. The worker uses one epoch, seed 1729 and learning rate 0.003. Both readers use greedy decoding without language models for the comparison. The rebuilt reader must increase exact matches or reduce character errors without worsening either measure. Otherwise, using it requires a warning override. These scores apply to this selection, and repeated words can occur in both sets. **Use this adapter** starts a fresh guided run. Saving and exporting remain separate choices.

Use a private browser profile. Other users of the profile and scripts on the same origin can access saved examples and adapters. The browser may evict them. Deleting any example resets adaptation and removes all saved pilot adapters and backups across model revisions because snapshots carry no sample history. **Delete all examples** clears the collection and keeps the retention setting. Turning retention off also stops adaptation across tabs. Original ZIPs and downloads remain under your control.

The following Playwright checks use synthetic ink and require the local bundle. `just check-model` fetches the model, with the maths models for `formula.cjs`, and runs all of them. CI runs the same recipe in its `model-checks` job, with the model cached per Hub revision and its hashes checked on every run. They exercise download failure and retry, offline recognition, digits in Number mode, the maths language model in Inline maths, formulas in the Formula type, the debug panel, adaptation, adapters for an earlier model, file transfer and IndexedDB across tabs.

```sh
node recognition/build/check.cjs http://127.0.0.1:8000/
node recognition/build/digits.cjs http://127.0.0.1:8000/
node recognition/build/maths.cjs http://127.0.0.1:8000/
node recognition/build/formula.cjs http://127.0.0.1:8000/
DEBUG_SHOTS=/tmp/debug-shots node recognition/build/debug.cjs http://127.0.0.1:8000/
node recognition/build/adapt.cjs http://127.0.0.1:8000/
COLLECTION_SHOTS=/tmp/collection-shots node recognition/build/collection.cjs http://127.0.0.1:8000/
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

`recognition/build/formula-ui.cjs` checks the Formula option, its deep link, notice and capture link without a model, and runs in CI. `recognition/build/school.cjs` checks the replay module in Node. `recognition/build/gesture-settings.cjs` checks the panel, links and storage in a browser without a model. Both run in CI.

### Rebuild recognition

To reproduce the checked-in WebAssembly and ES modules, use Rust 1.98.1 and a checkout of [InkCommons Recognition](https://github.com/InkCommons/inkcommons-recognition) containing the commit pinned in `recognition/build/rebuild.sh`. The script builds a temporary archive of that commit. The script also builds `recognition/school/school-replay.wasm` and copies `school-replay.mjs`. It builds the maths module `recognition/demo/math.wasm` and copies `math.mjs` too. The writer API is part of `recognizer.mjs`. The browser also uses `persistence.mjs` and the shared capture ZIP reader and writer in `collection.mjs`. Review `recognition/demo/notices.txt` when dependencies or model licences change.

```sh
rustup target add wasm32-unknown-unknown
ENGINE_DIR=/absolute/path/to/inkcommons-recognition sh recognition/build/rebuild.sh
```

## Evaluate recognition

Open [Evaluate recognition](http://127.0.0.1:8000/recognition/evaluate/), choose a language, a category or **Mixed**, and a run size: 10 prompts by default, 20 or 40. Answer **How are you writing?** once, then start. The page draws the prompts at random, with no repeat, from the text prompt pools (see below). **Mixed** takes every category in turn. The page loads the demo's own worker (`recognition/demo/worker.js`), so it reads with the current demo model and decoding, and each prompt with its own reading type: **Text**, **Number**, **Alphanumeric** or **Inline maths**. **Read and continue** reads the ink and records the best candidate. **Skip** leaves a prompt out of the score and the export, and **Redo the previous prompt** writes the last one again. **Stop and see results** scores what is written so far.

Results show the number of prompts read exactly, after Unicode NFC normalisation and with case and accents, and the character error rate: total edit distance over total prompt length. A line below gives the score per category, for example “letters 3/3 · symbols 1/2”. The table lists each prompt with its category next to its reading and marks those that differ. The run's seed and a link to write the same prompts again follow. The score is called low below either bar in `recognition/evaluate/score.mjs`: fewer than 70% exact, that is 7 in 10, or a character error rate above 10%. Ten prompts is a small sample, so the page says the score is rough, depends on the device and the day, and does not grade the handwriting.

**Help improve the model** opens when the score is low and stays folded otherwise. It offers two ways to help with the same ink:

- **Adapt the model on this device.** The page saves nothing, so it can't preload Adapt, whose examples live in IndexedDB only when retention is on. **Download for Adapt** writes a personal capture ZIP (anonymous, no use, no licence, not publishable) to import with **Import ZIPs** on Adapt.
- **Contribute these samples.** **Export InkML** writes a ZIP with `writeCaptureZip` from `recognition/demo/collection.mjs`, the Capture page's writer, with the same **Credit and uses** block from `recognition/consent.js` and the device category derived from the input method. The list is the run's language. Ticking **Use for evaluation** also requires the **CC BY 4.0** box, the licence that allows commercial use, and the manifest records it as on the Capture page. The page uploads nothing: with a use and the licence ticked, it offers to send the ZIP by e-mail, as on the Capture page.

Both ZIPs keep, for each written prompt, what the model read (`reading`: the text, its edit distance to the prompt as `errors`, `cer`, the model's Hub repository and commit, the output type and the decoding settings, sent by the demo worker), and a `run` summary in the manifest: ISO time, set, count, skipped prompts, exact count, character error rate, threshold, the low flag and `categories`, the count, exact count and character error rate per category. Both also record the draw (see below). These fields are optional in the format. Above both buttons, one line repeats the answer to **How are you writing?**, for example “Written with: graphics tablet without a screen · Change”. **Change** opens the same control there; there is no second question.

Ink and readings stay in the tab and nothing is stored until a download. A maths set is reserved in `recognition/evaluate/sets.js` for the demo's formula reader. It will also need the maths capture export.

The check replaces the demo worker with a stand-in, so it runs offline and in CI. It covers seeded draws (the same seed gives the same prompts), a mixed good run with its per-category breakdown, a bad run with wrong ink, the threshold message in both languages, the input method summary and the pen-as-mouse hint, deep links, and ZIPs whose manifest has the same structure as a Capture export and that Adapt can read.

```sh
node recognition/build/evaluate.cjs http://127.0.0.1:8000/
```

## Offline handwriting capture

Open [Capture handwriting](http://127.0.0.1:8000/recognition/capture/), choose prompts drawn at random (a category or **Mixed**, a language and 10, 20 or 40 prompts), a fixed French or English list, a custom list or maths formulas, answer **How are you writing?** and agree to local recording. The page needs no model or network after loading. Edit **Reference** to match what you wrote before choosing **Confirm**. You can export partway through a list. Reloading or closing the tab clears the session. **Delete everything on this device** clears the current session, custom prompts and export choices. Downloads remain under your control.

Before export, **Credit and uses** asks how to credit you and which uses you allow. **Anonymous** is preselected and stores no name. **With a name or pseudonym** shows a field for a name of your choice, never checked as a real name. **Use for evaluation** and **Also allow training models** are optional and unticked, and export never requires either. With neither ticked the ZIP is a personal export, for example for the adaptation page, and the page says it is not a contribution. Training can only be ticked together with evaluation. An unticked **CC BY 4.0** box follows: the licence that allows any use, including commercial. Ticking a use requires it, so every contribution carries the licence. Only a ZIP with evaluation and the licence ticked counts as a contribution. The block explains that handwriting can identify you even without a name, and how to contribute. The choices follow the volunteer protocol (M1.5) and ADR 0025 in InkCommons Recognition.

Collection is open by e-mail: the site has no server and uploads nothing. After an export with a use and the licence ticked, **Send your contribution** offers **Send by e-mail**, a `mailto:` link to `s.celles+inkcommons@gmail.com`, the address the maintainer chose to publish. The address also appears as text. The subject is `[InkCommons] Contribution – <kind> – <date>` in every language, where the kind is `words`, `maths`, `evaluate words` or `evaluate numbers` and the date is local, `YYYY-MM-DD`. The body, in the interface language, reminds the writer to attach the downloaded ZIP, because a mailto link can't attach files, and repeats the file name, sample count, licence, uses and credit. The block says who receives the samples (the maintainer), how they are used (the ticked uses, under CC BY 4.0), that publishing a dataset is decided separately, how to withdraw (reply to the same address: anything not yet used for training or published is removed) and that e-mail passes through the writer's provider and Gmail. Without a use or the licence, the block only says the ZIP is a personal export. Any change of choice hides it until the next export. `createSend` in `recognition/consent.js` serves the Capture (words and maths) and Evaluate pages. Adapt's exports carry no licence, so its consent block says they stay personal.

The uncompressed ZIP contains one [profile v1](https://github.com/InkCommons/inkcommons-recognition/blob/main/docs/spec/inkml-profile.md) InkML file per confirmed word, a headerless `refs.tsv` for `inkrec score` (sample ID, tab, confirmed text) and `manifest.json`. The version 2 manifest records the original prompt, correction flag, language (`und` for custom lists), device category derived from the input method, pointer type per stroke, pressure range, a `contributor` object with the credit, any name in NFC and the allowed uses, and `publishable`. When the CC BY 4.0 box is ticked it also has `licence: { id: "CC-BY-4.0", url, accepted: true }`, as in the maths capture. `publishable` is true only with the licence and evaluation. A ZIP without `licence` is not publishable: personal exports, Adapt exports and version 2 ZIPs written before the field. The field is optional, so the version stays 2. Adaptation reads all of them, and version 1 ZIPs, as personal exports with no uses. Its own exports carry no licence. See ADR 0025 in InkCommons Recognition. Coordinates use the original pad’s CSS pixels. Time starts at zero for each word in milliseconds and includes pen lifts. Force is the pressure reported by the browser, which can be a default on devices without pressure sensing.

**How are you writing?** is asked once, at setup, on the Capture (words and maths), Evaluate and Adapt pages, from `recognition/input-method.js`: finger on a touch screen, stylus on the screen (tablet, phone, pen display or 2-in-1 laptop), graphics tablet without a screen, mouse, trackpad or other. The page preselects a guess from the screen: before any stroke, `(pointer: coarse)` suggests a finger, otherwise a mouse. Strokes refine the guess shown: a pen on a touch screen (`navigator.maxTouchPoints` or `(any-pointer: coarse)`) is a stylus on the screen, a pen without one a graphics tablet, touch a finger and mouse events a mouse. **Start** stays disabled until the writer confirms the guess or picks another method. The answer serves every export of the session: the export block shows it on one line with **Change**, which opens the same control. A method that does not match the pointer types shows a hint but does not block export. **Other** asks for a few words, without personal or brand information. The manifest records `input: { method, detail (other only), guessed }`, and the device category (`phone`, `tablet`, `computer` or `unspecified`) is derived from it: a graphics tablet, mouse or trackpad is a computer, a finger or stylus on the screen a phone below 600 CSS pixels on the screen's short side and a tablet otherwise. The page names no brand and asks for no device model. ZIPs without `input` read as method `unknown`. Adapt records the answer with each learned example, groups exports by language, device and method, keeps an imported method when every exported sample shares it, and drops imported readings.

When the answer is a graphics tablet or a stylus on the screen but strokes reach the browser as mouse input, a hint appears under the pad from the first such stroke and, on Capture and Evaluate, next to the exports: “Your pen strokes are reaching the browser as mouse input, so pressure is lost. Check your tablet driver settings (pen mode, absolute mode), or reconnect the tablet, then reload.” It never blocks. Each sample of a word or maths ZIP also records `pressure: { min, max }` next to `pointerTypes`, taken from the force channel of its ink while writing, so a flat pressure is visible without opening the InkML. Lift points are left out: points with pressure 0, which the browser reports when no button is pressed (`buttons == 0`), as at the pen-up point ending each stroke. Ink with only such points gives 0 to 0. Readers recompute it from the ink with this rule, also for older ZIPs, and accept a stored range written with the earlier definition that kept lift points.

### Text prompt pools

`recognition/text-prompts.js` is generated by `inkrec text-prompts` from `data/prompts/text-v2/` in InkCommons Recognition, the source of truth (CC0, written for the project), by `recognition/build/rebuild.sh`. Do not edit it by hand. It holds five categories, each with English and French prompts and a reading type: letters (lower case, capitals, accented letters and confusable pairs), words, short sentences with punctuation, digits and numbers (decimals, negatives, thousands, dates, times, percentages, money) and symbols and codes. Every character is in the alphabet of the pinned model; prompts outside it stay in a future pool the pages never offer. `recognition/draw.js` draws a run with a seeded generator (Mulberry32 and a Fisher–Yates shuffle) and no repeat. A drawn ZIP records `draw: { pool, version, sha256, category, seed, count, ids }` and, per sample, `promptId`, `category` and `outputType`. All are optional, so older ZIPs stay valid.

Run the check with Playwright and Python 3. Set `CAPTURE_ZIP=/tmp/capture.zip` to keep the synthetic download for reader tests.

```sh
node recognition/build/capture.cjs http://127.0.0.1:8000/
```

### Maths formulas

Choose **Maths formulas** in the list, then a **Formula set**: **Set 2 (dev)**, the default, **Set 1 (test)**, the M8.11 held-out list, or **Set 3 (test)**, the M8.11b held-out list. `?set=2`, `?set=1` or `?set=3` opens maths mode on that set. Each set has 40 different formulas over the same families: equations, fractions, powers, roots, sums, integrals, limits, functions, Greek letters and physics with units. Each prompt is shown in native MathML with its canonical LaTeX underneath. There is no reference field: the truth is the prompt's canonical LaTeX. Tick **I wrote this formula as shown** to enable **Confirm**, or use **Clear** to rewrite it, or **Skip**. Confirmation is per formula, not per symbol, for now.

The export block adds an unticked **CC BY 4.0** box, the licence that allows any use, including commercial. Only a ZIP with this licence and **Use for evaluation** both ticked is marked publishable. Otherwise the page says it is a personal export. Publishable formulas are still published only with the maintainer's explicit go. The ZIP, `inkcommons-math-capture-set2-dev.zip`, `inkcommons-math-capture-set1-test.zip` or `inkcommons-math-capture-set3-test.zip`, holds `formula-0001.inkml` and so on in the same capture profile with `truth` (canonical LaTeX) and `prompt` (prompt ID) annotations, a `refs.tsv` of ID, prompt ID and LaTeX, and a `manifest.json` with the prompt list name, version and hash (the loader splits by version: lists 1 and 3 are test, list 2 is dev), the `contributor` object, the `licence` choice and the `publishable` flag. The format and the loader are described in [math-capture.md](https://github.com/InkCommons/inkcommons-recognition/blob/main/docs/data/math-capture.md).

`recognition/capture/math-prompts.js` (set 1), `math-prompts-v2.js` (set 2) and `math-prompts-v3.js` (set 3) are generated in InkCommons Recognition from `data/prompts/math-v1.toml`, `math-v2.toml` and `math-v3.toml`:

```sh
cargo run --locked -p inkcommons-eval -- math-prompts data/prompts/math-v1.toml \
  ../inkcommons.github.io/recognition/capture/math-prompts.js
cargo run --locked -p inkcommons-eval -- math-prompts data/prompts/math-v2.toml \
  ../inkcommons.github.io/recognition/capture/math-prompts-v2.js
cargo run --locked -p inkcommons-eval -- math-prompts data/prompts/math-v3.toml \
  ../inkcommons.github.io/recognition/capture/math-prompts-v3.js
```

Run the check with Playwright and Python 3. Set `MATH_CAPTURE_ZIP=/tmp/math.zip` to keep the publishable synthetic download.

```sh
node recognition/build/math-capture.cjs http://127.0.0.1:8000/
```

## Rebuilding the cursive page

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
```

## Comparing gestures

Open [the comparison](https://inkcommons.github.io/cursive/#compare) to see the first t in *petite*. Use **Watch a t-bar in slow motion** to step through the bars, or drag the time slider. Each writer has separate pen angle, paper rotation, position and t-bar controls. The five letter styles and the main pen settings are shared.

Under **Pen settings**, each writer independently schedules accents and cedillas, dots on i and j, and lowercase t bars. Choose **After the letter**, **At the next lift** or **At the end of the word**. A natural lift can occur inside a word. During live typing, a 620 ms pause also lets the writer finish pending marks. Try “Émilie écrit vite” with different settings, then replay it to follow the exact order of the strokes.

The leftward and rightward strokes are illustrative presets. Writers with the same mark settings share one timeline. Different settings preserve the individual stroke orders. Select an individual writer to use that writer's own timing.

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

## Writing systems

The [interactive study](https://inkcommons.github.io/cursive/writing-systems/) loads its own module. It runs locally in the browser. The French player keeps its existing engine. The study has 16 examples, including mixed-direction text and vertical columns. Script coverage is partial.

The study uses [InkCommons Cursive f4fa4d8](https://github.com/InkCommons/inkcommons-cursive/tree/f4fa4d87695fff1c3460201e597ca9e510cda420) and Rust 1.98.1. From a clean checkout of that revision, build the WebAssembly module with the following commands.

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

The Obsidian comparison uses captures of a synthetic note in Obsidian 1.15.1 on Linux. They show regular text, full cursive, headings and tables left in type, and that mixed setting with experimental Seyès ruling. Check the stable plugin version before changing the availability labels. The downloadable circuit is the unmodified editable SVG from the full example vault.

## Font generator

Open [Font generator](http://127.0.0.1:8000/cursive/fonts/) to edit a preset, preview the result on Seyès paper and download a static TrueType font. The URL fragment holds the preset and overrides, including the family and style names. Specimen text stays in the browser. The player and font generator use independent Wasm binaries.

The Capitals menu changes both the preview and the downloaded font. Écriture A and B use plain capitals by default. Other presets use ornate capitals. A manual selection follows you across presets and shared links until you choose **Reset to preset**. In **Ornate at word starts** mode, enable contextual alternates (`calt`) in your application to get a decorated P followed by plain ARIS in PARIS.

The worker uses Rust 1.98.1 and InkCommons Cursive revision `26565d8f125bac05e7a791ab9784c088a0c5d2e9`. The build reads the pinned commit directly from a local checkout, with a locked dependency graph and remapped paths. To update, pin a new revision in cursive/build/rebuild-fonts.sh, update it here and rebuild the committed module. Review `cursive/fonts/notices.txt` when dependencies change. The engine is MIT licensed and the generated fonts contain the SIL Open Font License 1.1.

```sh
rustup target add wasm32-unknown-unknown
ENGINE_DIR=/absolute/path/to/inkcommons-cursive-fonts sh cursive/build/rebuild-fonts.sh
node cursive/build/fonts.cjs http://127.0.0.1:8000/
```

Set `ALL_FONTS=1` to test every preset or `FONT_IMAGES=/tmp` to capture desktop light, desktop dark and mobile screenshots.
