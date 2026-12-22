// Draw a run of prompts from the text prompt pools (text-prompts.js,
// generated in InkCommons Recognition from data/prompts/text-v2). The same
// seed, category, language and size give the same prompts, so runs can be
// reproduced and compared. See docs/data/text-prompts.md there.
import { pool, categories, sizes, prompts } from "./text-prompts.js";

export { pool, categories, sizes };
export const mixed = "mixed";

// Mulberry32: a small 32-bit generator, the same in every browser.
export function generator(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle(items, random) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** The prompts of a category offered in a language: shared (und) and that language. */
export function offered(category, language) {
  return prompts.filter(p => p.category === category && (p.language === "und" || p.language === language));
}

/** A random 32-bit seed. */
export function newSeed() {
  return crypto.getRandomValues(new Uint32Array(1))[0];
}

/** Parse a seed from a link: an integer from 0 to 2³² − 1, or null. */
export function parseSeed(value) {
  return value !== null && /^\d{1,10}$/.test(value) && Number(value) <= 0xffffffff ? Number(value) : null;
}

/**
 * Draw `count` distinct prompts. One category: a shuffle of its prompts, then
 * the first ones. Mixed: the categories in a shuffled order, each shuffled,
 * taken in turn. Each category offers at least 40 prompts per language, so
 * no prompt repeats in a run.
 */
export function draw({ category, language, count, seed }) {
  if (!sizes.includes(count)) throw new RangeError("Unsupported run size");
  const random = generator(seed);
  if (category !== mixed) {
    if (!categories.includes(category)) throw new RangeError("Unknown category");
    return shuffle(offered(category, language), random).slice(0, count);
  }
  const order = shuffle(categories, random);
  const lists = order.map(c => shuffle(offered(c, language), random));
  return Array.from({ length: count }, (_, i) => lists[i % lists.length][Math.floor(i / lists.length)]);
}

/** The manifest's record of a run, for writeCaptureZip. */
export function drawRecord({ category, seed }, drawn) {
  return { pool: pool.pool, version: pool.version, sha256: pool.sha256, category, seed,
    count: drawn.length, ids: drawn.map(p => p.id) };
}
