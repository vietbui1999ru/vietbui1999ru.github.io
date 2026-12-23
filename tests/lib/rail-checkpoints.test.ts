import { beforeEach, describe, expect, it, vi } from "vitest";
import { createCheckpointAnimator } from "@/lib/rail-checkpoints";

// Shared checkpoint animation of every rail: state, pop and spin.
let cps: HTMLElement[];
beforeEach(() => {
  // Each checkpoint gets its own animate mock, so a pop is counted per element.
  cps = [0, 1].map(() => Object.assign(document.createElement("span"), { animate: vi.fn() }));
});

describe("checkpoint animator", () => {
  it("sets states with no pop and no spin on a draw that does not animate", () => {
    const a = createCheckpointAnimator();
    const spinning = a.draw(
      cps,
      [0, 100],
      ["passed", "upcoming"],
      { pos: 0, vel: 900 },
      1 / 60,
      false,
    );
    expect(spinning).toBe(false);
    expect(cps.map((c) => c.dataset.state)).toEqual(["passed", "upcoming"]);
    for (const cp of cps) expect(cp.animate).not.toHaveBeenCalled();
    for (const cp of cps) expect(cp.style.rotate).toBe("");
  });

  it("pops a checkpoint when its state changes after the first draw", () => {
    const a = createCheckpointAnimator();
    a.draw(cps, [0, 100], ["passed", "upcoming"], { pos: 0, vel: 0 }, 1 / 60, true);
    a.draw(cps, [0, 100], ["passed", "passed"], { pos: 100, vel: 0 }, 1 / 60, true);
    expect(cps[0].animate).not.toHaveBeenCalled();
    expect(cps[1].animate).toHaveBeenCalledTimes(1);
  });

  it("spins only the checkpoint near a moving marker, then lands it square", () => {
    const a = createCheckpointAnimator();
    const states = ["passed", "upcoming"];
    let spinning = a.draw(cps, [0, 300], states, { pos: 0, vel: 900 }, 1 / 60, true);
    expect(spinning).toBe(true);
    expect(Number.parseFloat(cps[0].style.rotate)).toBeGreaterThan(0);
    expect(cps[1].style.rotate).toBe("");
    for (let i = 0; i < 600 && spinning; i++)
      spinning = a.draw(cps, [0, 300], states, { pos: 150, vel: 0 }, 1 / 60, true);
    expect(spinning).toBe(false);
    expect(Number.parseFloat(cps[0].style.rotate) % 90).toBe(0);
  });
});
