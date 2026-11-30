<script lang="ts">
import { onMount } from "svelte";
import { RotateCcw, Settings } from "@lucide/svelte";
import PenIcon from "@/components/icons/PenIcon.svelte";
import PencilIcon from "@/components/icons/PencilIcon.svelte";
import {
  CONFIG_EVENT,
  CONTROL_GROUPS,
  FRAME_BUDGET_MS,
  RANGE_CONTROLS,
  RESTART_EVENT,
  STATS_EVENT,
  formatValue,
  type RangeControl,
} from "@/lib/ink-ambient/panel-controls";
import { leanToward, nextSpin, type Lean } from "@/lib/ink-ambient/gear-box-motion";
import { randomSeed } from "@/lib/ink-ambient/rng";
import { DEFAULT_SIM_CONFIG, type SimConfig } from "@/lib/ink-ambient/sim-config";

// Playground control panel (#22). It talks to InkAmbient through window events,
// like the nav buttons, and keeps its values for this visit only. Collapsed, it is a
// small "living" gear box that breathes, spins and leans toward the pointer; open, the
// panel grows out of the box and shrinks back into it.
const uid = $props.id();
const bodyId = `${uid}-body`;
const capId = `${uid}-cap`;
const seedId = `${uid}-seed`;

const BOX_PX = 48;
const GROW_MS = 260;
const SPIN_HOLD_MS = 650;
const LEAN_RADIUS_PX = 140;
const NO_LEAN: Lean = { x: 0, y: 0, deg: 0 };

let config = $state<SimConfig>({ ...DEFAULT_SIM_CONFIG });
let seed = $state(randomSeed());
let open = $state(false);
let closing = false;
let wide = $state(false);
let reduced = $state(false);
let hidden = $state(false);
let spin = $state(0);
let lean = $state<Lean>(NO_LEAN);
let wiggle = $state(false);
let stats = $state<{ objects: number; stepMs: number } | null>(null);
// The open sheet, for the shrink animation; set by its attachment.
let sheet: HTMLElement | undefined;
// True after a user close, so the gear button takes focus when it mounts again.
let refocusGear = false;
// The excited wiggle plays only the first time the pointer arrives.
let wiggled = false;

const unlimited = $derived(config.objectCap === Infinity);
const slow = $derived(stats !== null && stats.stepMs > FRAME_BUDGET_MS);
const living = $derived(!reduced && !open && !hidden);

const media = (query: string) => typeof matchMedia === "function" && matchMedia(query).matches;

function send(patch: Partial<SimConfig>): void {
  window.dispatchEvent(new CustomEvent(CONFIG_EVENT, { detail: patch }));
}

function setRange(control: RangeControl, raw: string): void {
  const value = Number(raw);
  config[control.key] = value;
  send({ [control.key]: value });
}

function setCap(value: number | null): void {
  config.objectCap = value;
  send({ objectCap: value });
}

function onCapInput(raw: string): void {
  const value = Math.floor(Number(raw));
  setCap(raw === "" || !Number.isFinite(value) ? null : Math.max(1, value));
}

function restart(): void {
  window.dispatchEvent(new CustomEvent(RESTART_EVENT, { detail: { seed } }));
}

function resetDefaults(): void {
  config = { ...DEFAULT_SIM_CONFIG };
  send({ ...DEFAULT_SIM_CONFIG });
}

function onSeedInput(raw: string): void {
  const value = Math.floor(Number(raw));
  if (Number.isFinite(value)) seed = value;
}

const dispatch = (name: string) => () => window.dispatchEvent(new CustomEvent(name));

/** Scales the sheet between the box size and its own size; null when motion is off. */
function grow(node: HTMLElement | undefined, reverse: boolean): Animation | null {
  if (!node || reduced || typeof node.animate !== "function") return null;
  const { width, height } = node.getBoundingClientRect();
  if (!width || !height) return null;
  const small = { transform: `scale(${BOX_PX / width}, ${BOX_PX / height})`, opacity: 0 };
  const full = { transform: "none", opacity: 1 };
  return node.animate(reverse ? [full, small] : [small, full], {
    duration: GROW_MS,
    // Hold the shrunk frame until the sheet unmounts, so it does not snap back.
    fill: reverse ? "forwards" : "none",
    easing: "cubic-bezier(0.16, 1, 0.3, 1)",
  });
}

function openPanel(): void {
  wide = media("(min-width: 768px)");
  open = true;
}

async function closePanel(): Promise<void> {
  if (closing) return;
  closing = true;
  await grow(sheet, true)?.finished.catch(() => {});
  closing = false;
  refocusGear = true;
  open = false;
}

// Attachments. The sheet only mounts on a user open, so it grows and focuses close then.
const attachSheet = (node: HTMLElement) => {
  sheet = node;
  grow(node, false);
  return () => (sheet = undefined);
};
const focusOnMount = (node: HTMLElement) => node.focus();
const focusGearAfterClose = (node: HTMLElement) => {
  if (refocusGear) node.focus();
  refocusGear = false;
};
// Reading `living` makes the attachment rerun when it changes; the cleanup stops the motion.
// It also reads the media query itself: on hydration it can run before onMount sets `reduced`.
const alive = (node: HTMLElement) =>
  living && !media("(prefers-reduced-motion: reduce)") ? startLiving(node) : undefined;

/** Spin timer and pointer lean of the box `node`. Returns the cleanup. */
function startLiving(node: HTMLElement): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let frame = 0;
  let near = false;
  const schedule = () => {
    const next = nextSpin(Math.random);
    timer = setTimeout(() => {
      spin = next.angleDeg;
      timer = setTimeout(() => {
        spin = 0;
        schedule();
      }, SPIN_HOLD_MS);
    }, next.waitMs);
  };
  const onMove = (event: PointerEvent) => {
    if (frame) return;
    const { clientX, clientY } = event;
    frame = requestAnimationFrame(() => {
      frame = 0;
      const r = node.getBoundingClientRect();
      lean = leanToward({ x: r.left + r.width / 2, y: r.top + r.height / 2 }, { x: clientX, y: clientY }, LEAN_RADIUS_PX);
      const isNear = lean.x !== 0 || lean.y !== 0;
      if (isNear && !near && !wiggled) wiggle = wiggled = true;
      near = isNear;
    });
  };
  schedule();
  window.addEventListener("pointermove", onMove, { passive: true });
  return () => {
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    window.removeEventListener("pointermove", onMove);
    spin = 0;
    lean = NO_LEAN;
    wiggle = false;
  };
}

onMount(() => {
  reduced = media("(prefers-reduced-motion: reduce)");
  const onStats = (event: Event) => {
    stats = (event as CustomEvent<{ objects: number; stepMs: number }>).detail;
  };
  const onVisibility = () => (hidden = document.hidden);
  window.addEventListener(STATS_EVENT, onStats);
  document.addEventListener("visibilitychange", onVisibility);
  return () => {
    window.removeEventListener(STATS_EVENT, onStats);
    document.removeEventListener("visibilitychange", onVisibility);
  };
});
</script>

<!-- Escape closes the panel only when the key press comes from inside the sheet. -->
<svelte:window onkeydown={(event) => event.key === "Escape" && sheet?.contains(event.target as Node) && closePanel()} />

{#snippet iconButton(label: string, event: string, icon: "pen" | "pencil" | "reset")}
  <button type="button" aria-label={label} onclick={dispatch(event)} class="lift grid h-9 w-9 cursor-pointer place-items-center border-[1.5px] border-ink bg-paper-raised shadow-hard-sm">
    {#if icon === "pen"}<PenIcon class="text-ink" />{:else if icon === "pencil"}<PencilIcon class="text-ink" />{:else}<RotateCcw size={15} strokeWidth={1.75} />{/if}
  </button>
{/snippet}

{#snippet restartButton()}
  <button type="button" onclick={restart} class="label-mono flex-1 cursor-pointer border-[1.5px] border-ink bg-ink px-2 py-1.5 text-paper-raised shadow-hard-sm">restart</button>
{/snippet}

<!-- The obstacle wrapper never transforms, so the simulation reads its true size;
     all motion runs on the inner box or sheet. -->
<aside
  data-ink-panel
  data-ink-obstacle="panel"
  aria-label="ink simulation controls"
  class={[
    "fixed right-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-40 md:top-20 md:bottom-auto",
    open && "left-4 md:left-auto md:w-80",
  ]}
>
  {#if !open}
    <div
      class="gear-live"
      data-living={living ? "" : undefined}
      data-wiggle={wiggle ? "" : undefined}
      style:translate="{lean.x}px {lean.y}px"
      style:rotate="{spin + lean.deg}deg"
      onanimationend={(event) => event.animationName.includes("gear-wiggle") && (wiggle = false)}
      {@attach alive}
    >
      <button
        {@attach focusGearAfterClose}
        type="button"
        aria-label="open playground controls"
        aria-expanded="false"
        aria-controls={bodyId}
        onclick={openPanel}
        class="grid h-12 w-12 cursor-pointer place-items-center border-[1.5px] border-ink bg-paper-raised text-ink shadow-hard-sm"
      >
        <Settings size={22} strokeWidth={1.75} />
      </button>
    </div>
  {:else}
    <!-- Phones: the header sits at the bottom, where the box was; wider screens: at the top. -->
    <div
      {@attach attachSheet}
      class="flex max-h-[min(70dvh,calc(100dvh-6rem))] origin-bottom-right flex-col-reverse border-[1.5px] border-ink bg-paper-raised text-ink shadow-hard-sm md:max-h-[calc(100dvh-7rem)] md:origin-top-right md:flex-col"
    >
      <div class="flex items-center justify-between pl-4">
        <span class="label-mono">controls</span>
        <button
          {@attach focusOnMount}
          type="button"
          aria-label="close playground controls"
          aria-expanded="true"
          aria-controls={bodyId}
          onclick={closePanel}
          class="grid h-12 w-12 cursor-pointer place-items-center"
        >
          <span class="gear-open grid place-items-center"><Settings size={22} strokeWidth={1.75} /></span>
        </button>
      </div>

      <div id={bodyId} class="overflow-y-auto border-b-[1.5px] border-ink px-4 pb-4 md:border-t-[1.5px] md:border-b-0">
        {#if !wide}
          <div data-quick-row class="mt-3 flex gap-2">
            {@render iconButton("Add a predator", "ink-ambient-add-predator", "pen")}
            {@render iconButton("Add a prey", "ink-ambient-add-prey", "pencil")}
            {@render iconButton("Reset ink ambient simulation", "ink-ambient-reset", "reset")}
            {@render restartButton()}
          </div>
        {/if}

        <p role="status" class={["label-mono mt-3 text-step--1", slow ? "bg-pastel-rose px-1 text-ink" : "text-journal-2"]}>
          {#if stats}
            {stats.objects} objects · {formatValue(stats.stepMs)} ms/frame{#if slow} · slow{/if}
          {:else}
            measuring…
          {/if}
        </p>

        {#each CONTROL_GROUPS as group (group)}
          <details open={wide} class="mt-4">
            <summary class="label-mono cursor-pointer text-journal-2">{group}</summary>
            {#if group === "population"}
              <div class="mt-2">
                <div class="flex items-baseline justify-between text-step--1">
                  <label for={capId}>object cap</label><span class="label-mono text-journal-2">live</span>
                </div>
                <div class="mt-1 flex items-center gap-3">
                  <input
                    id={capId}
                    type="number"
                    min="1"
                    inputmode="numeric"
                    placeholder="device default"
                    disabled={unlimited}
                    value={unlimited || config.objectCap === null ? "" : config.objectCap}
                    oninput={(event) => onCapInput(event.currentTarget.value)}
                    class="w-28 border-[1.5px] border-ink bg-paper px-2 py-1 font-mono text-step--1 disabled:opacity-45"
                  />
                  <label class="flex items-center gap-1.5 text-step--1">
                    <input
                      type="checkbox"
                      checked={unlimited}
                      onchange={(event) => setCap(event.currentTarget.checked ? Infinity : null)}
                      class="accent-ink"
                    />
                    unlimited
                  </label>
                </div>
              </div>
            {/if}
            {#each RANGE_CONTROLS.filter((c) => c.group === group) as control (control.key)}
              {@const id = `${uid}-${control.key}`}
              <div class="mt-2">
                <div class="flex items-baseline justify-between gap-2 text-step--1">
                  <label for={id}>{control.label}</label>
                  <!-- The range input announces its own value; this copy is visual only. -->
                  <span class="label-mono text-journal-2" aria-hidden="true">
                    <span data-value>{formatValue(config[control.key])}</span> · {control.applies}
                  </span>
                </div>
                <input
                  {id}
                  type="range"
                  min={control.min}
                  max={control.max}
                  step={control.step}
                  value={config[control.key]}
                  oninput={(event) => setRange(control, event.currentTarget.value)}
                  class="mt-1 w-full accent-ink"
                />
              </div>
            {/each}
          </details>
        {/each}

        <details open={wide} class="mt-4">
          <summary class="label-mono cursor-pointer text-journal-2">run</summary>
          <label for={seedId} class="mt-2 block text-step--1">seed</label>
          <div class="mt-1 flex items-center gap-2">
            <input
              id={seedId}
              type="number"
              inputmode="numeric"
              value={seed}
              oninput={(event) => onSeedInput(event.currentTarget.value)}
              class="w-32 border-[1.5px] border-ink bg-paper px-2 py-1 font-mono text-step--1"
            />
            <button type="button" onclick={() => (seed = randomSeed())} class="label-mono cursor-pointer border-[1.5px] border-ink px-2 py-1 shadow-hard-sm">random</button>
          </div>
          <div class="mt-3 flex gap-2">
            {#if wide}{@render restartButton()}{/if}
            <button type="button" onclick={resetDefaults} class="label-mono flex-1 cursor-pointer border-[1.5px] border-ink px-2 py-1.5 shadow-hard-sm">reset to defaults</button>
          </div>
        </details>
      </div>
    </div>
  {/if}
</aside>

<style>
  /* The living box: breath on `scale`, spin and lean on inline `rotate` and
     `translate`, the wiggle on `transform`, so the four never overwrite each other. */
  .gear-live {
    transition:
      rotate 600ms cubic-bezier(0.34, 1.56, 0.64, 1),
      translate 180ms ease-out;
  }
  .gear-live[data-living] {
    animation: gear-breathe 1.1s ease-in-out infinite;
  }
  .gear-live[data-living][data-wiggle] {
    animation:
      gear-wiggle 420ms ease-in-out,
      gear-breathe 1.1s ease-in-out infinite;
  }
  .gear-live[data-living] button {
    animation: gear-shadow 1.1s ease-in-out infinite;
  }
  .gear-live button:active {
    scale: 0.88 1.08;
  }
  .gear-open {
    animation: gear-spin-once 480ms cubic-bezier(0.16, 1, 0.3, 1);
  }
  @keyframes gear-breathe {
    0%,
    100% {
      scale: 1;
    }
    50% {
      scale: 1.06;
    }
  }
  @keyframes gear-shadow {
    0%,
    100% {
      box-shadow: 2px 2px 0 var(--ink);
    }
    50% {
      box-shadow: 3px 3px 0 var(--ink);
    }
  }
  @keyframes gear-wiggle {
    0%,
    100% {
      transform: rotate(0);
    }
    25% {
      transform: rotate(-12deg);
    }
    50% {
      transform: rotate(10deg);
    }
    75% {
      transform: rotate(-6deg);
    }
  }
  @keyframes gear-spin-once {
    from {
      rotate: -180deg;
    }
    to {
      rotate: 0deg;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .gear-live,
    .gear-live button,
    .gear-open {
      animation: none;
      transition: none;
    }
  }
</style>
