// Record the Rust crates compiled into each Cursive WebAssembly module, for
// the licence check in notices.cjs. Run after rebuilding a module or moving a
// pin, with an inkcommons-cursive checkout that has every pinned revision:
//
//   node cursive/build/wasm-deps.mjs [ENGINE_DIR]
//
// For each bundle this reads the pinned revision, archives it, asks Cargo for
// the normal (shipped) dependency graph on wasm32-unknown-unknown with the
// bundle's features, without proc-macros, which run only at build time, and
// stores the crates with the module's SHA-256 in wasm-deps.json.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const engine = resolve(process.argv[2] || process.env.ENGINE_DIR || join(root, "../inkcommons-cursive"));
const { bundles } = JSON.parse(readFileSync(join(root, "cursive/build/wasm-deps.json"), "utf8"));

function pinned(pin) {
  const text = readFileSync(join(root, pin.file), "utf8");
  const match = text.match(new RegExp(pin.pattern));
  if (!match) throw new Error(`No revision in ${pin.file}`);
  return match[1];
}

for (const [name, bundle] of Object.entries(bundles)) {
  const revision = pinned(bundle.pin);
  const work = mkdtempSync(join(tmpdir(), "wasm-deps-"));
  try {
    const archive = execFileSync("git", ["-C", engine, "archive", revision, "Cargo.toml", "Cargo.lock", "src", "examples", "LICENSE"]);
    execFileSync("tar", ["-x", "-C", work], { input: archive });
    const tree = execFileSync("cargo", ["tree", "--locked", "-q", "-e", "normal,no-proc-macro",
      "--target", "wasm32-unknown-unknown", "--prefix", "none", "--format", "{p}", ...bundle.cargo],
      { cwd: work, encoding: "utf8" });
    bundle.revision = revision;
    bundle.crates = [...new Set(tree.split("\n").filter(Boolean)
      .map(line => line.replace(/ \(.*$/, "").replace(" v", " ")))].sort();
    if (bundle.wasm) bundle.sha256 = createHash("sha256").update(readFileSync(join(root, bundle.wasm))).digest("hex");
    console.log(name, revision.slice(0, 7), bundle.crates.length, "crates");
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}
writeFileSync(join(root, "cursive/build/wasm-deps.json"), JSON.stringify({ bundles }, null, 2) + "\n");
