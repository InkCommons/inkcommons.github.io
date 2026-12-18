// Credit and uses for exported ZIPs (ADR 0025), shared by the capture and
// adapt pages. Anonymous by default. Neither use is required: with none
// ticked the ZIP is a personal export. Training is an extra on top of
// evaluation, never on its own. collection.mjs writes and checks the result.
const markup = `
  <legend data-i18n="consent.legend">Credit and uses</legend>
  <p id="consent-note" data-i18n="consent.closed">Collection is not open yet. These choices are saved in the ZIP for a future contribution. Keep the file for now and don’t send it to anyone.</p>
  <p id="credit" data-i18n="consent.credit">How should we credit you?</p>
  <div role="radiogroup" aria-labelledby="credit">
    <label class="check"><input type="radio" name="credit" id="anonymous" value="anonymous" autocomplete="off" checked>
      <span data-i18n="consent.anonymous">Anonymous, as “InkCommons volunteers”. No name is stored.</span></label>
    <label class="check"><input type="radio" name="credit" id="named" value="named" autocomplete="off">
      <span data-i18n="consent.named">With a name or pseudonym of my choice</span></label>
  </div>
  <label id="name-field" hidden><span data-i18n="consent.name">Name or pseudonym for the credits</span>
    <input id="name" type="text" dir="auto" autocomplete="off" autocapitalize="off" spellcheck="false" aria-describedby="name-error">
  </label>
  <p id="name-error" role="alert"></p>
  <p data-i18n="consent.honest">Anonymous means without your name, not untraceable. Handwriting itself can identify you to people who know it.</p>
  <label class="check"><input type="checkbox" id="evaluation" autocomplete="off">
    <span data-i18n="consent.evaluation">Use for evaluation (optional)</span></label>
  <label class="check"><input type="checkbox" id="training" autocomplete="off" disabled>
    <span data-i18n="consent.training">Also allow training models (optional, with evaluation)</span></label>
  <p id="purpose" role="status"></p>
  <p data-i18n-html="consent.more">You can change or withdraw these choices later. Training already done can’t be undone. Both uses await legal review. Read the draft contribution protocol in <a href="https://github.com/InkCommons/inkcommons-recognition">InkCommons Recognition ↗</a>.</p>`;

// Fill an empty <fieldset> and call changed() after every choice.
export function createConsent(fieldset, changed = () => {}) {
  const { set, translate } = window.InkCommonsI18n;
  fieldset.setAttribute("aria-describedby", "consent-note");
  fieldset.innerHTML = markup;
  translate(fieldset);
  const get = id => fieldset.querySelector("#" + id);
  const anonymous = get("anonymous"), named = get("named"), name = get("name");
  const evaluation = get("evaluation"), training = get("training");

  // Spaces are tidied here. collection.mjs checks the rest and never tests for a real name.
  const creditName = () => name.value.trim().replace(/\s+/gu, " ");

  function render() {
    get("name-field").hidden = !named.checked;
    training.disabled = !evaluation.checked;
    if (!evaluation.checked) training.checked = false;
    set(get("purpose"), evaluation.checked ? "" : "consent.personal");
  }
  function update() {
    render();
    changed();
  }

  for (const input of [anonymous, named, evaluation, training, name]) {
    input.addEventListener(input === name ? "input" : "change", () => {
      set(get("name-error"), "");
      update();
    });
  }

  const consent = {
    // A named credit without a name can't be exported yet.
    get missing() {
      return named.checked && !creditName();
    },
    contributor() {
      const uses = { evaluation: evaluation.checked, training: training.checked };
      return named.checked ? { credit: "named", name: creditName(), uses } : { credit: "anonymous", uses };
    },
    // Show the choices read from an imported ZIP, or the defaults.
    restore(contributor) {
      const isNamed = contributor?.credit === "named";
      named.checked = isNamed;
      anonymous.checked = !isNamed;
      name.value = isNamed ? contributor.name : "";
      evaluation.checked = !!contributor?.uses?.evaluation;
      training.checked = evaluation.checked && !!contributor?.uses?.training;
      set(get("name-error"), "");
      update();
    },
    reset() {
      consent.restore(undefined);
    },
    // Report an invalid name from writeCaptureZip. Returns false for other errors.
    rejected(error) {
      if (!/contributor name/.test(error?.message)) return false;
      set(get("name-error"), "consent.name.invalid");
      name.focus();
      return true;
    },
    clearError() {
      set(get("name-error"), "");
    },
  };
  render();
  return consent;
}
