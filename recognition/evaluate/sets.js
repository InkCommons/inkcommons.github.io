// Evaluation choices: each category of the text prompt pools (../draw.js),
// a mixed run, and the maths hook. Old links with set=words or set=numbers
// still work: both are pool categories.
// Maths is a hook for the M8 formula reader on the demo. Mark it available
// once that lands; it will also need the maths capture export
// (../capture/math-export.mjs), not the word one.
import { categories, mixed } from "../draw.js";

export const sets = Object.fromEntries([...categories, mixed].map(category => [category, {}]));
sets.maths = { available: false };
