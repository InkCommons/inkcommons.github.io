// Varied writing paths use existing, checked prompts. Keep one shared
// comparison item per text step and rotate the rest by family. Selecting
// another series changes the content even with no saved writing history.
import { generator, shuffle, offered } from "./draw.js?v=2";

// Each family has a reproducible order. Advance by the number drawn each time
// so successive series cover the family before wrapping around.
function picker(step, turn) {
  const random = generator(step);
  return (items, count) => {
    if (items.length < count) throw new RangeError("Insufficient path prompts");
    const order = shuffle(items, random);
    return Array.from({ length: count }, (_, i) => order[(turn * count + i) % order.length]);
  };
}

export function variedText(step, language, series, long = false) {
  const take = picker(step, series);
  const pool = category => offered(category, language);
  // Start with a changing prompt. Keep one familiar example in third place.
  const withAnchor = (items, anchor, count) => {
    const rest = take(items.filter(p => p !== anchor), count - 1);
    rest.splice(2, 0, anchor);
    return rest;
  };
  if (step === 1) {
    const letters = pool("letters");
    const lower = letters.filter(p => /^[a-z]$/.test(p.text));
    return [
      ...withAnchor(lower, lower[0], long ? 12 : 3),
      ...take(letters.filter(p => /^[A-Z]$/.test(p.text)), long ? 10 : 2),
      ...take(letters.filter(p => p.text.length === 1 && !/[a-z]/i.test(p.text)), long ? 8 : 1),
      ...pairs(letters),
    ];
  }
  function pairs(letters) {
    if (long) return take(letters.filter(p => p.text.includes(" ")), 10);
    return [
      ...take(letters.filter(p => /^\p{L}{2} /u.test(p.text)), 1),
      ...take(letters.filter(p => /^\p{L} /u.test(p.text)), 3),
    ];
  }
  if (step === 3) {
    // The French word list also contains “À”. Keep single letters in
    // step 1 on the long path without changing existing short replays.
    const words = pool("words").filter(p => !long || p.text.length > 1);
    return [...withAnchor(words, words[0], long ? 24 : 6), ...take(pool("sentences"), long ? 16 : 4)];
  }
  const numbers = pool("numbers");
  const symbols = pool("symbols");
  if (step === 2) {
    const integers = numbers.filter(p => /^-?\d+$/.test(p.text));
    return [
      ...withAnchor(integers, integers.find(p => p.text === "7"), long ? 10 : 4),
      ...take(symbols.filter(p => p.text.length === 1), long ? 9 : 3),
      ...take(symbols.filter(p => p.outputType === "inline-math" && p.text.length > 1 && !/[°€%]/.test(p.text)), long ? 11 : 3),
    ];
  }
  // Only language-neutral decimals use the local separator. English
  // thousands (1,000) belong to the grouped integers. Keep one of the
  // two spellings of pi since they display identically after localisation.
  const measures = symbols.filter(p => /[°€%]/.test(p.text) && p.text.length > 1);
  return [
    ...withAnchor(measures, measures.find(p => p.text === "20 °C"), long ? 5 : 3),
    ...take(numbers.filter(p => /[€%]/.test(p.text)), long ? 6 : 2),
    ...take(numbers.filter(p => p.language === "und" && /^-?\d+[.,]\d+$/.test(p.text) && p.text !== "3.14"), long ? 6 : 2),
    ...take(numbers.filter(p => /^\d{1,3}([ ,]\d{3})+$/.test(p.text)), long ? 3 : 1),
    ...take(numbers.filter(p => /[:/]|\d-\d/.test(p.text)), long ? 8 : 2),
  ];
}

// One maths list per ZIP. Alternate the two compatible steps between
// Evaluate's own list and the diagnostic list. Step 7 needs set 5's
// extended vocabulary. Never change a formula's split.
export const usesEvaluationList = (step, series) =>
  series !== null && step !== 7 && (series + step) % 2 === 1;

export function variedMaths(step, series, candidates, long = false) {
  const take = picker(step, step === 7 ? series : Math.floor(series / 2));
  if (usesEvaluationList(step, series)) {
    const topics = step === 5
      ? (long ? { equation: 4, power: 5, function: 5, greek: 2, physics: 4 }
              : { equation: 3, power: 2, function: 2, greek: 1, physics: 2 })
      : (long ? { fraction: 3, root: 3, sum: 2, integral: 3, limit: 1 }
              : { fraction: 2, root: 1, sum: 1, integral: 1, limit: 1 });
    return Object.entries(topics).flatMap(([topic, count]) =>
      take(candidates.filter(p => p.topic === topic), count));
  }
  // Sample each topic on both sides of the diagnostic split.
  const categories = [...new Set(candidates.map(p => p.category))];
  return categories.flatMap(category => {
    const group = candidates.filter(p => p.category === category);
    // The control family in step 6 contains just one dev and two test items.
    const [dev, test] = long && category !== "control" ? [2, step === 5 ? 2 : 3] : [1, step === 7 ? 2 : 1];
    return [...take(group.filter(p => p.split === "dev"), dev),
      ...take(group.filter(p => p.split === "test"), test)];
  });
}
