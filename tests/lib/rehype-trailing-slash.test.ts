import { describe, expect, it } from "vitest";
import { rehypeTrailingSlash, type LinkElement } from "@/lib/remark/rehype-trailing-slash";

// The plugin runs on a hast tree; build one by hand (remark-rehype is not a direct dependency).
const link = (href: string): LinkElement => ({
  type: "element",
  tagName: "a",
  properties: { href },
  children: [],
});

function run(hrefs: string[]): string[] {
  const links = hrefs.map(link);
  const paragraph: LinkElement = { type: "element", tagName: "p", properties: {}, children: links };
  const tree = { type: "root", children: [paragraph] };
  const transform = (rehypeTrailingSlash as unknown as () => (tree: unknown) => void)();
  transform(tree);
  return links.map((a) => a.properties.href as string);
}

describe("rehypeTrailingSlash", () => {
  it("adds the slash to internal page links in markdown", () => {
    expect(run(["/thoughts", "/blog/x#part", "/library/book/y"])).toEqual([
      "/thoughts/",
      "/blog/x/#part",
      "/library/book/y/",
    ]);
  });

  it("leaves external links, assets, anchors and slashed links unchanged", () => {
    const hrefs = ["https://example.com/x", "/cv.pdf", "#top", "/about/"];
    expect(run(hrefs)).toEqual(hrefs);
  });
});
