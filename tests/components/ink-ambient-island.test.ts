import { render } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import InkAmbient from "@/components/svelte/InkAmbient.svelte";
import {
  attachSpawnConsumer,
  getSpawnState,
  requestSpawn,
  resetSpawnState,
} from "@/lib/ink-ambient/spawn-state";

// Mounts the real ink island in jsdom. jsdom has no 2D context, so a catch-all context
// answers every method and property with itself; rAF callbacks wait in a queue.
let frames: FrameRequestCallback[] = [];
const runFrame = () => {
  const due = frames;
  frames = [];
  for (const cb of due) cb(performance.now());
};

function fakeContext(): unknown {
  const fn = () => ctx;
  const ctx: unknown = new Proxy(fn, {
    get: (_t, key) => (key === Symbol.toPrimitive ? () => 0 : ctx),
    set: () => true,
    apply: () => ctx,
  });
  return ctx;
}

class NoopObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
}

beforeEach(() => {
  frames = [];
  localStorage.clear();
  document.documentElement.classList.remove("ink-ambient-disabled");
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
    () => fakeContext() as never,
  );
  vi.stubGlobal("matchMedia", (q: string) => ({
    matches: false,
    media: q,
    addEventListener() {},
    removeEventListener() {},
  }));
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => frames.push(cb));
  vi.stubGlobal("cancelAnimationFrame", () => {});
  vi.stubGlobal("ResizeObserver", NoopObserver);
  vi.stubGlobal("IntersectionObserver", NoopObserver);
  vi.stubGlobal(
    "Path2D",
    class {
      constructor() {
        return fakeContext() as object;
      }
    },
  );
});

afterEach(() => {
  resetSpawnState();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const canvasOf = (container: HTMLElement) => container.querySelector("canvas")!;

describe("queue", () => {
  it("delivers a pen click made before mount to the restored world", () => {
    requestSpawn("predator");
    render(InkAmbient, { props: { pathname: "/" } });
    expect(getSpawnState().predator.count).toBe(1);
  });

  it("detaches on unmount, so later clicks queue again", () => {
    const { unmount } = render(InkAmbient, { props: { pathname: "/" } });
    unmount();
    requestSpawn("prey");
    const got: string[] = [];
    attachSpawnConsumer({ spawn: (role) => got.push(role), reset: () => got.push("reset") });
    expect(got).toEqual(["prey"]);
  });
});

describe("fade", () => {
  it("marks the canvas ready only after the first frame", () => {
    const { container } = render(InkAmbient, { props: { pathname: "/" } });
    expect(canvasOf(container).hasAttribute("data-ink-ready")).toBe(false);
    runFrame();
    expect(canvasOf(container).hasAttribute("data-ink-ready")).toBe(true);
  });

  it("stays unmarked when ink is off at mount", () => {
    document.documentElement.classList.add("ink-ambient-disabled");
    const { container } = render(InkAmbient, { props: { pathname: "/" } });
    runFrame();
    expect(frames).toHaveLength(0);
    expect(canvasOf(container).hasAttribute("data-ink-ready")).toBe(false);
  });
});
