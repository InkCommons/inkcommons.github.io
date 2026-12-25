#!/bin/sh
# Vendor gifenc (MIT) from the npm registry at the pinned version, after
# checking the tarball against its published sha512 integrity. Only the ES
# module and its licence are kept. The cursive player's video export imports
# vendor/gifenc/gifenc.esm.js when the reader asks for an animated GIF.
set -eu
cd "$(dirname "$0")/.."
version=1.0.3
integrity=sha512-xdr6AdrfGBcfzncONUOlXMBuc5wJDtOueE3c5rdG0oNgtINLD+f2iFZltrBRZYzACRbKr+mSVU/x98zv2u3jmw==
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
curl -fsSL "https://registry.npmjs.org/gifenc/-/gifenc-$version.tgz" -o "$tmp/gifenc.tgz"
actual="sha512-$(openssl dgst -sha512 -binary "$tmp/gifenc.tgz" | base64 | tr -d '\n')"
[ "$actual" = "$integrity" ] || { echo "gifenc-$version.tgz does not match its integrity" >&2; exit 1; }
tar -xzf "$tmp/gifenc.tgz" -C "$tmp"
rm -rf gifenc
mkdir -p gifenc
cp "$tmp/package/dist/gifenc.esm.js" "$tmp/package/LICENSE.md" gifenc/
echo "$version" > gifenc/VERSION
(cd gifenc && find . -type f ! -name SHA256SUMS | sed 's#^\./##' | LC_ALL=C sort | xargs sha256sum > SHA256SUMS)
