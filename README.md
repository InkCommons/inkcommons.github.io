# InkCommons website

Serve the directory over HTTP so that the cursive page can load WebAssembly.

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Open [the homepage](http://127.0.0.1:8000/) or [the cursive player](http://127.0.0.1:8000/cursive/). Type up to 128 characters and select a hand. **Open writing window** shows the same pen strokes on a separate screen. Keep the original page open to edit the text and control playback. Text and settings stay in memory.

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
```
