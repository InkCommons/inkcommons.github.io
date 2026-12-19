// Adapt is now the optional "Adapt to my handwriting" step of the evaluate
// page. Keep old links working: go there with the step open, keeping
// ?local and ?lang. The meta refresh covers pages without JavaScript.
const next = new URL("../evaluate/", location.href);
const params = new URLSearchParams(location.search);
for (const key of ["local", "lang"]) if (params.has(key)) next.searchParams.set(key, params.get(key));
next.searchParams.set("adapt", "1");
location.replace(next.href);
