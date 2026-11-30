import { describe, expect, it } from "vitest";
import type { Element, Root } from "hast";
import { rehypeTrailingSlash } from "@/lib/remark/rehype-trailing-slash";

// The plugin runs on a hast tree; build one by hand (remark-rehype is not a direct dependency).
const link = (href: string): Element => ({ type: "element", tagName: "a", properties: { href }, children: [] });

function run(hrefs: string[]): string[] {
  const tree: Root = {
    type: "root",
    children: [{ type: "element", tagName: "p", properties: {}, children: hrefs.map(link) }],
  };
  // oxlint-disable-next-line typescript/no-explicit-any -- unified's transformer signature
  (rehypeTrailingSlash as any)()(tree);
  const p = tree.children[0] as Element;
  return p.children.map((a) => (a as Element).properties.href as string);
}

describe("rehypeTrailingSlash", () => {
  it("adds the slash to internal page links in markdown", () => {
    expect(run(["/thoughts", "/blog/x#part", "/library/book/y"])).toEqual(["/thoughts/", "/blog/x/#part", "/library/book/y/"]);
  });

  it("leaves external links, assets, anchors and slashed links unchanged", () => {
    const hrefs = ["https://example.com/x", "/cv.pdf", "#top", "/about/"];
    expect(run(hrefs)).toEqual(hrefs);
  });
});
