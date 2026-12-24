// Run from the site root with Node. Synthetic expressions only.
const assert = require("node:assert/strict");
const { readFileSync: read } = require("node:fs");
const { runInNewContext } = require("node:vm");

(async () => {
  const { formulaAddress, linkedFormula } = await import("../../cursive/formulas/address.mjs");
  const base = "https://example.invalid/sub/recognition/demo/";
  for (const latex of ["x ^ { 2 } + 1", "\\frac{3}{2}", "a&b=#α?% + /", ""]) {
    const proposed = new URL(formulaAddress("../../cursive/formulas/", new URLSearchParams(), latex, true), base);
    assert.equal(proposed.pathname, "/sub/cursive/formulas/");
    assert.equal(proposed.search, "");
    assert.equal(linkedFormula(proposed).latex, latex);
    assert.equal(linkedFormula(proposed).fragment, true);
    const settings = new URLSearchParams("type=formula&hand=connected&latex=stale");
    const back = new URL(formulaAddress("../../recognition/demo/", settings, latex, true), proposed);
    assert.equal(back.search, "?type=formula&hand=connected");
    assert.equal(linkedFormula(back).latex, latex);
    assert.equal(settings.get("latex"), "stale");
    const legacy = new URL(formulaAddress("./", settings, latex, false), base);
    assert.equal(legacy.hash, "");
    assert.equal(linkedFormula(legacy).latex, latex || null);
  }
  assert.equal(linkedFormula(new URL("?latex=x#other", base)).latex, "x");
  assert.equal(linkedFormula(new URL("?latex=x#latex=y", base)).latex, "y");
  for (const name of ["demo", "evaluate"]) {
    const html = read("recognition/" + name + "/index.html", "utf8");
    let fr;
    runInNewContext(read("i18n/recognition-" + name + ".js","utf8"), {
      window: { InkCommonsI18n: { add: data => { fr = data.fr; } } },
    });
    if (name === "demo") {
      assert.match(html, /20 of 69 formulas exactly.*37 with at most two errors.*same writer/);
      assert.match(fr["demo.formula.note"], /20 formules sur 69.*37 avec au plus deux erreurs.*même personne/);
      assert.match(fr["demo.formula.replay"], /Rejouer en cursive/);
    } else {
      assert.match(html, /synthetic and handwritten formulas/);
      assert.match(fr["evaluate.maths.note"], /formules synthétiques et manuscrites/);
      assert.match(fr["evaluate.maths.results"], /score de structure/);
    }
  }
  console.log("Formula links, legacy URLs, private fragments and both languages passed.");
})().catch(error => { console.error(error); process.exitCode = 1; });
