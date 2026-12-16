#!/bin/sh
set -eu
cd "$(dirname "$0")"
engine=${ENGINE_DIR:-../../../inkcommons-cursive}
revision=eb446c7119f2b57b0952072dafa33dd21b6148c5
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
git -C "$engine" archive "$revision" src LICENSE > "$tmp/engine.tar"
tar -xf "$tmp/engine.tar" -C "$tmp"
compile() {
    rustc --edition 2021 --target wasm32-unknown-unknown -C opt-level=s \
        -C panic=abort -C strip=symbols --remap-path-prefix "$tmp=engine" "$@"
}
compile --crate-type rlib --crate-name inkcommons_cursive "$tmp/src/lib.rs" -o "$tmp/libinkcommons_cursive.rlib"
compile --crate-type cdylib -C lto --extern "inkcommons_cursive=$tmp/libinkcommons_cursive.rlib" web.rs -o "$tmp/engine.wasm"
chmod 644 "$tmp/engine.wasm"
cp "$tmp/engine.wasm" "$tmp/LICENSE" ../
