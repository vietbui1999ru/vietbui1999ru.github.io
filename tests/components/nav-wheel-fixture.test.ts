import { render } from "@testing-library/svelte";
import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import NavWheelFixture from "@/components/ui-lab/NavWheelFixture.svelte";
import { WHEEL } from "@/lib/nav-wheel";

// jsdom has no layout, no setPointerCapture and no matchMedia: the tests stub them.
// Pointer events are MouseEvents with pointerType and pointerId set by defineProperty.
// Fake timers also fake requestAnimationFrame (a frame every 16 ms).
let reduced: boolean;
const store = new Map<string, string>();
const RECTS: Record<string, Partial<DOMRect>> = {
  stage: { left: 10, top: 0, width: 375, height: 300, right: 385, bottom: 300 },
  pill: { left: 22, top: 200, width: 351, height: 51, right: 373, bottom: 251 },
  blog: { left: 86, top: 201, width: 64, height: 48, right: 150, bottom: 249 },
};

beforeEach(() => {
  vi.useFakeTimers();
  reduced = false;
  store.clear();
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("reduce") && reduced }));
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => store.set(k, v),
    removeItem: (k: string) => store.delete(k),
  });
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
    function (this: HTMLElement) {
      const key =
        this.dataset.wheelStage !== undefined
          ? "stage"
          : this.dataset.wheelPill !== undefined
            ? "pill"
            : this.getAttribute("href") === "/blog/"
              ? "blog"
              : "";
      return {
        left: 0,
        top: 0,
        width: 0,
        height: 0,
        right: 0,
        bottom: 0,
        x: 0,
        y: 0,
        ...RECTS[key],
      } as DOMRect;
    },
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function pointer(target: Element, type: string, x: number, y: number) {
  const event = new MouseEvent(type, { clientX: x, clientY: y, bubbles: true, cancelable: true });
  Object.defineProperty(event, "pointerType", { value: "touch" });
  Object.defineProperty(event, "pointerId", { value: 1 });
  target.dispatchEvent(event);
  return event;
}

function mount() {
  const { container } = render(NavWheelFixture);
  flushSync();
  const pill = container.querySelector<HTMLElement>("[data-wheel-pill]")!;
  const blog = pill.querySelector<HTMLAnchorElement>('a[href="/blog/"]')!;
  const state = () => pill.dataset.state;
  const readout = () => container.querySelector("[data-wheel-open]")?.textContent ?? "";
  const advance = (ms: number) => {
    vi.advanceTimersByTime(ms);
    flushSync();
  };
  return { container, pill, blog, state, readout, advance };
}

describe("gesture", () => {
  it("goes pending, then lifts after holdMs", () => {
    const { blog, state, advance } = mount();
    pointer(blog, "pointerdown", 118, 225);
    flushSync();
    expect(state()).toBe("pending");
    advance(WHEEL.holdMs);
    expect(state()).toBe("lifted");
  });

  it("cancels the hold on a 12px move before holdMs", () => {
    const { blog, state, advance } = mount();
    pointer(blog, "pointerdown", 118, 225);
    advance(100);
    pointer(blog, "pointermove", 130, 225);
    advance(WHEEL.holdMs);
    expect(state()).toBe("idle");
  });

  it("opens the held link on a release with no drag, centred on that link", () => {
    const { container, blog, readout, advance } = mount();
    pointer(blog, "pointerdown", 118, 225);
    advance(WHEEL.holdMs);
    const layer = container.querySelector<HTMLElement>("[data-wheel-layer]")!;
    // Blog link centre (118) minus the stage left edge (10); the pill centre would give 187.5.
    expect(layer.style.getPropertyValue("--wheel-x")).toBe("108px");
    pointer(blog, "pointerup", 118, 225);
    advance(1000);
    expect(readout()).toBe("would open: blog");
  });

  it("starts no hold under reduced motion", () => {
    reduced = true;
    const { blog, state, advance } = mount();
    pointer(blog, "pointerdown", 118, 225);
    advance(WHEEL.holdMs);
    expect(state()).toBe("idle");
  });

  it("puts the pill down on a pointercancel after the lift", () => {
    const { blog, state, advance } = mount();
    pointer(blog, "pointerdown", 118, 225);
    advance(WHEEL.holdMs);
    pointer(blog, "pointercancel", 118, 225);
    flushSync();
    expect(state()).toBe("idle");
  });

  it("blocks the click after a lifted release, and not a later normal tap", () => {
    const { blog, advance } = mount();
    pointer(blog, "pointerdown", 118, 225);
    advance(WHEEL.holdMs);
    pointer(blog, "pointerup", 118, 225);
    const guarded = new MouseEvent("click", { bubbles: true, cancelable: true });
    blog.dispatchEvent(guarded);
    expect(guarded.defaultPrevented).toBe(true);
    advance(1000);

    // A lift, a drag and a release with no click, then a normal tap.
    pointer(blog, "pointerdown", 118, 225);
    advance(WHEEL.holdMs);
    pointer(blog, "pointermove", 160, 225);
    pointer(blog, "pointerup", 160, 225);
    advance(2000);
    const down = pointer(blog, "pointerdown", 118, 225);
    const up = pointer(blog, "pointerup", 118, 225);
    const click = new MouseEvent("click", { bubbles: true, cancelable: true });
    blog.dispatchEvent(click);
    expect([down.defaultPrevented, up.defaultPrevented, click.defaultPrevented]).toEqual([
      false,
      false,
      false,
    ]);
  });
});

describe("a11y", () => {
  it("hides the wheel layer, keeps 7 real links and cancels the context menu", () => {
    const { container, pill } = mount();
    expect(container.querySelector("[data-wheel-layer]")!.getAttribute("aria-hidden")).toBe("true");
    const links = [...pill.querySelectorAll("a")];
    expect(links).toHaveLength(7);
    expect(links.every((a) => a.getAttribute("href")?.startsWith("/"))).toBe(true);
    const menu = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
    links[1].dispatchEvent(menu);
    expect(menu.defaultPrevented).toBe(true);
  });
});

describe("sliders", () => {
  const slider = (container: HTMLElement, key: string) =>
    container.querySelector<HTMLInputElement>(`input[data-wheel-param="${key}"]`)!;

  it("uses a changed holdMs on the next gesture and saves it", () => {
    const { container, blog, state, advance } = mount();
    const input = slider(container, "holdMs");
    input.value = "200";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    flushSync();
    expect(JSON.parse(store.get("nav-wheel-lab")!).holdMs).toBe(200);
    pointer(blog, "pointerdown", 118, 225);
    advance(200);
    expect(state()).toBe("lifted");
  });

  it("resets to the defaults", () => {
    const { container } = mount();
    const input = slider(container, "holdMs");
    input.value = "900";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    flushSync();
    container.querySelector<HTMLButtonElement>("[data-wheel-reset]")!.click();
    flushSync();
    expect(slider(container, "holdMs").value).toBe(String(WHEEL.holdMs));
  });

  it("renders with the defaults when localStorage throws", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    });
    const { container } = mount();
    expect(slider(container, "holdMs").value).toBe(String(WHEEL.holdMs));
  });
});
