import { describe, expect, it } from "vitest";
import {
  busyShare,
  describeElement,
  pushCapped,
  speed,
  statusClass,
  summarize,
  switchBreakdown,
  switchTone,
} from "@/lib/dev-monitor/metrics";

describe("speed", () => {
  it("is 0 with fewer than two samples", () => {
    expect(speed([])).toBe(0);
    expect(speed([{ t: 0, y: 10 }])).toBe(0);
  });

  it("measures px/s over the window only", () => {
    const samples = [
      { t: 0, y: 0 },
      { t: 900, y: 500 },
      { t: 950, y: 520 },
      { t: 1000, y: 550 },
    ];
    // window 100 ms: 900 -> 1000, 50 px in 0.1 s
    expect(speed(samples, 100)).toBe(500);
  });
});

describe("pushCapped", () => {
  it("drops the oldest entries", () => {
    expect(pushCapped([1, 2, 3], 4, 3)).toEqual([2, 3, 4]);
  });
});

describe("statusClass", () => {
  it("groups statuses", () => {
    expect([200, 301, 404, 503, 0].map(statusClass)).toEqual([
      "ok",
      "redirect",
      "client",
      "server",
      "unknown",
    ]);
  });
});

describe("describeElement", () => {
  it("labels an element", () => {
    const a = document.createElement("a");
    a.id = "go";
    a.className = "nav-link big";
    a.textContent = "  the   library page link here ";
    expect(describeElement(a)).toBe('a#go.nav-link "the library page link he"');
  });
});

describe("switchBreakdown", () => {
  it("splits a switch into fetch, swap and paint, in whole ms", () => {
    expect(switchBreakdown({ start: 100, fetched: 240.4, swapped: 262.6, painted: 300.2 })).toEqual(
      {
        total: 200,
        fetch: 140,
        swap: 22,
        paint: 38,
      },
    );
  });

  it("is null when a mark is missing or out of order", () => {
    expect(switchBreakdown({ start: 100, fetched: 200, swapped: 250 })).toBeNull();
    expect(switchBreakdown({ fetched: 200, swapped: 250, painted: 300 })).toBeNull();
    expect(switchBreakdown({ start: 100, fetched: 260, swapped: 250, painted: 300 })).toBeNull();
  });
});

describe("summarize", () => {
  it("is all zero for no switches", () => {
    expect(summarize([])).toEqual({ count: 0, median: 0, max: 0 });
  });

  it("gives the count, the median and the slowest", () => {
    expect(summarize([300, 100, 200])).toEqual({ count: 3, median: 200, max: 300 });
    expect(summarize([100, 400, 200, 300])).toEqual({ count: 4, median: 250, max: 400 });
  });
});

describe("busyShare", () => {
  it("sums long-task time inside the window only", () => {
    // Window 5000..10000: the first task overlaps by 100 ms, the second fully (200), the third not at all.
    const tasks = [
      { start: 4900, duration: 200 },
      { start: 7000, duration: 200 },
      { start: 1000, duration: 300 },
    ];
    expect(busyShare(tasks, 10_000, 5000)).toEqual({ ms: 300, share: 0.06 });
  });

  it("is zero with no tasks", () => {
    expect(busyShare([], 10_000, 5000)).toEqual({ ms: 0, share: 0 });
  });
});

describe("switchTone", () => {
  it("is info up to 300 ms, warn up to 1000 ms, error above", () => {
    expect(switchTone(300)).toBe("info");
    expect(switchTone(301)).toBe("warn");
    expect(switchTone(1000)).toBe("warn");
    expect(switchTone(1001)).toBe("error");
  });
});
