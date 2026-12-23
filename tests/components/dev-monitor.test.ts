import { beforeEach, describe, expect, it, vi } from "vitest";

// The monitor installs once per window (window.__devMonitor), so each test deletes the
// guard and reloads the module. rAF callbacks wait in a queue and run one frame at a time,
// because the motion loop queues itself again on every frame.
let frames: FrameRequestCallback[] = [];
let clock = 0;

function runFrame() {
  const due = frames;
  frames = [];
  for (const cb of due) cb(clock);
}

async function install(): Promise<HTMLElement> {
  const { installDevMonitor } = await import("@/lib/dev-monitor/monitor");
  installDevMonitor();
  return document.querySelector<HTMLElement>("[data-dev-monitor]")!;
}

const fire = (type: string, at: number) => {
  clock = at;
  document.dispatchEvent(new Event(type));
};
const row = (root: HTMLElement, label: string) =>
  [...root.querySelectorAll(".dm-row")].find((r) => r.firstElementChild?.textContent === label)!
    .lastElementChild!.textContent;
const badge = (root: HTMLElement) => root.querySelector(".dm-head .dm-badge")!.textContent;

beforeEach(() => {
  delete window.__devMonitor;
  vi.resetModules();
  document.querySelectorAll("[data-dev-monitor]").forEach((el) => el.remove());
  frames = [];
  clock = 0;
  vi.spyOn(performance, "now").mockImplementation(() => clock);
  vi.spyOn(performance, "getEntriesByType").mockReturnValue([]);
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => frames.push(cb));
  vi.stubGlobal("matchMedia", (q: string) => ({
    matches: false,
    media: q,
    addEventListener() {},
    removeEventListener() {},
  }));
  class FakeObserver {
    static supportedEntryTypes = ["resource"];
    observe() {}
    disconnect() {}
  }
  vi.stubGlobal("PerformanceObserver", FakeObserver);
});

describe("switch", () => {
  it("shows the switch time and its parts after two frames", async () => {
    const root = await install();
    expect(badge(root)).toBe("switch -");
    fire("astro:before-preparation", 100);
    fire("astro:after-preparation", 240);
    fire("astro:after-swap", 262);
    fire("astro:page-load", 270);
    runFrame();
    clock = 300;
    runFrame();
    expect(badge(root)).toBe("switch 200ms");
    expect(row(root, "switch")).toBe("200 ms (fetch 140 · swap 22 · paint 38)");
    expect(row(root, "recent")).toBe("median 200 · max 200 ms (1)");
  });

  it("records nothing for a hard-load page-load with no start", async () => {
    const root = await install();
    fire("astro:page-load", 50);
    runFrame();
    runFrame();
    expect(badge(root)).toBe("switch -");
    expect(row(root, "recent")).toBe("-");
  });

  it("abort: a second click drops the first switch's marks", async () => {
    const root = await install();
    fire("astro:before-preparation", 100);
    fire("astro:before-preparation", 500);
    fire("astro:after-preparation", 600);
    fire("astro:after-swap", 620);
    fire("astro:page-load", 630);
    runFrame();
    clock = 650;
    runFrame();
    expect(badge(root)).toBe("switch 150ms");
    expect(row(root, "recent")).toBe("median 150 · max 150 ms (1)");
  });

  it("tones the badge amber above 300 ms", async () => {
    const root = await install();
    fire("astro:before-preparation", 0);
    fire("astro:after-preparation", 400);
    fire("astro:after-swap", 420);
    fire("astro:page-load", 430);
    runFrame();
    clock = 450;
    runFrame();
    expect(root.querySelector<HTMLElement>(".dm-head .dm-badge")!.dataset.tone).toBe("warn");
  });
});

describe("survives", () => {
  it("comes back with its style and state after a swap replaces the body", async () => {
    const root = await install();
    const toggle = root.querySelector<HTMLButtonElement>('[aria-label="toggle dev monitor"]')!;
    const wasClosed = root.hasAttribute("data-closed");
    toggle.click();
    document.body.replaceWith(document.createElement("body"));
    document.head.querySelectorAll("style").forEach((s) => s.remove());
    expect(root.isConnected).toBe(false);
    fire("astro:after-swap", 10);
    expect(root.isConnected).toBe(true);
    expect(root.parentElement).toBe(document.body);
    expect(root.querySelector("style")!.isConnected).toBe(true);
    expect(root.hasAttribute("data-closed")).toBe(!wasClosed);
  });

  it("logs one route event when installed twice", async () => {
    await install();
    const { installDevMonitor } = await import("@/lib/dev-monitor/monitor");
    installDevMonitor();
    history.pushState({}, "", "/twice/");
    expect(window.__devMonitor!.events.filter((e) => e.kind === "route").length).toBe(1);
  });
});

describe("layout", () => {
  it("puts perf first and folds the motion rows into a closed group", async () => {
    const root = await install();
    const body = root.querySelector(".dm-body")!;
    expect((body.firstElementChild as HTMLElement).dataset.section).toBe("perf");
    const fold = body.querySelector<HTMLDetailsElement>("details.dm-fold")!;
    expect(fold.open).toBe(false);
    expect(fold.querySelector("summary")!.textContent).toBe("motion");
    for (const name of ["pointer", "rail", "page"])
      expect(fold.querySelector(`[data-section="${name}"]`)).not.toBeNull();
    expect(root.querySelector(".dm-title")!.textContent).toMatch(/^dev monitor · (dev|build)$/);
  });
});
