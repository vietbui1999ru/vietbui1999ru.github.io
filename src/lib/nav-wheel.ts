// Motion rules of the wheel navbar prototype (#59 step 2), free of DOM code.
//
// A held pill lifts after `holdMs`. Its links sit on a flat arc, `stepDeg` apart, and the
// wheel `angle` turns the arc. After release the wheel coasts with friction while it is
// fast, then a spring snaps it to the nearest link:
// vel += (stiffness * (target - angle) - 2 * damping * sqrt(stiffness) * vel) * h,
// then vel -= vel * friction * h, in sub-steps of 1/120 s (the same as stepRail).

export const WHEEL = {
  /** Hold time before the pill lifts, in ms. */
  holdMs: 450,
  /** Movement before the lift that cancels the hold, in px. */
  cancelMovePx: 8,
  /** Ring radius, in px. */
  radiusPx: 600,
  /** View angle from above, in degrees: 0 is eye level. */
  tiltDeg: 18,
  /** Angle between links on the arc, in degrees. */
  stepDeg: 7,
  /** Links shown on each side of the front; they fade out from visible - 0.5 to visible + 0.5 steps. */
  visible: 2,
  /** The same fade band at idle: the front link and one link on each side. */
  idleVisible: 1.5,
  /** Snap spring stiffness, in 1/s^2. */
  stiffness: 220,
  /** Snap spring damping ratio; 1 means no overshoot. */
  damping: 0.55,
  /** Coast friction, in 1/s. */
  friction: 4,
  /** Speed under which the snap takes over, in deg/s. */
  snapSpeed: 90,
  /** Vertical release distance that cancels, in px. */
  cancelDyPx: 56,
  /** How far the pill rises, in px. */
  liftPx: 24,
  /** How much the pill grows when it lifts. */
  liftScale: 1.04,
  /** How far the pressed pill moves onto its shadow, in px. */
  sinkPx: 2,
  /** How much the pressed pill shrinks. */
  pressScale: 0.96,
  /** Opacity of the dark shade at full press. */
  pressShade: 0.12,
};
export type WheelParams = typeof WHEEL;

export interface WheelBody {
  /** Wheel angle in degrees; not wrapped. */
  angle: number;
  /** Angular speed in deg/s. */
  vel: number;
  /** True once the snap phase starts; it stays true. */
  snapping: boolean;
  /** Optional fixed snap target, an unwrapped angle; without it the nearest link is used. */
  target?: number;
}

const DEG = Math.PI / 180;
const SUB_STEP = 1 / 120;
/** Viewer distance of the 2D projection, in px: the old wheel layer perspective. */
export const PERSPECTIVE = 600;

export function holdCharge(elapsedMs: number, p: WheelParams = WHEEL): number {
  return Math.min(1, elapsedMs / p.holdMs);
}

/** Press depth during the hold: an ease-out of the charge, so the press shows early. */
export function pressDepth(charge: number): number {
  const c = Math.min(1, Math.max(0, charge));
  return 1 - (1 - c) ** 2;
}

/** What a move before the lift means: nothing yet, a sideways swipe, or a cancel. */
export function moveIntent(
  dx: number,
  dy: number,
  p: WheelParams = WHEEL,
): "none" | "swipe" | "cancel" {
  if (Math.hypot(dx, dy) <= p.cancelMovePx) return "none";
  return Math.abs(dx) > Math.abs(dy) ? "swipe" : "cancel";
}

export function holdState(
  elapsedMs: number,
  movedPx: number,
  p: WheelParams = WHEEL,
): "pending" | "cancelled" | "lifted" {
  if (movedPx > p.cancelMovePx) return "cancelled";
  return elapsedMs >= p.holdMs ? "lifted" : "pending";
}

/**
 * Pose of link `i` on the flat ring, projected in 2D. `a` is its angle from the front,
 * wrapped behind; `x` its offset from the centre in px; `band` the fade band in links.
 * The projection keeps the look of rotateY(a) translateZ(radiusPx) under perspective:
 * z = radiusPx * (cos(a) - 1), k = PERSPECTIVE / (PERSPECTIVE - z).
 */
export function itemPose(
  i: number,
  angle: number,
  count: number,
  p: WheelParams = WHEEL,
  band: number = p.visible,
) {
  const span = count * p.stepDeg;
  const raw = i * p.stepDeg - angle;
  const a = ((((raw + span / 2) % span) + span) % span) - span / 2;
  const cos = Math.cos(a * DEG);
  const k = PERSPECTIVE / (PERSPECTIVE - p.radiusPx * (cos - 1));
  const x = p.radiusPx * Math.sin(a * DEG) * k;
  const scale = k * (0.7 + 0.3 * Math.max(0, cos));
  // Past 90 degrees a link faces away, so it is hidden.
  const fade = band + 0.5 - Math.abs(a) / p.stepDeg;
  const opacity = Math.abs(a) >= 90 ? 0 : Math.min(1, Math.max(0, fade));
  return { a, x, opacity, scale, scaleX: scale * cos };
}

/** Turns a horizontal drag into degrees: one to one at the front of the ring. */
export function pxToDeg(dx: number, p: WheelParams = WHEEL): number {
  return (dx / p.radiusPx) * (180 / Math.PI);
}

export function frontIndex(angle: number, count: number, p: WheelParams = WHEEL): number {
  const n = Math.round(angle / p.stepDeg);
  return ((n % count) + count) % count;
}

/** Advances the released wheel by `dt` seconds. Mutates and returns `body`. */
export function stepWheel(body: WheelBody, dt: number, p: WheelParams = WHEEL): WheelBody {
  const steps = Math.max(1, Math.ceil(dt / SUB_STEP));
  const h = dt / steps;
  const c = 2 * p.damping * Math.sqrt(p.stiffness);
  for (let k = 0; k < steps; k++) {
    if (!body.snapping && Math.abs(body.vel) <= p.snapSpeed) body.snapping = true;
    if (body.snapping) {
      const target = body.target ?? Math.round(body.angle / p.stepDeg) * p.stepDeg;
      body.vel += (p.stiffness * (target - body.angle) - c * body.vel) * h;
    }
    body.vel -= body.vel * p.friction * h;
    body.angle += body.vel * h;
  }
  return body;
}

/** At rest when snapping, within 0.2 degrees of a link and under 2 deg/s. */
export function wheelAtRest(body: WheelBody, p: WheelParams = WHEEL): boolean {
  const target = body.target ?? Math.round(body.angle / p.stepDeg) * p.stepDeg;
  return body.snapping && Math.abs(target - body.angle) < 0.2 && Math.abs(body.vel) < 2;
}

/** Where the released wheel comes to rest: the same physics run ahead, with no target. */
export function restAngle(angle: number, vel: number, p: WheelParams = WHEEL): number {
  const body: WheelBody = { angle, vel, snapping: false };
  for (let t = 0; t < 10 && !wheelAtRest(body, p); t += 1 / 60) stepWheel(body, 1 / 60, p);
  return body.angle;
}

export function restIndex(
  angle: number,
  vel: number,
  count: number,
  p: WheelParams = WHEEL,
): number {
  return frontIndex(restAngle(angle, vel, p), count, p);
}

/**
 * Release on the lifted ring, which has `count` slots (the last one is the ink item).
 * `open` is the slot to open; `target` is the unwrapped angle the wheel settles on.
 */
export function liftedRelease(
  angle: number,
  vel: number,
  before: number,
  count: number,
  p: WheelParams = WHEEL,
): { open: number; target: number } {
  const wrap = (n: number) => ((n % count) + count) % count;
  const ink = count - 1;
  let slot = Math.round(restAngle(angle, vel, p) / p.stepDeg);
  let open = wrap(slot);
  if (open === ink && Math.abs(vel) > p.snapSpeed) {
    slot += Math.sign(vel);
    open = wrap(slot);
  } else if (open === ink) {
    // Slow rest on the ink item: settle back on the link the gesture started from.
    const k = Math.round((slot - before) / count);
    const near = [k - 1, k, k + 1].map((j) => before + count * j);
    const best = near.reduce((a, b) => (Math.abs(b - slot) < Math.abs(a - slot) ? b : a));
    return { open, target: best * p.stepDeg };
  }
  return { open, target: slot * p.stepDeg };
}

export function releaseAction(dyPx: number, p: WheelParams = WHEEL): "open" | "cancel" {
  return Math.abs(dyPx) > p.cancelDyPx ? "cancel" : "open";
}
