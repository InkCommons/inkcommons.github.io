#!/bin/sh
set -eu
cd "$(dirname "$0")"
engine=${ENGINE_DIR:-../../../inkcommons-recognition}
# InkCommons Recognition main after #153 (M4.5 recognition debug output, ADR 0029),
# which follows #146 (M2.7b output types, 133-class alphabet, ADR 0028) and #148.
revision=a30502a6c5ff38a8f85449e6d69e6cb2c8018c3e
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
