#!/bin/sh
set -eu
cd "$(dirname "$0")"
engine=${ENGINE_DIR:-../../../inkcommons-cursive}
revision=8206b3138b76ae86733852279d5627c3372d7469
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
    # Split the largest dependencies into smaller compilation units.
    cargo build --config profile.release.package.read-fonts.codegen-units=16 --config profile.release.package.write-fonts.codegen-units=16 --locked --release --example font_web --no-default-features --features font --target wasm32-unknown-unknown
)
cp "$tmp/target/wasm32-unknown-unknown/release/examples/font_web.wasm" ../fonts/engine.wasm
chmod 644 ../fonts/engine.wasm
