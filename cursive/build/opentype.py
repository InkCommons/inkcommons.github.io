"""Publish the self-contained study and notices from a built engine checkout."""

import json
from pathlib import Path
import subprocess
import sys

ENGINE = Path(sys.argv[1]).resolve()
REVISION = "417d86ccc56b7c5ff464e53dfc8ced6c597cfdd6"
TARGET = Path(__file__).resolve().parents[1] / "opentype"


def run(*args):
    return subprocess.check_output(args, cwd=ENGINE, text=True)


if run("git", "rev-parse", "HEAD").strip() != REVISION:
    raise SystemExit(f"Use InkCommons Cursive at {REVISION}")
if run("git", "status", "--porcelain", "--untracked-files=no"):
    raise SystemExit("Build the study from unmodified sources.")

metadata = json.loads(
    run(
        "cargo",
        "metadata",
        "--locked",
        "--offline",
        "--format-version",
        "1",
        "--no-default-features",
        "--features",
        "opentype",
        "--filter-platform",
        "wasm32-unknown-unknown",
    )
)
notices = []
for package in metadata["packages"]:
    root = Path(package["manifest_path"]).parent
    license_file = root / "LICENSE-MIT"
    if not license_file.exists():
        license_file = root / "LICENSE"
    notices.append(f"{package['name']} {package['version']}")
    notices.append(license_file.read_text(encoding="utf-8").strip())
    unicode_license = root / "LICENSE-UNICODE"
    if unicode_license.exists():
        notices.append(unicode_license.read_text(encoding="utf-8").strip())

wasm = ENGINE / "target/wasm32-unknown-unknown/release/examples/gesture_study.wasm"
data = wasm.read_bytes()
if any(path in data for path in (b"/home/", b"/Users/", b"/tmp/", b"C:\\")):
    raise SystemExit("Remap local paths before packaging.")
run(sys.executable, "examples/opentype/package.py")
html = (ENGINE / "target/gesture/inkcommons-harfrust.html").read_text(encoding="utf-8")
links = (
    '<a href="../">Back to Cursive</a>'
    '<a href="../guides/opentype/">Study notes</a>'
    '<a href="notices.txt">Licenses</a>'
)
# Embed the site theme so the single-file comparison also works offline.
site = TARGET.parents[1]
theme = (site / "theme.js").read_text(encoding="utf-8")
lang = (site / "lang.js").read_text(encoding="utf-8")
shared_css = (site / "styles.css").read_text(encoding="utf-8")
study_css = Path(__file__).with_suffix(".css").read_text(encoding="utf-8")
palette = """
let ink, guide, nib;
function refreshPalette() {
  const colors = getComputedStyle(document.documentElement);
  ink = colors.getPropertyValue('--ink').trim();
  guide = colors.getPropertyValue('--guide').trim();
  nib = colors.getPropertyValue('--accent').trim();
  if (points) redraw();
}
refreshPalette();
window.addEventListener('inkcommons-theme', refreshPalette);
"""


# Check the pinned template before rewriting its standalone palette. A
# changed template needs review if it adds another hard-coded canvas color.
def replace_once(source, before, after):
    if source.count(before) != 1:
        raise ValueError(f"Unexpected study template near {before!r}")
    return source.replace(before, after)


html = replace_once(html, "</footer>", links + "</footer>")
# The study stays in English. lang.js shows a note when French is selected.
html = replace_once(html, '<html lang="en">', '<html lang="en" data-i18n-untranslated>')
html = replace_once(
    html,
    "<style>",
    f'<meta name="theme-color" content="#f8f5ed">\n<script>{theme}</script>\n<script>{lang}</script>\n'
    f"<style>\n@layer site {{\n{shared_css}\n}}\n",
)
html = replace_once(
    html, ":root{--ink:#212822;--paper:#f8f6ef;--accent:#ac3823;--rule:#d8d6ca}", ""
)
html = replace_once(html, "</style>", study_css + "</style>")
html = replace_once(html, "<header>", '<header class="topbar">')
html = replace_once(html, "<small>", '<nav aria-label="Appearance"><small>')
html = replace_once(html, "</small>", "</small></nav>")
html = replace_once(html, "function measure()", palette + "\nfunction measure()")
for prop, color, variable in (
    ("strokeStyle", "#e5e3d8", "guide"),
    ("fillStyle", "#212822", "ink"),
    ("strokeStyle", "#212822", "ink"),
    ("fillStyle", "#ac3823", "nib"),
):
    html = replace_once(html, f"ctx.{prop} = '{color}'", f"ctx.{prop} = {variable}")
TARGET.mkdir(exist_ok=True)
(TARGET / "notices.txt").write_text("\n\n".join(notices) + "\n", encoding="utf-8")
(TARGET / "index.html").write_text(html, encoding="utf-8")
