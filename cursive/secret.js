// Encrypted text for cursive deep links, carried in the URL fragment so the
// server never receives it. The README documents the format under "Deep links".
//
//   envelope = version (1) · flags · salt (16) · IV (12) · AES-256-GCM ciphertext
//   flags    = 1: deflate-raw compressed text, 2: passphrase key
//
// The version, flags, salt and IV are authenticated as additional data.
// A passphrase key comes from PBKDF2-SHA-256 with 600 000 iterations.
// Otherwise the link carries a random 256-bit key as k.
(function (root) {
  "use strict";
  const VERSION = 1,
    DEFLATE = 1,
    PASSPHRASE = 2,
    SALT = 16,
    IV = 12,
    HEADER = 2 + SALT + IV,
    TAG = 16,
    ITERATIONS = 600000,
    // About 12 KB of envelope and 32 KB of text are far above a 2000-character letter.
    MAX_PAYLOAD = 16384,
    MAX_TEXT = 32768;

  class SecretError extends Error {
    constructor(code) {
      super(code);
      this.code = code;
    }
  }
  const fail = (code) => {
    throw new SecretError(code);
  };
  const subtle = () => root.crypto?.subtle ?? fail("unsupported");
  const random = (size) => root.crypto.getRandomValues(new Uint8Array(size));

  function encode(bytes) {
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000)
      binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  function decode(text, limit) {
    if (typeof text !== "string" || !text || text.length > limit || !/^[A-Za-z0-9_-]+$/.test(text))
      fail("invalid");
    let binary;
    try {
      binary = atob(text.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (text.length % 4)) % 4));
    } catch {
      fail("invalid");
    }
    return Uint8Array.from(binary, (c) => c.charCodeAt(0));
  }

  // Stream through a (de)compressor and stop past the size limit.
  async function transform(bytes, stream) {
    const reader = new Blob([bytes]).stream().pipeThrough(stream).getReader();
    const chunks = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > MAX_TEXT) {
        await reader.cancel().catch(() => {});
        fail("invalid");
      }
      chunks.push(value);
    }
    const out = new Uint8Array(size);
    let at = 0;
    for (const chunk of chunks) {
      out.set(chunk, at);
      at += chunk.length;
    }
    return out;
  }

  async function passphraseKey(passphrase, salt) {
    const material = await subtle().importKey(
      "raw", new TextEncoder().encode(passphrase), "PBKDF2", false, ["deriveKey"],
    );
    return subtle().deriveKey(
      { name: "PBKDF2", hash: "SHA-256", salt, iterations: ITERATIONS },
      material, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"],
    );
  }
  const rawKey = (bytes) =>
    subtle().importKey("raw", bytes, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);

  // Returns { c } for a passphrase, or { c, k } with a random key.
  async function seal(text, { passphrase } = {}) {
    const plain = new TextEncoder().encode(String(text));
    if (plain.length > MAX_TEXT) fail("invalid");
    let body = plain,
      flags = 0;
    if (typeof root.CompressionStream === "function") {
      try {
        const packed = await transform(plain, new root.CompressionStream("deflate-raw"));
        if (packed.length < plain.length) {
          body = packed;
          flags |= DEFLATE;
        }
      } catch { /* Keep the text uncompressed. */ }
    }
    const salt = random(SALT),
      iv = random(IV);
    let key, k;
    if (passphrase) {
      flags |= PASSPHRASE;
      key = await passphraseKey(passphrase, salt);
    } else {
      const bytes = random(32);
      k = encode(bytes);
      key = await rawKey(bytes);
    }
    const header = new Uint8Array(HEADER);
    header.set([VERSION, flags]);
    header.set(salt, 2);
    header.set(iv, 2 + SALT);
    const sealed = new Uint8Array(
      await subtle().encrypt({ name: "AES-GCM", iv, additionalData: header }, key, body),
    );
    const envelope = new Uint8Array(HEADER + sealed.length);
    envelope.set(header);
    envelope.set(sealed, HEADER);
    const c = encode(envelope);
    if (c.length > MAX_PAYLOAD) fail("invalid");
    return k ? { c, k } : { c };
  }

  function parse(c) {
    const envelope = decode(c, MAX_PAYLOAD);
    if (envelope.length < HEADER + TAG || envelope[0] !== VERSION || envelope[1] & ~(DEFLATE | PASSPHRASE))
      fail("invalid");
    return envelope;
  }

  // True when opening c needs a passphrase. Throws SecretError for a bad payload.
  function needsPassphrase(c) {
    return !!(parse(c)[1] & PASSPHRASE);
  }

  // Codes: invalid (damaged or oversized), unsupported (no Web Crypto),
  // passphrase (needed), key (missing or bad key), wrong (authentication failed).
  async function open(c, { k, passphrase } = {}) {
    const envelope = parse(c);
    const flags = envelope[1],
      header = envelope.subarray(0, HEADER),
      salt = envelope.subarray(2, 2 + SALT),
      iv = envelope.subarray(2 + SALT, HEADER);
    let key;
    if (flags & PASSPHRASE) {
      if (!passphrase) fail("passphrase");
      key = await passphraseKey(passphrase, salt);
    } else {
      if (!k) fail("key");
      let bytes;
      try {
        bytes = decode(k, 64);
      } catch {
        fail("key");
      }
      if (bytes.length !== 32) fail("key");
      key = await rawKey(bytes);
    }
    let body;
    try {
      body = new Uint8Array(
        await subtle().decrypt({ name: "AES-GCM", iv, additionalData: header }, key, envelope.subarray(HEADER)),
      );
    } catch {
      fail("wrong");
    }
    if (flags & DEFLATE) {
      if (typeof root.DecompressionStream !== "function") fail("unsupported");
      try {
        body = await transform(body, new root.DecompressionStream("deflate-raw"));
      } catch (error) {
        fail(error instanceof SecretError ? error.code : "invalid");
      }
    }
    try {
      return new TextDecoder("utf-8", { fatal: true }).decode(body);
    } catch {
      fail("invalid");
    }
  }

  const api = { seal, open, needsPassphrase, SecretError, ITERATIONS, MAX_PAYLOAD };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.InkSecret = api;
})(globalThis);
