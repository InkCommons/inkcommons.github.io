// Store-only ZIP32 for generated ASCII filenames and UTF-8 text contents.
function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return ~crc >>> 0;
}

export function zip(files) {
  const encoder = new TextEncoder();
  const entries = [];
  const directory = [];
  let offset = 0;
  let size = 0;
  for (const [filename, text] of files) {
    const name = encoder.encode(filename);
    const bytes = encoder.encode(text);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 10, true); // Version 1.0, flags and compression method zero.
    local.setUint16(12, 0x21, true); // Fixed DOS date 1980-01-01. No capture date.
    local.setUint32(14, crc32(bytes), true);
    local.setUint32(18, bytes.length, true);
    local.setUint32(22, bytes.length, true);
    local.setUint16(26, name.length, true);
    entries.push(local, name, bytes);

    const central = new DataView(new ArrayBuffer(46));
    central.setUint32(0, 0x02014b50, true);
    central.setUint16(4, 10, true);
    // Version needed through extra field length are shared with the local header.
    new Uint8Array(central.buffer, 6).set(new Uint8Array(local.buffer, 4));
    central.setUint32(42, offset, true);
    directory.push(central, name);
    offset += local.byteLength + name.length + bytes.length;
    size += central.byteLength + name.length;
  }
  if (offset + size >= 0xffffffff || files.length >= 0xffff) throw new RangeError("ZIP32 limit");
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, size, true);
  end.setUint32(16, offset, true);
  return new Blob([...entries, ...directory, end], { type: "application/zip" });
}
