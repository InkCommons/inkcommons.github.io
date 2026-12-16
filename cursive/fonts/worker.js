"use strict";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

async function start() {
  const response = await fetch("engine.wasm?v=capitals1");
  if (!response.ok) throw new Error("Could not load the font engine.");
  const { instance } = await WebAssembly.instantiate(await response.arrayBuffer());
  const api = instance.exports;
  // Generation can grow memory, so get a fresh view after each call.
  const read = size => new Uint8Array(api.memory.buffer, api.output(), size).slice();
  self.onmessage = ({ data: { id, query } }) => {
    try {
      const input = encoder.encode(query);
      if (input.length > 4096) throw new Error("Settings are too long.");
      new Uint8Array(api.memory.buffer, api.input(), input.length).set(input);
      const start = performance.now();
      const size = api.generate(input.length);
      const bytes = read(Math.abs(size));
      if (size < 0) throw new Error(decoder.decode(bytes));
      postMessage({ id, bytes, ms: Math.round(performance.now() - start) }, [bytes.buffer]);
    } catch (error) {
      postMessage({ id, error: error.message });
    }
  };
  postMessage({ catalog: decoder.decode(read(api.catalog())) });
}

start().catch(error => postMessage({ error: error.message }));
