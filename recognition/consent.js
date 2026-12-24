// Credit and uses for exported ZIPs (ADR 0025), shared by the capture,
// evaluate and adapt pages. Anonymous by default. Neither use is required:
// with none ticked the ZIP is a personal export. Training is an extra on top
// of evaluation, never on its own. collection.mjs writes and checks the result.
// Contributions are sent by e-mail (createSend below): the site has no server.
const markup = `
  <legend data-i18n="consent.legend">Credit and uses</legend>
  <p id="consent-note" class="contribute-only" data-i18n="consent.open">To contribute, tick at least one use and the CC BY 4.0 licence, export the ZIP, then send it by e-mail with the button that appears. With no use ticked, the ZIP is a personal export: keep it.</p>
  <p id="consent-note-personal" class="personal-only" data-i18n="consent.adapt">ZIPs from this page carry no licence and stay personal. To contribute your ink, use the Capture or Evaluate page.</p>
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
    <span data-i18n="consent.evaluation">Use for evaluation: I have read this notice and freely consent to the evaluation described using my samples. Required to contribute.</span></label>
  <label class="check"><input type="checkbox" id="training" autocomplete="off" disabled>
    <span data-i18n="consent.training">Also allow training models (optional, with evaluation)</span></label>
  <p id="purpose" role="status"></p>
  <p data-i18n-html="consent.more">You can change or withdraw these choices later. Training already done can’t be undone. Read the information notice, version 1.2, before you contribute: <code>docs/data/consent-en.md</code> in <a href="https://github.com/InkCommons/inkcommons-recognition">InkCommons Recognition ↗</a>.</p>`;

// Fill an empty <fieldset> and call changed() after every choice. Pages that
// can't record a licence, like Adapt, pass { contribute: false }.
export function createConsent(fieldset, changed = () => {}, { contribute = true } = {}) {
  const { set, translate } = window.InkCommonsI18n;
  fieldset.innerHTML = markup;
  fieldset.querySelector(contribute ? "#consent-note-personal" : "#consent-note").remove();
  fieldset.querySelector(contribute ? "#consent-note" : "#consent-note-personal").id = "consent-note";
  fieldset.setAttribute("aria-describedby", "consent-note");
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

// Contributions go by e-mail to the maintainer, an address the maintainer
// chose to publish. A mailto link can't attach the ZIP, so the body asks for it.
export const contributionAddress = "s.celles+inkcommons@gmail.com";

const sendMarkup = `
  <h3 data-i18n="consent.send.title">Send your contribution</h3>
  <p id="send-personal" data-i18n="consent.send.personal">This ZIP is a personal export: keep it. To contribute, tick at least one use and the CC BY 4.0 licence, then export again.</p>
  <div id="send-ready">
    <p data-i18n-html="consent.send.attach"><strong>Attach the ZIP you just downloaded</strong> to the e-mail: an e-mail link can’t attach files for you.</p>
    <a class="button primary" id="send-mail" data-i18n="consent.send.button">Send by e-mail</a>
    <p><span data-i18n="consent.send.address">No mail app? Write to</span> <a id="send-address" class="address" translate="no"></a></p>
    <ul>
      <li data-i18n="consent.send.who">Who receives it: the InkCommons maintainer, at this address.</li>
      <li data-i18n="consent.send.use">How it is used: only for the uses you ticked, under the CC BY 4.0 licence you granted.</li>
      <li data-i18n="consent.send.publish">Your ink is never published: only anonymous group statistics.</li>
      <li data-i18n="consent.send.withdraw">To withdraw or get a copy, reply to the same address. Everything is erased, except what models already learned and statistics already published.</li>
      <li data-i18n="consent.send.servers">E-mail passes through your provider’s servers and Gmail’s, possibly outside the European Economic Area. We delete it once your ZIP is filed.</li>
      <li data-i18n="consent.send.adult">By sending, you confirm that you are at least 18, legally an adult where you live, and that this is your own handwriting.</li>
    </ul>
  </div>`;

function localDate(date) {
  const pad = n => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** The subject line, the same in every language so the maintainer can filter it. */
export function contributionSubject(kind, date = new Date()) {
  return `[InkCommons] Contribution – ${kind} – ${localDate(date)}`;
}

// Fill an empty element with the e-mail step. Call show() after a successful
// export and hide() when a choice changes, so the e-mail matches the ZIP.
export function createSend(element) {
  const { t, set, translate } = window.InkCommonsI18n;
  element.innerHTML = sendMarkup;
  translate(element);
  const get = id => element.querySelector("#" + id);
  const address = get("send-address");
  address.textContent = contributionAddress;
  address.href = "mailto:" + contributionAddress;
  element.hidden = true;
  return {
    // kind names the set in the subject. contributor and licenceAccepted are
    // those written to the ZIP. Sending needs a use and the licence.
    show({ kind, file, count, contributor, licenceAccepted }) {
      const ready = licenceAccepted === true && contributor.uses.evaluation === true;
      get("send-personal").hidden = ready;
      get("send-ready").hidden = !ready;
      element.hidden = false;
      if (!ready) return;
      const body = () => t("consent.send.body", {
        file, count,
        uses: t(contributor.uses.training ? "consent.send.uses.both" : "consent.send.uses.evaluation"),
        credit: contributor.credit === "named" ? contributor.name.normalize("NFC") : t("consent.send.anonymous"),
      });
      set(get("send-mail"), () => "mailto:" + contributionAddress + "?subject=" +
        encodeURIComponent(contributionSubject(kind)) + "&body=" + encodeURIComponent(body()), "href");
    },
    hide() {
      element.hidden = true;
    },
  };
}
