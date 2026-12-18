// Unit checks for the encrypted deep-link envelope. Runs in Node only, so it
// ignores the URL argument the CI loop passes to every check.
const assert = require("node:assert/strict");
const path = require("node:path");
const secret = require(path.join(__dirname, "..", "secret.js"));

const reject = async (promise, code) => {
  try {
    await promise;
  } catch (error) {
    assert.ok(error instanceof secret.SecretError, error);
    assert.equal(error.code, code);
    return;
  }
  assert.fail("Expected " + code);
};

(async () => {
  const letter = "Chère amie,\n\nJe vous écris depuis la campagne. ".repeat(20);
  // (a) A random key in the link.
  const keyed = await secret.seal(letter);
  assert.match(keyed.c, /^[A-Za-z0-9_-]+$/);
  assert.equal(Buffer.from(keyed.k, "base64url").length, 32);
  assert.equal(secret.needsPassphrase(keyed.c), false);
  assert.equal(await secret.open(keyed.c, { k: keyed.k }), letter);
  // Compression keeps a long letter well under its own length.
  assert.ok(keyed.c.length < letter.length / 2, keyed.c.length);
  await reject(secret.open(keyed.c, {}), "key");
  await reject(secret.open(keyed.c, { k: "short" }), "key");
  const other = await secret.seal(letter);
  await reject(secret.open(keyed.c, { k: other.k }), "wrong");

  // (b) A passphrase, derived with PBKDF2-SHA-256.
  assert.ok(secret.ITERATIONS >= 600000);
  const locked = await secret.seal("Bonjour", { passphrase: "correct horse" });
  assert.equal(locked.k, undefined);
  assert.equal(secret.needsPassphrase(locked.c), true);
  assert.equal(await secret.open(locked.c, { passphrase: "correct horse" }), "Bonjour");
  await reject(secret.open(locked.c, {}), "passphrase");
  await reject(secret.open(locked.c, { passphrase: "wrong horse" }), "wrong");

  // Empty text round-trips too.
  const empty = await secret.seal("");
  assert.equal(await secret.open(empty.c, { k: empty.k }), "");

  // Tampering with the ciphertext, the tag or the header fails GCM authentication.
  const bytes = Buffer.from(keyed.c, "base64url");
  for (const index of [bytes.length - 1, 40, 1 + 1]) {
    const changed = Buffer.from(bytes);
    changed[index] ^= index === 2 ? 0xff : 1;
    await reject(secret.open(changed.toString("base64url"), { k: keyed.k }), "wrong");
  }
  // Unknown flags, versions, short, malformed and oversized payloads.
  const flags = Buffer.from(bytes);
  flags[1] |= 4;
  await reject(secret.open(flags.toString("base64url"), { k: keyed.k }), "invalid");
  const version = Buffer.from(bytes);
  version[0] = 2;
  await reject(secret.open(version.toString("base64url"), { k: keyed.k }), "invalid");
  await reject(secret.open("AQA", { k: keyed.k }), "invalid");
  await reject(secret.open("not base64!", { k: keyed.k }), "invalid");
  await reject(secret.open("A".repeat(secret.MAX_PAYLOAD + 1), { k: keyed.k }), "invalid");
  await reject(secret.open(null, { k: keyed.k }), "invalid");
  assert.throws(() => secret.needsPassphrase("%%"), secret.SecretError);
  console.log("Key and passphrase envelopes, tampering, empty text and limits passed.");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
