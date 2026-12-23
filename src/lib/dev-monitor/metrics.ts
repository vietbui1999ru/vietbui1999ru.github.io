// Pure helpers for the dev monitor, free of DOM code.

export interface Sample {
  /** Time in milliseconds (performance.now()). */
  t: number;
  /** Position in pixels. */
  y: number;
}

/** Speed in px/s between the newest sample and the oldest sample inside `windowMs`. */
export function speed(samples: Sample[], windowMs = 100): number {
  const last = samples.at(-1);
  if (!last) return 0;
  let first = last;
  for (let i = samples.length - 2; i >= 0 && last.t - samples[i].t <= windowMs; i--)
    first = samples[i];
  const dt = last.t - first.t;
  return dt > 0 ? Math.abs(last.y - first.y) / (dt / 1000) : 0;
}

/** Appends `item` and drops the oldest entries beyond `max`. */
export function pushCapped<T>(list: T[], item: T, max: number): T[] {
  list.push(item);
  if (list.length > max) list.splice(0, list.length - max);
  return list;
}

export type StatusClass = "ok" | "redirect" | "client" | "server" | "unknown";

/** Groups an HTTP status: 0 (unknown or opaque) and anything outside 200-599 is "unknown". */
export function statusClass(status: number): StatusClass {
  if (status >= 200 && status < 300) return "ok";
  if (status >= 300 && status < 400) return "redirect";
  if (status >= 400 && status < 500) return "client";
  if (status >= 500 && status < 600) return "server";
  return "unknown";
}

/** performance.now() times of one ClientRouter page switch. */
export interface SwitchMarks {
  /** astro:before-preparation: the link was followed. */
  start?: number;
  /** astro:after-preparation: the new page is fetched and parsed. */
  fetched?: number;
  /** astro:after-swap: the new DOM is in place. */
  swapped?: number;
  /** The first frame painted after astro:page-load. */
  painted?: number;
}

export interface SwitchBreakdown {
  total: number;
  fetch: number;
  swap: number;
  paint: number;
}

/** Splits a switch into fetch, swap and paint, in whole ms; null if a mark is missing or out of order. */
export function switchBreakdown(marks: SwitchMarks): SwitchBreakdown | null {
  const { start, fetched, swapped, painted } = marks;
  if (
    start === undefined ||
    fetched === undefined ||
    swapped === undefined ||
    painted === undefined
  )
    return null;
  if (!(start <= fetched && fetched <= swapped && swapped <= painted)) return null;
  return {
    total: Math.round(painted - start),
    fetch: Math.round(fetched - start),
    swap: Math.round(swapped - fetched),
    paint: Math.round(painted - swapped),
  };
}

/** Count, median and slowest of a list of switch times. */
export function summarize(times: number[]): { count: number; median: number; max: number } {
  if (!times.length) return { count: 0, median: 0, max: 0 };
  const sorted = [...times].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  const median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  return { count: sorted.length, median: Math.round(median), max: sorted.at(-1)! };
}

export interface Task {
  start: number;
  duration: number;
}

/** Long-task time inside the window that ends at `now`, in ms and as a share (0 to 1) of the window. */
export function busyShare(
  tasks: Task[],
  now: number,
  windowMs: number,
): { ms: number; share: number } {
  const from = now - windowMs;
  let ms = 0;
  for (const { start, duration } of tasks) {
    const overlap = Math.min(start + duration, now) - Math.max(start, from);
    if (overlap > 0) ms += overlap;
  }
  ms = Math.round(ms);
  return { ms, share: windowMs > 0 ? Math.min(1, ms / windowMs) : 0 };
}

/** Badge tone for a switch time: amber above 300 ms, red above 1000 ms. */
export function switchTone(ms: number): "info" | "warn" | "error" {
  if (ms > 1000) return "error";
  if (ms > 300) return "warn";
  return "info";
}

/** Short label for an element: tag, id, first class, and up to 24 characters of text. */
export function describeElement(el: Element | null): string {
  if (!el) return "?";
  const id = el.id ? `#${el.id}` : "";
  const cls = el.classList[0] ? `.${el.classList[0]}` : "";
  const text = (el.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 24);
  return `${el.tagName.toLowerCase()}${id}${cls}${text ? ` "${text}"` : ""}`;
}
