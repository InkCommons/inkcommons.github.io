#!/bin/sh
# Rebuild the browser recogniser (recognizer.wasm and recognizer.mjs) from a
# pinned InkCommons Recognition commit, with its own scripts/build-wasm.sh:
# line reading, test-time augmentation and page analysis and editing in one
# module (ADR 0050), the wasm Cargo profile and the pinned Binaryen 133
# wasm-opt (Apache-2.0, a build tool; its archive is checked by SHA-256 and
# cached in ~/.cache/inkcommons). math.wasm, math-279.wasm, the school player
# and collection.mjs are not built here; see rebuild.sh and ownership.txt.
# --dry-run lists the files the script writes and exits.
#
# Same toolchain, same revision: same bytes. Paths are remapped so the module
# does not depend on the build directory.
set -eu
cd "$(dirname "$0")"
script=rebuild-recognizer.sh
outputs="
recognition/demo/recognizer.wasm out/recognizer.wasm
recognition/demo/recognizer.mjs out/recognizer.mjs
"
. ./outputs.sh
check_outputs
if $dry_run; then exit 0; fi
engine=${ENGINE_DIR:-../../../inkcommons-recognition}
# InkCommons Recognition main after #396 (one module with the page API,
# 1,000,000-byte budget) and #391 (TTA for final readings, ADR 0053).
revision=7115178b41daa7a6de4468b5154e961e3939ae36
toolchain=1.98.1
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
git clone -q --no-checkout "$engine" "$tmp/src"
git -C "$tmp/src" -c advice.detachedHead=false checkout -q "$revision"
(
    cd "$tmp/src"
    export RUSTUP_TOOLCHAIN=$toolchain
    export RUSTFLAGS="--remap-path-prefix=$tmp/src=engine --remap-path-prefix=${CARGO_HOME:-$HOME/.cargo}=registry"
    ./scripts/build-wasm.sh "$tmp/out" >/dev/null
)
put_outputs "$tmp"
grep -E '^(rustc |recognizer: |wasm_gzip_bytes=)| recognizer\.(wasm|mjs)$' "$tmp/out/build.txt"
