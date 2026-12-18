#!/bin/sh
set -eu
cd "$(dirname "$0")"
engine=${ENGINE_DIR:-../../../inkcommons-recognition}
# InkCommons Recognition PR #146 (branch m2.7b-release): M2.7b output types, 133-class alphabet,
# writer adapters up to 256 classes (ADR 0028). Move to the merge commit once it merges.
revision=e07a47ce54aca672ce9e028365dafd382a955b42
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
git -C "$engine" archive "$revision" crates Cargo.toml Cargo.lock LICENSE > "$tmp/engine.tar"
tar -xf "$tmp/engine.tar" -C "$tmp"
(
    cd "$tmp"
    # Match scripts/build-wasm.sh without the optional Binaryen pass.
    export CARGO_PROFILE_RELEASE_LTO=true CARGO_PROFILE_RELEASE_STRIP=symbols
    export RUSTFLAGS="--remap-path-prefix=$tmp=engine --remap-path-prefix=${CARGO_HOME:-$HOME/.cargo}=registry"
    cargo build --locked --release --target-dir target --target wasm32-unknown-unknown -p inkcommons-wasm
)
cp "$tmp/target/wasm32-unknown-unknown/release/inkcommons_wasm.wasm" ../demo/recognizer.wasm
chmod 644 ../demo/recognizer.wasm
cp "$tmp/crates/wasm/js/recognizer.mjs" "$tmp/crates/wasm/js/persistence.mjs" "$tmp/crates/wasm/js/collection.mjs" "$tmp/LICENSE" ../demo/
