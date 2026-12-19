// Full-screen mode, shared by the Formula demo and the Evaluate page: the
// pad and its readings fill the screen. It uses the Fullscreen API
// (prefixed on older Safari and iPadOS) and falls back to a fixed, viewport-sized layout where the API is
// missing or refused (iPhone Safari, some embedded views). Esc leaves both:
// the browser handles it for the API, a key listener for the fallback. The
// toggle button stays on screen, so touch tablets without a keyboard can
// leave too. `moved` lists elements that join the toolbar while full screen
// (the guide choice) and go back to their place when it ends.
const current = () => document.fullscreenElement ?? document.webkitFullscreenElement ?? null;
const leave = () => (document.exitFullscreen ?? document.webkitExitFullscreen)?.call(document);

export function createFullscreen({ target, button, toolbar, moved = [], label, onChange = () => {} }) {
  let fallback = false;
  const homes = moved.map(element => ({ element, parent: element.parentNode, next: element.nextSibling }));
  const active = () => fallback || current() === target;

  function sync() {
    const on = active();
    target.classList.toggle("is-fullscreen", on);
    target.classList.toggle("is-fullscreen-fallback", fallback);
    document.documentElement.classList.toggle("has-fullscreen-fallback", fallback);
    button.setAttribute("aria-pressed", String(on));
    label(on);
    if (on) for (const { element } of homes) toolbar.insertBefore(element, button);
    else for (const { element, parent, next } of homes) parent.insertBefore(element, next?.parentNode === parent ? next : null);
    onChange(on);
  }

  async function enter() {
    if (active()) return;
    if (target.requestFullscreen) {
      try {
        await target.requestFullscreen({ navigationUI: "hide" });
        return;
      } catch { /* Refused: fall back below. */ }
    } else if (target.webkitRequestFullscreen) {
      // Older Safari returns nothing and reports a refusal as an event.
      document.addEventListener("webkitfullscreenerror", () => {
        fallback = true;
        sync();
      }, { once: true });
      target.webkitRequestFullscreen();
      return;
    }
    fallback = true;
    sync();
  }

  async function exit() {
    if (fallback) {
      fallback = false;
      sync();
    } else if (current()) {
      try { await leave(); } catch { sync(); }
    }
  }

  for (const type of ["fullscreenchange", "webkitfullscreenchange"]) document.addEventListener(type, sync);
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && fallback) {
      event.preventDefault();
      exit();
    }
  });
  button.addEventListener("click", () => (active() ? exit() : enter()));
  label(false);
  return { get active() { return active(); }, enter, exit };
}
