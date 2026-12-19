// A sample's writing times (recognition/writing-time.mjs): `startedAt` and
// `endedAt`, ISO 8601 UTC with milliseconds and Z, between `since` (taken
// before the test wrote) and now, the end not before the start, and the
// InkML context timestamp equal to the start, with the last T value (ms from
// the first point) the time from start to end, to the millisecond.
const assert = require("node:assert/strict");

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

/** Checks the times of a manifest `sample` and its `ink`; returns the sample without them. */
function checkTimes(sample, ink, since, label = sample.id) {
  const { startedAt, endedAt, ...rest } = sample;
  for (const time of [startedAt, endedAt]) {
    assert.match(time ?? "", ISO, `${label}: ISO 8601 UTC time`);
    assert.equal(new Date(time).toISOString(), time, `${label}: a real time`);
  }
  assert(since <= startedAt && startedAt <= endedAt && endedAt <= new Date().toISOString(),
    `${label}: written between ${since} and now, start before end (${startedAt}, ${endedAt})`);
  const stamp = /<context>[\s\S]*<timestamp xml:id="start" timeString="([^"]+)"\/>[\s\S]*<\/context>/.exec(ink)?.[1];
  assert.equal(stamp, startedAt, `${label}: InkML context timestamp`);
  const traces = [...ink.matchAll(/<trace xml:id="t\d+">([^<]*)<\/trace>/g)].map(m => m[1]);
  const lastT = Number(traces.at(-1).split(", ").at(-1).split(" ")[2]);
  const span = Date.parse(endedAt) - Date.parse(startedAt);
  assert(Math.abs(span - lastT) <= 1, `${label}: end ${span} ms after start, last T ${lastT}`);
  return rest;
}

module.exports = { checkTimes };
