import { describe, expect, it } from "vitest";
import { edgeFade, scrollTargetFor } from "@/lib/pill-scroll";

// A 259px scroller over a 448px row (7 links of 64px), as on a 375px phone (#59).
const CLIENT = 259;
const ROW = 448;

describe("edgeFade", () => {
  it("fades only the end at the start of an overflowing row", () => {
    expect(edgeFade(0, CLIENT, ROW)).toEqual({ start: false, end: true });
  });

  it("fades both edges in the middle", () => {
    expect(edgeFade(100, CLIENT, ROW)).toEqual({ start: true, end: true });
  });

  it("fades only the start at the end", () => {
    expect(edgeFade(ROW - CLIENT, CLIENT, ROW)).toEqual({ start: true, end: false });
  });

  it("fades nothing when the row fits", () => {
    expect(edgeFade(0, 500, 448)).toEqual({ start: false, end: false });
  });

  it("treats a 1px subpixel gap as no gap", () => {
    expect(edgeFade(1, CLIENT, ROW).start).toBe(false);
    expect(edgeFade(ROW - CLIENT - 1, CLIENT, ROW).end).toBe(false);
  });
});

describe("scrollTargetFor", () => {
  it("centres a link in the middle of the row", () => {
    // Link 3 (library) spans 192 to 256: its centre 224, minus half the view.
    expect(scrollTargetFor(192, 64, CLIENT, ROW)).toBe(224 - CLIENT / 2);
  });

  it("returns 0 for the first link", () => {
    expect(scrollTargetFor(0, 64, CLIENT, ROW)).toBe(0);
  });

  it("returns the end for the last link", () => {
    expect(scrollTargetFor(384, 64, CLIENT, ROW)).toBe(ROW - CLIENT);
  });

  it("returns 0 when the row fits", () => {
    expect(scrollTargetFor(384, 64, 500, ROW)).toBe(0);
  });
});
