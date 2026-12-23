import { describe, expect, it } from "vitest";
import { isScenePath } from "@/scenes/engine/scene-paths";

describe("isScenePath", () => {
  it("scene paths ignore the trailing slash", () => {
    for (const path of ["/sim/singularity", "/sim/singularity/", "/sim-test", "/sim-test/"])
      expect(isScenePath(path)).toBe(true);
  });

  it("other pages are not scene paths", () => {
    for (const path of ["/", "/simple/", "/blog/", "/sim", "/playground/"])
      expect(isScenePath(path)).toBe(false);
  });
});
