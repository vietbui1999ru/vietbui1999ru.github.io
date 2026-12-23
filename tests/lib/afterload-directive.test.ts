import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import afterload, { IDLE_CAP_MS, LOAD_CAP_MS, NO_IDLE_DELAY_MS } from "@/lib/directives/afterload";

// The directive gets `load`, which resolves to `hydrate`. Each test counts hydrate calls.
function setup() {
  const hydrate = vi.fn(async () => {});
  const load = vi.fn(async () => hydrate);
  return {
    hydrate,
    load,
    run: () => afterload(load, { name: "InkAmbient", value: true }, document.createElement("div")),
  };
}

let readyState: DocumentReadyState = "loading";
let idle: Array<{ cb: () => void; timeout?: number }> = [];

beforeEach(() => {
  vi.useFakeTimers();
  readyState = "loading";
  idle = [];
  Object.defineProperty(document, "readyState", { configurable: true, get: () => readyState });
  vi.stubGlobal("requestIdleCallback", (cb: () => void, opts?: { timeout?: number }) => {
    idle.push({ cb, timeout: opts?.timeout });
    return idle.length;
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  // Back to jsdom's own readyState getter.
  delete (document as { readyState?: unknown }).readyState;
});

const flush = async () => {
  for (const { cb } of idle.splice(0)) cb();
  await vi.runAllTimersAsync();
};

describe("afterload directive", () => {
  it("waits for load, then idle with a 500 ms cap, then hydrates once", async () => {
    const { hydrate, run } = setup();
    run();
    expect(idle).toHaveLength(0);
    window.dispatchEvent(new Event("load"));
    expect(idle).toHaveLength(1);
    expect(idle[0].timeout).toBe(IDLE_CAP_MS);
    await flush();
    expect(hydrate).toHaveBeenCalledTimes(1);
  });

  it("goes on after 3000 ms when load never fires, and only once", async () => {
    const { hydrate, run } = setup();
    run();
    await vi.advanceTimersByTimeAsync(LOAD_CAP_MS - 1);
    expect(idle).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(idle).toHaveLength(1);
    window.dispatchEvent(new Event("load"));
    expect(idle).toHaveLength(1);
    await flush();
    expect(hydrate).toHaveBeenCalledTimes(1);
  });

  it("skips the wait for load when the document is complete", async () => {
    readyState = "complete";
    const { hydrate, run } = setup();
    run();
    expect(idle).toHaveLength(1);
    await flush();
    expect(hydrate).toHaveBeenCalledTimes(1);
  });

  it("hydrates after 200 ms without requestIdleCallback", async () => {
    readyState = "complete";
    vi.unstubAllGlobals();
    const saved = window.requestIdleCallback;
    // jsdom may define it; remove it for this test.
    delete (window as { requestIdleCallback?: unknown }).requestIdleCallback;
    const { hydrate, run } = setup();
    run();
    await vi.advanceTimersByTimeAsync(NO_IDLE_DELAY_MS - 1);
    expect(hydrate).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(hydrate).toHaveBeenCalledTimes(1);
    if (saved) window.requestIdleCallback = saved;
  });
});
