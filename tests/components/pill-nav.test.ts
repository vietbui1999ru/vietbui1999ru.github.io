import { render } from "@testing-library/svelte";
import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PaperMobileNav from "@/components/svelte/PaperMobileNav.svelte";
import { NAV_LINKS } from "@/data/navLinks";

beforeEach(() => vi.stubGlobal("matchMedia", () => ({ matches: false })));
afterEach(() => vi.unstubAllGlobals());

const mount = (pathname: string) => {
  // Do not spread the render result: one of its getters reads a rune outside a component.
  const { container, unmount } = render(PaperMobileNav, { props: { pathname } });
  flushSync();
  const scroller = container.querySelector<HTMLElement>("[data-pill-scroll]")!;
  return { container, unmount, scroller };
};

describe("structure", () => {
  it("puts the 7 links in order in the pill row and the toggles after it", () => {
    const { container, scroller } = mount("/");
    expect([...scroller.querySelectorAll("a")].map((a) => a.getAttribute("href"))).toEqual(
      NAV_LINKS.map((l) => l.href),
    );
    expect(scroller.querySelector("button")).toBeNull();

    const toggles = container.querySelector("[data-pill-toggles]")!;
    expect(toggles).not.toBeNull();
    expect(toggles.querySelector("a")).toBeNull();
    const labels = [...toggles.querySelectorAll("button")].map((b) => b.getAttribute("aria-label"));
    expect(labels).toHaveLength(2);
    expect(labels[0]).toMatch(/ink ambient/);
    expect(labels[1]).toBe("Toggle dark mode");
    // The toggles follow the link row.
    expect(
      scroller.compareDocumentPosition(toggles) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });
});

// jsdom has no layout: stub the sizes on the prototypes before render() runs the attachment.
// Scroller 259px wide over a 448px row; link i sits at i * 64 and is 64px wide (#59 spec).
const stubbed: [object, PropertyKey][] = [];
function stub(proto: object, key: string, get: (this: HTMLElement) => number) {
  const original = Object.getOwnPropertyDescriptor(proto, key);
  Object.defineProperty(proto, key, { configurable: true, get });
  stubbed.push([proto, key]);
  if (original) restores.push(() => Object.defineProperty(proto, key, original));
}
const restores: (() => void)[] = [];
const isScroller = (el: HTMLElement) => el.hasAttribute("data-pill-scroll");
const linkIndex = (el: HTMLElement) =>
  el.tagName === "A" ? NAV_LINKS.findIndex((l) => l.href === el.getAttribute("href")) : -1;

describe("scroll", () => {
  beforeEach(() => {
    const p = HTMLElement.prototype;
    stub(p, "clientWidth", function () {
      return isScroller(this) ? 259 : 0;
    });
    stub(p, "scrollWidth", function () {
      return isScroller(this) ? 448 : 0;
    });
    stub(p, "offsetLeft", function () {
      return Math.max(0, linkIndex(this)) * 64;
    });
    stub(p, "offsetWidth", function () {
      return linkIndex(this) >= 0 ? 64 : 0;
    });
  });
  afterEach(() => {
    for (const [proto, key] of stubbed.splice(0))
      delete (proto as Record<PropertyKey, unknown>)[key];
    for (const restore of restores.splice(0)) restore();
    vi.restoreAllMocks();
  });

  it("scrolls the playground link into view and fades only the start", () => {
    const { scroller } = mount("/playground/");
    expect(scroller.scrollLeft).toBe(189);
    expect(scroller.hasAttribute("data-fade-start")).toBe(true);
    expect(scroller.hasAttribute("data-fade-end")).toBe(false);
  });

  it("stays at the start on the home page and fades only the end", () => {
    const { scroller } = mount("/");
    expect(scroller.scrollLeft).toBe(0);
    expect(scroller.hasAttribute("data-fade-end")).toBe(true);
    expect(scroller.hasAttribute("data-fade-start")).toBe(false);
  });

  it("updates both flags on a scroll event", () => {
    const { scroller } = mount("/");
    scroller.scrollLeft = 100;
    scroller.dispatchEvent(new Event("scroll"));
    expect(scroller.hasAttribute("data-fade-start")).toBe(true);
    expect(scroller.hasAttribute("data-fade-end")).toBe(true);
  });

  it("removes its scroll and resize listeners on unmount", () => {
    const elementSpy = vi.spyOn(EventTarget.prototype, "removeEventListener");
    // jsdom gives window its own removeEventListener, so the prototype spy does not see it.
    const windowSpy = vi.spyOn(window, "removeEventListener");
    const { scroller, unmount } = mount("/");
    unmount();
    // Compare by identity: a deep compare walks window and reads getters that throw.
    const removedScroll = elementSpy.mock.calls.some(
      (call, i) => call[0] === "scroll" && elementSpy.mock.contexts[i] === scroller,
    );
    expect(removedScroll).toBe(true);
    expect(windowSpy.mock.calls.some((call) => call[0] === "resize")).toBe(true);
  });
});
