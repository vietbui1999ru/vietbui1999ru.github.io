<script lang="ts">
import type { Attachment } from "svelte/attachments";
import { NAV_LINKS } from "../../data/navLinks";
import { WHEEL, itemPose, type WheelParams } from "../../lib/nav-wheel";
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
  ["stiffness", 40, 600, 10],
  ["damping", 0.2, 1, 0.05],
  ["friction", 0.5, 12, 0.5],
  ["snapSpeed", 20, 300, 10],
  ["cancelDyPx", 24, 120, 4],
  ["liftPx", 0, 48, 2],
  ["liftScale", 1, 1.15, 0.01],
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

const gesture: Attachment<HTMLElement> = (pill) =>
  installWheelGesture(pill, {
    count: NAV_LINKS.length,
    params: () => $state.snapshot(params),
    haptics: () => haptics,
    onView: (next) => (view = next),
    onOpen: (index) => {
      const link = NAV_LINKS[index];
      // The pill lands on the opened link: centre it in the row before the links fade back in.
      const row = pill.querySelector<HTMLElement>("[data-wheel-row]")!;
      const a = row.querySelectorAll("a")[index];
      row.scrollLeft = a.offsetLeft + a.offsetWidth / 2 - row.clientWidth / 2;
      if (navigate) location.assign(link.href);
      else opened = `would open: ${link.label}`;
    },
  });

const shown = $derived(view.state === "lifted" || view.state === "settling");
</script>

<section class="page-container py-section" data-ui-lab="nav-wheel">
  <h2 class="mb-2 font-mono text-step--1 tracking-wider text-ink">nav wheel (#59)</h2>
  <p class="mb-4 font-mono text-xs text-journal-1">hold a link, then drag sideways. drag up or down to cancel.</p>
  {#if reduced}<p class="mb-4 font-mono text-xs text-journal-1">reduced motion is on: the hold does nothing.</p>{/if}

  <div data-wheel-stage class="stage relative mx-auto h-[300px] max-w-[375px]">
    <div class="backdrop" class:on={shown}></div>
    <div
      class="pill-wrap"
      data-state={view.state}
      style:--lift="{params.liftPx}px"
      style:--scale={params.liftScale}
      style:--tilt="{params.tiltDeg}deg"
    >
      <div class="shadow"></div>
      <div
        data-wheel-pill
        data-state={view.state}
        class="pill flex select-none overflow-hidden rounded-full border-[1.5px] border-ink bg-paper"
        {@attach gesture}
      >
        <div
          data-wheel-row
          class="links relative flex min-w-0 flex-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {#each NAV_LINKS as link, i (link.href)}
            <a
              href={link.href}
              draggable="false"
              class="flex h-[48px] w-[64px] shrink-0 flex-col items-center justify-center font-mono uppercase text-journal-1 no-underline"
            >
              <span class="text-[0.58rem] text-journal-2">{String(i + 1).padStart(2, "0")}</span>
              <span class="text-[0.62rem] leading-tight tracking-wide">{link.label}</span>
            </a>
          {/each}
        </div>
        <div class="toggles flex shrink-0 border-l border-journal-3 text-journal-1" aria-hidden="true">
          <span class="grid h-[48px] w-[44px] place-items-center">◐</span>
          <span class="grid h-[48px] w-[44px] place-items-center">⌕</span>
        </div>
        <svg class="charge" aria-hidden="true">
          <rect x="1" y="1" width="calc(100% - 2px)" height="calc(100% - 2px)" rx="24" pathLength="1" style:stroke-dashoffset={1 - view.charge} />
        </svg>
        <div data-wheel-layer aria-hidden="true" class="layer" class:on={shown}>
          <div class="ring" style:transform="translateZ({-params.radiusPx}px)">
            {#each NAV_LINKS as link, i (link.href)}
              {@const pose = itemPose(i, view.angle, NAV_LINKS.length, params)}
              <span
                class="item font-mono uppercase"
                class:front={i === view.front}
                style:opacity={pose.opacity}
                style:transform="rotateY({pose.a}deg) translateZ({params.radiusPx}px) scale({pose.scale})"
              >{link.label}</span>
            {/each}
          </div>
        </div>
      </div>
    </div>
  </div>

  <dl class="mx-auto mt-4 grid max-w-[375px] grid-cols-[8ch_1fr] gap-x-3 font-mono text-xs text-ink">
    <dt class="text-journal-1">state</dt><dd>{view.state}</dd>
    <dt class="text-journal-1">front</dt><dd>{NAV_LINKS[view.front].label}</dd>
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
    transform: perspective(800px) rotateX(0deg) translateY(0) scale(1);
    transition: transform 260ms var(--ease);
  }
  .pill-wrap[data-state="pending"] {
    transform: perspective(800px) rotateX(0deg) translateY(1px) scale(1);
  }
  /* The lifted pill tilts with the ring: a positive tilt moves its top edge away. */
  .pill-wrap[data-state="lifted"],
  .pill-wrap[data-state="settling"] {
    transform: perspective(800px) rotateX(var(--tilt)) translateY(calc(-1 * var(--lift))) scale(var(--scale));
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
    touch-action: pan-x;
    -webkit-touch-callout: none;
  }
  .links,
  .toggles {
    transition: opacity 160ms ease;
  }
  .pill[data-state="lifted"] :is(.links, .toggles),
  .pill[data-state="settling"] :is(.links, .toggles) {
    opacity: 0;
  }
  .charge {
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
  .layer {
    position: absolute;
    left: 50%;
    top: 50%;
    width: 0;
    height: 0;
    perspective: 600px;
    opacity: 0;
    pointer-events: none;
    transition: opacity 160ms ease;
  }
  .layer.on {
    opacity: 1;
  }
  .ring {
    position: absolute;
    transform-style: preserve-3d;
  }
  .item {
    position: absolute;
    left: -32px;
    top: -24px;
    width: 64px;
    height: 48px;
    display: grid;
    place-items: center;
    border-radius: 9999px;
    color: var(--ink);
    font-size: 11px;
    backface-visibility: hidden;
  }
  .item.front {
    background: var(--butter);
  }
</style>
