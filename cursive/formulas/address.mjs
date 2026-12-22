// Preserve public query links and keep recognition results out of HTTP requests.
export function linkedFormula({ search, hash }) {
  const value = new URLSearchParams(hash.slice(1)).get("latex");
  return { latex: value ?? new URLSearchParams(search).get("latex"), fragment: value !== null };
}

export function formulaAddress(path, settings, latex, fragment) {
  const query = new URLSearchParams(settings);
  if (!fragment && latex) query.set("latex", latex);
  else query.delete("latex");
  const hash = fragment ? "#" + new URLSearchParams({ latex }) : "";
  return path + (query.size ? "?" + query : "") + hash;
}
