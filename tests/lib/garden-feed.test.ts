import { describe, it, expect } from "vitest";
import { buildFeed } from "@/lib/garden-feed";

const blog = (id: string, date: string, publish = true) => ({
  id,
  data: { title: `title ${id}`, date: new Date(date), publish },
});
const thought = (id: string, date: string, publish = true) => ({
  id,
  data: { date: new Date(date), publish },
});

describe("buildFeed", () => {
  it("merges published posts and published thoughts, newest first, with a type label", () => {
    const feed = buildFeed(
      [blog("old-post", "2026-01-01"), blog("new-post", "2026-03-01")],
      [thought("mid-thought", "2026-02-01")],
    );
    expect(feed.map((f) => f.kind)).toEqual(["blog", "thought", "blog"]);
    expect(feed.map((f) => f.date.toISOString().slice(0, 10))).toEqual([
      "2026-03-01",
      "2026-02-01",
      "2026-01-01",
    ]);
  });

  it("drops unpublished posts and thoughts", () => {
    const feed = buildFeed(
      [blog("draft", "2026-05-01", false)],
      [thought("private", "2026-05-02", false)],
    );
    expect(feed).toEqual([]);
  });

  it("caps the feed at 8 items by default", () => {
    const blogs = Array.from({ length: 10 }, (_, i) => blog(`p${i}`, `2026-01-${10 + i}`));
    expect(buildFeed(blogs, [])).toHaveLength(8);
  });

  it("honours an explicit limit", () => {
    const blogs = Array.from({ length: 10 }, (_, i) => blog(`p${i}`, `2026-01-${10 + i}`));
    expect(buildFeed(blogs, [], 3)).toHaveLength(3);
  });

  it("links posts to their blog page and thoughts to the thoughts page", () => {
    const feed = buildFeed([blog("My Post", "2026-03-01")], [thought("A Thought", "2026-02-01")]);
    expect(feed[0].href).toBe("/blog/my-post/");
    expect(feed[1].href).toBe("/thoughts/#a-thought");
  });
});

describe("buildFeed with library items", () => {
  const item = (id: string, body: string, data: Record<string, unknown>) => ({
    id,
    body,
    data: { title: `title ${id}`, publish: true, draft: false, ...data },
  });

  it("adds library items that have writing, dated by finished, else started", () => {
    const feed = buildFeed([], [], 8, [
      item("book/done", "Some writing.", {
        started: new Date("2026-01-01"),
        finished: new Date("2026-02-01"),
      }),
      item("game/active", "Notes so far.", { started: new Date("2026-03-01") }),
    ]);
    expect(feed.map((f) => [f.kind, f.href, f.date.toISOString().slice(0, 10)])).toEqual([
      ["library", "/library/game/active/", "2026-03-01"],
      ["library", "/library/book/done/", "2026-02-01"],
    ]);
  });

  it("leaves out library items with no writing, no date, a draft flag or no publish", () => {
    const date = { finished: new Date("2026-02-01") };
    const feed = buildFeed([], [], 8, [
      item("book/empty", "  \n", date),
      item("book/undated", "Writing.", {}),
      item("book/draft", "Writing.", { ...date, draft: true }),
      item("book/private", "Writing.", { ...date, publish: false }),
    ]);
    expect(feed).toEqual([]);
  });
});
