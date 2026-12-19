// Check the vendored MathLive and formula engine against their SHA256SUMS,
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
const fe = checkSums(engine, 512 * 1024);
assert(statSync(join(engine, "formula.wasm")).size > 100_000);

// The pages import MathLive and the engine from this site only.
for (const file of ["cursive/formulas/formula-ink.js", "cursive/formulas/mathfield.js"]) {
  const code = readFileSync(join(root, file), "utf8");
  assert.doesNotMatch(code, /https?:\/\/(?!www\.w3\.org)/, `${file} names an external URL`);
}
console.log(`MathLive ${version}: ${ml.count} files, ${ml.size} bytes; formula engine at ${revision.slice(0, 7)}: ${fe.count} files, ${fe.size} bytes. All match SHA256SUMS.`);
