// Page scripts under Astro's ClientRouter. A bundled script runs once, but each navigation
// swaps in a new body, so per-page setup must run again on every page load (#42).

type Cleanup = () => void;

/**
 * Runs `install` on each `astro:page-load` and the cleanup it returned on the next
 * `astro:before-swap`. Returns a function that removes the listeners and runs any
 * pending cleanup.
 */
export function onPageLoad(install: () => Cleanup | void): Cleanup {
  let cleanup: Cleanup | undefined;
  const runCleanup = () => {
    const pending = cleanup;
    cleanup = undefined;
    pending?.();
  };
  const load = () => {
    runCleanup();
    cleanup = install() ?? undefined;
  };
  document.addEventListener("astro:page-load", load);
  document.addEventListener("astro:before-swap", runCleanup);
  return () => {
    document.removeEventListener("astro:page-load", load);
    document.removeEventListener("astro:before-swap", runCleanup);
    runCleanup();
  };
}

/**
 * Sets the `dark` and `ink-ambient-disabled` classes from the stored preferences. The
 * inline head script does this before the first paint. For page swaps, see
 * `keepPreferencesAcrossSwaps`.
 */
export function applyStoredPreferences(root: HTMLElement): void {
  const theme = localStorage.getItem("theme");
  const dark = theme === "dark" || (!theme && matchMedia("(prefers-color-scheme: dark)").matches);
  root.classList.toggle("dark", dark);
  root.classList.toggle("ink-ambient-disabled", localStorage.getItem("ink-ambient") === "off");
}

/**
 * A ClientRouter swap copies the incoming `<html>` attributes over the current ones. The
 * server-rendered page has no `dark` class, so the class must be on the incoming root
 * before the swap. A fix after the swap is too late: the new body paints light, and its
 * colour transition fades it to dark, which shows as a bright flash in dark mode.
 * Returns a function that removes the listener.
 */
export function keepPreferencesAcrossSwaps(): () => void {
  const beforeSwap = (event: Event) => {
    const next = (event as Event & { newDocument?: Document }).newDocument;
    if (next) applyStoredPreferences(next.documentElement);
  };
  document.addEventListener("astro:before-swap", beforeSwap);
  return () => document.removeEventListener("astro:before-swap", beforeSwap);
}
