#!/bin/sh
set -eu
cd "$(dirname "$0")"
engine=${ENGINE_DIR:-../../../inkcommons-recognition}
# InkCommons Recognition main after #194 (M5.2b line segmentation:
# recognizer.mjs recognizeMultiline, recognize_multiline in the WASM module),
# #185 (M8.11c optional LaTeX prior in
# the maths module: math.wasm load_math_prior, math.mjs prior and
# priorWeight), after #183 (M8.11c rescoring) and #179 (M1.5 optional
# adaptedReading per sample, the reading after the personal writer head, in
# collection.mjs). #179 follows #178 (M8.11, training only), #175 (M1.5 optional per-sample
# guides, the pad's guide geometry, in collection.mjs), #173 (M1.5
# pressure range without lift points in collection.mjs), #171 (M1.5 text prompt pools
# v2: data/prompts/text-v2, generated text-prompts.js, drawn runs and
# pressure ranges in collection.mjs), #170 (input method and readings),
# #168 (CC BY 4.0 licence in word capture ZIPs) and #165 (M5.2 whole-formula
# maths regions), which added the M8.10 maths module (math.wasm, math.mjs,
# ADR 0033) to #156 (M2.7g maths LM, ADR 0032), #154 (M5.3f gesture
# settings), #153 (M4.5 debug output, ADR 0029), #146 (M2.7b output types,
# ADR 0028) and #148.
revision=9e6a863ed44b600cc4588ec4b126b85aa85e1b37
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
# The prompt generator (inkrec) embeds files from data, docs and eval.
git -C "$engine" archive "$revision" crates data docs eval Cargo.toml Cargo.lock LICENSE > "$tmp/engine.tar"
tar -xf "$tmp/engine.tar" -C "$tmp"
(
    cd "$tmp"
    # Match scripts/build-wasm.sh without the optional Binaryen pass.
    export CARGO_PROFILE_RELEASE_LTO=true CARGO_PROFILE_RELEASE_STRIP=symbols
    export RUSTFLAGS="--remap-path-prefix=$tmp=engine --remap-path-prefix=${CARGO_HOME:-$HOME/.cargo}=registry"
    cargo build --locked --release --target-dir target --target wasm32-unknown-unknown -p inkcommons-wasm
    cargo build --locked --release --target-dir target --target wasm32-unknown-unknown -p inkcommons-wasm --example school_replay
    cargo build --locked --release --target-dir target --target wasm32-unknown-unknown -p inkcommons-wasm --example math
    # The text prompt pools (data/prompts/text-v2), checked against the model alphabet.
    cargo run --locked --release --quiet --target-dir target-native -p inkcommons-eval -- \
        text-prompts data/prompts/text-v2 text-prompts.js >/dev/null
)
release="$tmp/target/wasm32-unknown-unknown/release"
cp "$release/inkcommons_wasm.wasm" ../demo/recognizer.wasm
cp "$release/examples/math.wasm" ../demo/math.wasm
chmod 644 ../demo/recognizer.wasm ../demo/math.wasm
cp "$tmp/crates/wasm/js/recognizer.mjs" "$tmp/crates/wasm/js/persistence.mjs" "$tmp/crates/wasm/js/collection.mjs" \
    "$tmp/crates/wasm/js/math.mjs" "$tmp/LICENSE" ../demo/
cp "$release/examples/school_replay.wasm" ../school/school-replay.wasm
chmod 644 ../school/school-replay.wasm
cp "$tmp/crates/wasm/js/school-replay.mjs" ../school/
cp "$tmp/text-prompts.js" ../text-prompts.js
