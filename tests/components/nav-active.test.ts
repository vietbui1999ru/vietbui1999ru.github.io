import { render } from "@testing-library/svelte";
import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PaperNav from "@/components/svelte/PaperNav.svelte";
import PaperMobileNav from "@/components/svelte/PaperMobileNav.svelte";
import { isCurrentPage } from "@/lib/urls";

beforeEach(() => vi.stubGlobal("matchMedia", () => ({ matches: false })));
afterEach(() => vi.unstubAllGlobals());

const current = (container: HTMLElement) =>
  [...container.querySelectorAll('a[aria-current="page"]')].map((a) => a.getAttribute("href"));

describe("nav current link (#37)", () => {
  it("isCurrentPage matches with or without the trailing slash", () => {
    expect(isCurrentPage("/blog/", "/blog/")).toBe(true);
    expect(isCurrentPage("/blog", "/blog/")).toBe(true);
    expect(isCurrentPage("/blog/post/", "/blog/")).toBe(false);
  });

  it("on /blog/ the desktop nav marks the blog link as current", () => {
    const { container } = render(PaperNav, { props: { pathname: "/blog/" } });
    flushSync();
    expect(current(container)).toEqual(["/blog/"]);
  });

  it("on /blog/ the mobile nav marks the blog link as current", () => {
    const { container } = render(PaperMobileNav, { props: { pathname: "/blog/" } });
    flushSync();
    expect(current(container)).toEqual(["/blog/"]);
  });
});
