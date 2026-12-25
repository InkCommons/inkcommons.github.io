// Check the vendored MathLive, STIX Two Math font and formula engine against their SHA256SUMS,
// their pinned version or revision and a size budget, and that the page
// code never loads them from elsewhere. Runs without a browser.
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { readFileSync, readdirSync, statSync } = require("node:fs");
const { join, relative } = require("node:path");

const root = join(__dirname, "../..");

function files(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry =>
    entry.isDirectory() ? files(join(dir, entry.name)) : [join(dir, entry.name)]);
}

function checkSums(dir, budget) {
  const sums = readFileSync(join(dir, "SHA256SUMS"), "utf8").trim().split("\n").map(line => {
    const [, hash, name] = line.match(/^([0-9a-f]{64}) {2}(\S+)$/) ?? assert.fail("Bad line: " + line);
    return { hash, name };
  });
  const listed = new Set(sums.map(s => s.name));
  for (const file of files(dir)) {
    const name = relative(dir, file);
    if (name !== "SHA256SUMS") assert(listed.has(name), `${name} is not in ${relative(root, dir)}/SHA256SUMS`);
  }
  let size = 0;
  for (const { hash, name } of sums) {
    const data = readFileSync(join(dir, name));
    size += data.length;
    assert.equal(createHash("sha256").update(data).digest("hex"), hash, `${relative(root, dir)}/${name} does not match SHA256SUMS`);
  }
  assert(size <= budget, `${relative(root, dir)} is ${size} bytes, over its ${budget} byte budget`);
  return { count: sums.length, size };
}

// MathLive: the pinned version, its fonts and licence, nothing else.
const mathlive = join(root, "vendor/mathlive");
const version = readFileSync(join(__dirname, "mathlive.sh"), "utf8").match(/^version=(\S+)$/m)?.[1];
assert.equal(readFileSync(join(mathlive, "VERSION"), "utf8").trim(), version, "vendor/mathlive/VERSION differs from mathlive.sh");
const ml = checkSums(mathlive, 1.5 * 1024 * 1024);
assert.match(readFileSync(join(mathlive, "LICENSE.txt"), "utf8"), /Permission is hereby granted, free of charge/);

// The formula engine: inkcommons-cursive's formula_web at the pinned revision.
const engine = join(root, "cursive/formulas/engine");
const revision = readFileSync(join(root, "cursive/formulas/build/rebuild.sh"), "utf8").match(/^revision=([0-9a-f]{40})$/m)?.[1];
assert(revision, "No revision in cursive/formulas/build/rebuild.sh");
assert.equal(readFileSync(join(engine, "REVISION"), "utf8").trim(), revision, "engine/REVISION differs from rebuild.sh");
// The wasm and its base64 copy: about 2.35 times the wasm.
const fe = checkSums(engine, 1024 * 1024);
assert(statSync(join(engine, "formula.wasm")).size > 100_000);
// formula-wasm.mjs holds the same bytes, for pages that allow no fetch.
const inline = readFileSync(join(engine, "formula-wasm.mjs"), "utf8").match(/^export default "([A-Za-z0-9+/=]+)";$/m)?.[1];
assert(inline && Buffer.from(inline, "base64").equals(readFileSync(join(engine, "formula.wasm"))), "engine/formula-wasm.mjs differs from formula.wasm");
// cursive/engine-wasm.mjs holds the cursive player's engine, for the cursive
// copy of a prompt on pages that allow no fetch.
const player = readFileSync(join(root, "cursive/engine-wasm.mjs"), "utf8").match(/^export default "([A-Za-z0-9+/=]+)";$/m)?.[1];
assert(player && Buffer.from(player, "base64").equals(readFileSync(join(root, "cursive/engine.wasm"))), "cursive/engine-wasm.mjs differs from cursive/engine.wasm");

// STIX Two Math (SIL OFL 1.1): the pinned release commit, its font and licence.
const stix = join(root, "vendor/stix-two-math");
const pin = readFileSync(join(__dirname, "stix-two-math.sh"), "utf8");
const stixVersion = `${pin.match(/^release=(\S+)$/m)?.[1]} ${pin.match(/^commit=([0-9a-f]{40})$/m)?.[1]}`;
assert.equal(readFileSync(join(stix, "VERSION"), "utf8").trim(), stixVersion, "vendor/stix-two-math/VERSION differs from stix-two-math.sh");
const sx = checkSums(stix, 600 * 1024);
assert.match(readFileSync(join(stix, "OFL.txt"), "utf8"), /SIL OPEN FONT LICENSE Version 1\.1/);

// mp4-muxer and gifenc (MIT) for the cursive player's video export: the
// pinned versions, their ES module and licence, nothing else.
const media = {};
for (const [name, script, licence, budget] of [
  ["mp4-muxer", "mp4-muxer.sh", "LICENSE", 100 * 1024],
  ["gifenc", "gifenc.sh", "LICENSE.md", 20 * 1024],
]) {
  const dir = join(root, "vendor", name);
  const pinnedVersion = readFileSync(join(__dirname, script), "utf8").match(/^version=(\S+)$/m)?.[1];
  assert.equal(readFileSync(join(dir, "VERSION"), "utf8").trim(), pinnedVersion, `vendor/${name}/VERSION differs from ${script}`);
  assert.match(readFileSync(join(dir, licence), "utf8"), /Permission is hereby granted, free of charge/);
  media[name] = { version: pinnedVersion, ...checkSums(dir, budget) };
}

// The pages import MathLive, the maths font and the engine from this site only.
for (const file of ["cursive/video.js", "cursive/formulas/formula-ink.js", "cursive/formulas/mathfield.js", "recognition/pad.css", "recognition/math-display.mjs"]) {
  const code = readFileSync(join(root, file), "utf8");
  assert.doesNotMatch(code, /https?:\/\/(?!www\.w3\.org)/, `${file} names an external URL`);
}
console.log(`MathLive ${version}: ${ml.count} files, ${ml.size} bytes; STIX Two Math ${stixVersion.split(" ")[0]}: ${sx.count} files, ${sx.size} bytes; formula engine at ${revision.slice(0, 7)}: ${fe.count} files, ${fe.size} bytes; ` +
  Object.entries(media).map(([name, m]) => `${name} ${m.version}: ${m.count} files, ${m.size} bytes`).join("; ") + ". All match SHA256SUMS.");
