// Every Rust crate compiled into a Cursive WebAssembly module needs its
// licence notice next to the module. wasm-deps.json lists the crates of each
// module (written by wasm-deps.mjs from the locked Cargo graph at the pinned
// revision). This check fails when:
//   - a listed crate has no "name version" or "name-version" heading in the
//     bundle's notices file,
//   - the module's bytes or pinned revision changed without regenerating the
//     list (run node cursive/build/wasm-deps.mjs).
// Node only: the server URL argument of the other checks is ignored.
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");

const root = join(__dirname, "../..");
const read = file => readFileSync(join(root, file));
const { bundles } = JSON.parse(read("cursive/build/wasm-deps.json"));
const escape = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const failures = [];

for (const [name, bundle] of Object.entries(bundles)) {
  const pin = read(bundle.pin.file).toString().match(new RegExp(bundle.pin.pattern));
  if (!pin || pin[1] !== bundle.revision) {
    failures.push(`${name}: ${bundle.pin.file} pins ${pin?.[1]}, the crate list is for ${bundle.revision}. Run node cursive/build/wasm-deps.mjs`);
  }
  if (bundle.wasm) {
    const sha = createHash("sha256").update(read(bundle.wasm)).digest("hex");
    if (sha !== bundle.sha256) failures.push(`${name}: ${bundle.wasm} changed. Run node cursive/build/wasm-deps.mjs and review ${bundle.notices}`);
  }
  let notices;
  try {
    notices = read(bundle.notices).toString();
  } catch {
    failures.push(`${name}: missing notices file ${bundle.notices}`);
    continue;
  }
  assert.ok(bundle.crates.length > 0, name);
  for (const crate of bundle.crates) {
    const [crateName, version] = crate.split(" ");
    // A heading such as "oxilangtag 0.1.6", "oxilangtag-0.1.6" or a list "a 1.0, oxilangtag 0.1.6".
    const heading = new RegExp(`(^|[\\s,(])${escape(crateName)}[ -]v?${escape(version)}(?=[\\s,):]|$)`, "m");
    if (!heading.test(notices)) failures.push(`${name}: ${bundle.notices} has no notice for ${crate}`);
  }
}

if (failures.length) {
  console.error(failures.join("\n"));
  process.exitCode = 1;
} else {
  const total = Object.values(bundles).reduce((n, b) => n + b.crates.length, 0);
  console.log(`${Object.keys(bundles).length} WebAssembly bundles, ${total} crate notices checked.`);
}
