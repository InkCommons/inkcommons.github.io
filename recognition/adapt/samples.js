// readCaptureZip has already checked the exact capture v1 XML template.
// Keep that source untouched, including timing, pressure and trace spelling.
export function paths(sample) {
  if (sample.strokes) return sample.strokes.map(stroke => stroke.points);
  return Array.from(sample.ink.matchAll(/<trace xml:id="t\d+">([^<]*)<\/trace>/g), match =>
    match[1].split(", ").map(point => {
      const [x, y] = point.split(" ", 2);
      return { x: Number(x), y: Number(y) };
    }));
}

const digest = bytes => crypto.subtle.digest("SHA-256", bytes);
const hex = bytes => Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, "0")).join("");

// Match normalize_height and geometry in the engine. Coordinates enter Rust
// as f32, but the origin subtraction, bounds and division use f64.
async function geometry(strokes) {
  const { x, y } = strokes.find(s => s.length)[0];
  const dx = p => Math.fround(p.x) - Math.fround(x);
  const dy = p => Math.fround(p.y) - Math.fround(y);
  let left = 0, right = 0, top = 0, bottom = 0, count = 0;
  for (const stroke of strokes) {
    for (const p of stroke) {
      left = Math.min(left, dx(p));
      right = Math.max(right, dx(p));
      top = Math.min(top, dy(p));
      bottom = Math.max(bottom, dy(p));
      count++;
    }
  }
  const scale = bottom - top || right - left || 1;
  if (!Number.isFinite(scale)) throw new RangeError("Invalid coordinates");
  const bytes = new DataView(new ArrayBuffer(4 * strokes.length + 8 * count));
  let offset = 0;
  for (const stroke of strokes) {
    bytes.setUint32(offset, stroke.length, true);
    offset += 4;
    for (const p of stroke) {
      bytes.setFloat32(offset, (dx(p) - left) / scale + 0, true);
      bytes.setFloat32(offset + 4, (dy(p) - top) / scale + 0, true);
      offset += 8;
    }
  }
  return digest(bytes);
}

export async function relabel(sample, text) {
  const label = new TextEncoder().encode(text);
  const bytes = new Uint8Array(32 + label.length);
  bytes.set(new Uint8Array(sample.geometry));
  bytes.set(label, 32);
  return { ...sample, text, key: hex(await digest(bytes)) };
}

export async function record(source) {
  const hash = await geometry(paths(source));
  return relabel({
    id: crypto.randomUUID(), geometry: hash, group: hex(hash), excluded: false,
    base: null, created: null, ...source,
  }, source.text);
}

// An identical source is kept for review, excluded by default. Different
// active labels block the whole selection until the writer resolves them.
export function append(samples, incoming) {
  const seen = new Set(samples.map(s => s.key));
  let duplicates = 0;
  for (const sample of incoming) {
    if (seen.has(sample.key)) {
      sample.excluded = true;
      duplicates++;
    }
    seen.add(sample.key);
    samples.push(sample);
  }
  return duplicates;
}

export function review(samples) {
  const groups = new Map();
  for (const [index, sample] of samples.entries()) {
    if (!groups.has(sample.group)) groups.set(sample.group, { first: index + 1, active: 0, count: 0 });
    const group = groups.get(sample.group);
    group.count++;
    if (!sample.excluded) group.active++;
  }
  for (const sample of samples) {
    const group = groups.get(sample.group);
    sample.conflict = group.active > 1 && !sample.excluded;
    sample.related = group.count > 1 ? group.first : null;
  }
}
