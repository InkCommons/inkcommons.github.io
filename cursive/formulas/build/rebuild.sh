#!/bin/sh
# Rebuild the formula engine (inkcommons-cursive's formula_web bridge) at the
# pinned revision, then refresh engine/SHA256SUMS. Needs Rust with the
# wasm32-unknown-unknown target. ENGINE_DIR points at an inkcommons-cursive
# clone that has the revision.
set -eu
cd "$(dirname "$0")"
engine=${ENGINE_DIR:-../../../../inkcommons-cursive}
revision=41b1dea532b47dd0a60bc7a10f31aa713d564666
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
git -C "$engine" archive "$revision" src examples LICENSE Cargo.toml Cargo.lock > "$tmp/engine.tar"
tar -xf "$tmp/engine.tar" -C "$tmp"
cat >> "$tmp/Cargo.toml" <<'TOML'

[profile.release]
opt-level = "s"
lto = true
codegen-units = 1
panic = "abort"
TOML
(
    cd "$tmp"
    export RUSTFLAGS="--remap-path-prefix=$tmp=engine --remap-path-prefix=${CARGO_HOME:-$HOME/.cargo}=registry -Cstrip=symbols"
    cargo build --locked --release --example formula_web --no-default-features --target wasm32-unknown-unknown
)
cp "$tmp/target/wasm32-unknown-unknown/release/examples/formula_web.wasm" ../engine/formula.wasm
cp "$tmp/LICENSE" ../engine/LICENSE
echo "$revision" > ../engine/REVISION
chmod 644 ../engine/*
(cd ../engine && sha256sum formula.wasm LICENSE REVISION > SHA256SUMS)
