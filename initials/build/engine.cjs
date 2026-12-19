// Check the vendored Initials engine against SHA256SUMS, the pinned revision in
// rebuild.sh and a size budget. Runs without a browser.
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { readFileSync, readdirSync, statSync } = require("node:fs");
const { join } = require("node:path");

const engine = join(__dirname, "../engine");
// The wasm is about 0.77 MiB with LTO and stripped symbols. Fail on a large jump.
const budget = 1024 * 1024;

const sums = readFileSync(join(engine, "SHA256SUMS"), "utf8").trim().split("\n").map(line => {
  const [, hash, name] = line.match(/^([0-9a-f]{64}) {2}(\S+)$/) ?? assert.fail("Bad line: " + line);
  return { hash, name };
});
const listed = new Set(sums.map(s => s.name));
for (const name of readdirSync(engine)) {
  if (name !== "SHA256SUMS") assert(listed.has(name), name + " is not in SHA256SUMS");
}
for (const { hash, name } of sums) {
  const actual = createHash("sha256").update(readFileSync(join(engine, name))).digest("hex");
  assert.equal(actual, hash, name + " does not match SHA256SUMS. Run initials/build/rebuild.sh.");
}
const pinned = readFileSync(join(__dirname, "rebuild.sh"), "utf8").match(/^revision=([0-9a-f]{40})$/m)?.[1];
assert(pinned, "No revision in rebuild.sh");
assert.equal(readFileSync(join(engine, "REVISION"), "utf8").trim(), pinned, "engine/REVISION differs from rebuild.sh");
const size = statSync(join(engine, "initials_bg.wasm")).size;
assert(size <= budget, `initials_bg.wasm is ${size} bytes, over the ${budget} byte budget`);
console.log(sums.length, "engine files match SHA256SUMS at", pinned.slice(0, 7) + ";", "initials_bg.wasm is", size, "bytes.");
