import { createMathRecognizer } from "./math.mjs";
import { createRecognizer } from "./recognizer.mjs";

// M2.10 preview bundle with the M2.7g maths LM on the Hugging Face Hub (tag
// m2.10-preview). Pin the commit so every file comes from one revision.
const MODEL_BASE_URL = "https://huggingface.co/InkCommons/inkcommons-recognition-preview/resolve/c864e49dde807e672387cb8f9a6e5f5ab3cf75cf/";
// The Hub repository and commit, recorded with each reading of the evaluate page.
const [, MODEL_REPO, MODEL_COMMIT] = /^https:\/\/huggingface\.co\/(.+)\/resolve\/([0-9a-f]{40})\/$/.exec(MODEL_BASE_URL);
export function modelInfo(local) {
  return { id: MODEL_REPO, revision: local ? "local" : MODEL_COMMIT };
}

// Share in-flight downloads within this worker, but allow a failed load to retry.
const cache = new Map();
function cached(url, load) {
  if (!cache.has(url.href)) {
    cache.set(url.href, load(url).catch(error => {
      cache.delete(url.href);
      throw error;
    }));
  }
  return cache.get(url.href);
}

async function bytes(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error("Download failed");
  return new Uint8Array(await response.arrayBuffer());
}

// M2.12 reranks M2.11 proposals. Keep Evaluate and personal adapters on
// their own checkpoint so their stored model identity stays accurate.
const FUSION_BASE_URL = "https://huggingface.co/InkCommons/inkcommons-recognition-preview/resolve/b15ff6c2cc19a77c10d37800d5f21761564291a1/";
export function fusionInfo() {
  return { id: MODEL_REPO, revision: FUSION_BASE_URL.split("/").at(-2) };
}

export async function loadFusion(local) {
  const url = local ? new URL("./model/fusion/reader.wasm", import.meta.url)
    : new URL("fusion/reader.wasm", FUSION_BASE_URL);
  return cached(url, async () => {
    const { createReader } = await import("./fusion-reader.mjs");
    return createReader(await checked(url, "087ef2066496047c00bdf26ad6b372160be52c73cc8d2ff11957d2118ffeb99b"));
  });
}

// One module for lines, TTA and pages (InkCommons Recognition ADR 0050),
// built by ../build/rebuild-recognizer.sh. The query changes with the
// SHA-256, so a browser never checks a cached older module against it.
const RECOGNIZER_SHA256 = "7c62e03f0f992a1a7d0641c6192824efaf82a3f4328dc831c66bca58d0b0d129";
function recognizerModule() {
  const url = new URL(`./recognizer.wasm?v=${RECOGNIZER_SHA256.slice(0, 8)}`, import.meta.url);
  return cached(url, async url => WebAssembly.compile(await checked(url, RECOGNIZER_SHA256)));
}

export async function loadRecognizer(local, language, demo = false) {
  if (language !== "en" && language !== "fr") throw new RangeError("Unsupported language");
  const base = local ? new URL("./model/", import.meta.url) : MODEL_BASE_URL;
  const trajectory = demo ? (local ? new URL("fusion/", base) : FUSION_BASE_URL) : base;
  // Each reader owns one LM. Keep the reader instead of a second copy of the LM bytes.
  return cached(new URL(`lm/${language}-4.lm`, trajectory), async () => {
    const [wasm, weights, alphabet, lm] = await Promise.all([
      recognizerModule(),
      cached(new URL("model.safetensors", trajectory), demo
        ? url => checked(url, "1b8f1caf81c95dd390c02927c125e3b30c68eab52024a757a4c2e4bab244f4c2") : bytes),
      cached(new URL("model.alphabet.txt", base), bytes),
      bytes(new URL(`lm/${language}-4.lm`, base)),
    ]);
    const reader = await createRecognizer(wasm, { weights, alphabet, lm });
    const options = {
      languages: [language], maxCandidates: 4,
      beamWidth: 4, lmOrder: 4, lmWeight: 0.35, wordBonus: 1.5, charBonus: 1.0,
    };
    return { reader, options };
  });
}

// Inline maths and alphanumeric read with the maths LM (ADR 0032), never with
// the prose LM, so one reader serves both languages. Download it on first use.
export async function loadMathReader(local) {
  const base = local ? new URL("./model/", import.meta.url) : MODEL_BASE_URL;
  return cached(new URL("lm/math-5.lm", base), async url => {
    const [wasm, weights, alphabet, mathLm] = await Promise.all([
      recognizerModule(),
      cached(new URL("model.safetensors", base), bytes),
      cached(new URL("model.alphabet.txt", base), bytes),
      bytes(url),
    ]);
    return createRecognizer(wasm, { weights, alphabet, mathLm });
  });
}

// Formulas (M8.15b) read with the M8.10 maths module and the M8.17b stroke
// model: a pair model and a context model, fine-tuned on synthetic formulas
// of the current engine (open-hook z, crossed x) with 5 % features from the
// real ink of one consenting writer (M8.17b arm b1, seed 8), under math/ in
// the same Hub repository (tag m8.17b-math-preview), with the unchanged
// M8.11c LaTeX token prior next to them (math/latex-prior.tsv, built from synthetic formulas only).
// Pin the commit, as tools/fetch-model.sh does. Every file must match its
// SHA-256 before use, so a different upload fails instead of loading other
// weights.
const MATH_BASE_URL = "https://huggingface.co/InkCommons/inkcommons-recognition-preview/resolve/56804514768d5feb3caf48ef6794565599086eb6/math/";
const MATH_FILES = {
  pairs: ["pairs.safetensors", "31b73ab5d33b2b3c1d23a02c3bd396bc56e9f58e28411df89945ec5f701ce257"],
  pairsAlphabet: ["pairs.alphabet.txt", "548ed5d1cd284e9f3a1cc9ce0e83b2026a62e307a8e77ea069587d5cc4af6fa1"],
  context: ["context.safetensors", "7ee3564db9e4b963fd14c2f403efb5c487a3498e1a11d2d389405f716bfcb004"],
  contextAlphabet: ["context.alphabet.txt", "446ad6989706cd0ecbbc0d47a9ec737f2c126b1a075790f787d323490e905dd2"],
};
const [, MATH_REPO, MATH_COMMIT] = /^https:\/\/huggingface\.co\/(.+)\/resolve\/([0-9a-f]{40})\/math\/$/.exec(MATH_BASE_URL);
/** The Hub repository and commit of the maths model, recorded with Evaluate's formula readings. */
export function mathModelInfo(local) {
  return { id: MATH_REPO, revision: local ? "local" : MATH_COMMIT };
}
export const MATH_MODEL = { id: "inkcommons-math-stroke-model", version: "m8.17b-2026-12-26" };
// Readings rescore their candidates with the prior at the weight M8.11c
// chose on the real dev set.
const MATH_PRIOR = ["latex-prior.tsv", "8ef33c4a25c53f2e814130323d3a52198dbd597af9a6c2fca18e134bbcac4dd6"];
export const MATH_PRIOR_WEIGHT = 0.25;

async function checked(url, sha256) {
  const data = await bytes(url);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
  const hex = Array.from(digest, b => b.toString(16).padStart(2, "0")).join("");
  if (hex !== sha256) throw new Error(`Unexpected SHA-256 for ${url.pathname}`);
  return data;
}

// math.wasm and the models download on first use of the Formula type only.
export async function loadFormulaReader(local, preview = false) {
  const base = local ? new URL("./model/math/", import.meta.url) : new URL(MATH_BASE_URL);
  const file = preview ? "math-279.wasm" : "math.wasm";
  const module = new URL(file, import.meta.url);
  return cached(new URL(file, base), async () => {
    const names = Object.keys(MATH_FILES);
    const [wasm, prior, ...files] = await Promise.all([
      preview ? checked(module, "c0847f072dc08df4b226d300fd24ce35d83cb9d15abc1957d83e38c9a8101222") : bytes(module),
      checked(new URL(MATH_PRIOR[0], base), MATH_PRIOR[1]),
      ...names.map(name => checked(new URL(MATH_FILES[name][0], base), MATH_FILES[name][1])),
    ]);
    const model = Object.fromEntries(names.map((name, i) => [name, files[i]]));
    return createMathRecognizer(wasm, { ...model, model: MATH_MODEL, prior, priorWeight: MATH_PRIOR_WEIGHT });
  });
}
