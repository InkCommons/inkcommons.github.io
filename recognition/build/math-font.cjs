// Every glyph of the page's MathML must be drawn with the vendored STIX Two
// Math (vendor/stix-two-math, served by this site as a web font), never with
// a math font of the browser or the system. Chrome says which font drew each
// element's glyphs (DevTools protocol CSS.getPlatformFontsForNode), and
// whether it was a web font (`isCustomFont`).
const assert = require("node:assert/strict");

const LEAVES = "math mi, math mn, math mo, math mtext, math ms";

/**
 * Fails unless every MathML leaf under `scope` (a CSS selector, the whole
 * page by default) is drawn only with the vendored font. Returns the number
 * of glyphs checked; `label` names the place in the message.
 */
async function assertMathFont(page, label, scope = "") {
  await page.evaluate(() => document.fonts.ready);
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send("DOM.enable");
    await cdp.send("CSS.enable");
    const { root } = await cdp.send("DOM.getDocument", { depth: -1 });
    const selector = scope ? LEAVES.split(", ").map(leaf => `${scope} ${leaf}`).join(", ") : LEAVES;
    const { nodeIds } = await cdp.send("DOM.querySelectorAll", { nodeId: root.nodeId, selector });
    let glyphs = 0;
    const wrong = new Set();
    for (const nodeId of nodeIds) {
      const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
      for (const font of fonts) {
        if (font.isCustomFont && /^STIX Two Math/.test(font.familyName)) glyphs += font.glyphCount;
        else wrong.add(`${font.familyName}${font.isCustomFont ? "" : " (system)"}`);
      }
    }
    assert.equal(wrong.size, 0, `${label}: MathML drawn with ${[...wrong].join(", ")}, not the vendored STIX Two Math`);
    assert(glyphs > 0, `${label}: no MathML glyphs to check`);
    return glyphs;
  } finally {
    await cdp.detach();
  }
}

module.exports = { assertMathFont };
