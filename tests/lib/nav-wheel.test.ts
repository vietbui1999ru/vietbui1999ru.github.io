import { describe, expect, it } from "vitest";
import {
  WHEEL,
  frontIndex,
  holdCharge,
  holdState,
  itemPose,
  liftedRelease,
  moveIntent,
  pressDepth,
  restAngle,
  restIndex,
  pxToDeg,
  releaseAction,
  stepWheel,
  wheelAtRest,
  type WheelBody,
} from "@/lib/nav-wheel";

const STEP = WHEEL.stepDeg;

describe("hold", () => {
  it("is pending before holdMs with small movement", () => {
    expect(holdState(WHEEL.holdMs - 1, WHEEL.cancelMovePx, WHEEL)).toBe("pending");
  });
  it("lifts at holdMs", () => {
    expect(holdState(WHEEL.holdMs, 0, WHEEL)).toBe("lifted");
  });
  it("cancels on movement over cancelMovePx before holdMs", () => {
    expect(holdState(100, WHEEL.cancelMovePx + 1, WHEEL)).toBe("cancelled");
  });
  it("charges from 0 to 1 over holdMs", () => {
    expect(holdCharge(0, WHEEL)).toBe(0);
    expect(holdCharge(WHEEL.holdMs / 2, WHEEL)).toBe(0.5);
    expect(holdCharge(WHEEL.holdMs, WHEEL)).toBe(1);
    expect(holdCharge(WHEEL.holdMs * 3, WHEEL)).toBe(1);
  });
});

describe("ring", () => {
  it("shows the front link and two links on each side, and hides the next ones", () => {
    const front = itemPose(0, 0, 7, WHEEL);
    expect(front.opacity).toBe(1);
    expect(front.scale).toBe(1);
    for (const i of [1, 2, 5, 6]) expect(itemPose(i, 0, 7, WHEEL).opacity).toBeGreaterThan(0);
    // Links 3 and 4 sit three steps out on each side after the wrap.
    expect(itemPose(3, 0, 7, WHEEL).a).toBeCloseTo(3 * STEP);
    expect(itemPose(4, 0, 7, WHEEL).a).toBeCloseTo(-3 * STEP);
    expect(itemPose(3, 0, 7, WHEEL).opacity).toBe(0);
    expect(itemPose(4, 0, 7, WHEEL).opacity).toBe(0);
  });
  it("hides a link at 104 degrees on a wide ring", () => {
    const wide = { ...WHEEL, stepDeg: 52, visible: 3 };
    expect(itemPose(2, 0, 7, wide).a).toBeCloseTo(104);
    expect(itemPose(2, 0, 7, wide).opacity).toBe(0);
  });
  it("puts link 6 at -stepDeg after the wrap", () => {
    expect(itemPose(6, 0, 7, WHEEL).a).toBeCloseTo(-STEP);
  });
  it("never raises opacity or scale as the link moves from the front", () => {
    let last = itemPose(0, 0, 7, WHEEL);
    for (let angle = 0.5; angle < 3.5 * STEP; angle += 0.5) {
      const pose = itemPose(0, angle, 7, WHEEL);
      expect(pose.opacity).toBeLessThanOrEqual(last.opacity);
      expect(pose.scale).toBeLessThanOrEqual(last.scale);
      last = pose;
    }
  });
  it("wraps the front index", () => {
    expect(frontIndex(-STEP / 3, 7, WHEEL)).toBe(0);
    expect(frontIndex(6.6 * STEP, 7, WHEEL)).toBe(0);
    expect(frontIndex(-STEP, 7, WHEEL)).toBe(6);
  });
});

/** Runs stepWheel at 60 Hz until rest; returns the time and the first overshoot. */
function settle(body: WheelBody) {
  const start = body.angle;
  let overshoot = 0;
  let t = 0;
  for (; t < 4 && !wheelAtRest(body, WHEEL); t += 1 / 60) {
    stepWheel(body, 1 / 60, WHEEL);
    if (body.snapping) {
      const target = Math.round(body.angle / STEP) * STEP;
      // Past the target, on the far side from where the snap came.
      if (Math.sign(body.angle - target) !== Math.sign(start - target)) {
        overshoot = Math.max(overshoot, Math.abs(body.angle - target));
      }
    }
  }
  return { t, overshoot };
}

describe("spin", () => {
  it("settles from a third of a step onto the nearest link within 2 s", () => {
    const body: WheelBody = { angle: STEP / 3, vel: 0, snapping: false };
    const { t, overshoot } = settle(body);
    expect(t).toBeLessThan(2);
    expect(body.angle).toBeCloseTo(0, 0);
    expect(overshoot).toBeLessThan(STEP / 2);
  });
  it("coasts past at least one link on a 600 deg/s flick, then settles on another link", () => {
    const body: WheelBody = { angle: 0, vel: 600, snapping: false };
    const { t } = settle(body);
    expect(t).toBeLessThan(2);
    const link = Math.round(body.angle / STEP);
    expect(Math.abs(body.angle - link * STEP)).toBeLessThan(0.2);
    expect(link).toBeGreaterThanOrEqual(2);
  });
});

describe("release", () => {
  it("turns radiusPx * PI / 180 px into 1 degree", () => {
    expect(pxToDeg((WHEEL.radiusPx * Math.PI) / 180, WHEEL)).toBeCloseTo(1);
  });
  it("cancels past cancelDyPx up or down and opens otherwise", () => {
    expect(releaseAction(WHEEL.cancelDyPx + 1, WHEEL)).toBe("cancel");
    expect(releaseAction(-WHEEL.cancelDyPx - 1, WHEEL)).toBe("cancel");
    expect(releaseAction(WHEEL.cancelDyPx, WHEEL)).toBe("open");
    expect(releaseAction(0, WHEEL)).toBe("open");
  });
});

describe("projection", () => {
  const pose = (i: number) => itemPose(i, 0, 7, WHEEL);
  it("puts the front link at the centre at full size", () => {
    expect(pose(0).x).toBe(0);
    expect(pose(0).scale).toBe(1);
    expect(pose(0).scaleX).toBe(1);
  });
  it("projects the links one and two steps out with the perspective", () => {
    expect(pose(1).x).toBeCloseTo(72.58, 1);
    expect(Math.abs(pose(1).x - 72.58)).toBeLessThan(0.05);
    expect(Math.abs(pose(6).x + 72.58)).toBeLessThan(0.05);
    expect(Math.abs(pose(2).x - 140.97)).toBeLessThan(0.05);
    expect(Math.abs(pose(5).x + 140.97)).toBeLessThan(0.05);
    expect(Math.abs(pose(2).x)).toBeGreaterThan(Math.abs(pose(1).x));
    for (const i of [1, 2, 5, 6]) expect(pose(i).scaleX).toBeLessThanOrEqual(pose(i).scale);
  });
  it("shows one link on each side at idle", () => {
    const idle = (i: number) => itemPose(i, 0, 7, WHEEL, WHEEL.idleVisible);
    for (const i of [1, 6]) expect(idle(i).opacity).toBe(1);
    for (const i of [2, 5]) expect(idle(i).opacity).toBe(0);
  });
});

describe("press", () => {
  it("eases the press depth out and clamps it", () => {
    expect(pressDepth(0)).toBe(0);
    expect(pressDepth(0.5)).toBe(0.75);
    expect(pressDepth(1)).toBe(1);
    expect(pressDepth(2)).toBe(1);
  });
});

describe("swipe", () => {
  it("tells a swipe from a cancel once the move passes cancelMovePx", () => {
    expect(moveIntent(WHEEL.cancelMovePx, 0, WHEEL)).toBe("none");
    expect(moveIntent(12, 3, WHEEL)).toBe("swipe");
    expect(moveIntent(-12, 3, WHEEL)).toBe("swipe");
    expect(moveIntent(3, 12, WHEEL)).toBe("cancel");
  });
});

describe("snappy", () => {
  it("predicts where the released wheel comes to rest", () => {
    expect(restIndex(0, 0, 7, WHEEL)).toBe(0);
    expect(Math.abs(restAngle(0, 600, WHEEL) - 126)).toBeLessThan(0.5);
    expect(restIndex(0, 600, 7, WHEEL)).toBe(4);
  });
  it("settles on a fixed target", () => {
    const body = { angle: 0, vel: 0, snapping: false, target: 3 * STEP };
    let t = 0;
    while (!wheelAtRest(body, WHEEL) && t < 2) {
      stepWheel(body, 1 / 60, WHEEL);
      t += 1 / 60;
    }
    expect(wheelAtRest(body, WHEEL)).toBe(true);
    expect(body.angle).toBeCloseTo(3 * STEP, 0);
  });
});

describe("ink slot", () => {
  const s = WHEEL.stepDeg;
  const v = (3 * s) / 0.016;
  const check = (got: { open: number; target: number }, open: number, target: number) => {
    expect(got.open).toBe(open);
    expect(Math.abs(got.target - target)).toBeLessThan(1e-9);
  };
  it("opens the slot where a slow release rests", () => {
    check(liftedRelease(4 * s, 0, 0, 8, WHEEL), 4, 4 * s);
  });
  it("returns to the start link after a slow rest on the ink slot", () => {
    check(liftedRelease(-s, 0, 0, 8, WHEEL), 7, 0);
  });
  it("skips the ink slot after a coast, in both directions", () => {
    check(liftedRelease(4 * s, v, 0, 8, WHEEL), 0, 48 * s);
    check(liftedRelease(2 * s, -v, 0, 8, WHEEL), 6, -42 * s);
  });
  it("picks the smaller angle on a tie", () => {
    check(liftedRelease(7 * s, 0, 3, 8, WHEEL), 7, 3 * s);
  });
});
