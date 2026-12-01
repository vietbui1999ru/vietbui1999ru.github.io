<script lang="ts">
import type { Attachment } from "svelte/attachments";
import { NAV_LINKS } from "../../data/navLinks";
import { isCurrentPage } from "../../lib/urls";
import { edgeFade, scrollTargetFor } from "../../lib/pill-scroll";
import { Moon, PenTool, Circle, Sun } from "@lucide/svelte";

let { pathname }: { pathname: string } = $props();
let activeHref = $state("");
let dark = $state(false);
let inkAmbientEnabled = $state(true);

function toggleTheme() {
  dark = !dark;
  document.documentElement.classList.toggle("dark", dark);
  localStorage.setItem("theme", dark ? "dark" : "light");
}

function toggleInkAmbient() {
  inkAmbientEnabled = !inkAmbientEnabled;
  document.documentElement.classList.toggle("ink-ambient-disabled", !inkAmbientEnabled);
  localStorage.setItem("ink-ambient", inkAmbientEnabled ? "on" : "off");
  window.dispatchEvent(new CustomEvent("ink-ambient-change", { detail: { enabled: inkAmbientEnabled } }));
}

function readPreferences(_node: HTMLElement) {
  dark = document.documentElement.classList.contains("dark");
  inkAmbientEnabled = !document.documentElement.classList.contains("ink-ambient-disabled");
  activeHref = pathname;
}

// The pill row (#59): centre the current link, then keep the edge-fade flags in step.
// The index comes from the pathname prop; aria-current reaches the DOM in a later effect.
// The island is not persisted, so each page swap mounts a new nav with a fixed pathname.
const pillScroll: Attachment<HTMLElement> = (scroller) => {
  const updateFade = () => {
    const fade = edgeFade(scroller.scrollLeft, scroller.clientWidth, scroller.scrollWidth);
    scroller.toggleAttribute("data-fade-start", fade.start);
    scroller.toggleAttribute("data-fade-end", fade.end);
  };
  const current = NAV_LINKS.findIndex((link) => isCurrentPage(pathname, link.href));
  const link = current >= 0 ? scroller.querySelectorAll<HTMLElement>("a")[current] : undefined;
  if (link) {
    scroller.scrollLeft = scrollTargetFor(link.offsetLeft, link.offsetWidth, scroller.clientWidth, scroller.scrollWidth);
  }
  updateFade();
  scroller.addEventListener("scroll", updateFade, { passive: true });
  window.addEventListener("resize", updateFade);
  return () => {
    scroller.removeEventListener("scroll", updateFade);
    window.removeEventListener("resize", updateFade);
  };
};

const focusRing = "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ink";
</script>

<nav
  aria-label="Mobile site navigation"
  class="fixed inset-x-[12px] bottom-[calc(env(safe-area-inset-bottom,0px)+8px)] z-50 flex overflow-hidden rounded-full border-[1.5px] border-ink bg-paper/95 shadow-hard-sm backdrop-blur md:hidden"
  {@attach readPreferences}
>
  <div
    data-pill-scroll
    class="pill-scroll relative flex min-w-0 flex-1 snap-x snap-proximity overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    {@attach pillScroll}
  >
    {#each NAV_LINKS as link, i (link.href)}
      <a
        href={link.href}
        aria-current={isCurrentPage(activeHref, link.href) ? "page" : undefined}
        class={[
          "relative isolate flex h-[48px] w-[64px] shrink-0 snap-start flex-col items-center justify-center font-mono uppercase no-underline",
          focusRing,
          isCurrentPage(activeHref, link.href) ? "text-ink" : "text-journal-1",
        ]}
      >
        {#if isCurrentPage(activeHref, link.href)}
          <span aria-hidden="true" class="absolute inset-[4px] -z-10 rounded-full bg-pastel-butter"></span>
        {/if}
        <span class="text-[0.58rem] text-journal-2">{String(i + 1).padStart(2, "0")}</span>
        <span class="text-[0.62rem] leading-tight tracking-wide">{link.label}</span>
      </a>
    {/each}
  </div>

  <div data-pill-toggles class="flex shrink-0 border-l border-journal-3">
    <button
      onclick={toggleInkAmbient}
      aria-label={inkAmbientEnabled ? "Disable ink ambient animation" : "Enable ink ambient animation"}
      aria-pressed={inkAmbientEnabled}
      class={["grid h-[48px] w-[44px] cursor-pointer place-items-center border-0 bg-transparent font-mono text-ink", focusRing]}
    >
      {#if inkAmbientEnabled}<PenTool size={18} strokeWidth={1.75} />{:else}<Circle size={12} strokeWidth={2} />{/if}
    </button>
    <button
      onclick={toggleTheme}
      aria-label="Toggle dark mode"
      class={["grid h-[48px] w-[44px] cursor-pointer place-items-center border-0 bg-transparent font-mono text-ink", focusRing]}
    >
      {#if dark}<Sun size={18} strokeWidth={1.75} />{:else}<Moon size={18} strokeWidth={1.75} />{/if}
    </button>
  </div>
</nav>
