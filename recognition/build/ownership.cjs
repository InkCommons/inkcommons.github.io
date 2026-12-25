// Check recognition/build/ownership.txt, the owner of every file the site
// serves from InkCommons Recognition code, against what the rebuild scripts
// write (their --dry-run output) and against the licence notices. Also check
// that a script refuses a target it does not own. Runs without a browser.
const assert = require("node:assert/strict");
const { execFileSync, spawnSync } = require("node:child_process");
const { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");

const root = join(__dirname, "../..");
const build = __dirname;
const scripts = ["rebuild.sh", "rebuild-recognizer.sh"];

const entries = readFileSync(join(build, "ownership.txt"), "utf8").split("\n")
  .filter(line => line.trim() && !line.startsWith("#"))
  .map(line => {
    const [path, owner, source, ...rest] = line.split(" ");
    assert.equal(rest.length, 0, "Bad line: " + line);
    assert(["built", "hand", "site"].includes(owner), "Bad owner: " + line);
    assert(source, "Missing source: " + line);
    if (owner === "built") assert(scripts.includes(source), "Unknown script: " + line);
    if (owner === "hand") assert.match(source, /^[0-9a-f]{40}$/, "Hand-copied files need a full revision: " + line);
    return { path, owner, source };
  });

const paths = entries.map(e => e.path);
assert.equal(new Set(paths).size, paths.length, "A file is listed twice in ownership.txt");
const tracked = new Set(execFileSync("git", ["ls-files", "--", ...paths], { cwd: root, encoding: "utf8" }).split("\n"));
for (const path of paths) assert(tracked.has(path), `${path} is listed in ownership.txt but not in git`);

for (const script of scripts) {
  const run = spawnSync("sh", [join(build, script), "--dry-run"], { encoding: "utf8", env: { ...process.env, ENGINE_DIR: "/nonexistent" } });
  assert.equal(run.status, 0, `${script} --dry-run failed:\n${run.stderr}`);
  const written = run.stdout.trim().split("\n").map(line => line.split(" <- ")[0]).sort();
  const owned = entries.filter(e => e.owner === "built" && e.source === script).map(e => e.path).sort();
  assert.deepEqual(written, owned, `${script} --dry-run and ownership.txt disagree`);
}

const notices = readFileSync(join(root, "recognition/demo/notices.txt"), "utf8");
for (const { path, source } of entries.filter(e => e.owner === "hand"))
  assert(notices.includes(source), `notices.txt does not give the revision ${source} of ${path}`);

// A script that tries to write a site-owned file must stop before building.
const site = entries.find(e => e.owner === "site");
const dir = mkdtempSync(join(tmpdir(), "ownership-"));
try {
  for (const name of ["outputs.sh", "ownership.txt"]) copyFileSync(join(build, name), join(dir, name));
  writeFileSync(join(dir, "rebuild.sh"), `set -eu\ncd "$(dirname "$0")"\nscript=rebuild.sh\noutputs="\n${site.path} x\n"\n. ./outputs.sh\ncheck_outputs\necho built\n`);
  const run = spawnSync("sh", [join(dir, "rebuild.sh")], { encoding: "utf8" });
  assert.notEqual(run.status, 0, `rebuild.sh did not refuse to write ${site.path}`);
  assert.match(run.stderr, /refusing to write/);
  assert.doesNotMatch(run.stdout, /built/);
} finally {
  rmSync(dir, { recursive: true, force: true });
}

const count = owner => entries.filter(e => e.owner === owner).length;
console.log(`Ownership: ${count("built")} files built by the rebuild scripts, ${count("hand")} by hand, ${count("site")} owned by the site.`);
