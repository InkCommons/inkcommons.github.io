#!/bin/sh
set -eu
cd "$(dirname "$0")"
engine=${ENGINE_DIR:-../../../inkcommons-cursive}
revision=4a2259126aa885604786e127d58437106a3b314b
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
# The engine now has a crate dependency, so build the bridge with Cargo.
git -C "$engine" archive "$revision" src examples LICENSE Cargo.toml Cargo.lock > "$tmp/engine.tar"
tar -xf "$tmp/engine.tar" -C "$tmp"
cp web.rs "$tmp/examples/player_web.rs"
cat >> "$tmp/Cargo.toml" <<'TOML'

[[example]]
name = "player_web"
crate-type = ["cdylib"]

[profile.release]
opt-level = "s"
lto = true
codegen-units = 1
panic = "abort"
TOML
(
    cd "$tmp"
    export RUSTFLAGS="--remap-path-prefix=$tmp=engine --remap-path-prefix=${CARGO_HOME:-$HOME/.cargo}=registry -Cstrip=symbols"
    cargo build --locked --release --example player_web --no-default-features --target wasm32-unknown-unknown
)
cp "$tmp/target/wasm32-unknown-unknown/release/examples/player_web.wasm" ../engine.wasm
cp "$tmp/LICENSE" ../
chmod 644 ../engine.wasm
