import {
  busyShare,
  describeElement,
  pushCapped,
  speed,
  statusClass,
  summarize,
  switchBreakdown,
  switchTone,
  type Sample,
  type SwitchMarks,
  type Task,
} from "./metrics";
import { createPanel, type Panel } from "./panel";

// Live monitor: page-switch performance first, then clicks, routes, network status and
// errors, with mouse and timeline-rail motion folded away. BaseLayout loads it under
// `astro dev`, or in a build when the visit was opened with `?perf`.
// Playwright reads window.__devMonitor: `trace` (one row per frame) and `events`.

export interface TraceRow {
  t: number;
  mouseY: number;
  /** Where the marker is heading (data-rail-target: the pointer or viewport centre), relative to the rail top. */
  targetY: number | null;
  /** Where the marker is drawn now, relative to the rail top. */
  markerY: number | null;
}
export interface MonitorEvent {
  t: number;
  kind: "click" | "route" | "net" | "error" | "load";
  text: string;
  level: "info" | "warn" | "error";
}
declare global {
  interface Window {
    __devMonitor?: { trace: TraceRow[]; events: MonitorEvent[] };
  }
}

export function installDevMonitor() {
  if (window.__devMonitor) return;
  const state = { trace: [] as TraceRow[], events: [] as MonitorEvent[] };
  window.__devMonitor = state;
  const panel = createPanel({
    title: `dev monitor · ${import.meta.env.DEV ? "dev" : "build"}`,
    sections: {
      perf: [
        ["switch", "switch"],
        ["recent", "recent"],
        ["load", "load"],
        ["weight", "weight"],
        ["main", "main"],
      ],
    },
    folded: {
      name: "motion",
      sections: {
        pointer: [
          ["ptr", "position"],
          ["ptrSpeed", "speed"],
        ],
        rail: [
          ["railPos", "target"],
          ["railSpeed", "speed"],
          ["railLag", "lag"],
          ["railBounce", "bounce"],
        ],
        page: [["motion", "motion"]],
      },
    },
  });
  const add: Add = (kind, text, level = "info") => {
    const event = { t: Math.round(performance.now()), kind, text, level };
    pushCapped(state.events, event, 200);
    panel.log(event);
  };
  // A swap replaces the body and drops the panel; put the same panel back.
  document.addEventListener("astro:after-swap", () => panel.attach());
  trackMotion(state.trace, panel);
  trackPerf(panel, add);
  watchEvents(add, panel);
}

const supports = (type: string) =>
  typeof PerformanceObserver !== "undefined" &&
  (PerformanceObserver.supportedEntryTypes ?? []).includes(type);

const RECENT_SWITCHES = 10;
const BUSY_WINDOW_MS = 5000;
const kb = (bytes: number) => `${(bytes / 1024).toFixed(1)} KB`;

/**
 * Page-switch timing from the ClientRouter events, the load metrics of the full page
 * load, the bytes moved since the last switch, and the main-thread long-task share.
 */
function trackPerf(panel: Panel, add: Add) {
  let marks: SwitchMarks | null = null;
  let since = 0;
  const times: number[] = [];
  const tasks: Task[] = [];
  const now = () => performance.now();
  const on = (type: string, fn: () => void) => document.addEventListener(type, fn);

  // A new switch replaces any pending marks (a second click aborts the first).
  on("astro:before-preparation", () => (marks = { start: now() }));
  on("astro:after-preparation", () => marks && (marks.fetched = now()));
  on("astro:after-swap", () => marks && (marks.swapped = now()));
  on("astro:page-load", () => {
    const pending = marks;
    marks = null;
    // A hard load fires page-load with no start: nothing to record.
    if (pending?.start === undefined) return;
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        pending.painted = now();
        const split = switchBreakdown(pending);
        if (!split) return;
        since = pending.start!;
        pushCapped(times, split.total, RECENT_SWITCHES);
        const tone = switchTone(split.total);
        panel.setSwitch(`switch ${split.total}ms`, tone);
        panel.set(
          "switch",
          `${split.total} ms (fetch ${split.fetch} · swap ${split.swap} · paint ${split.paint})`,
          tone,
        );
        const { count, median, max } = summarize(times);
        panel.set("recent", `median ${median} · max ${max} ms (${count})`);
        add("route", `switch ${location.pathname} ${split.total}ms`, tone);
      }),
    );
  });

  // The resource buffer holds 250 entries by default; unbundled dev modules fill it on
  // the first load, and later entries would be dropped (weight would read 0).
  performance.setResourceTimingBufferSize?.(2000);
  const nav = performance.getEntriesByType("navigation")[0] as
    | PerformanceNavigationTiming
    | undefined;
  const fcp = performance
    .getEntriesByType("paint")
    .find((e) => e.name === "first-contentful-paint");
  let lcp: number | null = null;
  const showLoad = () =>
    panel.set(
      "load",
      `ttfb ${nav ? Math.round(nav.responseStart) : "-"} · fcp ${fcp ? Math.round(fcp.startTime) : "-"} · lcp ${lcp ?? "-"} ms`,
    );
  showLoad();
  if (supports("largest-contentful-paint")) {
    new PerformanceObserver((list) => {
      const last = list.getEntries().at(-1);
      if (last) lcp = Math.round(last.startTime);
      showLoad();
    }).observe({ type: "largest-contentful-paint", buffered: true });
  }
  const longTasks = supports("longtask");
  if (longTasks) {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries())
        pushCapped(tasks, { start: e.startTime, duration: e.duration }, 200);
    }).observe({ type: "longtask", buffered: true });
  }

  // Weight and main thread change slowly: refresh them once a second while open.
  setInterval(() => {
    if (!panel.open) return;
    let bytes = 0;
    let js = 0;
    for (const e of performance.getEntriesByType("resource") as PerformanceResourceTiming[]) {
      if (e.startTime < since) continue;
      bytes += e.transferSize ?? 0;
      if (e.initiatorType === "script" || /\.m?js(\?|$)/.test(e.name)) js += e.transferSize ?? 0;
    }
    panel.set("weight", `${kb(bytes)} (js ${kb(js)}) since ${since ? "last switch" : "load"}`);
    if (!longTasks) return panel.set("main", "-");
    const busy = busyShare(tasks, now(), BUSY_WINDOW_MS);
    panel.set(
      "main",
      `${busy.ms} ms long tasks in 5 s (${Math.round(busy.share * 100)}%)`,
      busy.share > 0.25 ? "warn" : "info",
    );
  }, 1000);
}

/** Each frame: pointer speed, and the rail under the pointer (or the first visible one). */
function trackMotion(trace: TraceRow[], panel: Panel) {
  const pointer: Sample[] = [];
  const marker: Sample[] = [];
  let pointerY = 0;
  let pointerType = "none";
  let maxLag = 0;
  addEventListener(
    "pointermove",
    (e) => {
      pointerY = e.clientY;
      pointerType = e.pointerType;
    },
    { passive: true },
  );

  const frame = () => {
    const t = performance.now();
    pushCapped(pointer, { t, y: pointerY }, 60);
    const rail = pickRail(pointerY);
    let targetY: number | null = null;
    let markerY: number | null = null;
    if (rail) {
      const top = rail.getBoundingClientRect().top;
      const m = rail.querySelector("[data-rail-marker]")?.getBoundingClientRect();
      targetY = rail.dataset.railTarget ? Number(rail.dataset.railTarget) : null;
      markerY = m && m.height ? Math.round(m.top + m.height / 2 - top) : null;
      if (markerY !== null) pushCapped(marker, { t, y: markerY }, 60);
    }
    pushCapped(trace, { t: Math.round(t), mouseY: Math.round(pointerY), targetY, markerY }, 3000);
    if (panel.open) {
      const lag = targetY !== null && markerY !== null ? markerY - targetY : null;
      if (lag !== null) maxLag = Math.max(maxLag, Math.abs(lag));
      panel.set("ptr", `y ${Math.round(pointerY)} (${pointerType})`);
      panel.set("ptrSpeed", `${Math.round(speed(pointer))} px/s`);
      if (!rail) panel.set("railPos", "no rail in view");
      else {
        const ready = rail.hasAttribute("data-rail-ready");
        panel.set(
          "railPos",
          `${targetY ?? "-"} \u2192 marker ${markerY ?? "hidden"}`,
          ready ? "info" : "warn",
        );
        panel.set("railSpeed", `${Math.round(speed(marker))} px/s`);
        panel.set("railLag", `${lag ?? "-"} px (max ${maxLag})`);
        panel.set("railBounce", rail.dataset.railBounce ?? "-");
      }
      const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
      panel.set("motion", reduced ? "REDUCED: spring off" : "full", reduced ? "warn" : "info");
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

type Add = (kind: MonitorEvent["kind"], text: string, level?: MonitorEvent["level"]) => void;
const LEVEL = {
  ok: "info",
  redirect: "warn",
  client: "error",
  server: "error",
  unknown: "info",
} as const;

const DEV_INTERNAL = /^\/(node_modules|@id|@vite|@fs|src)\/|[?&](v|astro|lang)=/;

function watchEvents(add: Add, panel: Panel) {
  document.addEventListener(
    "click",
    (e) => add("click", describeElement(e.target as Element)),
    true,
  );

  const nav = performance.getEntriesByType("navigation")[0] as
    | PerformanceNavigationTiming
    | undefined;
  if (nav) {
    const status =
      (nav as PerformanceNavigationTiming & { responseStatus?: number }).responseStatus ?? 0;
    add(
      "load",
      `${status || "?"} ${location.pathname} ttfb ${Math.round(nav.responseStart)}ms`,
      LEVEL[statusClass(status)],
    );
    addEventListener("DOMContentLoaded", () =>
      add("load", `dom ready ${Math.round(performance.now())}ms`),
    );
    addEventListener("load", () => add("load", `load ${Math.round(performance.now())}ms`));
  }

  for (const method of ["pushState", "replaceState"] as const) {
    const original = history[method].bind(history);
    history[method] = (...args: Parameters<History["pushState"]>) => {
      original(...args);
      add("route", `${method} ${location.pathname}`);
    };
  }
  addEventListener("popstate", () => add("route", `popstate ${location.pathname}`));

  // Resource timing gives status for every request, prefetches included (Chromium 109+).
  if (supports("resource"))
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as (PerformanceResourceTiming & {
        responseStatus?: number;
      })[]) {
        panel.countRequest();
        const status = entry.responseStatus ?? 0;
        const name = entry.name.replace(location.origin, "");
        const cls = statusClass(status);
        // Dev-server modules (Vite, the Astro toolbar) are noise unless they fail.
        if (cls === "ok" && DEV_INTERNAL.test(name)) continue;
        if (cls === "ok" && entry.duration < 300 && entry.initiatorType !== "link") continue;
        add(
          "net",
          `${status || "?"} ${entry.initiatorType} ${name} ${Math.round(entry.duration)}ms`,
          LEVEL[cls],
        );
      }
    }).observe({ type: "resource", buffered: true });

  addEventListener(
    "error",
    (e) => {
      const target = e.target as HTMLElement & { src?: string; href?: string };
      if (target && target !== (window as unknown)) {
        add(
          "error",
          `failed to load ${target.tagName?.toLowerCase()} ${target.src ?? target.href ?? ""}`,
          "error",
        );
      } else
        add(
          "error",
          `${e.message} at ${e.filename?.replace(location.origin, "")}:${e.lineno}`,
          "error",
        );
    },
    true,
  );
  addEventListener("unhandledrejection", (e) =>
    add("error", `unhandled rejection: ${String(e.reason)}`, "error"),
  );
  const consoleError = console.error.bind(console);
  console.error = (...args: unknown[]) => {
    consoleError(...args);
    add("error", `console.error ${args.map(String).join(" ").slice(0, 200)}`, "error");
  };
}

function pickRail(pointerY: number): HTMLElement | null {
  let visible: HTMLElement | null = null;
  for (const rail of document.querySelectorAll<HTMLElement>("[data-rail]")) {
    const r = rail.getBoundingClientRect();
    if (r.bottom < 0 || r.top > innerHeight) continue;
    if (pointerY >= r.top && pointerY <= r.bottom) return rail;
    visible ??= rail;
  }
  return visible;
}
