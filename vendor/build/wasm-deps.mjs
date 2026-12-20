// Record the Rust crates compiled into each WebAssembly module of the site,
// for the licence check in notices.cjs. Run after rebuilding a module or
// moving a pin:
//
//   node vendor/build/wasm-deps.mjs [bundle…]
//
// Engines are read from sibling checkouts (../inkcommons-cursive and so on,
// or ENGINES_DIR/<name>); a pinned commit missing there is fetched from
// GitHub into a temporary repository. For each bundle this archives the
// pinned revision, asks Cargo for the dependency graph on
// wasm32-unknown-unknown with the bundle's packages, features and edges
// (normal dependencies by default, dev dependencies too for examples;
// proc-macros run only at build time and are left out), and stores the
// crates with the module's SHA-256 in notices.json.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const manifestPath = join(root, "vendor/build/notices.json");
const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
const only = process.argv.slice(2);
const work = mkdtempSync(join(tmpdir(), "wasm-deps-"));

function pinned(pin) {
  const match = readFileSync(join(root, pin.file), "utf8").match(new RegExp(pin.pattern, "m"));
  if (!match) throw new Error(`No revision in ${pin.file}`);
  return match[1];
}

function has(repo, revision) {
  try {
    execFileSync("git", ["-C", repo, "cat-file", "-e", `${revision}^{commit}`], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

function repository(name, revision) {
  const local = resolve(process.env.ENGINES_DIR || join(root, ".."), name);
  if (existsSync(local) && has(local, revision)) return local;
  const bare = join(work, name + ".git");
  if (!existsSync(bare)) execFileSync("git", ["init", "-q", "--bare", bare]);
  execFileSync("git", ["-C", bare, "fetch", "-q", "--depth", "1", manifest.engines[name].url, revision]);
  return bare;
}

try {
  for (const [name, bundle] of Object.entries(manifest.bundles)) {
    if (only.length && !only.includes(name)) continue;
    const revision = pinned(bundle.pin);
    const engine = manifest.engines[bundle.engine];
    const dir = join(work, name);
    mkdirSync(dir);
    const archive = execFileSync("git", ["-C", repository(bundle.engine, revision), "archive", revision, ...engine.archive],
      { maxBuffer: 1 << 30 });
    execFileSync("tar", ["-x", "-C", dir], { input: archive, maxBuffer: 1 << 30 });
    const tree = execFileSync("cargo", ["tree", "--locked", "-q", "-e", bundle.edges || "normal,no-proc-macro",
      "--target", "wasm32-unknown-unknown", "--prefix", "none", "--format", "{p}", ...bundle.cargo],
      { cwd: dir, encoding: "utf8", maxBuffer: 1 << 26 });
    bundle.revision = revision;
    bundle.crates = [...new Set(tree.split("\n").filter(Boolean)
      .map(line => line.replace(/ \(.*$/, "").replace(" v", " ")))].sort();
    bundle.sha256 = createHash("sha256").update(readFileSync(join(root, bundle.wasm || bundle.notices))).digest("hex");
    if (!bundle.wasm) delete bundle.sha256;
    console.log(name, revision.slice(0, 7), bundle.crates.length, "crates");
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}
writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
