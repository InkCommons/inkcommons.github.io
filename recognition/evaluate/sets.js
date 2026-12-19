// Evaluation choices: each category of the text prompt pools (../draw.js),
// a mixed run, the maths formulas (./maths.mjs), read with the demo's
// Formula model and exported in the maths capture format, and the texts on
// several lines (MULTILINE: the dev prompts of multiline-v1, read line by
// line, exported in the multi-line capture format). Old links with
// set=words or set=numbers still work: both are pool categories.
import { categories, mixed } from "../draw.js";
import { MATHS } from "./maths.mjs";

export const MULTILINE = "multiline";
export const sets = Object.fromEntries([...categories, mixed, MATHS, MULTILINE].map(category => [category, {}]));
