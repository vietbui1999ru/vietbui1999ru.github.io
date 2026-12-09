<script lang="ts">
import { prefetch } from "astro:prefetch";
import { navigate as go } from "astro:transitions/client";
import { untrack } from "svelte";
import { SvelteSet } from "svelte/reactivity";
import type { Attachment } from "svelte/attachments";
import { NAV_LINKS } from "../../data/navLinks";
import { WHEEL, itemPose, pressDepth, type WheelParams } from "../../lib/nav-wheel";
import { installWheelGesture, type WheelView } from "../../lib/nav-wheel-gesture";

// /ui-lab prototype of the wheel navbar (#59 step 2). A held pill lifts and its links turn
// on a flat arc. The sliders tune the motion; the values persist in localStorage.
const KEY = "nav-wheel-lab";
const RANGES: [keyof WheelParams, number, number, number][] = [
  ["holdMs", 150, 2000, 50],
  ["cancelMovePx", 2, 24, 1],
  ["radiusPx", 80, 1200, 10],
  ["tiltDeg", 0, 40, 1],
  ["stepDeg", 3, 52, 0.5],
  ["visible", 1, 3, 0.5],
  ["idleVisible", 1, 3, 0.5],
  ["stiffness", 40, 600, 10],
  ["damping", 0.2, 1, 0.05],
  ["friction", 0.5, 12, 0.5],
  ["snapSpeed", 20, 300, 10],
  ["cancelDyPx", 24, 120, 4],
  ["liftPx", 0, 48, 2],
  ["liftScale", 1, 1.15, 0.01],
  ["sinkPx", 0, 6, 0.5],
  ["pressScale", 0.9, 1, 0.01],
  ["pressShade", 0, 0.3, 0.01],
];

function load(): WheelParams {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "null");
    return { ...WHEEL, ...(saved && typeof saved === "object" ? saved : {}) };
  } catch {
    return { ...WHEEL };
  }
}
function save(values: WheelParams) {
  try {
    localStorage.setItem(KEY, JSON.stringify(values));
  } catch {
    // Storage is blocked: the values last for this visit only.
  }
}

let params = $state<WheelParams>(load());
let view = $state<WheelView>({ state: "idle", charge: 0, angle: 0, front: 0, fps: 0 });
let haptics = $state(true);
let navigate = $state(false);
let opened = $state("");
let copied = $state("");
const reduced = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

function setParam(key: keyof WheelParams, value: number) {
  params[key] = value;
  save($state.snapshot(params));
}
function reset() {
  params = { ...WHEEL };
  save($state.snapshot(params));
}
function copy() {
  copied = JSON.stringify($state.snapshot(params), null, 2);
  navigator.clipboard?.writeText(copied).catch(() => {});
}

// The lifted ring has one more slot than the pill has links: the ink toggle, last.
const INK_SLOT = NAV_LINKS.length;

const warmed = new SvelteSet<string>();
function warm(href: string) {
  if (warmed.has(href)) return;
  warmed.add(href);
  prefetch(href);
}

// Untracked, so a slider input does not re-run the attachment or drop a gesture.
const gesture: Attachment<HTMLElement> = (pill) =>
  untrack(() => installWheelGesture(pill, {
    count: NAV_LINKS.length,
    liftedCount: INK_SLOT + 1,
    params: () => $state.snapshot(params),
    haptics: () => haptics,
    onView: (next) => {
      // Prefetch each link that turns to the front, once per page view.
      // The ink slot has no href, so it is never prefetched.
      const turned = next.state !== "idle" && next.state !== "pending";
      if (turned && next.front < INK_SLOT) warm(NAV_LINKS[next.front].href);
      view = next;
    },
    onOpen: (index) => {
      if (index === INK_SLOT) return toggleInk();
      const link = NAV_LINKS[index];
      if (navigate) go(link.href);
      else opened = `would open: ${link.label}`;
    },
  }));

// The theme button works the same way as the site nav: the dark class first, then the store.
let dark = $state(typeof document !== "undefined" && document.documentElement.classList.contains("dark"));
function toggleTheme() {
  // No defaultPrevented check: a click guard left armed by a swipe must not block the toggle.
  const next = !document.documentElement.classList.contains("dark");
  document.documentElement.classList.toggle("dark", next);
  dark = next;
  try {
    localStorage.setItem("theme", next ? "dark" : "light");
  } catch {
    // Storage is blocked: the theme lasts for this page only.
  }
}
// The ink animation toggle works the same way as the site nav: the class, the store, the event.
let inkOff = $state(typeof document !== "undefined" && document.documentElement.classList.contains("ink-ambient-disabled"));
function toggleInk() {
  const disabled = !document.documentElement.classList.contains("ink-ambient-disabled");
  document.documentElement.classList.toggle("ink-ambient-disabled", disabled);
  inkOff = disabled;
  try {
    localStorage.setItem("ink-ambient", disabled ? "off" : "on");
  } catch {
    // Storage is blocked: the setting lasts for this page only.
  }
  window.dispatchEvent(new CustomEvent("ink-ambient-change", { detail: { enabled: !disabled } }));
  opened = `ink: ${disabled ? "off" : "on"}`;
}
// Another control can change the theme or the ink; the observer keeps the pill in sync.
const syncTheme: Attachment<HTMLElement> = () => {
  const root = document.documentElement;
  const observer = new MutationObserver(() => {
    dark = root.classList.contains("dark");
    inkOff = root.classList.contains("ink-ambient-disabled");
  });
  observer.observe(root, { attributes: true, attributeFilter: ["class"] });
  return () => observer.disconnect();
};

const shown = $derived(view.state === "lifted" || view.state === "settling");
// At idle and pending the angle follows the stored front link, so a stepDeg change keeps it centred.
// The wheel turns while lifted, settling, swiping or gliding; at rest it follows the front link.
const turning = $derived(view.state !== "idle" && view.state !== "pending");
const angle = $derived(turning ? view.angle : view.front * params.stepDeg);
// The hold press: 0 outside pending, an ease-out of the charge during it.
const press = $derived(view.state === "pending" ? pressDepth(view.charge) : 0);
const band = $derived(shown ? params.visible : params.idleVisible);
// While lifted the ring has the extra ink slot, so every link is placed over one more slot.
const slots = $derived(shown ? INK_SLOT + 1 : INK_SLOT);
const inkPose = $derived(itemPose(INK_SLOT, angle, slots, params, band));
</script>

<section class="page-container py-section" data-ui-lab="nav-wheel">
  <h2 class="mb-2 font-mono text-step--1 tracking-wider text-ink">nav wheel (#59)</h2>
  <p class="mb-4 font-mono text-xs text-journal-1">swipe to turn the links; tap to open. hold, then drag, to open on release.</p>
  {#if reduced}<p class="mb-4 font-mono text-xs text-journal-1">reduced motion: the wheel moves without animation.</p>{/if}

  <div data-wheel-stage class="stage relative mx-auto h-[300px] max-w-[375px]">
    <div class="backdrop" class:on={shown}></div>
    <div
      class="pill-wrap"
      data-state={view.state}
      style:--lift="{params.liftPx}px"
      style:--scale={params.liftScale}
      style:--tilt="{params.tiltDeg}deg"
      style:--press={press}
      style:--sink="{params.sinkPx}px"
      style:--press-scale={params.pressScale}
      style:--press-shade={params.pressShade}
    >
      <div class="shadow"></div>
      <div
        data-wheel-pill
        data-state={view.state}
        class="pill flex select-none overflow-hidden rounded-full border-[1.5px] border-ink bg-paper"
        {@attach gesture}
      >
        <button
          type="button"
          class="icon theme border-r border-journal-3"
          aria-label="Toggle dark mode"
          aria-pressed={dark}
          tabindex={shown ? -1 : undefined}
          style:pointer-events={shown ? "none" : undefined}
          onclick={toggleTheme}
          {@attach syncTheme}
        >{dark ? "◑" : "◐"}</button>
        <!-- The idle pill is the wheel at rest: one set of links, placed by itemPose. -->
        <div class="links relative h-[48px] min-w-0 flex-1">
          {#each NAV_LINKS as link, i (link.href)}
            {@const pose = itemPose(i, angle, slots, params, band)}
            <a
              href={link.href}
              draggable="false"
              class="item font-mono uppercase no-underline"
              class:front={i === view.front}
              data-front={i === view.front ? "" : undefined}
              style:opacity={pose.opacity}
              style:pointer-events={pose.opacity === 0 ? "none" : undefined}
              style:transform="translateX({pose.x}px) scale({pose.scaleX}, {pose.scale})"
            >{link.label}</a>
          {/each}
          <span
            data-wheel-ink
            aria-hidden="true"
            class="item font-mono uppercase"
            class:front={view.front === INK_SLOT}
            data-front={view.front === INK_SLOT ? "" : undefined}
            style:opacity={shown ? inkPose.opacity : 0}
            style:pointer-events="none"
            style:transform="translateX({inkPose.x}px) scale({inkPose.scaleX}, {inkPose.scale})"
          >{inkOff ? "ink ○" : "ink ✎"}</span>
        </div>
        <span class="icon border-l border-journal-3" aria-hidden="true">⌕</span>
        <span class="shade" aria-hidden="true"></span>
        <svg class="charge" aria-hidden="true">
          <rect x="1" y="1" width="calc(100% - 2px)" height="calc(100% - 2px)" rx="24" pathLength="1" style:stroke-dashoffset={1 - view.charge} />
        </svg>
      </div>
    </div>
  </div>

  <dl class="mx-auto mt-4 grid max-w-[375px] grid-cols-[8ch_1fr] gap-x-3 font-mono text-xs text-ink">
    <dt class="text-journal-1">state</dt><dd>{view.state}</dd>
    <dt class="text-journal-1">front</dt><dd>{view.front === INK_SLOT ? "ink" : NAV_LINKS[view.front].label}</dd>
    <dt class="text-journal-1">fps</dt><dd>{view.fps || "-"}</dd>
    <dt class="text-journal-1">open</dt><dd data-wheel-open>{opened}</dd>
  </dl>

  <div class="mx-auto mt-4 grid max-w-[375px] gap-2 font-mono text-xs text-ink">
    <label class="flex items-center gap-2"><input type="checkbox" bind:checked={haptics} /> haptics</label>
    <label class="flex items-center gap-2"><input type="checkbox" bind:checked={navigate} /> navigate on release</label>
    {#each RANGES as [key, min, max, step] (key)}
      <label class="grid grid-cols-[11ch_1fr_6ch] items-center gap-2">
        <span>{key}</span>
        <input type="range" {min} {max} {step} value={params[key]} data-wheel-param={key} oninput={(e) => setParam(key, Number(e.currentTarget.value))} />
        <span class="text-right tabular-nums">{params[key]}</span>
      </label>
    {/each}
    <div class="flex gap-2">
      <button type="button" data-wheel-reset class="border border-ink px-2 py-1" onclick={reset}>reset</button>
      <button type="button" class="border border-ink px-2 py-1" onclick={copy}>copy values</button>
    </div>
    {#if copied}<pre class="overflow-x-auto border border-journal-3 p-2">{copied}</pre>{/if}
  </div>
</section>

<style>
  .stage {
    --ease: cubic-bezier(0.34, 1.56, 0.64, 1);
  }
  .backdrop {
    position: absolute;
    inset: 0;
    background: var(--paper);
    opacity: 0;
    pointer-events: none;
    transition: opacity 260ms var(--ease);
  }
  .backdrop.on {
    opacity: 0.6;
  }
  /* Every state uses the same function list, so the transition interpolates each function. */
  .pill-wrap {
    position: absolute;
    inset-inline: 12px;
    bottom: 40px;
    transform: perspective(800px) rotateX(0deg) translate(0, 0) scale(1);
    transition: transform 260ms var(--ease);
  }
  .pill-wrap[data-state="pending"] {
    /* The pill and its shadow shrink together; the pill alone sinks onto the shadow. */
    transform: perspective(800px) rotateX(0deg) translate(0, 0)
      scale(calc(1 - var(--press) * (1 - var(--press-scale))));
    transition: transform 80ms linear;
  }
  /* The lifted pill tilts with the ring: a positive tilt moves its top edge away. */
  .pill-wrap[data-state="lifted"],
  .pill-wrap[data-state="settling"] {
    transform: perspective(800px) rotateX(var(--tilt)) translate(0, calc(-1 * var(--lift)))
      scale(var(--scale));
  }
  .shadow {
    position: absolute;
    inset: 0;
    border-radius: 9999px;
    background: var(--ink);
    transform: translate(2px, 2px);
    transition: transform 260ms var(--ease);
  }
  .pill-wrap[data-state="lifted"] .shadow,
  .pill-wrap[data-state="settling"] .shadow {
    transform: translate(4px, 4px);
  }
  .pill {
    position: relative;
    touch-action: pan-y;
    -webkit-touch-callout: none;
    transform: translate(0, 0);
    transition: transform 260ms var(--ease);
  }
  .pill[data-state="pending"] {
    transform: translate(calc(var(--press) * var(--sink)), calc(var(--press) * var(--sink)));
    transition: transform 80ms linear;
  }
  /* A fixed dark shade, so the press darkens the pill in both themes. */
  .shade {
    position: absolute;
    inset: 0;
    z-index: 2;
    background: #000;
    opacity: calc(var(--press) * var(--press-shade));
    pointer-events: none;
    transition: opacity 260ms var(--ease);
  }
  .pill[data-state="pending"] .shade {
    transition: opacity 80ms linear;
  }
  /* 40px icon cells on both sides keep the links area centred on the pill. They sit
     above the links with the paper background, so a link that slides under is covered. */
  .icon {
    position: relative;
    z-index: 1;
    display: grid;
    place-items: center;
    width: 40px;
    height: 48px;
    flex-shrink: 0;
    background: var(--paper);
    color: var(--color-journal-1);
    transition: opacity 160ms ease;
  }
  .theme {
    padding: 0;
    border-block: 0;
    border-left: 0;
    font: inherit;
    cursor: pointer;
  }
  .theme:focus-visible {
    outline: 2px solid var(--ink);
    outline-offset: -4px;
  }
  .pill[data-state="lifted"] .icon,
  .pill[data-state="settling"] .icon {
    opacity: 0;
  }
  .charge {
    z-index: 3;
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
    fill: none;
    stroke: var(--ink);
    stroke-width: 2.5;
    stroke-dasharray: 1;
  }
  .pill[data-state="idle"] .charge {
    opacity: 0;
  }
  .item {
    position: absolute;
    left: calc(50% - 32px);
    top: 0;
    width: 64px;
    height: 48px;
    display: grid;
    place-items: center;
    border-radius: 9999px;
    color: var(--ink);
    font-size: 11px;
  }
  /* At idle the band change fades; while lifted the band follows each frame. */
  .pill[data-state="idle"] .item {
    transition: opacity 120ms linear;
  }
  .item.front {
    background: var(--butter);
  }
  /* A swipe leaves pending with no spring, so the press does not bounce. */
  .pill-wrap:is([data-state="swiping"], [data-state="gliding"]),
  .pill:is([data-state="swiping"], [data-state="gliding"]),
  .pill:is([data-state="swiping"], [data-state="gliding"]) .shade {
    transition: none;
  }
  @media (prefers-reduced-motion: reduce) {
    .backdrop,
    .pill-wrap,
    .pill-wrap[data-state="pending"],
    .pill,
    .pill[data-state="pending"],
    .shade,
    .pill[data-state="pending"] .shade,
    .shadow,
    .icon,
    .pill[data-state="idle"] .item {
      transition: none;
    }
    /* No sink and no shrink under reduced motion; the shade and the charge line stay. */
    .pill,
    .pill[data-state="pending"] {
      transform: none;
    }
    .pill-wrap[data-state="pending"] {
      transform: perspective(800px) rotateX(0deg) translate(0, 0) scale(1);
    }
  }
</style>
