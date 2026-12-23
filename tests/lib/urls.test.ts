import { describe, expect, it } from "vitest";
import { withSlash } from "@/lib/urls";

describe("withSlash", () => {
  it("adds the slash to an internal page link", () => {
    expect(withSlash("/blog")).toBe("/blog/");
    expect(withSlash("/library/book/some-note")).toBe("/library/book/some-note/");
  });

  it("keeps a hash or query after the slash", () => {
    expect(withSlash("/thoughts#a")).toBe("/thoughts/#a");
    expect(withSlash("/blog?tag=x")).toBe("/blog/?tag=x");
    expect(withSlash("/blog?tag=x#top")).toBe("/blog/?tag=x#top");
  });

  it("leaves the root, slashed URLs, external and protocol-relative URLs unchanged", () => {
    for (const url of [
      "/",
      "/blog/",
      "/thoughts/#a",
      "https://example.com/x",
      "//cdn.example.com/x",
      "mailto:a@b.c",
      "#top",
    ])
      expect(withSlash(url)).toBe(url);
  });

  it("leaves asset paths with a file extension unchanged", () => {
    for (const url of ["/blog-assets/post/image.png", "/cv.pdf", "/favicon.svg?v=2"])
      expect(withSlash(url)).toBe(url);
  });
});
