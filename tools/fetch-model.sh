#!/bin/sh
# Download the pinned public preview model into the ignored directory
# recognition/demo/model/, used by the ?local pages and the model checks.
# Every file must match its SHA-256. Files already present are only checked,
# so a restored CI cache is verified too. Update REVISION and the hashes
# together with MODEL_BASE_URL in recognition/demo/model.js.
set -eu

REVISION=9bb76c002674b0dd09ab7f14e42d3b50bf4daeca
BASE="https://huggingface.co/InkCommons/inkcommons-recognition-preview/resolve/$REVISION"
FILES="
1dba15855c0857e03d73d835f5e6ba1c6c1e04087c786ee0942fd7948860fdd3 model.safetensors
ed1260366d9dd503af7c00ec5aea8cbc778be2aff827bd29d033bdeefc9ccc76 model.alphabet.txt
2d53e7af2e08c7309b2a335cd645fda1766395a162db6f207e69aa1bbe3539d3 lm/en-4.lm
34f6780021750194f4d3807ec12df0dd698030660124cb261b4f5cd8b59b6474 lm/fr-4.lm
4d4607c26bf40c029b440164eb86262c3db4a579b1a44d5a71d0f914df3fa25d lm/math-5.lm
"

root=$(cd "$(dirname "$0")/.." && pwd)
dir="$root/recognition/demo/model"

# The pages load the same revision.
if ! grep -q "resolve/$REVISION/" "$root/recognition/demo/model.js"; then
  echo "recognition/demo/model.js does not pin revision $REVISION: update this script" >&2
  exit 1
fi

# Print the revision for cache keys.
if [ "${1:-}" = "--revision" ]; then
  echo "$REVISION"
  exit 0
fi

sha() { sha256sum "$1" | cut -d' ' -f1; }

mkdir -p "$dir/lm"
echo "$FILES" | while read -r hash file; do
  [ -n "$file" ] || continue
  target="$dir/$file"
  if [ -f "$target" ] && [ "$(sha "$target")" = "$hash" ]; then
    echo "ok       $file"
    continue
  fi
  part="$target.part"
  curl -fsSL --retry 4 --retry-all-errors -o "$part" "$BASE/$file"
  actual=$(sha "$part")
  if [ "$actual" != "$hash" ]; then
    rm -f "$part"
    echo "SHA-256 mismatch for $file: expected $hash, got $actual" >&2
    exit 1
  fi
  mv "$part" "$target"
  echo "fetched  $file"
done
