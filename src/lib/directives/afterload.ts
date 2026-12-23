import type { ClientDirective } from "astro";

// client:afterload: hydrate after the page content. Waits for the window load event
// (at most LOAD_CAP_MS), then for an idle moment (at most IDLE_CAP_MS), then hydrates once.
// requestIdleCallback alone waits for an idle main thread, not an idle network, so on a
// slow connection it would fetch the island while content is still downloading.
// Astro inlines this file into each page as a small script: keep it free of imports.
export const LOAD_CAP_MS = 3000;
export const IDLE_CAP_MS = 500;
export const NO_IDLE_DELAY_MS = 200;

const afterload: ClientDirective = (load) => {
  let started = false;
  const hydrate = async () => {
    const run = await load();
    await run();
  };
  const whenIdle = () => {
    if (started) return;
    started = true;
    if ("requestIdleCallback" in window)
      window.requestIdleCallback(hydrate, { timeout: IDLE_CAP_MS });
    else setTimeout(hydrate, NO_IDLE_DELAY_MS);
  };
  if (document.readyState === "complete") return whenIdle();
  window.addEventListener("load", whenIdle, { once: true });
  setTimeout(whenIdle, LOAD_CAP_MS);
};

export default afterload;
