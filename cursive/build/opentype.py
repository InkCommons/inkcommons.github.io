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
    f'<a href="https://github.com/InkCommons/inkcommons-cursive/blob/{REVISION}/docs/opentype.md">Study notes</a>'
    '<a href="notices.txt">Licenses</a>'
)
assert html.count("</footer>") == 1
html = html.replace("</footer>", links + "</footer>").replace(
    "</style>", "footer a{color:inherit;text-underline-offset:3px}\n</style>"
)
TARGET.mkdir(exist_ok=True)
(TARGET / "notices.txt").write_text("\n\n".join(notices) + "\n", encoding="utf-8")
(TARGET / "index.html").write_text(html, encoding="utf-8")
