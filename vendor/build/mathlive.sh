#!/bin/sh
# Vendor MathLive (MIT) from the npm registry at the pinned version, after
# checking the tarball against its published sha512 integrity. Only the ES
# module, its KaTeX fonts and their licences are kept: no sounds, no CDN. The
# pages set MathfieldElement.fontsDirectory to vendor/mathlive/fonts/.
set -eu
cd "$(dirname "$0")/.."
version=0.111.4
integrity=sha512-1E5EOQnUHWn+KfEXaDTmuyxRWZrZw4WlQFyZLzJmjKEPdaX4WAnFqVfZb36mhulykcIl7/W7gKkTmutP2/9wjQ==
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
curl -fsSL "https://registry.npmjs.org/mathlive/-/mathlive-$version.tgz" -o "$tmp/mathlive.tgz"
actual="sha512-$(openssl dgst -sha512 -binary "$tmp/mathlive.tgz" | base64 | tr -d '\n')"
[ "$actual" = "$integrity" ] || { echo "mathlive-$version.tgz does not match its integrity" >&2; exit 1; }
tar -xzf "$tmp/mathlive.tgz" -C "$tmp"
rm -rf mathlive
mkdir -p mathlive/fonts
cp "$tmp/package/mathlive.min.mjs" "$tmp/package/LICENSE.txt" mathlive/
cp "$tmp/package/fonts/"*.woff2 mathlive/fonts/
# The KaTeX fonts are under the SIL OFL 1.1, not MathLive's MIT licence.
cp build/KaTeX-fonts-OFL.txt mathlive/fonts/OFL.txt
echo "$version" > mathlive/VERSION
(cd mathlive && find . -type f ! -name SHA256SUMS | sed 's#^\./##' | LC_ALL=C sort | xargs sha256sum > SHA256SUMS)
