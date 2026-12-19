// Evaluation choices: each category of the text prompt pools (../draw.js),
// a mixed run, and the maths formulas (./maths.mjs), read with the demo's
// Formula model and exported in the maths capture format. Old links with
// set=words or set=numbers still work: both are pool categories.
import { categories, mixed } from "../draw.js";
import { MATHS } from "./maths.mjs";

export const sets = Object.fromEntries([...categories, mixed, MATHS].map(category => [category, {}]));
