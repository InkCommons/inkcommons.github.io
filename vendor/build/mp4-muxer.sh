#!/bin/sh
# Vendor mp4-muxer (MIT) from the npm registry at the pinned version, after
# checking the tarball against its published sha512 integrity. Only the ES
# module and its licence are kept. The cursive player's video export imports
# vendor/mp4-muxer/mp4-muxer.mjs when the reader asks for an MP4 file.
# mp4-muxer is no longer developed upstream; 5.2.2 is its final release.
set -eu
cd "$(dirname "$0")/.."
version=5.2.2
integrity=sha512-dhozjTywI0h2qFzeShagt8YYw811fh1XlwiDCE2f6Aeqf6xG2CyuShoSa5E0AZDO8pPF0JOZ3wOmWBNWIGdSpQ==
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
curl -fsSL "https://registry.npmjs.org/mp4-muxer/-/mp4-muxer-$version.tgz" -o "$tmp/mp4-muxer.tgz"
actual="sha512-$(openssl dgst -sha512 -binary "$tmp/mp4-muxer.tgz" | base64 | tr -d '\n')"
[ "$actual" = "$integrity" ] || { echo "mp4-muxer-$version.tgz does not match its integrity" >&2; exit 1; }
tar -xzf "$tmp/mp4-muxer.tgz" -C "$tmp"
rm -rf mp4-muxer
mkdir -p mp4-muxer
cp "$tmp/package/build/mp4-muxer.mjs" "$tmp/package/LICENSE" mp4-muxer/
echo "$version" > mp4-muxer/VERSION
(cd mp4-muxer && find . -type f ! -name SHA256SUMS | sed 's#^\./##' | LC_ALL=C sort | xargs sha256sum > SHA256SUMS)
