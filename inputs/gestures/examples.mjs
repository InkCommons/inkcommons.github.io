// Capture and Evaluate deliberately forbid fetch. Bundle the synthetic
// timed ink as a module and download exactly the same bytes we replay.
const gestures = {
  space: "91 21 1600, 91 45 2340, 91 68 3050",
  insert: "77 57 1600, 92 32 2340, 108 57 3050",
  bridge: "73 58 1600, 80 38 2050, 103 38 2600, 112 58 3050",
  short: "12 45 1600, 86 47 2083, 16 51 2567, 84 53 3050",
  slanted: "10 43 1600, 65 16 1807, 16 57 2014, 76 25 2221, 22 68 2429, 81 40 2636, 31 79 2843, 76 56 3050",
  vertical: "32 10 1600, 34 80 1890, 43 16 2180, 47 71 2470, 53 8 2760, 58 81 3050",
  loop: "90 45 1600, 89 52 1645, 87 60 1691, 83 66 1736, 78 72 1781, 72 77 1827, 65 80 1872, 57 82 1917, 49 83 1962, 41 82 2008, 33 80 2053, 26 77 2098, 20 72 2144, 15 66 2189, 11 60 2234, 9 52 2280, 8 45 2325, 9 38 2370, 11 30 2416, 15 24 2461, 20 18 2506, 26 13 2552, 33 10 2597, 41 8 2642, 49 7 2688, 57 8 2733, 65 10 2778, 72 13 2823, 78 18 2869, 83 24 2914, 87 30 2959, 89 38 3005, 90 45 3050",
};

export function exampleInkml(name) {
  if (!Object.hasOwn(gestures, name)) throw new Error("Unknown gesture");
  return `<?xml version="1.0" encoding="UTF-8"?>
<ink xmlns="http://www.w3.org/2003/InkML">
  <traceFormat><channel name="X" type="decimal"/><channel name="Y" type="decimal"/><channel name="T" type="decimal" units="ms"/></traceFormat>
  <annotation type="source">InkCommons synthetic gesture example</annotation>
  <trace xml:id="left">27 28 0, 32 25 40, 37 26 70, 43 34 120, 55 58 210, 61 64 250, 69 60 290</trace>
  <trace xml:id="right">67 26 380, 61 25 410, 56 33 450, 41 55 540, 34 64 600, 26 62 640</trace>
  <trace xml:id="bar">116 46 700, 148 46 790</trace>
  <trace xml:id="stem">132 30 850, 132 62 940</trace>
  <trace xml:id="one">178 36 1000, 192 22 1070, 192 65 1190</trace>
  <trace xml:id="gesture">${gestures[name]}</trace>
</ink>
`;
}
