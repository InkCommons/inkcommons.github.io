#!/bin/sh
# Vendor the STIX Two Math font (SIL Open Font License 1.1) from the STIX
# fonts repository at the pinned release commit, after checking each file
# against its pinned SHA-256. It renders the MathML formulas of the capture,
# Evaluate and demo pages (recognition/pad.css), served locally, never from a
# CDN.
set -eu
cd "$(dirname "$0")/.."
release=v2.13b171
commit=744a22a4dd626cd14d75728aef34fc8ad7c85db0
font=094191335def3f0452c81ec0713cfc2f29bb6af8cecbf79b60881fbf2db97562
licence=0c8825913b60d858aacdb33c4ca6660a7d64b0d6464702efbb19313f5765861a
base="https://raw.githubusercontent.com/stipub/stixfonts/$commit"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
curl -fsSL "$base/fonts/static_otf_woff2/STIXTwoMath-Regular.woff2" -o "$tmp/STIXTwoMath-Regular.woff2"
curl -fsSL "$base/OFL.txt" -o "$tmp/OFL.txt"
echo "$font  $tmp/STIXTwoMath-Regular.woff2" | sha256sum -c --quiet
echo "$licence  $tmp/OFL.txt" | sha256sum -c --quiet
rm -rf stix-two-math
mkdir -p stix-two-math
cp "$tmp/STIXTwoMath-Regular.woff2" "$tmp/OFL.txt" stix-two-math/
printf '%s %s\n' "$release" "$commit" > stix-two-math/VERSION
(cd stix-two-math && find . -type f ! -name SHA256SUMS | sed 's#^\./##' | LC_ALL=C sort | xargs sha256sum > SHA256SUMS)
