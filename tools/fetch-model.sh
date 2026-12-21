#!/bin/sh
# Download the pinned public preview model into the ignored directory
# recognition/demo/model/, used by the ?local pages and the model checks.
# Every file must match its SHA-256. Files already present are only checked,
# so a restored CI cache is verified too. Update REVISION, MATH_REVISION and
# the hashes together with MODEL_BASE_URL, MATH_BASE_URL and MATH_FILES in
# recognition/demo/model.js.
set -eu

FUSION_REVISION=b15ff6c2cc19a77c10d37800d5f21761564291a1
FUSION_BASE="https://huggingface.co/InkCommons/inkcommons-recognition-preview/resolve/$FUSION_REVISION"
REVISION=c864e49dde807e672387cb8f9a6e5f5ab3cf75cf
# The M8.11d maths models under math/ (tag m8.11d-math-preview) and the
# unchanged M8.11c LaTeX prior next to them, for the Formula type.
MATH_REVISION=965393b16ddd5ee1591a12df9d3378c16bbe3893
BASE="https://huggingface.co/InkCommons/inkcommons-recognition-preview/resolve/$REVISION"
MATH_BASE="https://huggingface.co/InkCommons/inkcommons-recognition-preview/resolve/$MATH_REVISION"
FILES="
087ef2066496047c00bdf26ad6b372160be52c73cc8d2ff11957d2118ffeb99b fusion/reader.wasm
1b8f1caf81c95dd390c02927c125e3b30c68eab52024a757a4c2e4bab244f4c2 fusion/model.safetensors
5c3a2c1097428c2fbae88b7da9ba7a6939bca05f2740de89235ceb3bdb46e354 model.safetensors
ed1260366d9dd503af7c00ec5aea8cbc778be2aff827bd29d033bdeefc9ccc76 model.alphabet.txt
2d53e7af2e08c7309b2a335cd645fda1766395a162db6f207e69aa1bbe3539d3 lm/en-4.lm
34f6780021750194f4d3807ec12df0dd698030660124cb261b4f5cd8b59b6474 lm/fr-4.lm
4d4607c26bf40c029b440164eb86262c3db4a579b1a44d5a71d0f914df3fa25d lm/math-5.lm
"
MATH_FILES="
16fae4516f05b28568a30eced6445c4ac517b7e3b2c36091f97a08a3d20dfe4f math/pairs.safetensors
548ed5d1cd284e9f3a1cc9ce0e83b2026a62e307a8e77ea069587d5cc4af6fa1 math/pairs.alphabet.txt
d75180d6e02f5bb99cf072cd2a3506c3abe8f1d30ca1fad75fbb84b6d7e61367 math/context.safetensors
446ad6989706cd0ecbbc0d47a9ec737f2c126b1a075790f787d323490e905dd2 math/context.alphabet.txt
8ef33c4a25c53f2e814130323d3a52198dbd597af9a6c2fca18e134bbcac4dd6 math/latex-prior.tsv
"

root=$(cd "$(dirname "$0")/.." && pwd)
dir="$root/recognition/demo/model"

# The pages load the same revision.
if ! grep -q "resolve/$REVISION/" "$root/recognition/demo/model.js"; then
  echo "recognition/demo/model.js does not pin revision $REVISION: update this script" >&2
  exit 1
fi
if ! grep -q "resolve/$MATH_REVISION/math/" "$root/recognition/demo/model.js"; then
  echo "recognition/demo/model.js does not pin maths revision $MATH_REVISION: update this script" >&2
  exit 1
fi

grep -q "resolve/$FUSION_REVISION/" "$root/recognition/demo/model.js" || exit 1

# Print the revisions for cache keys.
if [ "${1:-}" = "--revision" ]; then
  echo "$REVISION-$MATH_REVISION-$FUSION_REVISION"
  exit 0
fi

sha() { sha256sum "$1" | cut -d' ' -f1; }

mkdir -p "$dir/fusion" "$dir/lm" "$dir/math"
echo "$FILES$MATH_FILES" | while read -r hash file; do
  [ -n "$file" ] || continue
  target="$dir/$file"
  if [ -f "$target" ] && [ "$(sha "$target")" = "$hash" ]; then
    echo "ok       $file"
    continue
  fi
  part="$target.part"
  case $file in
    fusion/model.safetensors) url="$FUSION_BASE/model.safetensors" ;;
    fusion/*) url="$FUSION_BASE/$file" ;;
    math/*) url="$MATH_BASE/$file" ;;
    *) url="$BASE/$file" ;;
  esac
  curl -fsSL --retry 4 --retry-all-errors -o "$part" "$url"
  actual=$(sha "$part")
  if [ "$actual" != "$hash" ]; then
    rm -f "$part"
    echo "SHA-256 mismatch for $file: expected $hash, got $actual" >&2
    exit 1
  fi
  mv "$part" "$target"
  echo "fetched  $file"
done
