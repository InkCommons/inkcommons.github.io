// Licence notices for everything the site ships from elsewhere. Runs
// without a browser (the server URL argument of the other checks is ignored).
//
// vendor/build/notices.json lists:
//   bundles   each WebAssembly module, its engine pin, SHA-256 and the Rust
//             crates compiled into it (written by wasm-deps.mjs from the
//             locked Cargo graph at the pinned revision);
//   assets    vendored code, fonts and the remote models, with the notices
//             that must name them and pins whose value must appear there;
//   coverage  directories and file types that are third-party by nature.
//
// The check fails when a crate has no "name version" or "name-version"
// heading in its module's notices, when a module or its pin changed without
// regenerating the list (node vendor/build/wasm-deps.mjs), when a notice
// lacks a required text or pinned revision, or when a vendored file, module,
// font or model file in git is not covered by any entry.
const { createHash } = require("node:crypto");
const { execFileSync } = require("node:child_process");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");

const root = join(__dirname, "../..");
const text = file => readFileSync(join(root, file), "utf8");
const manifest = JSON.parse(text("vendor/build/notices.json"));
const escape = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const failures = [];
const fail = message => failures.push(message);

function readNotice(file, owner) {
  try {
    return text(file);
  } catch {
    fail(`${owner}: missing notices file ${file}`);
    return null;
  }
}

function pinned(pin) {
  return text(pin.file).match(new RegExp(pin.pattern, "m"))?.[1];
}

let crates = 0;
for (const [name, bundle] of Object.entries(manifest.bundles)) {
  const revision = pinned(bundle.pin);
  if (revision !== bundle.revision) {
    fail(`${name}: ${bundle.pin.file} pins ${revision}, the crate list is for ${bundle.revision}. Run node vendor/build/wasm-deps.mjs ${name}`);
  }
  if (bundle.wasm) {
    const sha = createHash("sha256").update(readFileSync(join(root, bundle.wasm))).digest("hex");
    if (sha !== bundle.sha256) fail(`${name}: ${bundle.wasm} changed. Run node vendor/build/wasm-deps.mjs ${name} and review ${bundle.notices}`);
  }
  const notices = readNotice(bundle.notices, name);
  if (notices === null) continue;
  if (!bundle.crates?.length) fail(`${name}: no crates listed`);
  for (const crate of bundle.crates ?? []) {
    const [crateName, version] = crate.split(" ");
    const heading = new RegExp(`(^|[\\s,(])${escape(crateName)}[ -]v?${escape(version)}(?=[\\s,.):]|$)`, "m");
    if (!heading.test(notices)) fail(`${name}: ${bundle.notices} has no notice for ${crate}`);
    crates++;
  }
}

for (const asset of manifest.assets) {
  for (const [file, required] of Object.entries(asset.notices)) {
    const notices = readNotice(file, asset.name);
    if (notices === null) continue;
    for (const needle of required) {
      if (!notices.includes(needle)) fail(`${asset.name}: ${file} does not mention "${needle}"`);
    }
  }
  for (const pin of asset.pins ?? []) {
    const value = pinned(pin);
    if (!value) fail(`${asset.name}: no match for ${pin.pattern} in ${pin.file}`);
    else if (!readNotice(pin.in, asset.name)?.includes(value)) {
      fail(`${asset.name}: ${pin.in} does not name ${value} pinned in ${pin.file}`);
    }
  }
}

// Every third-party file in git belongs to an entry.
const covered = [
  ...Object.values(manifest.bundles).flatMap(b => [b.wasm, b.notices].filter(Boolean)),
  ...manifest.assets.flatMap(a => [...a.paths, ...Object.keys(a.notices)]),
];
const { dirs, extensions } = manifest.coverage;
const tracked = execFileSync("git", ["ls-files", "-z"], { cwd: root, encoding: "utf8" }).split("\0").filter(Boolean);
for (const file of tracked) {
  if (file.startsWith("vendor/build/")) continue;
  const thirdParty = dirs.some(d => file.startsWith(d)) || extensions.some(e => file.endsWith(e));
  const listed = covered.some(c => (c.endsWith("/") ? file.startsWith(c) : file === c));
  if (thirdParty && !listed) fail(`${file} is not covered by vendor/build/notices.json`);
}

if (failures.length) {
  console.error(failures.join("\n"));
  process.exitCode = 1;
} else {
  console.log(`${Object.keys(manifest.bundles).length} WebAssembly modules (${crates} crate notices), ` +
    `${manifest.assets.length} vendored groups and their pins checked.`);
}
