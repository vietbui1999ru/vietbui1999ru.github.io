import { describe, expect, it } from "vitest";
import { lintPage } from "../../scripts/lint-pages.mjs";

const page = (body: string) =>
  `<!doctype html><html><body><main><h1>t</h1>${body}</main></body></html>`;

describe("lintPage", () => {
  it("accepts a page with one h1 and filled sections", () => {
    expect(lintPage(page("<section><h2>a</h2><p>text</p></section>"))).toEqual([]);
  });

  it("reports repeated ids and blocks once each", () => {
    const block = '<div data-block="toc"><h2 id="who">who</h2></div>';
    expect(lintPage(page(block.repeat(3)))).toEqual([
      'duplicate id "who"',
      'block "toc" appears more than once',
    ]);
  });

  it("reports a titled section with no content", () => {
    expect(lintPage(page("<section><h2>focus</h2><ul></ul></section>"))).toEqual([
      'section "focus" has a title and no content',
    ]);
  });

  it("counts an image as content", () => {
    expect(lintPage(page('<section><h2>a</h2><img src="x.png"></section>'))).toEqual([]);
  });

  it("reports a page without exactly one h1", () => {
    expect(lintPage("<main><p>none</p></main>")).toEqual(["expected one h1, found 0"]);
    expect(lintPage(page("<h1>second</h1>"))).toEqual(["expected one h1, found 2"]);
  });

  it("skips sections that an island fills in the browser", () => {
    const island = "<astro-island><section><h2>discussion</h2></section></astro-island>";
    expect(lintPage(page(island))).toEqual([]);
  });

  it("does not need an h1 on a page without main", () => {
    expect(lintPage("<canvas></canvas>")).toEqual([]);
  });

  it("skips redirect pages", () => {
    expect(lintPage('<meta http-equiv="refresh" content="0;url=/">')).toEqual([]);
  });
});
