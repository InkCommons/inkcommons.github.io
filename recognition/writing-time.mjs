// When a sample was written, in absolute UTC time: `startedAt` at the first
// pen-down, `endedAt` at the last pen-up (the last point of the last stroke).
// Each point's `t` is the pointer event's timeStamp, in milliseconds from
// the page's time origin (`performance.timeOrigin`), so the absolute time is
// their sum. Times are ISO 8601 with milliseconds and `Z`, as
// `Date.prototype.toISOString` writes them: "2026-12-19T17:03:23.758Z".
// Exports keep UTC; pages that show a time show it in local time.

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

/** Whether `value` is an ISO 8601 UTC time as written here. */
export function isUtcTime(value) {
  return typeof value === "string" && ISO.test(value) && new Date(value).toISOString() === value;
}

/**
 * `{ startedAt, endedAt }` for strokes drawn live on this page, or null when
 * a point has no time. `origin` is the page's time origin.
 */
export function writingTimes(strokes, origin = globalThis.performance?.timeOrigin) {
  const first = strokes?.[0]?.points?.[0]?.t, last = strokes?.at(-1)?.points?.at(-1)?.t;
  if (![origin, first, last].every(Number.isFinite) || last < first) return null;
  return { startedAt: new Date(origin + first).toISOString(), endedAt: new Date(origin + last).toISOString() };
}

/**
 * The checked `{ startedAt, endedAt }` of a sample, `{}` when it has none.
 * Both or neither; the end is never before the start.
 */
export function timesOf(sample, check) {
  const { startedAt, endedAt } = sample;
  if (startedAt == null && endedAt == null) return {};
  check(isUtcTime(startedAt) && isUtcTime(endedAt) && startedAt <= endedAt, "sample time");
  return { startedAt, endedAt };
}

/** The InkML context timestamp that the T channel counts from. */
export function timestampXml(startedAt) {
  return startedAt ? `\n    <timestamp xml:id="start" timeString="${startedAt}"/>` : "";
}

/** The start time an InkML document records, or undefined. */
export function timestampOf(ink) {
  return /<timestamp xml:id="start" timeString="([^"]*)"\/>/.exec(ink)?.[1];
}
