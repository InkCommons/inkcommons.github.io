// Deep links for the demo, documented in the README under "Deep links":
// ?lang=en|fr chooses the recognition language, type= the output type and
// debug=1 or 0 shows or hides the debug panel for this visit, without
// changing the remembered choice. Invalid values are ignored. The page keeps
// the address current with history.replaceState.
const { t } = window.InkCommonsI18n;
const params = new URLSearchParams(location.search);
const linkedLang = params.get("lang") === "en" || params.get("lang") === "fr";
const flag = (value) =>
  value === "1" || value === "true" ? true : value === "0" || value === "false" ? false : null;

// Settings from the address. Each is null when absent or invalid.
export function linkedSettings(outputType) {
  const lang = params.get("lang"),
    type = params.get("type");
  return {
    lang: lang === "en" || lang === "fr" ? lang : null,
    type: [...outputType.options].some((o) => o.value === type) ? type : null,
    debug: flag(params.get("debug")),
  };
}

function address({ language, outputType, chosen, debug }, share) {
  const next = new URLSearchParams(location.search);
  for (const key of ["lang", "type", "debug"]) next.delete(key);
  // A language chosen on the page lasts for the tab session, so the address
  // only carries it when the page was opened with lang. A shared link fixes it.
  if (share || (linkedLang && chosen())) next.set("lang", language.value);
  if (outputType.value !== "auto") next.set("type", outputType.value);
  if (debug?.checked) next.set("debug", "1");
  const query = next.toString();
  return location.pathname + (query ? "?" + query : "") + location.hash;
}

export function trackLink({ language, outputType, chosen }) {
  const debug = document.querySelector("#debug-mode");
  const controls = { language, outputType, chosen, debug };
  const write = () => history.replaceState(history.state, "", address(controls, false));
  for (const control of [language, outputType, debug]) control?.addEventListener("change", write);
  const status = document.querySelector("#link-status");
  document.querySelector("#copy-link").addEventListener("click", async () => {
    const url = new URL(address(controls, true), location.href).href;
    try {
      await navigator.clipboard.writeText(url);
      status.textContent = t("demo.linkCopied");
    } catch {
      status.textContent = t("demo.linkManual") + url;
    }
  });
}
