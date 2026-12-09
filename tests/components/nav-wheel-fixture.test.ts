import { render } from "@testing-library/svelte";
import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import NavWheelFixture from "@/components/ui-lab/NavWheelFixture.svelte";
import { NAV_LINKS } from "@/data/navLinks";
import { WHEEL, restIndex } from "@/lib/nav-wheel";
import { calls as prefetched } from "../stubs/astro-prefetch";
import { calls as navigated } from "../stubs/astro-transitions-client";

// jsdom has no layout, no setPointerCapture and no matchMedia: the tests stub them.
// Pointer events are MouseEvents with pointerType and pointerId set by defineProperty.
// Fake timers also fake requestAnimationFrame (a frame every 16 ms).
let reduced: boolean;
const store = new Map<string, string>();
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

  it("cancels the hold on a 12px vertical move before holdMs", () => {
    const { blog, state, advance } = mount();
    pointer(blog, "pointerdown", 118, 225);
    advance(100);
    pointer(blog, "pointermove", 118, 237);
    advance(WHEEL.holdMs);
    expect(state()).toBe("idle");
  });

  it("opens the held link on a release with no drag, and keeps it in front", () => {
    const { blog, readout, advance } = mount();
    pointer(blog, "pointerdown", 118, 225);
    advance(WHEEL.holdMs);
    pointer(blog, "pointerup", 118, 225);
    advance(1000);
    expect(readout()).toBe("would open: blog");
    expect(blog.hasAttribute("data-front")).toBe(true);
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
  it("lifts with no animation under reduced motion, and opens with no settle", () => {
    reduced = true;
    const { blog, state, readout, advance } = mount();
    pointer(blog, "pointerdown", 118, 225);
    advance(WHEEL.holdMs);
    expect(state()).toBe("lifted");
    pointer(blog, "pointerup", 118, 225);
    flushSync();
    expect(state()).toBe("idle");
    expect(readout()).toBe("would open: blog");
  });

  it("keeps 7 real links in order, none hidden from the tree, and cancels the context menu", () => {
    const { pill } = mount();
    const links = [...pill.querySelectorAll("a")];
    expect(links.map((a) => a.getAttribute("href"))).toEqual(NAV_LINKS.map((l) => l.href));
    expect(links.some((a) => a.closest("[aria-hidden]"))).toBe(false);
    const icons = [...pill.querySelectorAll('[aria-hidden="true"]')].filter((e) => e.textContent);
    const at = (e: Element) => [...pill.querySelectorAll("*")].indexOf(e);
    // Revision 6 and 7: the theme button comes before the links; the ink item and then the
    // search stand-in are hidden, after the links.
    expect(icons).toHaveLength(2);
    expect(icons[0].hasAttribute("data-wheel-ink")).toBe(true);
    expect(at(icons[0])).toBeGreaterThan(at(links[6]));
    expect(at(icons[1])).toBeGreaterThan(at(icons[0]));
    expect(at(pill.querySelector("button")!)).toBeLessThan(at(links[0]));
    const menu = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
    links[1].dispatchEvent(menu);
    expect(menu.defaultPrevented).toBe(true);
  });

  it("brings a keyboard-focused link to the front", () => {
    const { pill } = mount();
    const library = pill.querySelector('a[href="/library/"]')!;
    library.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    flushSync();
    expect(library.hasAttribute("data-front")).toBe(true);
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

describe("landing", () => {
  function press(target: Element, type: string, x: number, y: number, id: number, primary = true) {
    const event = new MouseEvent(type, { clientX: x, clientY: y, bubbles: true, cancelable: true });
    Object.defineProperty(event, "pointerType", { value: "touch" });
    Object.defineProperty(event, "pointerId", { value: id });
    Object.defineProperty(event, "isPrimary", { value: primary });
    target.dispatchEvent(event);
  }
  const dragPx = (3 * WHEEL.radiusPx * WHEEL.stepDeg * Math.PI) / 180;
  const link = (pill: HTMLElement, href: string) =>
    pill.querySelector<HTMLElement>(`a[href="${href}"]`)!;
  const centred = (a: HTMLElement) =>
    a.hasAttribute("data-front") && a.style.transform.startsWith("translateX(0px)");

  function landOnProjects() {
    const m = mount();
    const { blog, advance } = m;
    pointer(blog, "pointerdown", 118, 225);
    advance(WHEEL.holdMs);
    // A fast swing back just before the pause: stale samples would make it a flick.
    pointer(blog, "pointermove", 118 - dragPx - 400, 225);
    advance(16);
    pointer(blog, "pointermove", 118 - dragPx, 225);
    advance(200);
    pointer(blog, "pointerup", 118 - dragPx, 225);
    advance(2000);
    return m;
  }

  it("opens the link three steps on and keeps it in the middle", () => {
    const { pill, readout } = landOnProjects();
    expect(readout()).toBe("would open: projects");
    expect(centred(link(pill, "/projects/"))).toBe(true);
  });

  it("restores the front link after a cancel by release or by pointercancel", () => {
    const { pill, state, advance } = landOnProjects();
    const about = link(pill, "/about/");
    for (const end of ["release", "pointercancel"]) {
      pointer(about, "pointerdown", 190, 225);
      advance(WHEEL.holdMs);
      pointer(about, "pointermove", 120, 225);
      if (end === "release") pointer(about, "pointerup", 120, 225 - WHEEL.cancelDyPx - 10);
      else pointer(about, "pointercancel", 120, 225);
      advance(1000);
      expect(state()).toBe("idle");
      expect(centred(link(pill, "/projects/"))).toBe(true);
    }
  });

  it("ignores a second pointer during a lift, and a non-primary pointer at idle", () => {
    const { blog, state, advance } = mount();
    pointer(blog, "pointerdown", 118, 225);
    advance(WHEEL.holdMs);
    press(blog, "pointerdown", 200, 225, 2, false);
    press(blog, "pointerup", 200, 225, 2, false);
    advance(100);
    expect(state()).toBe("lifted");
    pointer(blog, "pointercancel", 118, 225);
    advance(100);
    expect(state()).toBe("idle");
    press(blog, "pointerdown", 118, 225, 3, false);
    advance(WHEEL.holdMs);
    expect(state()).toBe("idle");
  });

  it("keeps the front link on a stepDeg change and on focus from a pointer", () => {
    const { container, pill, advance } = landOnProjects();
    const slider = container.querySelector<HTMLInputElement>('input[data-wheel-param="stepDeg"]')!;
    slider.value = "9";
    slider.dispatchEvent(new Event("input", { bubbles: true }));
    flushSync();
    expect(centred(link(pill, "/projects/"))).toBe(true);
    const library = link(pill, "/library/");
    pointer(library, "pointerdown", 60, 225);
    pointer(library, "pointerup", 60, 225);
    library.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    advance(16);
    expect(centred(link(pill, "/projects/"))).toBe(true);
  });

  it("takes no taps on hidden links at idle", () => {
    const { pill } = mount();
    // Home is in front: thoughts (+2) and about (-2) are hidden.
    expect(link(pill, "/thoughts/").style.pointerEvents).toBe("none");
    expect(link(pill, "/about/").style.pointerEvents).toBe("none");
    expect(link(pill, "/").style.pointerEvents).toBe("");
  });
});

describe("press", () => {
  it("presses the pill during the hold, and releases it at the lift or a tap", () => {
    const { pill, blog, advance } = mount();
    const press = () => Number(pill.parentElement!.style.getPropertyValue("--press"));
    pointer(blog, "pointerdown", 118, 225);
    advance(WHEEL.holdMs / 2);
    expect(Math.abs(press() - 0.75)).toBeLessThan(0.05);
    advance(WHEEL.holdMs / 2);
    expect(press()).toBe(0);
    pointer(blog, "pointercancel", 118, 225);
    advance(100);
    pointer(blog, "pointerdown", 118, 225);
    advance(100);
    expect(press()).toBeGreaterThan(0);
    pointer(blog, "pointerup", 118, 225);
    advance(16);
    expect(press()).toBe(0);
  });

  it("puts an aria-hidden shade inside the pill", () => {
    const { pill } = mount();
    expect(pill.querySelector(".shade")?.getAttribute("aria-hidden")).toBe("true");
  });
});

describe("swipe", () => {
  const dragPx = (3 * WHEEL.radiusPx * WHEEL.stepDeg * Math.PI) / 180;
  const link = (pill: HTMLElement, href: string) =>
    pill.querySelector<HTMLElement>(`a[href="${href}"]`)!;
  const centred = (a: HTMLElement) =>
    a.hasAttribute("data-front") && a.style.transform.startsWith("translateX(0px)");

  it("turns a sideways move before the hold into a swipe, with no lift and no charge", () => {
    const { pill, blog, state, advance } = mount();
    pointer(blog, "pointerdown", 118, 225);
    advance(50);
    pointer(blog, "pointermove", 130, 225);
    advance(WHEEL.holdMs);
    expect(state()).toBe("swiping");
    expect(Number(pill.parentElement!.style.getPropertyValue("--press"))).toBe(0);
  });

  it("lands library in the middle, opens nothing, and swallows only the release click", () => {
    const { pill, blog, state, readout, advance } = mount();
    pointer(blog, "pointerdown", 118, 225);
    pointer(blog, "pointermove", 118 - dragPx - 400, 225);
    advance(16);
    // Mid-swipe at 3.4 steps: library is in front but 0.4 steps off centre, so the links
    // follow the finger and do not jump to the front link.
    pointer(blog, "pointermove", 118 - (dragPx * 3.4) / 3, 225);
    flushSync();
    const lib = link(pill, "/library/");
    expect(lib.hasAttribute("data-front")).toBe(true);
    const x = Number(/translateX\((-?[\d.e-]+)px\)/.exec(lib.style.transform)![1]);
    expect(x).toBeLessThan(-20);
    pointer(blog, "pointermove", 118 - dragPx, 225);
    advance(200);
    pointer(blog, "pointerup", 118 - dragPx, 225);
    const guarded = new MouseEvent("click", { bubbles: true, cancelable: true });
    blog.dispatchEvent(guarded);
    expect(guarded.defaultPrevented).toBe(true);
    advance(2000);
    expect(state()).toBe("idle");
    expect(centred(link(pill, "/library/"))).toBe(true);
    expect(readout()).toBe("");
    const library = link(pill, "/library/");
    pointer(library, "pointerdown", 187, 225);
    pointer(library, "pointerup", 187, 225);
    const click = new MouseEvent("click", { bubbles: true, cancelable: true });
    library.dispatchEvent(click);
    expect(click.defaultPrevented).toBe(false);
  });

  it("restores home on a pointercancel while swiping", () => {
    const { pill, blog, state, advance } = mount();
    pointer(blog, "pointerdown", 118, 225);
    pointer(blog, "pointermove", 118 - dragPx, 225);
    pointer(blog, "pointercancel", 118 - dragPx, 225);
    advance(100);
    expect(state()).toBe("idle");
    expect(centred(link(pill, "/"))).toBe(true);
  });

  it("snaps at once under reduced motion", () => {
    reduced = true;
    const { blog, state } = mount();
    pointer(blog, "pointerdown", 118, 225);
    pointer(blog, "pointermove", 118 - dragPx, 225);
    pointer(blog, "pointerup", 118 - dragPx, 225);
    flushSync();
    expect(state()).toBe("idle");
  });
});

describe("snappy", () => {
  const dragPx = (3 * WHEEL.radiusPx * WHEEL.stepDeg * Math.PI) / 180;
  const STEP = WHEEL.stepDeg;
  beforeEach(() => {
    prefetched.length = 0;
    navigated.length = 0;
  });

  it("opens the held link at release, before any frame", () => {
    const { blog, readout, advance } = mount();
    pointer(blog, "pointerdown", 118, 225);
    advance(WHEEL.holdMs);
    pointer(blog, "pointerup", 118, 225);
    flushSync();
    expect(readout()).toBe("would open: blog");
  });

  it("opens at release the link a flick will rest on, and lands it", () => {
    const { pill, blog, readout, advance } = mount();
    pointer(blog, "pointerdown", 118, 225);
    advance(WHEEL.holdMs);
    pointer(blog, "pointermove", 118, 225);
    advance(16);
    pointer(blog, "pointermove", 118 - dragPx, 225);
    pointer(blog, "pointerup", 118 - dragPx, 225);
    flushSync();
    // Revision 7: the lifted ring has 8 slots. The flick rests on the ink slot (7), and the
    // coast skip lands it one step further, on home.
    expect(restIndex(4 * STEP, (3 * STEP) / 0.016, 8, WHEEL)).toBe(7);
    const rest = NAV_LINKS[0];
    expect(readout()).toBe(`would open: ${rest.label}`);
    advance(2000);
    expect(pill.querySelector(`a[href="${rest.href}"]`)!.hasAttribute("data-front")).toBe(true);
  });

  it("prefetches the held link and each new front link once", () => {
    const { blog, advance } = mount();
    pointer(blog, "pointerdown", 118, 225);
    advance(WHEEL.holdMs);
    pointer(blog, "pointermove", 118 - dragPx / 3, 225);
    pointer(blog, "pointermove", 118 - (2 * dragPx) / 3, 225);
    pointer(blog, "pointermove", 118 - (2 * dragPx) / 3 - 1, 225);
    flushSync();
    expect(prefetched).toEqual(["/blog/", "/thoughts/", "/library/"]);
  });

  it("navigates softly with navigate on release", () => {
    const { container, blog, advance } = mount();
    container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')[1].click();
    flushSync();
    const path = location.pathname;
    pointer(blog, "pointerdown", 118, 225);
    advance(WHEEL.holdMs);
    pointer(blog, "pointerup", 118, 225);
    flushSync();
    expect(navigated).toEqual(["/blog/"]);
    expect(location.pathname).toBe(path);
  });
});

describe("theme", () => {
  afterEach(() => document.documentElement.classList.remove("dark"));
  const button = (pill: HTMLElement) => pill.querySelector<HTMLButtonElement>("button")!;
  const isDark = () => document.documentElement.classList.contains("dark");
  const inert = (b: HTMLButtonElement) =>
    b.getAttribute("tabindex") === "-1" && b.style.pointerEvents === "none";
  // At idle the button has neither: no tabindex and no inline pointer-events.
  const active = (b: HTMLButtonElement) =>
    !b.hasAttribute("tabindex") && b.style.pointerEvents === "";

  it("toggles the dark class, the stored theme, the pressed state and the glyph", () => {
    const { pill } = mount();
    const b = button(pill);
    expect(b.getAttribute("aria-label")).toBe("Toggle dark mode");
    expect([b.getAttribute("aria-pressed"), b.textContent]).toEqual(["false", "◐"]);
    b.click();
    flushSync();
    expect([isDark(), store.get("theme"), b.getAttribute("aria-pressed"), b.textContent]).toEqual([
      true,
      "dark",
      "true",
      "◑",
    ]);
    b.click();
    flushSync();
    expect([isDark(), store.get("theme"), b.getAttribute("aria-pressed"), b.textContent]).toEqual([
      false,
      "light",
      "false",
      "◐",
    ]);
  });

  it("follows a theme change made by another control", async () => {
    const { pill } = mount();
    document.documentElement.classList.add("dark");
    await Promise.resolve();
    flushSync();
    expect(button(pill).getAttribute("aria-pressed")).toBe("true");
  });

  it("still toggles the class when localStorage throws", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => null,
      setItem: () => {
        throw new Error("blocked");
      },
    });
    const { pill } = mount();
    button(pill).click();
    expect(isDark()).toBe(true);
  });

  it("starts no hold, and is inert only while lifted or settling", () => {
    const { pill, blog, state, advance } = mount();
    pointer(button(pill), "pointerdown", 20, 225);
    advance(WHEEL.holdMs);
    expect(state()).toBe("idle");
    expect(active(button(pill))).toBe(true);
    pointer(button(pill), "pointerup", 20, 225);
    pointer(blog, "pointerdown", 118, 225);
    advance(WHEEL.holdMs);
    expect(state()).toBe("lifted");
    expect(inert(button(pill))).toBe(true);
    pointer(blog, "pointermove", 60, 225);
    advance(16);
    pointer(blog, "pointerup", 40, 225);
    flushSync();
    expect(state()).toBe("settling");
    expect(inert(button(pill))).toBe(true);
    advance(5000);
    expect(state()).toBe("idle");
    expect(active(button(pill))).toBe(true);
  });

  it("toggles on a tap during a glide, though the click guard is still armed", () => {
    const { pill, blog, state, advance } = mount();
    pointer(blog, "pointerdown", 118, 225);
    pointer(blog, "pointermove", 60, 225);
    advance(16);
    pointer(blog, "pointerup", 40, 225);
    flushSync();
    expect(state()).toBe("gliding");
    const click = new MouseEvent("click", { bubbles: true, cancelable: true });
    button(pill).dispatchEvent(click);
    expect(click.defaultPrevented).toBe(true);
    expect(isDark()).toBe(true);
  });
});

describe("ink slot", () => {
  const root = document.documentElement;
  const oneStep = (WHEEL.radiusPx * WHEEL.stepDeg * Math.PI) / 180;
  const inkItem = (pill: HTMLElement) => pill.querySelector<HTMLElement>("[data-wheel-ink]")!;
  const home = (pill: HTMLElement) => pill.querySelector<HTMLElement>('a[href="/"]')!;
  const centred = (a: HTMLElement) =>
    a.hasAttribute("data-front") && a.style.transform.startsWith("translateX(0px)");
  beforeEach(() => {
    prefetched.length = 0;
    navigated.length = 0;
  });
  afterEach(() => root.classList.remove("ink-ambient-disabled"));

  // A lift on home, one step to the right (the ink slot), a pause, then a release at `y`.
  function liftAndRelease(m: ReturnType<typeof mount>, y = 225) {
    pointer(home(m.pill), "pointerdown", 160, 225);
    m.advance(WHEEL.holdMs);
    pointer(home(m.pill), "pointermove", 160 + oneStep, 225);
    m.advance(200);
    pointer(home(m.pill), "pointerup", 160 + oneStep, y);
    flushSync();
  }

  it("hides the ink item at idle and shows it one step out once lifted", () => {
    const m = mount();
    const ink = inkItem(m.pill);
    expect(ink.getAttribute("aria-hidden")).toBe("true");
    expect(ink.style.opacity).toBe("0");
    expect(ink.style.pointerEvents).toBe("none");
    expect(ink.textContent).toBe("ink ✎");
    pointer(home(m.pill), "pointerdown", 160, 225);
    m.advance(WHEEL.holdMs);
    expect(Number(ink.style.opacity)).toBeGreaterThan(0);
  });

  it("toggles the ink animation on a slow release on it, and returns to home", () => {
    const m = mount();
    const events: unknown[] = [];
    const listen = (e: Event) => events.push((e as CustomEvent).detail);
    window.addEventListener("ink-ambient-change", listen);
    m.container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')[1].click();
    flushSync();
    liftAndRelease(m);
    window.removeEventListener("ink-ambient-change", listen);
    expect(root.classList.contains("ink-ambient-disabled")).toBe(true);
    expect(store.get("ink-ambient")).toBe("off");
    expect(events).toEqual([{ enabled: false }]);
    expect(m.readout()).toBe("ink: off");
    expect(navigated).toEqual([]);
    expect(prefetched).toEqual(["/"]);
    m.advance(2000);
    expect(m.state()).toBe("idle");
    expect(centred(home(m.pill))).toBe(true);
    expect(inkItem(m.pill).style.opacity).toBe("0");
  });

  it("toggles nothing on a release over cancelDyPx", () => {
    const m = mount();
    liftAndRelease(m, 225 - 80);
    expect(root.classList.contains("ink-ambient-disabled")).toBe(false);
    expect(store.has("ink-ambient")).toBe(false);
  });

  it("never shows the ink item on a plain swipe, and lands link 6", () => {
    const m = mount();
    const ink = inkItem(m.pill);
    pointer(home(m.pill), "pointerdown", 160, 225);
    pointer(home(m.pill), "pointermove", 160 + oneStep, 225);
    flushSync();
    expect(ink.style.opacity).toBe("0");
    m.advance(200);
    pointer(home(m.pill), "pointerup", 160 + oneStep, 225);
    flushSync();
    expect(m.state()).toBe("gliding");
    expect(ink.style.opacity).toBe("0");
    m.advance(2000);
    expect(m.state()).toBe("idle");
    const last = m.pill.querySelector<HTMLElement>(`a[href="${NAV_LINKS[6].href}"]`)!;
    expect(centred(last)).toBe(true);
    expect(root.classList.contains("ink-ambient-disabled")).toBe(false);
  });

  it("toggles at once under reduced motion and returns to home", () => {
    reduced = true;
    const m = mount();
    liftAndRelease(m);
    expect(root.classList.contains("ink-ambient-disabled")).toBe(true);
    expect(m.state()).toBe("idle");
    expect(centred(home(m.pill))).toBe(true);
  });

  it("still toggles the class when localStorage throws", () => {
    const m = mount();
    vi.stubGlobal("localStorage", {
      getItem: () => null,
      setItem: () => {
        throw new Error("blocked");
      },
    });
    liftAndRelease(m);
    expect(root.classList.contains("ink-ambient-disabled")).toBe(true);
  });

  it("follows another control that turns the ink animation off", async () => {
    const m = mount();
    root.classList.add("ink-ambient-disabled");
    await Promise.resolve();
    flushSync();
    expect(inkItem(m.pill).textContent).toBe("ink ○");
  });
});
