#!/bin/sh
set -eu
cd "$(dirname "$0")"
engine=${ENGINE_DIR:-../../../inkcommons-cursive-fonts}
revision=3ac2e358d36c251469f623300af40e454b60a51f
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
git -C "$engine" archive "$revision" src examples LICENSE Cargo.toml Cargo.lock > "$tmp/engine.tar"
tar -xf "$tmp/engine.tar" -C "$tmp"
cp fonts.rs "$tmp/examples/font_web.rs"
cat >> "$tmp/Cargo.toml" <<'TOML'

[[example]]
name = "font_web"
crate-type = ["cdylib"]
required-features = ["font"]

[profile.release]
opt-level = "s"
lto = true
codegen-units = 1
panic = "abort"
TOML
(
    cd "$tmp"
    export RUSTFLAGS="--remap-path-prefix=$tmp=engine --remap-path-prefix=${CARGO_HOME:-$HOME/.cargo}=registry -Cstrip=symbols"
    cargo build --locked --release --example font_web --no-default-features --features font --target wasm32-unknown-unknown
)
cp "$tmp/target/wasm32-unknown-unknown/release/examples/font_web.wasm" ../fonts/engine.wasm
chmod 644 ../fonts/engine.wasm
