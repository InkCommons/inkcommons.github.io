#!/bin/sh
# Rebuild initials/engine/ from a pinned commit of InkCommons Initials.
# Needs Rustup (the archive pins Rust in rust-toolchain.toml), Git, wasm-bindgen
# 0.2.130 and sha256sum. ENGINE_DIR may name a local clone that has the commit;
# otherwise the commit is fetched from GitHub into a temporary directory.
set -eu
cd "$(dirname "$0")"
# InkCommons Initials main after #1: ornamented_with (one switch per ornament
# family) and ductus_inkml_all (the whole alphabet in one pass) in src/wasm.rs.
revision=25e43d62e2210b38b5a7b948e6a244499d816a22
bindgen=0.2.130
[ "$(wasm-bindgen --version)" = "wasm-bindgen $bindgen" ] || {
    echo "wasm-bindgen $bindgen is required" >&2
    exit 1
}
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
engine=${ENGINE_DIR:-}
if [ -z "$engine" ]; then
    engine="$tmp/repo"
    git init -q --bare "$engine"
    git -C "$engine" fetch -q --depth 1 https://github.com/InkCommons/inkcommons-initials "$revision"
fi
git -C "$engine" archive "$revision" src data examples/B-azur-42.svg Cargo.toml Cargo.lock rust-toolchain.toml LICENSE LICENSES > "$tmp/engine.tar"
mkdir "$tmp/src"
tar -xf "$tmp/engine.tar" -C "$tmp/src"
(
    cd "$tmp/src"
    # Match the recognition engine: LTO and stripped symbols, no Binaryen pass.
    export CARGO_PROFILE_RELEASE_LTO=true CARGO_PROFILE_RELEASE_STRIP=symbols
    export RUSTFLAGS="--remap-path-prefix=$tmp/src=engine --remap-path-prefix=${CARGO_HOME:-$HOME/.cargo}=registry"
    cargo build --locked --release --lib --target-dir target --target wasm32-unknown-unknown
    wasm-bindgen --target web --out-dir out --out-name initials --no-typescript \
        target/wasm32-unknown-unknown/release/inkcommons_initials.wasm
)
out=../engine
rm -f "$out"/*
cp "$tmp/src/out/initials.js" "$tmp/src/out/initials_bg.wasm" "$out/"
cp "$tmp/src/data/alphabets/lombardes/ductus.json" "$out/lombardes.json"
cp "$tmp/src/examples/B-azur-42.svg" "$out/"
cp "$tmp/src/LICENSE" "$out/LICENSE.txt"
cp "$tmp/src/LICENSES/Initialis-MIT.txt" "$tmp/src/LICENSES/OFL-1.1.txt" "$out/"
echo "$revision" > "$out/REVISION"
chmod 644 "$out"/*
(cd "$out" && sha256sum initials.js initials_bg.wasm lombardes.json B-azur-42.svg LICENSE.txt Initialis-MIT.txt OFL-1.1.txt REVISION > SHA256SUMS && chmod 644 SHA256SUMS)
ls -l "$out/initials_bg.wasm"
