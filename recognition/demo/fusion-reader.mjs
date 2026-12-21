/** Create a reusable offline InkML reader. Pass the bundled WebAssembly bytes. */
export async function createReader(wasm) {
  const {instance} = await WebAssembly.instantiate(wasm, {});
  const {memory, reserve, output, recognize} = instance.exports;
  const encoder = new TextEncoder(), decoder = new TextDecoder();
  return (inkml, {language = "fr", mode = "text"} = {}) => {
    if (!["fr", "en"].includes(language) || !["text", "numbers"].includes(mode))
      throw new TypeError("Expected fr/en and text/numbers");
    if (typeof inkml !== "string" || inkml.length > 2097152)
      throw new TypeError("Expected one InkML string up to 2 MiB");
    const input = encoder.encode(inkml);
    if (input.length > 2097152) throw new RangeError("InkML exceeds 2 MiB");
    const ptr = reserve(input.length);
    new Uint8Array(memory.buffer, ptr, input.length).set(input);
    const length = recognize(language === "en", mode === "numbers");
    const start = output();
    const result = JSON.parse(decoder.decode(new Uint8Array(memory.buffer, start, length)));
    if (result.error) throw new Error(result.error);
    return result;
  };
}
