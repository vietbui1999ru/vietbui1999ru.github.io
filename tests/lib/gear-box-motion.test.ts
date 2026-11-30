import { describe, expect, it } from "vitest";
import { LEAN_MAX_PX, leanToward, nextSpin } from "@/lib/ink-ambient/gear-box-motion";
import { SeededRng } from "@/lib/ink-ambient/rng";

describe("nextSpin", () => {
  it("waits 2.5 to 6 s and turns 15 to 180 degrees, both ways", () => {
    const rng = new SeededRng(7);
    const spins = Array.from({ length: 500 }, () => nextSpin(() => rng.next()));
    for (const { waitMs, angleDeg } of spins) {
      expect(waitMs).toBeGreaterThanOrEqual(2500);
      expect(waitMs).toBeLessThanOrEqual(6000);
      expect(Math.abs(angleDeg)).toBeGreaterThanOrEqual(15);
      expect(Math.abs(angleDeg)).toBeLessThanOrEqual(180);
    }
    expect(spins.some((s) => s.angleDeg < 0)).toBe(true);
    expect(spins.some((s) => s.angleDeg > 0)).toBe(true);
  });

  it("covers the ends of the ranges", () => {
    expect(nextSpin(() => 0)).toEqual({ waitMs: 2500, angleDeg: -15 });
    const top = nextSpin(() => 0.999999);
    expect(top.waitMs).toBeCloseTo(6000, 0);
    expect(top.angleDeg).toBeCloseTo(180, 0);
  });
});

describe("leanToward", () => {
  const box = { x: 100, y: 100 };

  it("is zero outside the radius and at the centre", () => {
    expect(leanToward(box, { x: 300, y: 100 }, 140)).toEqual({ x: 0, y: 0, deg: 0 });
    expect(leanToward(box, { x: 240, y: 100 }, 140)).toEqual({ x: 0, y: 0, deg: 0 });
    expect(leanToward(box, box, 140)).toEqual({ x: 0, y: 0, deg: 0 });
  });

  it("leans toward the pointer, at most 4 px on each axis", () => {
    const right = leanToward(box, { x: 110, y: 100 }, 140);
    expect(right.x).toBeGreaterThan(0);
    expect(right.deg).toBeGreaterThan(0);
    const upLeft = leanToward(box, { x: 90, y: 90 }, 140);
    expect(upLeft.x).toBeLessThan(0);
    expect(upLeft.y).toBeLessThan(0);
    expect(upLeft.deg).toBeLessThan(0);
    for (const lean of [right, upLeft]) {
      expect(Math.abs(lean.x)).toBeLessThanOrEqual(LEAN_MAX_PX);
      expect(Math.abs(lean.y)).toBeLessThanOrEqual(LEAN_MAX_PX);
    }
  });

  it("leans more when the pointer is closer", () => {
    const near = leanToward(box, { x: 120, y: 100 }, 140);
    const far = leanToward(box, { x: 200, y: 100 }, 140);
    expect(near.x).toBeGreaterThan(far.x);
  });
});
