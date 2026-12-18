"""Build the reading pages from a pinned public snapshot of the engine."""

from html import escape
from pathlib import Path
import re
import subprocess
import sys
from tempfile import TemporaryDirectory

from markdown_it import MarkdownIt

ENGINE = Path(sys.argv[1]).resolve()
REVISION = "14a4aaf0716b868e8aee2d333d69dcf18f66dc66"
SITE = Path(__file__).resolve().parents[2]
CURSIVE = SITE / "cursive"
md = MarkdownIt("commonmark", {"html": False}).enable("table")


def asset(name):
    return subprocess.check_output(["git", "show", f"{REVISION}:{name}"], cwd=ENGINE)


def source(name):
    return asset(name).decode().split("\n", 1)[1].strip()


def page(slug, title, lead, demo, action, content):
    toc = []

    def section(match):
        heading = match[1]
        anchor = re.sub("[^a-z0-9]+", "-", heading.lower()).strip("-")
        toc.append(f'<a href="#{anchor}">{heading}</a>')
        return f'<h2 id="{anchor}">{heading}</h2>'

    # Repeat column labels on narrow screens so a row can stack vertically.
    tokens = md.parse(content)
    for i, token in enumerate(tokens):
        if token.type == "table_open":
            headers = []
        elif token.type == "th_open":
            token.attrSet("scope", "col")
            headers.append(tokens[i + 1].content)
        elif token.type == "tr_open":
            column = 0
        elif token.type == "td_open":
            token.attrSet("data-label", headers[column])
            column += 1
    body = re.sub(
        r"<h2>(.*?)</h2>", section, md.renderer.render(tokens, md.options, {})
    )
    body = body.replace(
        "<table>", '<div class="table-wrap" tabindex="0"><table>'
    ).replace("</table>", "</table></div>")
    if re.search(r'href="[^"]*\.md[#"]', body):
        raise ValueError(f"Unmapped Markdown link in {slug}")
    directory = CURSIVE / "guides" / slug
    directory.mkdir(parents=True, exist_ok=True)
    (directory / "index.html").write_text(
        f"""<!doctype html>
<html lang="en" data-i18n-untranslated>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#f8f5ed">
  <meta name="description" content="{escape(lead)}">
  <title>{escape(title)} · InkCommons Cursive</title>
  <link rel="icon" href="../../../assets/inkcommons-avatar.png">
  <script src="../../../theme.js?v=2"></script>
  <script src="../../../lang.js?v=1"></script>
  <link rel="stylesheet" href="../../../styles.css?v=lang1">
  <link rel="stylesheet" href="../../../guide.css?v=lang1">
</head>
<body>
  <a class="skip" href="#main">Skip to content</a>
  <header class="topbar wrap">
    <a class="brand" href="../../../"><img src="../../../assets/inkcommons-avatar.png" alt="" width="44" height="44">InkCommons</a>
    <nav aria-label="Main navigation"><a href="../../">Cursive</a><a href="../../../obsidian/">Obsidian</a></nav>
  </header>
  <main class="wrap" id="main">
    <a class="eyebrow" href="../../">← INKCOMMONS CURSIVE</a>
    <h1>{escape(title)}<span class="red">.</span></h1>
    <p class="lead">{escape(lead)}</p>
    <a class="button primary" href="../../{demo}">{action} →</a>
    <div class="reading">
      <aside aria-label="In this guide">{"".join(toc)}</aside>
      <article>
{body}
      </article>
    </div>
    <footer><a href="../../">← Cursive</a><a href="../../writing-systems/">Writing systems</a><a href="../../opentype/">OpenType</a><a href="../../atlas/">Atlas</a><a href="../../LICENSE">License</a></footer>
  </main>
</body>
</html>
""",
        encoding="utf-8",
    )


readme = source("README.md")
local = """Download the [engine source archive](https://github.com/InkCommons/inkcommons-cursive/archive/REVISION.zip), unpack it and open a terminal in the extracted folder. The commands below use a Unix shell.

""".replace("REVISION", REVISION)
local += readme[
    readme.index("## Try it locally") : readme.index("## Cross-script research")
]
local += readme[readme.index("### Ornate capitals") :].replace(
    "### Ornate capitals", "## Ornate capitals"
)
local = (
    local.replace("All five hands support", "All ten hands support")
    .replace("the five historical styles", "the ten styles")
    .replace("docs/opentype.md", "../opentype/")
    .replace("docs/icgs.md", "../icgs/")
    .replace("(docs/fonts.md)", "(../../fonts/)")
    .replace("docs/french-hands.md", "../hands/")
    .replace("docs/french-school-study.md#", "../hands/#")
    .replace("docs/french-school-study.md", "../hands/#french-school-cursive-study")
    .replace(
        "[references](docs/french-cursive-references.md)",
        "[historical models](../hands/)",
    )
    .replace("[profile design](docs/writing-profiles.md)", "[atlas guide](../atlas/)")
    .replace(
        "https://inkcommons.github.io/cursive/writing-systems/",
        "../../writing-systems/",
    )
)
page(
    "local",
    "Cursive with Rust and Python",
    "Build the engine, generate a handwriting sample and adjust the pen. Try mixed scripts or change how a writer crosses a t.",
    "",
    "Try the French player",
    local,
)

hands = source("docs/french-hands.md")
hands = hands.replace(
    "The selector uses names, not years.",
    "The selector names each hand after a writing style.",
).replace("french-school-study.md#", "#").replace("french-school-study.md", "#french-school-cursive-study")
hands = hands.replace(
    "as in the main README", "as in the [local guide](../local/#try-it-locally)"
)
hands = hands.replace("### Choose and customize", "## Choose and customize")
hands = hands.replace("## Review", "## Make a comparison sheet")
hands += "\n\n## French school cursive study\n\n" + source(
    "docs/french-school-study.md"
)
hands = hands.replace("french-hands.md#review", "#make-a-comparison-sheet")
hands = hands.replace("french-hands.md#school-models", "#school-models")
hands = hands.replace("../tests/fixtures/handwriting/", "#handwritten-example")
hands += """

## Handwritten example

![Combretum written by hand, with a high join from o to m](combretum.png)

Look at the join from **C** to **o**, then follow the line leaving the top of **o**. This cropped word comes from a page copied by a volunteer. The image preserves the shape of the join. The pen speed and pressure remain unknown.

Alix Chagué, Thibault Clérice, Elsa Van Kote, Jennifer Carrow and the CREMMA WIKIPEDIA contributors. [Original page](https://raw.githubusercontent.com/HTR-United/cremma-wikipedia/93dcb48ad724b1d021aa02c35fc19dfc139bdc8d/data/batch-01/batch1_03.out.png), cropped under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
"""
page(
    "hands",
    "Ten French hands",
    "Trace the loop of a k or the exit of an o from a school exercise to a historical writing manual. See which choices shape the ten styles in the player.",
    "",
    "Compare the ten hands",
    hands,
)
(CURSIVE / "guides/hands/combretum.png").write_bytes(
    asset("tests/fixtures/handwriting/cremma-batch1-03-word.png")
)

study = source("docs/opentype.md")
study = re.sub(
    r"\[HarfRust\].*?The locked build",
    "HarfRust selects and positions glyphs. The locked build",
    study,
)
study = study.replace("(icgs.md)", "(../icgs/)")
study = study.replace(
    "Use Rust 1.85", "Start in the [engine source folder](../local/). Use Rust 1.85"
)
page(
    "opentype",
    "From glyphs to gestures",
    "A font can combine two letters into one glyph. The pen still has to return to dot the i. Follow the same word through both stages.",
    "opentype/",
    "Open the comparison",
    study,
)

icgs = source("docs/icgs.md")
icgs = (
    icgs.replace("[`src/font/`](../src/font/)", "`src/font/` in the engine")
    .replace("[`src/opentype.rs`](../src/opentype.rs)", "`src/opentype.rs`")
    .replace("(fonts.md)", "(../../fonts/)")
    .replace("(opentype.md)", "(../opentype/)")
)
page(
    "icgs",
    "ICgs: a gesture table for OpenType fonts",
    "A font stores the shape of each letter. ICgs adds how it is written: stroke order, pen lifts and the marks a writer adds afterwards.",
    "fonts/",
    "Generate a font with gestures",
    icgs,
)

atlas = source("docs/references/README.md")
atlas = atlas.replace(
    "[writing profiles](../writing-profiles.md)",
    "[writing systems](../../writing-systems/)",
)
atlas = atlas.replace("https://inkcommons.github.io/cursive/atlas/", "../../atlas/")
atlas = atlas.replace(
    "from the repository root", "from the [engine source folder](../local/)"
)
atlas = re.sub(r"samples/([\w-]+)\.jpg", r"../../atlas/#\1", atlas)
atlas = atlas.replace("### ", "## ").replace("already in this repository ", "")
page(
    "atlas",
    "Reading the atlas",
    "Start with the direction of a line. Then look for the next one. Japanese and Mongolian columns show how these two choices can vary independently.",
    "atlas/",
    "Explore the atlas",
    atlas,
)
(CURSIVE / "guides/atlas/catalog.json").write_bytes(
    asset("docs/references/catalog.json")
)

# Retain a working online guide link even in the downloaded single-file viewer.
with TemporaryDirectory() as temp:
    root = Path(temp)
    files = (
        subprocess.check_output(
            ["git", "ls-tree", "-r", "--name-only", REVISION, "docs/references"],
            cwd=ENGINE,
        )
        .decode()
        .splitlines()
    )
    for name in files:
        dest = root / name
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(asset(name))
    subprocess.run(
        [sys.executable, root / "docs/references/build_atlas.py", root / "atlas.html"],
        check=True,
    )
    viewer = (root / "atlas.html").read_text(encoding="utf-8")
viewer = viewer.replace(
    "https://github.com/InkCommons/inkcommons-cursive/tree/main/docs/references",
    "https://inkcommons.github.io/cursive/guides/atlas/",
)
viewer = viewer.replace("max-width: 1440px", "max-width: 1800px")
viewer = viewer.replace(">Research files</a", ">Collection guide</a")
viewer = viewer.replace(
    '    $("#download").hidden = location.protocol === "file:";',
    """    $("#download").hidden = location.protocol === "file:";
    if (location.protocol !== "file:") {
      const nav = document.querySelector("header nav");
      nav.children[0].href = "../";
      nav.children[1].href = "../guides/atlas/";
      $("#download").href = "index.html";
    }""",
)
viewer = viewer.replace(
    "    .thumb {",
    "    article:target { outline: 2px solid var(--accent); outline-offset: 5px; scroll-margin-top: 20px }\n    .thumb {",
)
viewer = viewer.replace(
    "thumb.className =", "card.id = s.id;\n        thumb.className ="
)


# The guides and the atlas stay in English. The atlas allows inline scripts
# only, so it embeds the language switch and its styles.
def once(source, before, after):
    if source.count(before) != 1:
        raise ValueError(f"Unexpected atlas viewer near {before!r}")
    return source.replace(before, after)


lang = (SITE / "lang.js").read_text(encoding="utf-8")
viewer = once(viewer, '<html lang="en">', '<html lang="en" data-i18n-untranslated>')
viewer = once(viewer, "    } catch {}\n  </script>", "    } catch {}\n  </script>\n  <script>" + lang + "</script>")
viewer = once(viewer, "  </style>", (CURSIVE / "build/atlas-lang.css").read_text(encoding="utf-8") + "  </style>")
(CURSIVE / "atlas/index.html").write_text(viewer, encoding="utf-8")
